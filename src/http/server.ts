import http from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { AttachmentBuilder } from "discord.js";
import type { Client, Message, MessageCreateOptions, TextBasedChannel } from "discord.js";
import { renderScheduleImage } from "../util/screenshot.ts";
import { invalidateDatecode } from "../util/imageStore.ts";

/** A Discord channel to post a schedule update to. */
interface TargetPayload {
  targetId: string;
  guildId: string;
  channelId: string;
  timeZone: string;
  mentionType: "none" | "everyone" | "role";
  mentionRoleId: string | null;
  messageId: string | null;
  pingMessageId: string | null;
}

/** Body of `POST /schedule-updated`. */
interface ScheduleUpdatedPayload {
  scheduleId: string;
  datecode: string;
  weekLabel: string;
  targets: TargetPayload[];
}

type TargetResult =
  | { targetId: string; ok: true; messageId: string; pingMessageId: string }
  | { targetId: string; ok: false; error: string };

/** Constant-time comparison of the bot service token. */
function secretsMatch(provided: string | undefined, expected: string): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function isAuthorized(req: IncomingMessage): boolean {
  const expected = process.env.BOT_API_TOKEN;
  if (!expected) return false;
  const header = req.headers["x-bot-token"];
  const provided = Array.isArray(header) ? header[0] : header;
  return secretsMatch(provided, expected);
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

/** Builds the ping message content + allowed mentions for a target. */
function buildPing(
  target: TargetPayload,
  weekLabel: string,
  link: string
): Pick<MessageCreateOptions, "content" | "allowedMentions"> {
  const epoch = Math.floor(Date.now() / 1000);
  const text = `Schedule for ${weekLabel} has been updated: ${link}\nLast updated <t:${epoch}:R>`;

  if (target.mentionType === "everyone") {
    return { content: `@everyone ${text}`, allowedMentions: { parse: ["everyone"] } };
  }

  if (target.mentionType === "role" && target.mentionRoleId) {
    return {
      content: `<@&${target.mentionRoleId}> ${text}`,
      allowedMentions: { roles: [target.mentionRoleId] }
    };
  }

  return { content: text, allowedMentions: { parse: [] } };
}

/** Edits (or posts) the schedule image and pings the channel for one target. */
async function updateTarget(
  client: Client,
  payload: ScheduleUpdatedPayload,
  target: TargetPayload,
  render: (datecode: string, timeZone: string) => Promise<Buffer>
): Promise<TargetResult> {
  try {
    const channel = await client.channels.fetch(target.channelId);

    if (!channel || !channel.isTextBased()) {
      return { targetId: target.targetId, ok: false, error: "Channel is not text-based" };
    }

    const textChannel = channel as TextBasedChannel & {
      send: (options: MessageCreateOptions) => Promise<Message>;
    };
    const image = await render(payload.datecode, target.timeZone);

    const buildAttachment = () =>
      new AttachmentBuilder(image, { name: "schedule.png" });

    // Edit the existing schedule post, or create one.
    let message;
    if (target.messageId) {
      try {
        const existing = await textChannel.messages.fetch(target.messageId);
        message = await existing.edit({
          files: [buildAttachment()],
          attachments: []
        });
      } catch {
        // Message was deleted or is otherwise unreachable — post a fresh one.
        message = await textChannel.send({ files: [buildAttachment()] });
      }
    } else {
      message = await textChannel.send({ files: [buildAttachment()] });
    }

    // Remove the previous ping so the channel doesn't accumulate them.
    if (target.pingMessageId) {
      try {
        const previous = await textChannel.messages.fetch(target.pingMessageId);
        await previous.delete();
      } catch {
        // Already gone — nothing to do.
      }
    }

    const ping = await textChannel.send(buildPing(target, payload.weekLabel, message.url));

    return {
      targetId: target.targetId,
      ok: true,
      messageId: message.id,
      pingMessageId: ping.id
    };
  } catch (error) {
    return {
      targetId: target.targetId,
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

function isScheduleUpdatedPayload(value: unknown): value is ScheduleUpdatedPayload {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.scheduleId === "string" &&
    typeof v.datecode === "string" &&
    typeof v.weekLabel === "string" &&
    Array.isArray(v.targets)
  );
}

/**
 * Starts the bot's internal HTTP API. Currently exposes
 * `POST /schedule-updated`, authenticated with the `x-bot-token` header.
 */
export function startBotServer(client: Client): http.Server {
  const port = Number(process.env.PORT ?? 3000);

  const server = http.createServer(async (req, res: ServerResponse) => {
    if (req.method !== "POST" || req.url !== "/schedule-updated") {
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Not found" }));
      return;
    }

    if (!process.env.BOT_API_TOKEN) {
      console.error("BOT_API_TOKEN is not set; rejecting bot API request");
      res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Server error" }));
      return;
    }

    if (!isAuthorized(req)) {
      res.writeHead(401, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Unauthorized" }));
      return;
    }

    let payload: unknown;
    try {
      payload = await readJson(req);
    } catch {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Invalid JSON" }));
      return;
    }

    if (!isScheduleUpdatedPayload(payload)) {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Invalid request body" }));
      return;
    }

    // The published schedule is the source of truth now: drop any stored
    // images for this week so later reads regenerate from the fresh state.
    await invalidateDatecode(payload.datecode);

    // Render at most once per (datecode, timezone) within a single request.
    const renderCache = new Map<string, Promise<Buffer>>();
    const render = (datecode: string, timeZone: string): Promise<Buffer> => {
      const key = `${datecode}|${timeZone}`;
      let pending = renderCache.get(key);
      if (!pending) {
        pending = renderScheduleImage(datecode, timeZone, { force: true });
        renderCache.set(key, pending);
      }
      return pending;
    };

    const results: TargetResult[] = [];
    for (const target of payload.targets) {
      results.push(await updateTarget(client, payload, target, render));
    }

    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ results }));
  });

  server.on("error", (error) => {
    console.error("Bot API server error:", error);
  });

  server.listen(port, () => {
    console.log(`Bot API listening on port ${port}`);
  });

  return server;
}
