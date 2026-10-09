# GotArchive Discord Bot

Screenshots the weekly anime schedule from the G.O.T Archive website.

## Commands

- `/schedule` — posts the weekly anime schedule as an image. Available to everyone.
  - `year` — schedule year (required)
  - `week` — week of the year, 1–53 (required)
  - `timezone` — optional IANA time zone, e.g. `Europe/London`, `Europe/Warsaw`
    (default: `Europe/London`)
- `/verify` — replies privately with whether your Discord account is linked to a
  G.O.T Archive account, and the linked account's name and role. Available to everyone.

## Setup

1. Install dependencies:
   ```
   npm install
   ```
2. Puppeteer needs a browser. Either:
   - approve its install script so it can download a bundled Chrome:
     ```
     npm install-scripts approve puppeteer
     npm install
     ```
   - or point at a system browser with `CHROME_PATH` (e.g. `/usr/bin/brave`),
     or install Chromium.

   The command auto-detects common Chromium/Chrome/Brave paths, falling back to
   Puppeteer's bundled browser.
3. Configure `.env`:
   ```
   BOT_TOKEN=...
   CLIENT_ID=...
   GUILD_ID=...
   API_URL=http://localhost:5173
   BOT_API_TOKEN=...                # must match BOT_API_TOKEN in the website's .env
   # CHROME_PATH=/usr/bin/chromium   # optional override
   ```
4. Register the slash commands:
   ```
   npm run register
   ```
5. Run in development:
   ```
   npm run dev
   ```
