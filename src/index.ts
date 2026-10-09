import { Client, Collection, GatewayIntentBits, Events, MessageFlags } from 'discord.js';
import { schedule, verify } from './commands/index.ts';
import dotenv from 'dotenv';

dotenv.config();

const TOKEN = process.env.BOT_TOKEN!; // Store your bot token in env variables!
const CLIENT_ID = process.env.CLIENT_ID!; // Your bot's application ID
const GUILD_ID = process.env.GUILD_ID!; // For dev: your test server ID

const commands = new Collection<string, any>([
  [schedule.data.name, schedule],
  [verify.data.name, verify],
]);

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.on('clientReady', () => {
  console.log(`Logged in as ${client.user!.tag}!`);
});

client.on(Events.InteractionCreate, async interaction => {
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
      await interaction.followUp({ content: 'There was an error while executing this command!', flags: MessageFlags.Ephemeral });
    } else {
      await interaction.reply({ content: 'There was an error while executing this command!', flags: MessageFlags.Ephemeral });
    }
  }
});

client.login(TOKEN);
