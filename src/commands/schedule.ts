import puppeteer from "puppeteer";
import { existsSync } from "node:fs";
import {
  SlashCommandBuilder,
  AttachmentBuilder,
  MessageFlags,
  ChatInputCommandInteraction,
} from "discord.js";
import dotenv from "dotenv";
dotenv.config();

/** Zone used when the command is invoked without a `timezone` option. */
const DEFAULT_TIME_ZONE = "Europe/London";

/**
 * System browser executables to try, in order. `CHROME_PATH` takes precedence
 * when set; when nothing matches, Puppeteer's bundled browser is used. This
 * keeps the command working across machines instead of hardcoding one path.
 */
const BROWSER_CANDIDATES = [
  process.env.CHROME_PATH,
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/brave-browser",
  "/usr/bin/brave",
].filter((path): path is string => Boolean(path));

/** Resolves a system browser path, or `undefined` to use Puppeteer's bundled build. */
function resolveExecutablePath(): string | undefined {
  return BROWSER_CANDIDATES.find((path) => existsSync(path));
}

/**
 * Validates an IANA time zone (`Region/City`, or `UTC`). Mirrors the website's
 * rule so ambiguous abbreviations like `BST` are rejected rather than silently
 * mapped to a different zone.
 */
function isValidTimeZone(timeZone: string): boolean {
  if (timeZone !== "UTC" && !timeZone.includes("/")) return false;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone });
    return true;
  } catch {
    return false;
  }
}

export const data = new SlashCommandBuilder()
  .setName("schedule")
  .setDescription("Get weekly anime schedule as a screenshot")
  .addIntegerOption((option) =>
    option
      .setName("year")
      .setDescription("Year of the schedule")
      .setRequired(true),
  )
  .addIntegerOption((option) =>
    option
      .setName("week")
      .setDescription("Week number of the year (1-53)")
      .setRequired(true),
  )
  .addStringOption((option) =>
    option
      .setName("timezone")
      .setDescription(
        "IANA time zone, e.g. Europe/London or Europe/Warsaw (default: Europe/London)",
      )
      .setRequired(false),
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const week = interaction.options.getInteger("week")!;
  const year = interaction.options.getInteger("year")!;
  const timeZone =
    interaction.options.getString("timezone")?.trim() || DEFAULT_TIME_ZONE;

  if (!isValidTimeZone(timeZone)) {
    await interaction.reply({
      content: `\`${timeZone}\` is not a valid IANA time zone. Use the \`Region/City\` format, e.g. \`Europe/London\`, \`Europe/Warsaw\`, \`America/New_York\`.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const datecode = `${year}${week < 10 ? "0" + week : week}`;
  const scheduleUrl = `${process.env.API_URL!}/gotgames/schedule/compact?datecode=${datecode}&tz=${encodeURIComponent(timeZone)}`;

  await interaction.deferReply();

  let browser;
  try {
    const executablePath = resolveExecutablePath();
    browser = await puppeteer.launch({
      headless: true,
      ...(executablePath ? { executablePath } : {}),
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });

    const page = await browser.newPage();
    await page.setViewport({ width: 1400, height: 900 });

    await page.setJavaScriptEnabled(false);
    await page.goto(scheduleUrl, { waitUntil: "networkidle0", timeout: 30000 });

    const element = await page.waitForSelector("#schedule-compact", {
      timeout: 15000,
    });

    if (!element) {
      await interaction.editReply({
        content: "Could not find the schedule on the page.",
      });
      return;
    }

    // Wait for fonts to be ready
    await page.evaluate(() => document.fonts.ready);

    // Wait for all stylesheets to finish loading
    await page.evaluate(() =>
      Promise.all(
        Array.from(document.styleSheets).map((sheet) => {
          if (sheet.href) {
            return new Promise<void>((resolve) => {
              const link = document.querySelector<HTMLLinkElement>(
                `link[href="${sheet.href}"]`,
              );
              if (!link || link.sheet) return resolve();
              link.addEventListener("load", () => resolve());
              link.addEventListener("error", () => resolve());
            });
          }
          return Promise.resolve();
        }),
      ),
    );

    // Wait for all images inside the schedule element to load
    await page.evaluate(() => {
      const imgs = Array.from(
        document.querySelectorAll("#schedule-compact img"),
      );
      return Promise.all(
        imgs.map((img) => {
          const i = img as HTMLImageElement;
          if (i.complete) return Promise.resolve();
          return new Promise<void>((resolve) => {
            i.onload = () => resolve();
            i.onerror = () => resolve();
          });
        }),
      );
    });

    // Hide any fixed/sticky elements (navbar etc.) so they don't bleed into the screenshot
    await page.evaluate(() => {
      document
        .querySelectorAll<HTMLElement>(
          "nav, header, [class*='navbar'], [class*='nav-'], [style*='position: fixed'], [style*='position:fixed'], [style*='position: sticky'], [style*='position:sticky']",
        )
        .forEach((el) => {
          // Check computed style too
          const computed = window.getComputedStyle(el);
          if (computed.position === "fixed" || computed.position === "sticky") {
            el.style.setProperty("display", "none", "important");
          }
        });
    });

    // Small settle pause for any final repaints
    await new Promise((resolve) => setTimeout(resolve, 300));

    const imgBuffer = await element.screenshot({ type: "png" });

    const attachment = new AttachmentBuilder(Buffer.from(imgBuffer), {
      name: "schedule.png",
    });

    await interaction.editReply({ files: [attachment] });
  } catch (error) {
    console.error("Screenshot error:", error);
    await interaction.editReply({
      content: "Failed to generate the schedule screenshot.",
    });
  } finally {
    if (browser) await browser.close();
  }
}
