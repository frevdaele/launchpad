#!/usr/bin/env python3
"""
launchpad-api: the small helper behind Launchpad. Optional: without it the page works as a plain static
start page; with it you get status dots, cards and an edit mode that saves.

What it answers (everything is configured with environment variables, see .env.example):
  GET  /api/status     Uptime Kuma (status pages) and Healthchecks, from memory (fetched in the background)
  GET  /api/sabnzbd    SABnzbd queue: status, speed, the first 5 downloads          (kept 10 s)
  GET  /api/karakeep   newest bookmarks from Karakeep                               (kept 5 min)
  GET  /api/agenda     appointments of today and tomorrow from a CalDAV server      (kept 30 min)
  GET  /api/beszel     CPU, memory, load and temperature per system from Beszel     (kept 30 s)
  GET  /api/tailscale  devices online/offline and keys that expire within 14 days   (kept 15 min)
  GET  /api/fotos      one random photo from Immich (optionally of one person)
  GET  /api/foto/<id>  that photo (preview size); the browser keeps it for a day
  PUT  /api/links      a new links.json from the edit mode: checked, written next to index.html and,
                       when REPO_DIR is set, committed and pushed with git

Why a helper:
  The page runs in your browser and can't read those services itself (other addresses, API keys that must
  not end up in the browser). Sources are only asked when someone looks at the page, except the status,
  which one background thread fetches (Kuma every minute, Healthchecks every 5 minutes) for all open tabs.

Run:
  python3 api/server.py            behind a web server that sends /api/* to it (see the README)
  python3 api/server.py --demo     tries everything with made-up data on http://127.0.0.1:8099, no setup
  Only the Python standard library; git is only needed for REPO_DIR.
"""
import hashlib
import json
import mimetypes
import os
import random
import subprocess
import sys
import threading
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from zoneinfo import ZoneInfo

DEMO = "--demo" in sys.argv
env = os.environ.get
HERE = os.path.dirname(os.path.abspath(__file__))

HOST = env("HOST", "127.0.0.1")
PORT = int(env("PORT", "8099"))
SITE = env("SITE_DIR", os.path.dirname(HERE))   # folder with index.html and links.json
REPO = env("REPO_DIR", "")                      # optional: git clone to commit and push links.json in
SERVE_STATIC = DEMO or env("SERVE_STATIC", "") == "1"  # also serve the page itself (handy without a web server)
TZ = ZoneInfo(env("TZ", "UTC"))


def instances(var):
    """KUMA="home=http://10.0.0.2:3001,office=http://..." -> {"home": "http://10.0.0.2:3001", ...}"""
    out = {}
    for part in filter(None, (p.strip() for p in env(var, "").split(","))):
        name, _, url = part.partition("=")
        out[name.strip()] = url.strip().rstrip("/")
    return out


KUMA = instances("KUMA")                 # name -> base url; links.json: "status": {"kuma": "<name>"}
KUMA_SLUG = env("KUMA_SLUG", "launchpad")  # status page with all monitors (the same slug on every instance)
HC = instances("HC")                     # name -> base url (https://healthchecks.io or your own)
# The API key of each Healthchecks project: HC_<NAME>_KEY, e.g. HC_BACKUPS_KEY
HC_KEYS = {n: env(f"HC_{n.upper()}_KEY", "") for n in HC}

SAB, SAB_KEY = env("SAB_URL", ""), env("SAB_KEY", "")
KARAKEEP, KARAKEEP_KEY = env("KARAKEEP_URL", ""), env("KARAKEEP_KEY", "")
KARAKEEP_COUNT = int(env("KARAKEEP_COUNT", "6"))
BESZEL, BESZEL_USER, BESZEL_PASS = env("BESZEL_URL", ""), env("BESZEL_USER", ""), env("BESZEL_PASS", "")
TS_API_KEY, TS_TAILNET = env("TS_API_KEY", ""), env("TS_TAILNET", "-")
# CALDAV_HOME = the url of your calendar collection (the folder that holds your calendars),
# e.g. https://cal.example.com/dav/calendars/alex/
CALDAV_HOME, CALDAV_USER, CALDAV_PASS = env("CALDAV_HOME", ""), env("CALDAV_USER", ""), env("CALDAV_PASS", "")
# Immich: an API key with asset.read, asset.view (and person.read for IMMICH_PERSON)
IMMICH, IMMICH_KEY, IMMICH_PERSON = env("IMMICH_URL", ""), env("IMMICH_API_KEY", ""), env("IMMICH_PERSON", "")

