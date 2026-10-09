# GotArchive Discord Bot

Screenshots the weekly anime schedule from the G.O.T Archive website.

## Commands

Public:

- `/schedule` — **this week's** schedule image. **Ephemeral** (only you see it), so
  you can view it in any timezone without spamming the channel.
  - `timezone` — optional IANA zone, e.g. `Europe/London` (default: `Europe/London`)
- `/today` — what's airing today, with platform links. Times render in each
  viewer's local zone.
- `/verify` — replies privately with whether your Discord account is linked to a
  G.O.T Archive account, and the linked account's name and role.

Staff only (Discord account must be linked to an `admin`/`moderator` website account;
the website enforces this):

- `/cancel` — cancel **or un-cancel** (toggle) a schedule entry via an ephemeral
  embed + select menu (only you see it). Switch weeks with the This/Next week buttons.
  - `reason` — optional text applied to the entry you pick
- `/send-update` — post or refresh the schedule announcement for a target.
  - `week` — `This week` / `Next week` (default: this week)
  - `target` — autocomplete of configured targets
- `/target` — manage announcement targets.
  - `/target list`
  - `/target add label` — adds the current channel as a target (server/channel inferred)
  - `/target ping target ping [role_id]` — set who a target pings (`none` / `@everyone` / role)
  - `/target remove target`
  - `/target enable target` / `/target disable target`

  New targets default to `Europe/London` and no ping; set the timezone on the
  website's `/admin/discord` page.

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
   PORT=3000                        # port for the internal bot API (default 3000)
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

## Internal API

The bot runs a small HTTP server (on `PORT`) used by the website:

- `POST /schedule-updated` — edits or posts a schedule image for one or more
  targets and pings each channel. Authenticated with the `x-bot-token` header
  (must equal `BOT_API_TOKEN`).

  ```jsonc
  {
    "scheduleId": "...",
    "datecode": "202641",
    "weekLabel": "Oct 5th – 11th",
    "targets": [
      {
        "targetId": "...",
        "guildId": "...",
        "channelId": "...",
        "timeZone": "Europe/London",
        "mentionType": "none",      // "none" | "everyone" | "role"
        "mentionRoleId": null,
        "messageId": null,          // existing schedule post, if any
        "pingMessageId": null       // previous ping, deleted before the new one
      }
    ]
  }
  ```

  Responds `{ "results": [{ "targetId", "ok", "messageId?", "pingMessageId?", "error?" }] }`.

  The ping message includes a `Last updated <t:…:R>` Discord timestamp.
