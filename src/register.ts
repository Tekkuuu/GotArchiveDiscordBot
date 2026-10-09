import { REST, Routes } from "discord.js";
import dotenv from "dotenv";

import {
  schedule,
  verify,
  cancel,
  sendUpdate,
  target,
  today,
} from "./commands/index.ts";

dotenv.config();

const TOKEN = process.env.BOT_TOKEN!;
const CLIENT_ID = process.env.CLIENT_ID!;
const GUILD_ID = process.env.GUILD_ID!;

const commands = [
  schedule.data.toJSON(),
  verify.data.toJSON(),
  cancel.data.toJSON(),
  sendUpdate.data.toJSON(),
  target.data.toJSON(),
  today.data.toJSON(),
];

const rest = new REST({ version: "10" }).setToken(TOKEN);

(async () => {
  try {
    console.log(
      `Started refreshing ${commands.length} application (/) commands.`,
    );

    await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), {
      body: commands,
    });

    console.log(`Successfully reloaded application (/) commands.`);
  } catch (error) {
    console.log(error);
  }
})();
