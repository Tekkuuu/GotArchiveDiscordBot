import type { SlashCommandOptionsOnlyBuilder } from "discord.js";

/** Shared week option choices used across commands. */
export const WEEK_CHOICES = [
  { name: "This week", value: "this" },
  { name: "Next week", value: "next" },
] as const;

/** Adds the shared optional `week` option (defaults to this week). */
export function addWeekOption(
  builder: SlashCommandOptionsOnlyBuilder,
): SlashCommandOptionsOnlyBuilder {
  return builder.addStringOption((option) =>
    option
      .setName("week")
      .setDescription("Which week (default: this week)")
      .setRequired(false)
      .addChoices({ name: "This week", value: "this" }, { name: "Next week", value: "next" }),
  );
}

/** ISO week (Monday-first) for a date, using its UTC calendar day. */
function isoWeekOf(date: Date): { year: number; week: number } {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dayNum + 3);

  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const firstDayNum = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDayNum + 3);

  const week = 1 + Math.round((d.getTime() - firstThursday.getTime()) / (7 * 86_400_000));
  return { year: d.getUTCFullYear(), week };
}

/** Resolves a week choice (`'this'`/`'next'`/null) to a `YYYYWW` datecode. */
export function datecodeForWeek(choice: string | null): string {
  const offsetDays = choice === "next" ? 7 : 0;
  const { year, week } = isoWeekOf(new Date(Date.now() + offsetDays * 86_400_000));
  return `${year}${String(week).padStart(2, "0")}`;
}