status = {"kuma": {}, "hc": {}, "updated": None}
small_cache = {}               # name -> (time, data)
lock = threading.Lock()        # one save at a time
beszel_tok = {"t": 0, "token": ""}
person = {"t": 0, "ids": []}
demo_links = None              # demo: saved links.json only lives in memory


class NotConfigured(Exception):
    pass


def need(*values):
    if not all(values):
        raise NotConfigured("not configured")


def cached(name, ttl, fn):
    """Only fetch again when the last time was more than ttl seconds ago."""
    t, data = small_cache.get(name, (0, None))
    if time.time() - t > ttl:
        data = fn()
        small_cache[name] = (time.time(), data)
    return data


def request(url, headers=None, data=None, method=None, timeout=10):
    body = json.dumps(data).encode() if isinstance(data, (dict, list)) else data
    h = {"Content-Type": "application/json", **(headers or {})} if body is not None else (headers or {})
    return urllib.request.urlopen(urllib.request.Request(url, data=body, headers=h, method=method), timeout=timeout)


def get_json(url, headers=None, data=None, timeout=10):
    with request(url, headers, data, timeout=timeout) as r:
        return json.load(r)


# ---------- Status: Uptime Kuma and Healthchecks ----------
def kuma(base):
    """Monitors of the status page with their last heartbeat. Only name, host and status (small)."""
    page = get_json(f"{base}/api/status-page/{KUMA_SLUG}")
    beats = get_json(f"{base}/api/status-page/heartbeat/{KUMA_SLUG}")["heartbeatList"]
    out = []
    for group in page.get("publicGroupList", []):
        for m in group.get("monitorList", []):
            hb = beats.get(str(m["id"])) or []
            # The host is only there when "show url" is on for the monitor on the status page
            host = urllib.parse.urlparse(m["url"]).netloc if m.get("url") else ""
            out.append({"name": m["name"], "host": host, "status": hb[-1]["status"] if hb else -1})
    return out


def healthchecks(base, key):
    data = get_json(f"{base}/api/v3/checks/", {"X-Api-Key": key})
    return [{"name": c["name"], "status": c["status"], "last_ping": c.get("last_ping")} for c in data["checks"]]


def poller():
    """Background thread. A source that fails becomes None (shown as "no data") instead of showing old data."""
    tick = 0
    while True:
        for name, base in KUMA.items():
            try:
                status["kuma"][name] = kuma(base)
            except Exception as e:
                print(f"kuma {name}: {e}", flush=True)
                status["kuma"][name] = None
        if tick % 5 == 0:
            for name, base in HC.items():
                try:
                    status["hc"][name] = healthchecks(base, HC_KEYS[name])
                except Exception as e:
                    print(f"healthchecks {name}: {e}", flush=True)
                    status["hc"][name] = None
        status["updated"] = datetime.now(timezone.utc).isoformat()
        tick += 1
        time.sleep(60)


# ---------- Cards ----------
def sabnzbd():
    need(SAB, SAB_KEY)
    q = get_json(f"{SAB}/api?mode=queue&output=json&limit=5&apikey={SAB_KEY}", timeout=5)["queue"]
    return {
        "status": q.get("status"), "speed": q.get("speed"), "sizeleft": q.get("sizeleft"),
        "timeleft": q.get("timeleft"), "total": q.get("noofslots_total", 0),
        "slots": [{"name": s.get("filename"), "pct": s.get("percentage"), "left": s.get("timeleft"),
                   "size": s.get("size"), "status": s.get("status")} for s in q.get("slots", [])],
    }


def karakeep():
    """Only title, address and date of the newest bookmarks (no summaries or images)."""
    need(KARAKEEP, KARAKEEP_KEY)
    data = get_json(f"{KARAKEEP}/api/v1/bookmarks?limit={KARAKEEP_COUNT}&archived=false",
                    {"Authorization": f"Bearer {KARAKEEP_KEY}"})
    out = []
    for b in data.get("bookmarks", []):
        c = b.get("content") or {}
        url = c.get("url") or ""
        out.append({"title": b.get("title") or c.get("title") or url or "(untitled)", "url": url,
                    "id": b["id"], "created": b.get("createdAt")})
    return {"bookmarks": out}


