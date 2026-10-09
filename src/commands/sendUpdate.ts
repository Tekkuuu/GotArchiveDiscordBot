import {
  SlashCommandBuilder,
  MessageFlags,
  ChatInputCommandInteraction,
  AutocompleteInteraction,
} from "discord.js";
import { fetchTargets, requestSendUpdate } from "../util/website.ts";
import { addWeekOption, datecodeForWeek } from "../util/weeks.ts";

export const data = addWeekOption(
  new SlashCommandBuilder()
    .setName("send-update")
    .setDescription("Post or refresh the Discord schedule announcement (staff only)")
    .addStringOption((option) =>
      option
        .setName("target")
        .setDescription("Which channel to update")
        .setRequired(true)
        .setAutocomplete(true),
    ),
);

/** Suggests configured targets (value = target id). Staff-only. */
export async function autocomplete(interaction: AutocompleteInteraction) {
  const focused = interaction.options.getFocused(true);
  if (focused.name !== "target") {
    await interaction.respond([]);
    return;
  }

  const query = String(focused.value ?? "").toLowerCase();

  try {
    const targets = await fetchTargets(interaction.user.id);
    const choices = targets
      .filter(
        (target) =>
          target.label.toLowerCase().includes(query) || target.channelId.includes(query),
      )
      .slice(0, 25)
      .map((target) => ({
        name: `${target.label}${target.enabled ? "" : " (disabled)"}`.slice(0, 100),
        value: target.targetId,
      }));

    await interaction.respond(choices);
  } catch (error) {
    console.error("Send-update autocomplete error:", error);
    await interaction.respond([]);
  }
}

export async function execute(interaction: ChatInputCommandInteraction) {
  const targetId = interaction.options.getString("target", true);
  const datecode = datecodeForWeek(interaction.options.getString("week"));

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const result = await requestSendUpdate(interaction.user.id, datecode, targetId);

    if (result.ok) {
      const label = result.body.label as string | undefined;
      await interaction.editReply({
        content: label ? `Schedule update sent to **${label}**.` : "Schedule update sent.",
      });
      return;
    }

    if (result.status === 403) {
      await interaction.editReply({
        content:
          "You can't do that — your Discord account isn't linked to an admin/moderator G.O.T Archive account.",
      });
      return;
    }

    if (result.status === 404) {
      await interaction.editReply({
        content: "No schedule exists for that week.",
      });
      return;
    }

    await interaction.editReply({
      content: "Could not send the update. Please try again.",
    });
  } catch (error) {
    console.error("Send-update error:", error);
    await interaction.editReply({
      content: "Could not reach the archive right now. Please try again later.",
    });
  }
}
