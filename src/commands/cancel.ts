import {
  SlashCommandBuilder,
  MessageFlags,
  EmbedBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChatInputCommandInteraction,
  StringSelectMenuInteraction,
  ButtonInteraction,
} from "discord.js";
import { fetchEntryChoices, requestCancelEntry, type EntryChoice } from "../util/website.ts";
import { datecodeForWeek } from "../util/weeks.ts";

/** Short-lived per-message state (the optional reason), keyed by message id. */
const state = new Map<string, { reason: string | null; at: number }>();
const STATE_TTL_MS = 15 * 60 * 1000;

function pruneState() {
  const now = Date.now();
  for (const [key, value] of state) {
    if (now - value.at > STATE_TTL_MS) state.delete(key);
  }
}

export const data = new SlashCommandBuilder()
  .setName("cancel")
  .setDescription("Cancel or un-cancel a schedule entry (staff only)")
  .addStringOption((option) =>
    option
      .setName("reason")
      .setDescription("Optional reason shown on the schedule")
      .setRequired(false)
      .setMaxLength(1000),
  );

function buildView(week: string, entries: EntryChoice[], status?: string) {
  const embed = new EmbedBuilder()
    .setColor(0xf5bf03)
    .setTitle("Cancel / un-cancel a schedule entry")
    .setFooter({ text: week === "next" ? "Next week" : "This week" })
    .setDescription(
      [
        status,
        entries.length ? "Select an entry below." : "No entries for this week.",
      ]
        .filter(Boolean)
        .join("\n"),
    );

  const components = [];

  if (entries.length > 0) {
    const menu = new StringSelectMenuBuilder()
      .setCustomId(`cancel:entry:${week}`)
      .setPlaceholder("Select an entry")
      .addOptions(
        entries.slice(0, 25).map((entry) => ({
          label: entry.label.slice(0, 100),
          value: entry.id,
          description: entry.cancelled ? "Currently cancelled" : "Currently active",
        })),
      );

    components.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu));
  }

  components.push(
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId("cancel:week:this")
        .setLabel("This week")
        .setStyle(week === "this" ? ButtonStyle.Primary : ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("cancel:week:next")
        .setLabel("Next week")
        .setStyle(week === "next" ? ButtonStyle.Primary : ButtonStyle.Secondary),
    ),
  );

  return { embeds: [embed], components };
}

export async function execute(interaction: ChatInputCommandInteraction) {
  const reason = interaction.options.getString("reason")?.trim() || null;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const entries = await fetchEntryChoices(datecodeForWeek("this"), interaction.user.id);
    const message = await interaction.editReply(buildView("this", entries));

    pruneState();
    state.set(message.id, { reason, at: Date.now() });
  } catch (error) {
    console.error("Cancel error:", error);
    await interaction.editReply({
      content: "Could not reach the archive right now. Please try again later.",
    });
  }
}

/** Handles the week buttons and the entry select menu. */
export async function handleComponent(
  interaction: StringSelectMenuInteraction | ButtonInteraction,
) {
  const parts = interaction.customId.split(":"); // cancel:<kind>:<week>
  const kind = parts[1];
  const week = parts[2] === "next" ? "next" : "this";

  if (kind === "week") {
    await interaction.deferUpdate();
    try {
      const entries = await fetchEntryChoices(datecodeForWeek(week), interaction.user.id);
      await interaction.editReply(buildView(week, entries));
    } catch (error) {
      console.error("Cancel week switch error:", error);
      await interaction.editReply(buildView(week, [], "Could not load entries. Try again."));
    }
    return;
  }

  if (kind === "entry" && interaction.isStringSelectMenu()) {
    const entryId = interaction.values[0];
    const reason = state.get(interaction.message.id)?.reason ?? null;

    await interaction.deferUpdate();

    try {
      const result = await requestCancelEntry({
        discordId: interaction.user.id,
        scheduleEntryId: entryId,
        reason,
      });

      const entries = await fetchEntryChoices(datecodeForWeek(week), interaction.user.id);

      let status: string;
      if (result.ok) {
        const verb = result.isCancelled ? "Cancelled" : "Un-cancelled";
        status = `${verb} **${result.label ?? "the entry"}**.`;
      } else if (result.status === 403) {
        status = "You don't have permission to do that.";
      } else if (result.status === 404) {
        status = "That entry no longer exists.";
      } else {
        status = "Could not update the entry. Try again.";
      }

      await interaction.editReply(buildView(week, entries, status));
    } catch (error) {
      console.error("Cancel selection error:", error);
      await interaction.editReply(
        buildView(week, [], "Could not reach the archive. Try again."),
      );
    }
  }
}
