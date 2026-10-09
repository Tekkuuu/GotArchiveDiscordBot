import {
  SlashCommandBuilder,
  MessageFlags,
  ChatInputCommandInteraction,
  AutocompleteInteraction,
} from "discord.js";
import { fetchTargets, requestTargetAction, type DiscordTarget } from "../util/website.ts";

function pingLabel(target: DiscordTarget): string {
  if (target.mentionType === "everyone") return "@everyone";
  if (target.mentionType === "role") {
    return target.mentionRoleId ? `<@&${target.mentionRoleId}>` : "role (no id)";
  }
  return "no ping";
}

/** Extracts a Discord snowflake from a raw id or a mention like `<@&123…>`. */
function normalizeId(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = value.match(/\d{17,20}/);
  return match ? match[0] : null;
}

export const data = new SlashCommandBuilder()
  .setName("target")
  .setDescription("Manage Discord announcement targets (staff only)")
  .addSubcommand((sub) => sub.setName("list").setDescription("List configured targets"))
  .addSubcommand((sub) =>
    sub
      .setName("add")
      .setDescription("Add this channel as an announcement target")
      .addStringOption((option) =>
        option
          .setName("label")
          .setDescription("Friendly name, e.g. Mods server")
          .setRequired(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("ping")
      .setDescription("Set who a target pings")
      .addStringOption((option) =>
        option
          .setName("target")
          .setDescription("Target")
          .setRequired(true)
          .setAutocomplete(true),
      )
      .addStringOption((option) =>
        option
          .setName("ping")
          .setDescription("Who to ping")
          .setRequired(true)
          .addChoices(
            { name: "No ping", value: "none" },
            { name: "@everyone", value: "everyone" },
            { name: "Role", value: "role" },
          ),
      )
      .addStringOption((option) =>
        option
          .setName("role_id")
          .setDescription("Role mention or id (when ping is Role)")
          .setRequired(false),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("remove")
      .setDescription("Remove a target")
      .addStringOption((option) =>
        option
          .setName("target")
          .setDescription("Target")
          .setRequired(true)
          .setAutocomplete(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("enable")
      .setDescription("Enable a target")
      .addStringOption((option) =>
        option
          .setName("target")
          .setDescription("Target")
          .setRequired(true)
          .setAutocomplete(true),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("disable")
      .setDescription("Disable a target")
      .addStringOption((option) =>
        option
          .setName("target")
          .setDescription("Target")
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
    console.error("Target autocomplete error:", error);
    await interaction.respond([]);
  }
}

/** Handles the shared 403 response; returns true when handled. */
async function handleForbidden(interaction: ChatInputCommandInteraction, status: number) {
  if (status !== 403) return false;
  await interaction.editReply({
    content:
      "You can't do that — your Discord account isn't linked to an admin/moderator G.O.T Archive account.",
  });
  return true;
}

export async function execute(interaction: ChatInputCommandInteraction) {
  const sub = interaction.options.getSubcommand();
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    if (sub === "list") {
      const targets = await fetchTargets(interaction.user.id);
      if (targets.length === 0) {
        await interaction.editReply({ content: "No targets configured yet." });
        return;
      }
      const lines = targets.map(
        (target) =>
          `• **${target.label}** — <#${target.channelId}> · ${target.timeZone} · ping: ${pingLabel(target)}${target.enabled ? "" : " · disabled"}`,
      );
      await interaction.editReply({ content: lines.join("\n") });
      return;
    }

    if (sub === "add") {
      if (!interaction.inGuild() || !interaction.channelId) {
        await interaction.editReply({
          content:
            "Use this in a server channel — the server and channel are taken from where you run it.",
        });
        return;
      }

      const label = interaction.options.getString("label", true).trim();

      const result = await requestTargetAction({
        action: "create",
        discordId: interaction.user.id,
        target: {
          guildId: interaction.guildId,
          channelId: interaction.channelId,
          label,
          timeZone: "Europe/London",
          mentionType: "none",
          mentionRoleId: null,
          enabled: true,
        },
      });

      if (result.ok) {
        await interaction.editReply({
          content: `Added target **${label}** for <#${interaction.channelId}>.`,
        });
        return;
      }
      if (await handleForbidden(interaction, result.status)) return;
      if (result.status === 409) {
        await interaction.editReply({
          content: "A target for that server and channel already exists.",
        });
        return;
      }
      await interaction.editReply({
        content: "Could not add the target.",
      });
      return;
    }

    if (sub === "ping") {
      const targetId = interaction.options.getString("target", true);
      const mentionType = interaction.options.getString("ping", true) as
        | "none"
        | "everyone"
        | "role";
      const mentionRoleId = normalizeId(interaction.options.getString("role_id"));

      if (mentionType === "role" && !mentionRoleId) {
        await interaction.editReply({
          content: "Provide a role (mention it or paste its id) when ping is **Role**.",
        });
        return;
      }

      const result = await requestTargetAction({
        action: "setPing",
        discordId: interaction.user.id,
        targetId,
        mentionType,
        mentionRoleId: mentionType === "role" ? mentionRoleId : null,
      });

      if (result.ok) {
        const pingLabel =
          mentionType === "everyone"
            ? "@everyone"
            : mentionType === "role"
              ? `<@&${mentionRoleId}>`
              : "no ping";
        await interaction.editReply({ content: `Ping set to ${pingLabel}.` });
        return;
      }
      if (await handleForbidden(interaction, result.status)) return;
      const serverMessage = result.body.message as string | undefined;
      await interaction.editReply({
        content: serverMessage ?? "Could not update the ping.",
      });
      return;
    }

    const targetId = interaction.options.getString("target", true);

    if (sub === "remove") {
      const result = await requestTargetAction({
        action: "delete",
        discordId: interaction.user.id,
        targetId,
      });
      if (result.ok) {
        await interaction.editReply({ content: "Target removed." });
        return;
      }
      if (await handleForbidden(interaction, result.status)) return;
      await interaction.editReply({ content: "Could not remove the target." });
      return;
    }

    if (sub === "enable" || sub === "disable") {
      const enabled = sub === "enable";
      const result = await requestTargetAction({
        action: "setEnabled",
        discordId: interaction.user.id,
        targetId,
        enabled,
      });
      if (result.ok) {
        await interaction.editReply({
          content: enabled ? "Target enabled." : "Target disabled.",
        });
        return;
      }
      if (await handleForbidden(interaction, result.status)) return;
      await interaction.editReply({ content: "Could not update the target." });
      return;
    }
  } catch (error) {
    console.error("Target command error:", error);
    await interaction.editReply({
      content: "Could not reach the archive right now. Please try again later.",
    });
  }
}
