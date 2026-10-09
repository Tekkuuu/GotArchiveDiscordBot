import puppeteer from "puppeteer-core";
import type { Browser } from "puppeteer-core";
import chromium from "@sparticuz/chromium";
import { existsSync } from "node:fs";
import { getImage, putImage } from "./imageStore.ts";

/**
 * System browser executables to try, in order. `CHROME_PATH` takes precedence
 * when set. When none match (e.g. in the production image), the bundled
 * `@sparticuz/chromium` headless build is used.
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

const BASE_ARGS = ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"];

/** Max concurrent renders (pages) — bounds memory under bursts. */
const MAX_CONCURRENT = Number(process.env.RENDER_CONCURRENCY ?? 2);
/** Max renders allowed to wait before we start rejecting with "busy". */
const MAX_QUEUE = Number(process.env.RENDER_QUEUE_MAX ?? 20);

/** Thrown when the render queue is full, so callers can show a "busy" message. */
export class RenderBusyError extends Error {
  constructor() {
    super("Render queue is full");
    this.name = "RenderBusyError";
  }
}

/** Resolves a system browser path, or `undefined` to use Puppeteer's bundled build. */
function resolveExecutablePath(): string | undefined {
  return BROWSER_CANDIDATES.find((path) => existsSync(path));
}

// ---------------------------------------------------------------------------
// Persistent browser
// ---------------------------------------------------------------------------

let browser: Browser | null = null;
let launching: Promise<Browser> | null = null;

/** Launches a browser: a system one when available, else the bundled headless build. */
async function launchBrowser(): Promise<Browser> {
  const systemPath = resolveExecutablePath();

  if (systemPath) {
    return puppeteer.launch({ headless: true, executablePath: systemPath, args: BASE_ARGS });
  }

  return puppeteer.launch({
    headless: "shell",
    executablePath: await chromium.executablePath(),
    args: [...chromium.args, ...BASE_ARGS],
  });
}

async function getBrowser(): Promise<Browser> {
  if (browser && browser.connected) return browser;
  if (launching) return launching;

  launching = launchBrowser()
    .then((instance) => {
      browser = instance;
      instance.on("disconnected", () => {
        if (browser === instance) browser = null;
      });
      return instance;
    })
    .finally(() => {
      launching = null;
    });

  return launching;
}

// ---------------------------------------------------------------------------
// Concurrency limiter
// ---------------------------------------------------------------------------

let active = 0;
const waiting: Array<() => void> = [];

function acquire(): Promise<void> {
  if (active < MAX_CONCURRENT) {
    active++;
    return Promise.resolve();
  }
  if (waiting.length >= MAX_QUEUE) {
    return Promise.reject(new RenderBusyError());
  }
  return new Promise<void>((resolve) => {
    waiting.push(() => {
      active++;
      resolve();
    });
  });
}

function release(): void {
  active--;
  const next = waiting.shift();
  if (next) next();
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

/** Builds the compact-schedule page URL for a datecode + display time zone. */
export function buildScheduleUrl(datecode: string, timeZone: string): string {
  return `${process.env.API_URL!}/gotgames/schedule/compact?datecode=${datecode}&tz=${encodeURIComponent(timeZone)}`;
}

/** Renders once, opening and closing a single page in the shared browser. */
async function renderOnce(datecode: string, timeZone: string): Promise<Buffer> {
  const instance = await getBrowser();
  const page = await instance.newPage();

  try {
    await page.setViewport({ width: 1400, height: 900 });
    await page.setJavaScriptEnabled(false);
    await page.goto(buildScheduleUrl(datecode, timeZone), {
      waitUntil: "networkidle0",
      timeout: 30000,
    });

    const element = await page.waitForSelector("#schedule-compact", { timeout: 15000 });
    if (!element) {
      throw new Error("Could not find #schedule-compact on the page");
    }

    await page.evaluate(() => document.fonts.ready);

    await page.evaluate(() =>
      Promise.all(
        Array.from(document.styleSheets).map((sheet) => {
          if (sheet.href) {
            return new Promise<void>((resolve) => {
              const link = document.querySelector<HTMLLinkElement>(`link[href="${sheet.href}"]`);
              if (!link || link.sheet) return resolve();
              link.addEventListener("load", () => resolve());
              link.addEventListener("error", () => resolve());
            });
          }
          return Promise.resolve();
        }),
      ),
    );

    await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll("#schedule-compact img"));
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

    await new Promise((resolve) => setTimeout(resolve, 300));

    const imgBuffer = await element.screenshot({ type: "png" });
    return Buffer.from(imgBuffer);
  } finally {
    await page.close().catch(() => {});
  }
}

/** Renders with one retry, so a crashed browser relaunches cleanly. */
async function renderWithRetry(datecode: string, timeZone: string): Promise<Buffer> {
  try {
    return await renderOnce(datecode, timeZone);
  } catch (error) {
    console.warn("Schedule render failed; retrying once", error);
    return await renderOnce(datecode, timeZone);
  }
}

/** Closes the shared browser (used on process shutdown). */
export async function closeBrowser(): Promise<void> {
  const instance = browser;
  browser = null;
  if (instance) await instance.close().catch(() => {});
}

// ---------------------------------------------------------------------------
// Public API: store-backed, coalesced renders
// ---------------------------------------------------------------------------

const inflight = new Map<string, Promise<Buffer>>();

/**
 * Returns the schedule PNG for a datecode + timezone.
 *
 * - Serves from the image store when present (unless `force`).
 * - Coalesces concurrent requests for the same key into a single render.
 * - Bounds concurrency; throws {@link RenderBusyError} when the queue is full.
 *
 * @param datecode - `YYYYWW`.
 * @param timeZone - IANA zone.
 * @param options.force - Bypass the store (used when publishing an update).
 */
export async function renderScheduleImage(
  datecode: string,
  timeZone: string,
  options: { force?: boolean } = {},
): Promise<Buffer> {
  const key = `${datecode}|${timeZone}`;

  if (!options.force) {
    const cached = await getImage(datecode, timeZone);
    if (cached) return cached;
  }

  let pending = inflight.get(key);
  if (!pending) {
    pending = (async () => {
      await acquire();
      try {
        const buffer = await renderWithRetry(datecode, timeZone);
        await putImage(datecode, timeZone, buffer);
        return buffer;
      } finally {
        release();
      }
    })();

    inflight.set(key, pending);

    const cleanup = () => {
      if (inflight.get(key) === pending) inflight.delete(key);
    };
    pending.then(cleanup, cleanup);
  }

  return pending;
}
