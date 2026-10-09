import {
  SlashCommandBuilder,
  MessageFlags,
  ChatInputCommandInteraction,
} from "discord.js";
import { fetchToday } from "../util/website.ts";

export const data = new SlashCommandBuilder()
  .setName("today")
  .setDescription("What's airing today");

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const result = await fetchToday();

    if (!result.ok) {
      await interaction.editReply({ content: "Could not load the schedule." });
      return;
    }

    if (result.entries.length === 0) {
      await interaction.editReply({
        content: `Nothing airing today (${result.date ?? "today"}).`,
      });
      return;
    }

    const lines = result.entries.map((entry) => {
      const time = entry.epoch ? `<t:${entry.epoch}:t>` : "TBA";
      const links = entry.platforms.length
        ? " — " + entry.platforms.map((p) => `[${p.name}](${p.url})`).join(", ")
        : "";
      const cancelled = entry.cancelled ? " (cancelled)" : "";
      return `• ${time} **${entry.title}**${cancelled}${links}`;
    });

    await interaction.editReply({
      content: `**Airing today** (${result.date}):\n${lines.join("\n")}`,
    });
  } catch (error) {
    console.error("Today error:", error);
    await interaction.editReply({
      content: "Could not reach the archive right now. Please try again later.",
    });
  }
}