def beszel_token(fresh=False):
    """Beszel is PocketBase: logging in gives a token. Renew it every 12 hours, or right away when refused."""
    if fresh or time.time() - beszel_tok["t"] > 43200:
        login = {"identity": BESZEL_USER, "password": BESZEL_PASS}
        try:  # an ordinary Beszel user (sees the systems shared with it) ...
            r = get_json(f"{BESZEL}/api/collections/users/auth-with-password", data=login)
        except Exception:  # ... or a PocketBase superuser (sees everything)
            r = get_json(f"{BESZEL}/api/collections/_superusers/auth-with-password", data=login)
        beszel_tok.update(token=r["token"], t=time.time())
    return beszel_tok["token"]


def beszel():
    """Only the summary per system (fields name, status, info); no chart data."""
    need(BESZEL, BESZEL_USER, BESZEL_PASS)
    url = f"{BESZEL}/api/collections/systems/records?fields=name,status,info&perPage=50&sort=name"
    try:
        items = get_json(url, {"Authorization": beszel_token()})["items"]
    except Exception:
        items = get_json(url, {"Authorization": beszel_token(True)})["items"]
    out = []
    for x in items:
        i = x.get("info") or {}
        out.append({"name": x["name"], "status": x.get("status"), "cpu": i.get("cpu"), "mem": i.get("mp"),
                    "disk": i.get("dp"), "load": (i.get("la") or [None])[0], "temp": i.get("dt")})
    return {"systems": out}


def tailscale():
    need(TS_API_KEY)
    data = get_json(f"https://api.tailscale.com/api/v2/tailnet/{TS_TAILNET}/devices",
                    {"Authorization": f"Bearer {TS_API_KEY}"}, timeout=15)["devices"]
    now = datetime.now(timezone.utc)
    offline, expiring = [], []
    for d in data:
        name = d.get("name", "").split(".")[0] or d.get("hostname")
        if not d.get("connectedToControl"):
            offline.append({"name": name, "lastSeen": d.get("lastSeen")})
        if not d.get("keyExpiryDisabled") and d.get("expires"):
            days = (datetime.fromisoformat(d["expires"].replace("Z", "+00:00")) - now).days
            if days <= 14:
                expiring.append({"name": name, "days": days})
    offline.sort(key=lambda x: x["lastSeen"] or "", reverse=True)
    return {"total": len(data), "online": len(data) - len(offline), "offline": offline, "expiring": expiring}


def dav(method, url, body, depth):
    """One WebDAV request (PROPFIND or REPORT) with basic auth; returns the XML."""
    import base64
    auth = base64.b64encode(f"{CALDAV_USER}:{CALDAV_PASS}".encode()).decode()
    with request(url, {"Authorization": "Basic " + auth, "Depth": depth, "Content-Type": "application/xml"},
                 body.encode(), method, timeout=15) as r:
        return r.read().decode()


def agenda():
    """Find the calendars, then per calendar the events of today and tomorrow (the server expands repeats)."""
    import re
    import xml.etree.ElementTree as ET
    need(CALDAV_HOME, CALDAV_USER, CALDAV_PASS)
    ns = {"d": "DAV:", "c": "urn:ietf:params:xml:ns:caldav"}

    def calendars():
        # Which collections hold events (skip task lists); changes rarely -> kept for a day.
        x = ET.fromstring(dav("PROPFIND", CALDAV_HOME, '<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">'
                              '<d:prop><d:resourcetype/><d:displayname/><c:supported-calendar-component-set/></d:prop></d:propfind>', "1"))
        return [(r.findtext("d:href", namespaces=ns), r.findtext(".//d:displayname", namespaces=ns))
                for r in x.findall("d:response", ns) if r.find(".//c:calendar", ns) is not None
                and (r.find(".//c:supported-calendar-component-set", ns) is None
                     or r.find(".//c:comp[@name='VEVENT']", ns) is not None)]
    cals = cached("calendars", 86400, calendars)
    start_day = datetime.now(TZ).replace(hour=0, minute=0, second=0, microsecond=0)
    end = start_day + timedelta(days=2)
    f = lambda d: d.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    q = ('<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:calendar-data>'
         f'<c:expand start="{f(start_day)}" end="{f(end)}"/></c:calendar-data></d:prop><c:filter><c:comp-filter name="VCALENDAR">'
         f'<c:comp-filter name="VEVENT"><c:time-range start="{f(start_day)}" end="{f(end)}"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>')
    out = []
    for href, name in cals:
        x = ET.fromstring(dav("REPORT", urllib.parse.urljoin(CALDAV_HOME, href), q, "1"))
        for cd in x.iter("{urn:ietf:params:xml:ns:caldav}calendar-data"):
            ics = re.sub(r"\r?\n[ \t]", "", cd.text or "")  # join folded lines
            for ev in re.findall(r"BEGIN:VEVENT(.*?)END:VEVENT", ics, re.S):
                summ = re.search(r"^SUMMARY[^:]*:(.*)$", ev, re.M)
                ds = re.search(r"^DTSTART([^:]*):(\S+)", ev, re.M)
                if not ds:
                    continue
                v, params = ds.group(2), ds.group(1)
                if len(v) == 8:  # all day
                    start, all_day = datetime.strptime(v, "%Y%m%d").replace(tzinfo=TZ), True
                else:
                    start = datetime.strptime(v.rstrip("Z"), "%Y%m%dT%H%M%S")
                    m = re.search(r"TZID=([^;:]+)", params)
                    start = start.replace(tzinfo=timezone.utc if v.endswith("Z") else ZoneInfo(m.group(1)) if m else TZ).astimezone(TZ)
                    all_day = False
                if not (start_day <= start < end) and not all_day:
                    continue
                out.append({"title": (summ.group(1).strip() if summ else "(untitled)").replace("\\,", ","),
                            "start": start.isoformat(), "allDay": all_day, "cal": name})
    out.sort(key=lambda e: (e["start"], not e["allDay"]))
    return {"events": out}


