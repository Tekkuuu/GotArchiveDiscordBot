import puppeteer from "puppeteer";
import { existsSync } from "node:fs";

/**
 * System browser executables to try, in order. `CHROME_PATH` takes precedence
 * when set; when nothing matches, Puppeteer's bundled browser is used. This
 * keeps rendering working across machines instead of hardcoding one path.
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

/** Builds the compact-schedule page URL for a datecode + display time zone. */
export function buildScheduleUrl(datecode: string, timeZone: string): string {
  return `${process.env.API_URL!}/gotgames/schedule/compact?datecode=${datecode}&tz=${encodeURIComponent(timeZone)}`;
}

/**
 * Renders the compact schedule as a PNG. Screenshots the `#schedule-compact`
 * element with JavaScript disabled (the page is server-rendered, so no JS is
 * needed and the timezone comes from the `tz` query param).
 *
 * @param datecode - `YYYYWW`, e.g. `202641`.
 * @param timeZone - IANA zone, e.g. `Europe/London`.
 * @returns PNG bytes.
 */
export async function renderScheduleImage(datecode: string, timeZone: string): Promise<Buffer> {
  const scheduleUrl = buildScheduleUrl(datecode, timeZone);
  const executablePath = resolveExecutablePath();

  const browser = await puppeteer.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1400, height: 900 });

    await page.setJavaScriptEnabled(false);
    await page.goto(scheduleUrl, { waitUntil: "networkidle0", timeout: 30000 });

    const element = await page.waitForSelector("#schedule-compact", {
      timeout: 15000,
    });

    if (!element) {
      throw new Error("Could not find #schedule-compact on the page");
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
          const computed = window.getComputedStyle(el);
          if (computed.position === "fixed" || computed.position === "sticky") {
            el.style.setProperty("display", "none", "important");
          }
        });
    });

    // Small settle pause for any final repaints
    await new Promise((resolve) => setTimeout(resolve, 300));

    const imgBuffer = await element.screenshot({ type: "png" });
    return Buffer.from(imgBuffer);
  } finally {
    await browser.close();
  }
}
