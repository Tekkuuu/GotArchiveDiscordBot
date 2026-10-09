import {
  Client,
  Collection,
  GatewayIntentBits,
  Events,
  MessageFlags,
} from "discord.js";
import {
  schedule,
  verify,
  cancel,
  sendUpdate,
  target,
  today,
} from "./commands/index.ts";
import { startBotServer } from "./http/server.ts";
import { closeBrowser } from "./util/screenshot.ts";
import dotenv from "dotenv";

dotenv.config();

const TOKEN = process.env.BOT_TOKEN!;

const commands = new Collection<string, any>([
  [schedule.data.name, schedule],
  [verify.data.name, verify],
  [cancel.data.name, cancel],
  [sendUpdate.data.name, sendUpdate],
  [target.data.name, target],
  [today.data.name, today],
]);

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.on("clientReady", () => {
  console.log(`Logged in as ${client.user!.tag}!`);
  startBotServer(client);
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isAutocomplete()) {
    const command = commands.get(interaction.commandName);
    try {
      await command?.autocomplete?.(interaction);
    } catch (error) {
      console.error(error);
      if (!interaction.responded) await interaction.respond([]);
    }
    return;
  }

  if (interaction.isStringSelectMenu() || interaction.isButton()) {
    if (interaction.customId.startsWith("cancel:")) {
      try {
        await cancel.handleComponent(interaction);
      } catch (error) {
        console.error(error);
      }
    }
    return;
  }

  if (!interaction.isChatInputCommand()) return;

  const command = commands.get(interaction.commandName);

  if (!command) {
    console.error(`No command matching ${interaction.commandName} was found.`);
    return;
  }

  try {
    await command.execute(interaction);
  } catch (error) {
    console.error(error);
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp({
        content: "There was an error while executing this command!",
        flags: MessageFlags.Ephemeral,
      });
    } else {
      await interaction.reply({
        content: "There was an error while executing this command!",
        flags: MessageFlags.Ephemeral,
      });
    }
  }
});

client.login(TOKEN);

/** Shut down cleanly on Railway/container stop signals. */
async function shutdown() {
  try {
    await closeBrowser();
  } catch {
    // ignore
  }
  client.destroy();
  process.exit(0);
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