def immich(path, data=None, raw=False):
    with request(f"{IMMICH}/api/{path}", {"x-api-key": IMMICH_KEY, "Accept": "*/*"}, data, timeout=15) as r:
        return (r.read(), r.headers.get("Content-Type", "image/jpeg")) if raw else json.load(r)


def random_photo():
    """One random photo; Immich picks it (search/random), so there is no list of thousands of photos to keep."""
    need(IMMICH, IMMICH_KEY)
    query = {"type": "IMAGE", "size": 1}
    if IMMICH_PERSON:
        if time.time() - person["t"] > 86400 or not person["ids"]:
            # Exact name match, so "Alex" doesn't also take "Alex B."
            person["ids"] = [p["id"] for p in immich("search/person?name=" + urllib.parse.quote(IMMICH_PERSON))
                             if p.get("name", "").lower() == IMMICH_PERSON.lower()]
            person["t"] = time.time()
        if not person["ids"]:
            return {"fotos": []}
        query["personIds"] = person["ids"][:1]
    r = immich("search/random", query)
    return {"fotos": [{"id": a["id"], "datum": a.get("localDateTime") or a.get("fileCreatedAt")} for a in r]}


# ---------- Saving links.json ----------
def git(*args):
    return subprocess.run(["git", "-C", REPO, *args], check=True, capture_output=True, text=True).stdout


def check_links(d):
    """Rough check, so a mistake in the page can't write a broken links.json."""
    assert isinstance(d, dict) and isinstance(d.get("tabs"), list) and d["tabs"], "no tabs"
    n = 0
    for t in d["tabs"]:
        assert t.get("id") and t.get("title") and isinstance(t.get("columns"), list), "incomplete tab"
        for col in t["columns"]:
            for s in col:
                assert s.get("id") and "title" in s and isinstance(s.get("links"), list), "incomplete group"
                for l in s["links"]:
                    assert l.get("name") is not None and (l.get("url") or "text" in l), "incomplete link"
                    n += 1
    return n


class Conflict(Exception):
    pass


def save_links(body, base):
    global demo_links
    d = json.loads(body)
    n = check_links(d)
    text = json.dumps(d, ensure_ascii=False, indent=1) + "\n"
    if DEMO:
        demo_links = text
        return {"ok": True, "links": n, "commit": None}
    commit = None
    with lock:
        if REPO:
            # First the latest version, so a change made elsewhere (e.g. on a laptop) doesn't get lost.
            git("pull", "-q", "--ff-only")
            path = os.path.join(REPO, "links.json")
        else:
            path = os.path.join(SITE, "links.json")
        with open(path, "rb") as f:
            current = hashlib.sha1(f.read()).hexdigest()
        # base = sha1 of the links.json the page loaded; if it differs, someone saved in the meantime.
        # (An empty base: the page was opened over plain http, where browsers can't compute it.)
        if base and base != current:
            raise Conflict("links.json changed in the meantime: reload the page and rearrange again")
        tmp = path + ".tmp"
        with open(tmp, "w") as f:
            f.write(text)
        os.replace(tmp, path)
        if REPO and git("status", "--porcelain", "links.json").strip():
            git("add", "links.json")
            git("commit", "-q", "-m", "Launchpad rearranged in edit mode")
            if git("remote").strip():
                git("push", "-q")
            commit = git("rev-parse", "--short", "HEAD").strip()
    # Serving from another folder than the clone: show it right away there too
    if REPO and os.path.realpath(REPO) != os.path.realpath(SITE):
        tmp = os.path.join(SITE, ".links.json.tmp")
        with open(tmp, "w") as f:
            f.write(text)
        os.replace(tmp, os.path.join(SITE, "links.json"))
    return {"ok": True, "links": n, "commit": commit}


