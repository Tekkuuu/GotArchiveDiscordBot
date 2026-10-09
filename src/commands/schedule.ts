import {
  SlashCommandBuilder,
  AttachmentBuilder,
  MessageFlags,
  ChatInputCommandInteraction,
} from "discord.js";
import { renderScheduleImage } from "../util/screenshot.ts";
import { datecodeForWeek } from "../util/weeks.ts";

/** Zone used when the command is invoked without a `timezone` option. */
const DEFAULT_TIME_ZONE = "Europe/London";

/**
 * Validates an IANA time zone (`Region/City`, or `UTC`). Mirrors the website's
 * rule so ambiguous abbreviations like `BST` are rejected rather than silently
 * mapped to a different zone.
 */
function isValidTimeZone(timeZone: string): boolean {
  if (timeZone !== "UTC" && !timeZone.includes("/")) return false;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone });
    return true;
  } catch {
    return false;
  }
}

export const data = new SlashCommandBuilder()
  .setName("schedule")
  .setDescription("Get this week's anime schedule as a screenshot (only you see it)")
  .addStringOption((option) =>
    option
      .setName("timezone")
      .setDescription(
        "IANA time zone, e.g. Europe/London or Europe/Warsaw (default: Europe/London)",
      )
      .setRequired(false),
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const timeZone =
    interaction.options.getString("timezone")?.trim() || DEFAULT_TIME_ZONE;

  if (!isValidTimeZone(timeZone)) {
    await interaction.reply({
      content: `\`${timeZone}\` is not a valid IANA time zone. Use the \`Region/City\` format, e.g. \`Europe/London\`, \`Europe/Warsaw\`, \`America/New_York\`.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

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
    console.error("Screenshot error:", error);
    await interaction.editReply({
      content: "Failed to generate the schedule screenshot.",
    });
  }
}
