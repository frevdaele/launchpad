# Launchpad

A fast, dark start page with all your links in one place. Tabs, instant search, a little i button with the
details of your own services, live cards for your homelab, and an edit mode to rearrange everything by dragging.

It's a static page (no build step, no database, no framework). Everything extra comes from one small,
optional Python helper with no dependencies.

![Launchpad on desktop](screenshots/desktop.png)

![The Homelab tab with status, load and Tailscale](screenshots/homelab.png)

<img src="screenshots/mobile.png" alt="Launchpad on a phone" width="300">

## Why your own start page

- **The same links everywhere.** On a computer that isn't yours, without your bookmarks? Go to your start page (behind a login, of course) and every site you need is right there.
- **Switch browsers freely.** Your links aren't locked into Chrome, Brave or Safari.
- **Faster than bookmarks.** Press `/`, type two letters and hit `Enter`.
- **One overview of your homelab.** What's down, what's downloading, how busy the NAS is, which Tailscale key is about to expire.

## Features

- **Tabs** at the top (e.g. Home, Media, Homelab); `#media` in the address opens that tab.
- **Search** across all tabs: press `/` and type. `Enter` opens the first match, `Esc` clears.
- **Groups of links** in four columns; on a phone they become big tiles. A group can be **collapsible** (`"fold": true`).
- **Labels** like `public`, `id` or `vpn` after a link, by host name (`config.js`).
- **i button** next to your own services: address, tailnet address, the machine it runs on, your own note and its status.
- **Status dots** and a **Status card** from [Uptime Kuma](https://github.com/louislam/uptime-kuma) and [Healthchecks](https://healthchecks.io), per tab.
- **Cards**: [SABnzbd](https://sabnzbd.org) downloads, newest [Karakeep](https://karakeep.app) bookmarks, today's and tomorrow's appointments (any CalDAV calendar), CPU and memory from [Beszel](https://beszel.dev), [Tailscale](https://tailscale.com) devices and expiring keys, and a random photo from [Immich](https://immich.app).
- **Edit mode** (desktop): drag links and groups (also to another tab), rename, remove, add. Saving writes `links.json`, and can commit and push it to git, so every device sees the same page.
- Lines without a link (e.g. your VLANs and their subnets), a calm starry sky, English or Dutch.

## Try it

```bash
git clone https://github.com/frevdaele/launchpad.git
cd launchpad
python3 api/server.py --demo
```

Open http://127.0.0.1:8099: the whole page with made-up data, no setup. Saving in the demo only lasts until you stop it.

## Make it yours

1. Click **Use this template** → **Create a new repository** (or download the zip).
2. Edit `config.js`: the title, the language, your labels and your machines.
3. Edit `links.json`, or use the edit mode later. The structure:

   ```json
   { "tabs": [
     { "id": "home", "title": "Home", "columns": [
       [ { "id": "daily", "title": "Daily", "links": [
           { "name": "Photos", "url": "https://photos.example.com", "icon": "immich.svg",
             "ts": "100.64.0.10:2283", "info": "Immich, backs up every phone." }
       ] } ],
       [ { "id": "news", "title": "News", "links": [] } ]
     ] }
   ] }
   ```

   A tab has up to four `columns`, each a list of groups. A link has `name` and `url`, and optionally
   `icon` (a file in `icons/`), `info` (note in the i popup), `ts` (tailnet address) and `kuma` (the name of
   its Uptime Kuma monitor, when it doesn't match by host or name). A line without a link has `text` (and
   `tag`) instead of `url`.

4. Put it online. Without the helper it is a plain static site: GitHub Pages, Cloudflare Pages, any web
   server, or just open `index.html` from a local server. The edit mode then offers the new `links.json`
   as a download.

After changing `app.js` or `style.css`, bump the `?v=` numbers in `index.html`, or your browser keeps the old version.

## Cards and the helper

The cards, the status and saving from the edit mode need `api/server.py`: the browser can't talk to your
services itself, and API keys must not end up in the page. It only uses the Python standard library and
asks a service only when someone has the page open (the status is fetched once a minute for everyone).

1. Copy `api/.env.example` to `api/.env` and fill in what you use.
2. Start it: `cd api && docker compose up -d --build` (or `python3 api/server.py` with the same variables).
3. Let your web server send `/api/*` to it and serve the rest as files. With [Caddy](https://caddyserver.com):

   ```
   start.example.com {
       handle /api/* {
           reverse_proxy 127.0.0.1:8099
       }
       handle {
           root * /srv/launchpad
           file_server {
               hide .git .env
           }
       }
   }
   ```

4. Add cards to `links.json` as a group with a `widget` (and `"links": []`):

   | `widget` | Shows | Needs |
   |---|---|---|
   | `status` | Uptime Kuma monitors and Healthchecks checks that aren't green | `KUMA`, `HC` and `"status": {"kuma": "home", "hc": "backups"}` on the tab |
   | `sabnzbd` | queue with progress bars (refreshes every 15 s while visible) | `SAB_URL`, `SAB_KEY` |
   | `karakeep` | newest bookmarks | `KARAKEEP_URL`, `KARAKEEP_KEY` |
   | `agenda` | today and tomorrow; hidden when empty | `CALDAV_HOME`, `CALDAV_USER`, `CALDAV_PASS` |
   | `beszel` | CPU, memory, load, temperature; `"systems": ["nas"]` picks servers | `BESZEL_URL`, `BESZEL_USER`, `BESZEL_PASS` |
   | `tailscale` | devices online, keys that expire within 14 days, offline devices | `TS_API_KEY` |

   The photo frame is a link with `"knop": "fotos"` (and the Immich address as `url`); it needs `IMMICH_URL`
   and `IMMICH_API_KEY`, and `IMMICH_PERSON` to only show photos of one person.

5. **Keep it private.** The page shows your services and the helper can change `links.json`: put the whole
   site behind a login (e.g. [Pocket ID](https://pocket-id.org) with Caddy, Cloudflare Access, or only on
   your tailnet).

**Saving to git.** Set `REPO_DIR` to a clone of your launchpad repository (with a key that may push):
every save from the edit mode becomes a commit, with history and undo for free. Without it the helper
just writes `links.json` next to `index.html`. When someone saved in the meantime, the helper refuses
an outdated page: reload and rearrange again.

## Icons

App logos come from [dashboard-icons](https://github.com/homarr-labs/dashboard-icons) and [simple-icons](https://simpleicons.org). More in [icons/SOURCES.md](icons/SOURCES.md).

## About

Launchpad is the start page I use every day, cleaned up so anyone can take it. It's a showcase: take
whatever you like, but don't expect support or new releases.

License: [MIT](LICENSE).
