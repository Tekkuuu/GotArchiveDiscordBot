import {
  SlashCommandBuilder,
  AttachmentBuilder,
  MessageFlags,
  ChatInputCommandInteraction,
} from "discord.js";
import { renderScheduleImage } from "../util/screenshot.ts";
import { datecodeForWeek } from "../util/weeks.ts";
import { DEFAULT_TIME_ZONE, TIME_ZONE_OPTIONS } from "../util/timezones.ts";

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
    console.error("Screenshot error:", error);
    await interaction.editReply({
      content: "Failed to generate the schedule screenshot.",
    });
  }
}
