import {
  SlashCommandBuilder,
  AttachmentBuilder,
  MessageFlags,
  ChatInputCommandInteraction,
} from "discord.js";
import { renderScheduleImage, RenderBusyError } from "../util/screenshot.ts";
import { datecodeForWeek } from "../util/weeks.ts";
import { DEFAULT_TIME_ZONE, TIME_ZONE_OPTIONS } from "../util/timezones.ts";

/** Per-user cooldown so one person can't flood the render queue. */
const COOLDOWN_MS = 10_000;
const lastRequest = new Map<string, number>();

function onCooldown(userId: string): boolean {
  const now = Date.now();
  if (lastRequest.size > 500) {
    for (const [id, at] of lastRequest) {
      if (now - at > COOLDOWN_MS) lastRequest.delete(id);
    }
  }
  const last = lastRequest.get(userId);
  if (last && now - last < COOLDOWN_MS) return true;
  lastRequest.set(userId, now);
  return false;
}

export const data = new SlashCommandBuilder()
  .setName("schedule")
  .setDescription("Get this week's anime schedule as a screenshot (only you see it)")
  .addStringOption((option) =>
    option
      .setName("timezone")
      .setDescription(`Time zone (default: ${DEFAULT_TIME_ZONE})`)
      .setRequired(false)
      .addChoices(...TIME_ZONE_OPTIONS.map((zone) => ({ name: zone, value: zone }))),
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  if (onCooldown(interaction.user.id)) {
    await interaction.reply({
      content: "You just requested the schedule — give it a few seconds.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const timeZone = interaction.options.getString("timezone") || DEFAULT_TIME_ZONE;
  const datecode = datecodeForWeek(null);

  // Ephemeral: keeps the channel clean; public posts come from the website's
  // "Send Update" so the timezone conversion stays per-user.
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const imgBuffer = await renderScheduleImage(datecode, timeZone);

    const attachment = new AttachmentBuilder(imgBuffer, {
      name: "schedule.png",
    });

    await interaction.editReply({ files: [attachment] });
  } catch (error) {
    if (error instanceof RenderBusyError) {
      await interaction.editReply({
        content: "The bot is busy right now. Please try again in a moment.",
      });
      return;
    }
    console.error("Screenshot error:", error);
    await interaction.editReply({
      content: "Failed to generate the schedule screenshot.",
    });
  }
}
