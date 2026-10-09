import {
  SlashCommandBuilder,
  MessageFlags,
  ChatInputCommandInteraction,
} from "discord.js";
import dotenv from "dotenv";
dotenv.config();

type VerifyResponse =
  | { linked: true; user: { id: string; name: string; role: string } }
  | { linked: false };

export const data = new SlashCommandBuilder()
  .setName("verify")
  .setDescription(
    "Check whether your Discord account is linked to a G.O.T Archive account",
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  // Ephemeral so a user's account details are only visible to them.
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const url = `${process.env.API_URL!}/api/bot/verify`;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-bot-token": process.env.BOT_API_TOKEN!,
      },
      // Always the invoker's own id — never a user-supplied option.
      body: JSON.stringify({ discordId: interaction.user.id }),
    });

    if (!res.ok) {
      console.error(`Verify request failed: ${res.status} ${res.statusText}`);
      await interaction.editReply({
        content:
          "Could not reach the archive right now. Please try again later.",
      });
      return;
    }

    const data = (await res.json()) as VerifyResponse;

    if (data.linked) {
      await interaction.editReply({
        content: `You're linked to **${data.user.name}** (\`${data.user.role}\`) on G.O.T Archive.`,
      });
    } else {
      await interaction.editReply({
        content:
          "Your Discord account isn't linked to a G.O.T Archive account yet. Link it from the Account page on the website.",
      });
    }
  } catch (error) {
    console.error("Verify error:", error);
    await interaction.editReply({
      content: "Could not reach the archive right now. Please try again later.",
    });
  }
}