# ---------- Demo data (python3 api/server.py --demo) ----------
def demo(name):
    now = datetime.now(TZ)
    at = lambda days, h, m: now.replace(hour=h, minute=m, second=0, microsecond=0) + timedelta(days=days)
    r = random.Random(int(time.time() // 15))
    data = {
        "status": {"kuma": {"home": [
            {"name": "Jellyfin", "host": "jellyfin.example.com", "status": 1},
            {"name": "Photos", "host": "photos.example.com", "status": 1},
            {"name": "Unraid", "host": "nas.example.com", "status": 1},
            {"name": "Files", "host": "files.example.com", "status": 1},
            {"name": "Home Assistant", "host": "ha.example.com", "status": 1},
            {"name": "Login", "host": "id.example.com", "status": 1},
            {"name": "Gitea", "host": "git.example.com", "status": 0},
        ]}, "hc": {"backups": [
            {"name": "Backup: photos to the cloud", "status": "up"},
            {"name": "Backup: NAS to USB disk", "status": "up"},
            {"name": "Backup: laptop", "status": "late"},
        ]}, "updated": datetime.now(timezone.utc).isoformat()},
        "sabnzbd": {"status": "Downloading", "speed": f"{r.uniform(20, 60):.1f} M", "sizeleft": "6.4 GB",
                    "timeleft": "0:03:12", "total": 4, "slots": [
                        {"name": "Planet.Earth.III.S01E04.2160p", "pct": str(r.randint(40, 90)), "left": "0:01:10", "size": "4.1 GB"},
                        {"name": "The.Bear.S03E02.1080p", "pct": "12", "left": "0:02:02", "size": "2.3 GB"}]},
        "karakeep": {"bookmarks": [
            {"title": "How to self-host without losing your weekends", "url": "https://example.org/self-hosting"},
            {"title": "The best hiking trails in the Ardennes", "url": "https://example.net/ardennes"},
            {"title": "A field guide to sourdough", "url": "https://example.com/sourdough"},
            {"title": "Why tabs beat bookmarks bars", "url": "https://blog.example.org/tabs"}]},
        "agenda": {"events": [
            {"title": "Bin day", "start": at(0, 0, 0).isoformat(), "allDay": True, "cal": "Home"},
            {"title": "Dentist", "start": at(0, 14, 30).isoformat(), "allDay": False, "cal": "Home"},
            {"title": "Football training", "start": at(1, 19, 0).isoformat(), "allDay": False, "cal": "Kids"}]},
        "beszel": {"systems": [
            {"name": "nas", "status": "up", "cpu": r.uniform(5, 40), "mem": 61, "load": r.uniform(0.3, 2.5), "temp": 44},
            {"name": "pi", "status": "up", "cpu": r.uniform(2, 20), "mem": 38, "load": r.uniform(0.1, 0.8), "temp": 51}]},
        "tailscale": {"total": 9, "online": 7, "expiring": [{"name": "old-laptop", "days": 5}],
                      "offline": [{"name": "old-laptop", "lastSeen": (now - timedelta(days=3)).isoformat()},
                                  {"name": "travel-router", "lastSeen": (now - timedelta(days=40)).isoformat()}]},
        "fotos": {"fotos": [{"id": "demo", "datum": "2024-07-14T10:00:00"}]},
    }
    return data[name]


DEMO_PHOTO = b"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400"><defs>
<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6b26b"/><stop offset="1" stop-color="#e06666"/></linearGradient></defs>
<rect width="600" height="400" fill="url(#s)"/><circle cx="420" cy="170" r="55" fill="#ffe599"/>
<path d="M0 290 L120 190 L210 260 L330 150 L460 270 L600 200 L600 400 L0 400Z" fill="#5b3a5e"/>
<path d="M0 330 L150 270 L300 320 L450 280 L600 320 L600 400 L0 400Z" fill="#2d2440"/></svg>"""

SOURCES = {  # path -> (name for errors, seconds to keep, function)
    "/api/sabnzbd": ("SABnzbd", 10, sabnzbd),
    "/api/karakeep": ("Karakeep", 300, karakeep),
    "/api/agenda": ("Agenda", 1800, agenda),
    "/api/beszel": ("Beszel", 30, beszel),
    "/api/tailscale": ("Tailscale", 900, tailscale),
}


class H(BaseHTTPRequestHandler):
    def send(self, code, obj):
        b = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def send_bytes(self, b, ctype, cache="no-cache"):
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", cache)
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        path = self.path.split("?")[0]
        if not path.startswith("/api/"):
            return self.static(path)
        if path == "/api/status":
            return self.send(200, demo("status") if DEMO else status)
        if path in SOURCES:
            name, ttl, fn = SOURCES[path]
            try:
                return self.send(200, demo(path[5:]) if DEMO else cached(path, ttl, fn))
            except NotConfigured:
                return self.send(404, {"error": f"{name} is not configured"})
            except Exception as e:
                return self.send(502, {"error": f"{name} unreachable: {e}"})
        if path == "/api/fotos":
            try:
                return self.send(200, demo("fotos") if DEMO else random_photo())
            except NotConfigured:
                return self.send(404, {"error": "Immich is not configured"})
            except Exception as e:
                return self.send(502, {"error": f"Immich unreachable: {e}"})
        if path.startswith("/api/foto/"):
            aid = path[len("/api/foto/"):]
            if DEMO:
                return self.send_bytes(DEMO_PHOTO, "image/svg+xml")
            if not aid or any(c not in "0123456789abcdef-" for c in aid):
                return self.send(400, {"error": "bad id"})
            try:
                b, ct = immich(f"assets/{aid}/thumbnail?size=preview", raw=True)
            except Exception as e:
                return self.send(502, {"error": f"Immich: {e}"})
            return self.send_bytes(b, ct, "private, max-age=86400")  # a photo doesn't change
        self.send(404, {"error": "unknown"})

    def static(self, path):
        """Only with --demo or SERVE_STATIC=1: the page itself, so you can try it without a web server."""
        if not SERVE_STATIC:
            return self.send(404, {"error": "unknown"})
        if DEMO and path == "/links.json" and demo_links:
            return self.send_bytes(demo_links.encode(), "application/json")
        rel = urllib.parse.unquote(path).lstrip("/") or "index.html"
        full = os.path.realpath(os.path.join(SITE, rel))
        # Nothing outside the site folder, and not the helper's own files (.env with keys)
        if not full.startswith(os.path.realpath(SITE) + os.sep) or "/." in full or full.startswith(HERE + os.sep):
            return self.send(404, {"error": "not found"})
        if os.path.isdir(full):
            full = os.path.join(full, "index.html")
        try:
            with open(full, "rb") as f:
                b = f.read()
        except OSError:
            return self.send(404, {"error": "not found"})
        self.send_bytes(b, mimetypes.guess_type(full)[0] or "application/octet-stream")

    def do_PUT(self):
        if self.path.split("?")[0] != "/api/links":
            return self.send(404, {"error": "unknown"})
        # Own header required: another website can't send it, so it can't change your links behind your back.
        if self.headers.get("X-Launchpad") != "1":
            return self.send(403, {"error": "refused"})
        n = int(self.headers.get("Content-Length") or 0)
        if n > 2_000_000:
            return self.send(413, {"error": "too big"})
        try:
            self.send(200, save_links(self.rfile.read(n), self.headers.get("X-Links-Base", "")))
        except Conflict as e:
            self.send(409, {"error": str(e)})
        except (AssertionError, ValueError) as e:
            self.send(400, {"error": str(e)})
        except subprocess.CalledProcessError as e:
            self.send(500, {"error": "git: " + (e.stderr or "").strip()[-300:]})
        except Exception as e:
            self.send(500, {"error": str(e)})

    def log_message(self, fmt, *args):  # only log saves, not every status request
        if self.command != "GET":
            print(self.address_string(), fmt % args, flush=True)


if __name__ == "__main__":
    if DEMO:
        print(f"Demo with made-up data: http://{HOST}:{PORT}/", flush=True)
    elif KUMA or HC:
        threading.Thread(target=poller, daemon=True).start()
    # A page loads dozens of icons at once: a longer queue than the default 5, or the browser gets resets
    ThreadingHTTPServer.request_queue_size = 64
    ThreadingHTTPServer.daemon_threads = True
    ThreadingHTTPServer((HOST, PORT), H).serve_forever()
