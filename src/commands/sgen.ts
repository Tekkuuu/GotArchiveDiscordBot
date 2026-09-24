import puppeteer from "puppeteer";
import {
  SlashCommandBuilder,
  AttachmentBuilder,
  ChatInputCommandInteraction,
} from "discord.js";
import dotenv from "dotenv";
dotenv.config();

export const data = new SlashCommandBuilder()
  .setName("sgen")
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
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const week = interaction.options.getInteger("week")!;
  const year = interaction.options.getInteger("year")!;
  const datecode = `${year}${week < 10 ? "0" + week : week}`;
  const scheduleUrl = `${process.env.API_URL!}/gotgames/schedule/compact?datecode=${datecode}&tz=BST`;

  await interaction.deferReply();

  let browser;
  try {
    browser = await puppeteer.launch({
      headless: true,
      executablePath: "/usr/bin/chromium",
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
