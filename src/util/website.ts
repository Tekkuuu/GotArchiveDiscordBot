/** Client for the website's bot-only API. */

export interface EntryChoice {
  id: string;
  label: string;
  cancelled: boolean;
}

export interface DiscordTarget {
  targetId: string;
  guildId: string;
  channelId: string;
  label: string;
  timeZone: string;
  mentionType: "none" | "everyone" | "role";
  mentionRoleId: string | null;
  enabled: boolean;
}

export interface TodayEntry {
  id: string;
  title: string;
  epoch: number | null;
  cancelled: boolean;
  platforms: Array<{ name: string; url: string }>;
}

/** Raw result of an API call. */
export interface ApiResult {
  ok: boolean;
  status: number;
  body: Record<string, unknown>;
}

export interface CancelResult extends ApiResult {
  label?: string;
  isCancelled?: boolean;
}

function apiBase(): string {
  const base = process.env.API_URL;
  if (!base) throw new Error("API_URL is not set");
  return base.replace(/\/$/, "");
}

function botToken(): string {
  const token = process.env.BOT_API_TOKEN;
  if (!token) throw new Error("BOT_API_TOKEN is not set");
  return token;
}

async function apiGet(path: string): Promise<ApiResult> {
  const res = await fetch(`${apiBase()}${path}`, {
    headers: { "x-bot-token": botToken() },
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, body };
}

async function apiPost(path: string, payload: unknown): Promise<ApiResult> {
  const res = await fetch(`${apiBase()}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-bot-token": botToken(),
    },
    body: JSON.stringify(payload),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, body };
}

/** In-memory cache so autocomplete doesn't hammer the website per keystroke. */
const CHOICES_TTL_MS = 10_000;
const choicesCache = new Map<string, { at: number; entries: EntryChoice[] }>();

/**
 * Fetches selectable schedule entries for a week (staff only). Results are
 * cached briefly (per user) to keep autocomplete responsive.
 */
export async function fetchEntryChoices(
  datecode: string,
  discordId: string,
): Promise<EntryChoice[]> {
  const key = `${datecode}|${discordId}`;
  const cached = choicesCache.get(key);
  if (cached && Date.now() - cached.at < CHOICES_TTL_MS) {
    return cached.entries;
  }

  const params = new URLSearchParams({ datecode, discordId });
  const result = await apiGet(`/api/bot/entries?${params.toString()}`);
  if (!result.ok) return [];

  const entries = (result.body.entries as EntryChoice[] | undefined) ?? [];

  choicesCache.set(key, { at: Date.now(), entries });
  return entries;
}

/** Lists announcement targets (staff only). */
export async function fetchTargets(discordId: string): Promise<DiscordTarget[]> {
  const result = await apiGet(`/api/bot/targets?discordId=${encodeURIComponent(discordId)}`);
  return (result.body.targets as DiscordTarget[] | undefined) ?? [];
}

/** Fetches everything airing today (times render in each viewer's zone). */
export async function fetchToday(
  timeZone?: string,
): Promise<{ ok: boolean; status: number; date?: string; entries: TodayEntry[] }> {
  const query = timeZone ? `?tz=${encodeURIComponent(timeZone)}` : "";
  const result = await apiGet(`/api/bot/today${query}`);
  return {
    ok: result.ok,
    status: result.status,
    date: result.body.date as string | undefined,
    entries: (result.body.entries as TodayEntry[] | undefined) ?? [],
  };
}

/** Toggles (or sets) the cancelled state of a schedule entry. */
export async function requestCancelEntry(params: {
  discordId: string;
  scheduleEntryId: string;
  isCancelled?: boolean;
  reason: string | null;
}): Promise<CancelResult> {
  const result = await apiPost("/api/bot/entries/cancel", params);
  const entry = result.body.entry as
    | { id: string; label: string | null; isCancelled: boolean }
    | undefined;
  return {
    ...result,
    label: entry?.label ?? undefined,
    isCancelled: entry?.isCancelled,
  };
}

/** Triggers a schedule announcement for one target (staff only). */
export function requestSendUpdate(
  discordId: string,
  datecode: string,
  targetId: string,
): Promise<ApiResult> {
  return apiPost("/api/bot/schedule/send-update", { discordId, datecode, targetId });
}

/** Creates/updates/deletes/enables a target (staff only). */
export function requestTargetAction(payload: Record<string, unknown>): Promise<ApiResult> {
  return apiPost("/api/bot/targets", payload);
}
