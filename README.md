# GotArchive Discord Bot

Screenshots the weekly anime schedule from the G.O.T Archive website.

## Commands

Public:

- `/schedule` — **this week's** schedule image. **Ephemeral** (only you see it), so
  you can view it in any timezone without spamming the channel.
  - `timezone` — pick from a curated list (default: `Europe/London`)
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
2. Rendering uses a Chromium:
   - **Dev:** use a system browser. The code auto-detects common
     Chromium/Chrome/Brave paths, or set `CHROME_PATH` (e.g. `/usr/bin/brave`).
   - **Production:** the Docker image bundles a headless build via
     `@sparticuz/chromium` — no system browser needed.
3. Configure `.env`:
   ```
   BOT_TOKEN=...
   CLIENT_ID=...
   GUILD_ID=...
   API_URL=http://localhost:5173
   BOT_API_TOKEN=...                # must match BOT_API_TOKEN in the website's .env
   PORT=3000                        # port for the internal bot API (default 3000)
   # CHROME_PATH=/usr/bin/chromium   # optional override
   # IMAGE_STORE_DIR=/data           # persistent image store (default /data)
   # RENDER_CONCURRENCY=2            # max renders at once
   # RENDER_QUEUE_MAX=20             # max queued renders before "busy"
   ```
4. Register the slash commands:
   ```
   npm run register
   ```
5. Run in development:
   ```
   npm run dev
   ```

## Rendering

Screenshots render through one long-lived Chromium (not one per request):

- **Single-flight** — concurrent requests for the same week + timezone share a
  single render.
- **Store** — rendered PNGs are cached (disk if `IMAGE_STORE_DIR` is writable,
  otherwise in memory). `send-update` invalidates the week so reads regenerate
  from the freshly published state.
- **Bounded concurrency** — at most `RENDER_CONCURRENCY` renders run at once;
  further requests queue up to `RENDER_QUEUE_MAX`, then get a friendly "busy".
- `/schedule` also has a small per-user cooldown.

In production, mount a volume at `IMAGE_STORE_DIR` (default `/data`) so the cache
survives restarts. Without a writable directory it silently falls back to memory.

## Deploy (Docker)

The repo builds with the included `Dockerfile` (`node:22-slim` + the runtime
libraries `@sparticuz/chromium` needs). `npm start` runs the TypeScript directly
via `tsx`.

- Build locally: `docker build -t gotarchive-bot .`
- Attach a Railway **volume at `/data`** for the image cache.
- Point the website's `BOT_BASE_URL` at the bot's internal URL.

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
