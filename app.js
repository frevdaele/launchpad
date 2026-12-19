// Launchpad: a start page built from links.json.
// - Tabs at the top (#media etc. in the address opens that tab right away); on a phone the groups become tabs too.
// - Search: press / and type; Enter opens the first match, Esc clears.
// - i button next to your own services: address, tailnet address, machine, your own note, status.
// - Status dots and a Status card on tabs with "status" in links.json (Uptime Kuma and Healthchecks via api/status).
// - Cards ("widget" in links.json): sabnzbd, karakeep, agenda, beszel, tailscale, status; a photo frame
//   ("knop": "fotos"). They get their data from the small helper in api/server.py.
// - Edit mode: drag links and groups (also to another tab), rename, remove, add. "Save" sends links.json
//   to api/links; without the helper (e.g. on GitHub Pages) you download the new links.json instead.
(async () => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const mk = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  // ---------- Settings (config.js) and texts ----------
  const CFG = window.LAUNCHPAD || {};
  const LANG = CFG.language === 'nl' ? 'nl' : 'en';
  const LOCALE = CFG.locale || (LANG === 'nl' ? 'nl-BE' : 'en-GB');
  const TEXTS = {
    en: {
      search: 'Search a link…', searchLabel: 'Search a link', edit: 'Edit', editTitle: 'Rearrange (drag), rename, remove',
      editHelp: 'Drag links and groups (also onto another tab). ✎ change · ✕ remove · + add a link or group.',
      addGroup: '+ group', cancel: 'Cancel', save: 'Save', download: 'Download links.json', saving: 'Saving…', saved: 'Saved',
      saveFailed: 'Saving failed: ', noLinks: 'No links found.', loadFailed: 'Could not load links.json.',
      details: 'Details', change: 'Change', addLink: 'Add a link', remove: 'Remove',
      removeGroup: (t) => `Remove group "${t}" and all its links?`,
      name: 'Name', url: 'URL', text: 'Text', note: 'Note for the i button (empty = none)', icon: 'Icon (file in icons/, empty = generic)',
      newLink: 'Name of the new link', groupName: 'Name of the group', newGroup: 'Name of the new group',
      unreachable: (x) => `${x} unreachable`, nothing: 'Nothing', noPhotos: 'No photos found',
      paused: 'Paused', pausedEmpty: 'Paused, nothing in the queue', idle: 'Nothing downloading',
      left: 'left', inQueue: (n) => `${n} in the queue`, noBookmarks: 'No bookmarks',
      today: 'Today', tomorrow: 'Tomorrow', online: 'Online', offline: 'Offline',
      keyExpires: (n, d) => `${n}: key expires ${d <= 0 ? 'today' : `in ${d} d`}`, more: (n) => `+ ${n} more`,
      rowUrl: 'url', rowTailnet: 'tailnet', rowAddress: 'address', rowRuns: 'runs on', rowStatus: 'status',
      st: { 1: 'up', 0: 'down', 2: 'pending', 3: 'maintenance' }, unknown: 'unknown', noData: 'no data', updated: 'updated ',
      offlineHint: 'Saving needs the helper in api/. Download links.json and put it next to index.html instead?',
    },
    nl: {
      search: 'Zoek een link…', searchLabel: 'Zoek een link', edit: 'Bewerk', editTitle: 'Herschikken (slepen), hernoemen, weghalen',
      editHelp: 'Sleep links en groepen (ook naar een andere tab). ✎ wijzigen · ✕ weg · + link of groep erbij.',
      addGroup: '+ groep', cancel: 'Annuleer', save: 'Bewaar', download: 'Download links.json', saving: 'Bewaren…', saved: 'Bewaard',
      saveFailed: 'Bewaren mislukt: ', noLinks: 'Geen links gevonden.', loadFailed: 'links.json kon niet geladen worden.',
      details: 'Details', change: 'Wijzigen', addLink: 'Link toevoegen', remove: 'Weghalen',
      removeGroup: (t) => `Groep "${t}" met alle links weghalen?`,
      name: 'Naam', url: 'URL', text: 'Tekst', note: 'Uitleg bij het i-knopje (leeg = geen)', icon: 'Icoon (bestand in icons/, leeg = algemeen)',
      newLink: 'Naam van de nieuwe link', groupName: 'Naam van de groep', newGroup: 'Naam van de nieuwe groep',
      unreachable: (x) => `${x} onbereikbaar`, nothing: 'Niets', noPhotos: 'Geen foto\'s gevonden',
      paused: 'Gepauzeerd', pausedEmpty: 'Gepauzeerd, niets in de wachtrij', idle: 'Niets aan het downloaden',
      left: 'nog', inQueue: (n) => `${n} in de wachtrij`, noBookmarks: 'Geen bladwijzers',
      today: 'Vandaag', tomorrow: 'Morgen', online: 'Online', offline: 'Offline',
      keyExpires: (n, d) => `${n}: sleutel verloopt ${d <= 0 ? 'vandaag' : `over ${d} d`}`, more: (n) => `+ ${n} andere`,
      rowUrl: 'url', rowTailnet: 'tailnet', rowAddress: 'adres', rowRuns: 'draait op', rowStatus: 'status',
      st: { 1: 'up', 0: 'down', 2: 'bezig', 3: 'onderhoud' }, unknown: 'onbekend', noData: 'geen gegevens', updated: 'bijgewerkt ',
      offlineHint: 'Bewaren gaat via de helper in api/. In de plaats links.json downloaden en naast index.html zetten?',
    },
  }[LANG];

  document.documentElement.lang = LANG;
  if (CFG.title) {
    document.title = CFG.title;
    $('#brand-name').textContent = CFG.title;
  }
  // Texts in index.html: data-t = text, data-t-placeholder / data-t-title = that attribute
  $$('[data-t]').forEach((el) => { el.textContent = TEXTS[el.dataset.t]; });
  $$('[data-t-placeholder]').forEach((el) => { el.placeholder = TEXTS[el.dataset.tPlaceholder]; });
  $$('[data-t-title]').forEach((el) => { el.title = TEXTS[el.dataset.tTitle]; });

  // Host patterns from config.js ("*.example.com", "100.*", "nas.local:8080") as regular expressions.
  const pattern = (list) => {
    const parts = (list || []).map((h) => h.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*'));
    return parts.length ? new RegExp('^(' + parts.join('|') + ')$', 'i') : /^\b$/;
  };
  const LABELS = (CFG.labels || []).map((l) => ({ ...l, re: pattern(l.hosts) }));
  const OWN = pattern(CFG.own);
  const MACHINES = CFG.machines || {};

  const urlOf = (s) => { try { return new URL(s); } catch (e) { return null; } };
  const time = (d) => d.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
  const getJSON = async (url) => {
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status);
    return r.json();
  };

  // ---------- Data ----------
  let data;
  // sha1 of the loaded links.json: sent along when saving, so the helper refuses a page that is out of date.
  let linksBase = '';
  try {
    const raw = await (await fetch('links.json', { cache: 'no-cache' })).text();
    data = JSON.parse(raw);
    try {
      const h = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(raw));
      linksBase = [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch (e) {} // crypto.subtle only exists on https and localhost
  } catch (e) {
    $('#grids').textContent = TEXTS.loadFailed;
    return;
  }
  const TABS = data.tabs.map((t) => t.id);

  // ---------- Building ----------
  // Every element carries its data in el._d, so edit mode can read the new order back from the page.

  // Photo frame (links.json: "knop": "fotos"): a random photo from Immich on every visit. api/fotos gives the
  // id and date, api/foto/<id> the picture itself. Hover = big in the middle of the screen; click = open in Immich.
  const fotosRow = (li, d) => {
    li.className = 'fotorij';
    const rij = mk('div', 'fotos');
    getJSON('api/fotos')
      .then((r) => {
        if (!r.fotos.length) rij.append(mk('small', 'stand', TEXTS.noPhotos));
        r.fotos.slice(0, 1).forEach((f) => {
          const a = mk('a');
          a.href = d.url ? d.url.replace(/\/$/, '') + '/photos/' + f.id : '#';
          const img = mk('img');
          img.src = 'api/foto/' + f.id;
          img.alt = '';
          if (f.datum) a.title = new Date(f.datum).toLocaleDateString(LOCALE);
          a.append(img);
          // pointer-events: none on the enlargement, or the thumbnail loses the hover and it flickers
          const groot = mk('img', 'foto-groot');
          groot.src = img.src;
          groot.alt = '';
          a.addEventListener('mouseenter', () => { if (!editing) document.body.append(groot); });
          a.addEventListener('mouseleave', () => groot.remove());
          rij.append(a);
        });
      })
      .catch(() => rij.append(mk('small', 'stand', TEXTS.unreachable('Immich'))));
    li.append(rij, editTools('link'));
    return li;
  };

  const linkEl = (d) => {
    const li = mk('li');
    li._d = d;
    if (d.knop === 'fotos') return fotosRow(li, d);
    if (d.text != null) {
      // A line without a link, e.g. a VLAN with its subnet
      li.className = 'info';
      li.append(mk('span', 'name', d.name));
      const s = mk('small');
      if (d.tag) s.append(mk('span', 'pub vlan', d.tag));
      s.append(d.text);
      li.append(s);
    } else {
      const a = mk('a');
      a.href = d.url;
      if (d.info) a.title = d.info;
      const icon = mk('img');
      icon.alt = '';
      icon.src = 'icons/' + (d.icon || 'generic.svg');
      icon.onerror = () => { icon.onerror = null; icon.src = 'icons/generic.svg'; };
      const tags = mk('small', 'tags');
      const u = urlOf(d.url);
      if (u) {
        LABELS.forEach((l) => {
          if (l.re.test(u.hostname) || l.re.test(u.host)) tags.append(Object.assign(mk('span', 'pub ' + (l.color || ''), l.text), { title: l.title || '' }));
        });
      }
      a.append(icon, mk('span', 'name', d.name), tags);
      li.append(a);
      if (d.info || d.ts || (u && (OWN.test(u.hostname) || OWN.test(u.host)))) {
        const i = mk('button', 'ibtn', 'i');
        i.type = 'button';
        i.title = TEXTS.details;
        li.append(i);
      }
    }
    li.append(editTools('link'));
    return li;
  };

  const sectionEl = (s) => {
    const sec = mk('section');
    sec._d = s;
    sec.dataset.section = s.id;
    if (s.widget === 'sabnzbd') return sabCard(sec, s);
    if (s.widget === 'karakeep') return simpleCard(sec, s, 'icons/karakeep.svg', 'api/karakeep', 300000, karakeepBody, 'Karakeep');
    if (s.widget === 'agenda') return simpleCard(sec, s, null, 'api/agenda', 1800000, agendaBody);
    if (s.widget === 'beszel') return simpleCard(sec, s, 'icons/beszel.svg', 'api/beszel', 60000, beszelBody, 'Beszel');
    if (s.widget === 'tailscale') return simpleCard(sec, s, 'icons/tailscale.svg', 'api/tailscale', 300000, tailscaleBody, 'Tailscale');
    if (s.widget === 'status') {
      // Status card: Uptime Kuma and Healthchecks of this tab; showStatus() fills it.
      sec.classList.add('widget', 'stat');
      const h2 = mk('h2');
      h2.append(mk('span', 'title', s.title), mk('span', 'count'), editTools('widget'));
      const body = mk('div', 'w-body st-body');
      body.append(mk('p', 'w-sub', '…'));
      sec.append(h2, body);
      return sec;
    }
    if (s.fold) sec.classList.add('fold');
    const h2 = mk('h2');
    if (s.fold) {
      const b = mk('button', 'fold-btn', s.title);
      b.type = 'button';
      b.setAttribute('aria-expanded', 'false');
      h2.append(b);
    } else {
      h2.append(mk('span', 'title', s.title));
    }
    h2.append(mk('span', 'count'), editTools('section'));
    const ul = mk('ul');
    s.links.forEach((l) => ul.append(linkEl(l)));
    sec.append(h2, ul);
    return sec;
  };

  // Card header: icon and title (a link when the card has a url); a click anywhere on the card opens that url.
  function cardHead(sec, s, icon) {
    sec.classList.add('widget', 'w-' + s.widget);
    const h2 = mk('h2');
    const a = mk(s.url ? 'a' : 'span', 'title');
    if (s.url) a.href = s.url;
    if (icon) a.append(Object.assign(mk('img'), { src: icon, alt: '' }));
    a.append(s.title);
    h2.append(a, mk('span', 'count'), editTools('widget'));
    if (s.url) sec.addEventListener('click', (e) => {
      if (editing || e.target.closest('a, button')) return;
      window.open(s.url, '_blank');
    });
    const body = mk('div', 'w-body');
    body.append(mk('p', 'w-sub', '…'));
    sec.append(h2, body);
    return body;
  }

  // SABnzbd card: the active downloads. Refreshes every 15 s, but only while its tab is visible
  // (the helper keeps the queue for another 10 s).
  function sabCard(sec, s) {
    const body = cardHead(sec, s, 'icons/sabnzbd.svg');
    const load = async () => {
      if (document.hidden || view !== viewOf(sec)) return;
      let d;
      try { d = await getJSON('api/sabnzbd'); } catch (e) {
        body.replaceChildren(mk('p', 'w-sub', TEXTS.unreachable('SABnzbd')));
        return;
      }
      if (!d.slots.length) {
        body.replaceChildren(mk('p', 'w-sub', d.status === 'Paused' ? TEXTS.pausedEmpty : TEXTS.idle));
        return;
      }
      const kop = mk('p', 'w-sub');
      kop.textContent = (d.status === 'Paused' ? TEXTS.paused : `${d.speed}B/s`) + ` · ${TEXTS.left} ${d.sizeleft} · ${d.timeleft}`
        + (d.total > d.slots.length ? ` · ${TEXTS.inQueue(d.total)}` : '');
      const list = mk('div', 'w-dl');
      d.slots.forEach((x) => {
        const row = mk('div', 'dl');
        const top = mk('div', 'dl-top');
        top.append(mk('span', 'n', x.name), mk('span', 'p', `${x.pct}%`));
        const bar = mk('div', 'dl-bar');
        const fill = mk('span');
        fill.style.width = Math.min(100, Number(x.pct) || 0) + '%';
        bar.append(fill);
        row.title = `${x.size} · ${TEXTS.left} ${x.left}`;
        row.append(top, bar);
        list.append(row);
      });
      body.replaceChildren(kop, list);
    };
    setTimeout(load);
    setInterval(load, 15000);
    document.addEventListener('visibilitychange', load);
    views.addEventListener('click', () => setTimeout(load));
    return sec;
  }

  // Simple card: content from one api address. Loads once, then only refreshes while its tab is visible.
  function simpleCard(sec, s, icon, api, every, render, source) {
    const body = cardHead(sec, s, icon);
    let first = true;
    const load = async () => {
      if (!first && (document.hidden || view !== viewOf(sec))) return;
      first = false;
      try {
        const kids = render(await getJSON(api), s);
        // Empty list (e.g. no appointments): hide the card, except in edit mode
        sec.classList.toggle('leeg', !kids.length);
        body.replaceChildren(...(kids.length ? kids : [mk('p', 'w-sub', TEXTS.nothing)]));
      } catch (e) {
        body.replaceChildren(mk('p', 'w-sub', TEXTS.unreachable(source || s.title)));
      }
    };
    setTimeout(load);
    setInterval(load, every);
    return sec;
  }

  // Karakeep: the newest bookmarks. A click on a bookmark opens the page itself, a click on the card Karakeep.
  function karakeepBody(d, s) {
    if (!d.bookmarks.length) return [mk('p', 'w-sub', TEXTS.noBookmarks)];
    const list = mk('div', 'w-kk');
    d.bookmarks.forEach((b) => {
      const l = mk('a', 'kk');
      l.href = b.url || s.url;
      const u = urlOf(b.url);
      l.append(mk('span', 'n', b.title), mk('span', 'h', u ? u.hostname.replace(/^www\./, '') : ''));
      l.title = b.title;
      list.append(l);
    });
    return [list];
  }

  // Agenda: today and tomorrow, time + title; all-day events without a time
  function agendaBody(d) {
    const vandaag = new Date().toDateString();
    const out = [];
    let dag = '';
    d.events.forEach((e) => {
      const t = new Date(e.start);
      const k = t.toDateString() === vandaag ? TEXTS.today : TEXTS.tomorrow;
      if (k !== dag) { out.push(mk('p', 'w-sub st-sub', k)); dag = k; }
      const r = mk('div', 'st-r');
      if (!e.allDay) r.append(mk('span', 'st-n ag-t', time(t)));
      r.append(mk('span', 'n', e.title));
      r.title = e.title + (e.cal ? ' · ' + e.cal : '');
      out.push(r);
    });
    return out;
  }

  // Tailscale: online x/y, keys that expire within 14 days, the most recently seen offline devices
  function tailscaleBody(d) {
    const out = [];
    const kop = mk('div', 'st-kop');
    kop.append(mk('span', 'dot ' + (d.expiring.length ? 'warn' : 'up')), mk('span', null, TEXTS.online), mk('span', 'st-n', `${d.online}/${d.total}`));
    out.push(kop);
    d.expiring.forEach((x) => {
      const r = mk('div', 'st-r');
      r.append(mk('span', 'dot warn'), mk('span', 'n', TEXTS.keyExpires(x.name, x.days)));
      out.push(r);
    });
    if (d.offline.length) {
      out.push(mk('p', 'w-sub st-sub', TEXTS.offline));
      d.offline.slice(0, 6).forEach((x) => {
        const r = mk('div', 'st-r');
        const sinds = x.lastSeen ? new Date(x.lastSeen).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' }) : '';
        r.append(mk('span', 'n', x.name), mk('span', 'st-n', sinds));
        out.push(r);
      });
      if (d.offline.length > 6) out.push(mk('p', 'w-sub st-tijd', TEXTS.more(d.offline.length - 6)));
    }
    return out;
  }

  // Load (Beszel): per server CPU and memory as a bar, plus load (1 min) and temperature.
  // "systems" in links.json picks the servers for this card; without it, all of them.
  function beszelBody(d, s) {
    const pct = (v) => (v == null ? '–' : Math.round(v) + '%');
    const bar = (label, v, rood) => {
      const b = mk('div', 'bz-bar');
      const f = mk('i');
      f.style.width = Math.min(100, v || 0) + '%';
      if (v >= rood) f.className = 'hoog';
      b.append(f);
      const w = mk('div', 'bz-m');
      w.title = `${label} ${pct(v)}`;
      w.append(mk('span', 'bz-l', label), b, mk('span', 'bz-v', pct(v)));
      return w;
    };
    return d.systems.filter((x) => !s.systems || s.systems.includes(x.name)).map((x) => {
      const r = mk('div', 'bz-sys');
      const kop = mk('div', 'st-kop');
      const extra = [x.load != null ? 'load ' + x.load.toFixed(2) : '', x.temp ? Math.round(x.temp) + ' °C' : ''].filter(Boolean).join(' · ');
      kop.append(mk('span', 'dot ' + (x.status === 'up' ? 'up' : 'down')), mk('span', null, x.name), mk('span', 'st-n', extra));
      r.append(kop, bar('CPU', x.cpu, 85), bar('RAM', x.mem, 90));
      return r;
    });
  }

  // Buttons that are only visible in edit mode
  function editTools(kind) {
    const w = mk('span', 'etools');
    w.append(Object.assign(mk('button', 'e-edit', '✎'), { type: 'button', title: TEXTS.change }));
    if (kind === 'section') w.append(Object.assign(mk('button', 'e-add', '+'), { type: 'button', title: TEXTS.addLink }));
    w.append(Object.assign(mk('button', 'e-del', '✕'), { type: 'button', title: TEXTS.remove }));
    return w;
  }

  const views = $('#views');
  const grids = $('#grids');
  let editing = false;
  data.tabs.forEach((t) => {
    const b = mk('button');
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.dataset.view = t.id;
    b.append(t.title, mk('small'));
    views.append(b);

    const g = mk('div', 'grid');
    g._d = t;
    g.dataset.view = t.id;
    t.columns.forEach((c) => {
      const col = mk('div', 'col');
      c.forEach((s) => col.append(sectionEl(s)));
      g.append(col);
    });
    // Always four columns, even when one is empty: otherwise you can't drag anything into it in edit mode.
    while (g.children.length < 4) g.append(mk('div', 'col'));
    grids.append(g);
  });
  // Only one tab: no tab bar
  if (TABS.length < 2) views.hidden = true;

  // ---------- Tabs, counters, groups on a phone ----------
  let view = location.hash.slice(1);
  if (!TABS.includes(view)) { try { view = localStorage.getItem('view'); } catch (e) {} }
  if (!TABS.includes(view)) view = TABS[0];
  const tabs = $('#tabs');
  const tabKey = () => 'tab-' + view;
  const sections = () => $$('section[data-section]');
  const viewOf = (el) => el.closest('[data-view]').dataset.view;

  const setActive = (id) => {
    try { localStorage.setItem(tabKey(), id); } catch (e) {}
    sections().forEach((s) => s.classList.toggle('active', s.dataset.section === id));
    $$('button', tabs).forEach((b) => b.setAttribute('aria-selected', b.dataset.section === id));
  };

  // Rebuild the counters and the group buttons for phones (also after editing)
  const refresh = () => {
    tabs.replaceChildren();
    sections().forEach((s) => {
      const n = $$('li', s).length;
      $('.count', s).textContent = n;
      const b = mk('button');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.dataset.section = s.dataset.section;
      b.dataset.view = viewOf(s);
      b.hidden = b.dataset.view !== view;
      b.append(mk('span', null, s._d.title), mk('small', null, n));
      b.addEventListener('click', () => setActive(s.dataset.section));
      tabs.append(b);
    });
    $$('button', views).forEach((b) => {
      $('small', b).textContent = $$(`.grid[data-view="${b.dataset.view}"] li`).length;
    });
  };

  const setView = (v) => {
    view = v;
    document.body.dataset.view = v;
    try { localStorage.setItem('view', v); } catch (e) {}
    history.replaceState(null, '', v === TABS[0] ? location.pathname + location.search : '#' + v);
    $$('button', views).forEach((b) => b.setAttribute('aria-selected', b.dataset.view === v));
    $$('.grid').forEach((el) => el.classList.toggle('on', el.dataset.view === v));
    $$('button', tabs).forEach((b) => { b.hidden = b.dataset.view !== v; });
    let t;
    try { t = localStorage.getItem(tabKey()); } catch (e) {}
    const eigen = sections().filter((s) => viewOf(s) === v);
    if (!eigen.some((s) => s.dataset.section === t)) t = eigen[0] && eigen[0].dataset.section;
    setActive(t);
    showStatus();
    // iOS: after switching from a long to a short tab the scroll position sometimes stayed below the page.
    window.scrollTo(0, 0);
  };
  views.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) setView(b.dataset.view);
  });
  window.addEventListener('hashchange', () => {
    const v = location.hash.slice(1) || TABS[0];
    if (TABS.includes(v) && v !== view) setView(v);
  });

  // ---------- Collapsible groups ("fold": true), closed by default ----------
  document.addEventListener('click', (e) => {
    const fb = e.target.closest('.fold-btn');
    if (fb && !editing) {
      const s = fb.closest('.fold');
      fb.setAttribute('aria-expanded', s.classList.toggle('open'));
      fb.blur();
      return;
    }
    // Close again after a click on a link inside, or anywhere else
    $$('.fold.open').forEach((s) => {
      if (!s.contains(e.target) || e.target.closest('a')) {
        s.classList.remove('open');
        $('.fold-btn', s).setAttribute('aria-expanded', 'false');
      }
    });
  });

  // ---------- i popup ----------
  const pop = $('#pop');
  const closePop = () => { pop.hidden = true; pop._li = null; };
  const openPop = (li, btn, hover) => {
    if (pop._li === li) return hover ? null : closePop();
    const d = li._d;
    const u = urlOf(d.url);
    const ip = (d.ts || (u ? u.host : '')).split(':')[0];
    const rows = [];
    rows.push([TEXTS.rowUrl, d.url, true]);
    if (d.ts) rows.push([TEXTS.rowTailnet, d.ts, 'http://' + d.ts]);
    if (d.host) rows.push([TEXTS.rowAddress, d.host]);
    if (MACHINES[ip]) rows.push([TEXTS.rowRuns, MACHINES[ip]]);
    const st = statusOf(d);
    if (st) rows.push([TEXTS.rowStatus, st.label]);
    // Your own note (field "info") at the bottom, without a label
    if (d.info) rows.push(['', d.info]);
    pop.replaceChildren(mk('strong', null, d.name));
    rows.forEach(([k, v, link]) => {
      const r = mk('div', k ? 'row' : 'row note');
      if (k) r.append(mk('span', 'k', k));
      if (link) {
        const a = mk('a', null, v);
        a.href = link === true ? v : link;
        r.append(a);
      } else r.append(mk('span', null, v));
      pop.append(r);
    });
    pop.hidden = false;
    pop._li = li;
    const r = btn.getBoundingClientRect();
    const w = Math.min(320, window.innerWidth - 32);
    pop.style.width = w + 'px';
    pop.style.left = Math.max(16, Math.min(r.right - w, window.innerWidth - w - 16)) + 'px';
    pop.style.top = (r.bottom + window.scrollY + 6) + 'px';
  };
  document.addEventListener('click', (e) => {
    const i = e.target.closest('.ibtn');
    if (i) { e.preventDefault(); openPop(i.closest('li'), i); return; }
    if (!pop.contains(e.target)) closePop();
  });
  window.addEventListener('resize', closePop);
  // With a mouse: the popup opens on hover over the i button and stays open while the mouse is on the button
  // or in the popup (so you can click the links in it); it closes shortly after leaving.
  let popTimer = null;
  document.addEventListener('mouseover', (e) => {
    const i = e.target.closest('.ibtn');
    if (i && !editing) { clearTimeout(popTimer); openPop(i.closest('li'), i, true); return; }
    if (pop.contains(e.target)) clearTimeout(popTimer);
  });
  document.addEventListener('mouseout', (e) => {
    if (pop.hidden) return;
    const from = e.target.closest('.ibtn') || (pop.contains(e.target) ? pop : null);
    if (!from) return;
    const to = e.relatedTarget;
    if (to && (pop.contains(to) || (to.closest && to.closest('.ibtn') && to.closest('li') === pop._li))) return;
    clearTimeout(popTimer);
    popTimer = setTimeout(closePop, 150);
  });

  // ---------- Status (only tabs with "status" in links.json) ----------
  // "status": {"kuma": "<name>", "hc": "<name>"}: names of the Uptime Kuma and Healthchecks instances in the helper.
  let status = null;
  let api = true; // false once it is clear there is no helper (static hosting): stop asking
  const norm = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  // A link belongs to a Kuma monitor when the host name matches (if the status page shows urls), or the name
  // (or the field "kuma" in links.json). "Check: Jellyfin · tailnet" counts as "Jellyfin": the part after a
  // colon and before " (" or " ·" is compared.
  const subj = (n) => norm(n.replace(/^[^:]*:\s*/, '').split(/\s\(|\s·/)[0]);
  function statusOf(d) {
    if (!status || !d.url) return null;
    const g = document.querySelector(`.grid[data-view="${view}"]`);
    const cfg = g && g._d.status;
    if (!cfg) return null;
    const mons = (status.kuma && status.kuma[cfg.kuma]) || [];
    const u = urlOf(d.url);
    const hosts = [u && u.host, d.ts].filter(Boolean);
    const want = norm(d.kuma || d.name);
    const m = mons.find((m) => {
      if (d.kuma) return norm(m.name) === want || subj(m.name) === want;
      if (m.host && hosts.includes(m.host)) return true;
      const o = subj(m.name);
      return o === want || (o.length >= 5 && want.startsWith(o));
    });
    if (!m) return null;
    const lab = TEXTS.st[m.status] || TEXTS.unknown;
    return { cls: m.status === 1 ? 'up' : m.status === 0 ? 'down' : 'warn', label: `${lab} · Kuma "${m.name}"` };
  }

  function showStatus() {
    $$('.tags .dot').forEach((d) => d.remove());
    const g = document.querySelector(`.grid[data-view="${view}"]`);
    const cfg = g && g._d.status;
    if (!cfg || !status) return;
    $$('li', g).forEach((li) => {
      const st = statusOf(li._d);
      const a = $('a', li);
      const tags = a && $('.tags', a);
      if (st && tags) tags.append(Object.assign(mk('span', 'dot ' + st.cls), { title: st.label }));
    });
    // Status card: per source a header (x/y) and below it only what isn't green; all green = just the header.
    const kort = (n) => n.replace(/^[^:]*:\s*/, '');
    $$('section.stat', g).forEach((sec) => {
      const body = $('.st-body', sec);
      const blok = (titel, items, okFn, warnFn) => {
        const w = mk('div', 'st-blok');
        const ok = items ? items.filter(okFn).length : 0;
        const kop = mk('div', 'st-kop');
        const alles = items && ok === items.length;
        kop.append(mk('span', 'dot ' + (!items ? 'warn' : alles ? 'up' : 'down')), mk('span', null, titel), mk('span', 'st-n', items ? `${ok}/${items.length}` : TEXTS.noData));
        w.append(kop);
        (items || []).filter((it) => !okFn(it)).forEach((it) => {
          const r = mk('div', 'st-r');
          r.append(mk('span', 'dot ' + (warnFn(it) ? 'warn' : 'down')), mk('span', 'n', kort(it.name)));
          r.title = it.name;
          w.append(r);
        });
        return w;
      };
      const kids = [];
      if (cfg.kuma) kids.push(blok('Uptime Kuma', status.kuma && status.kuma[cfg.kuma], (m) => m.status === 1, (m) => m.status === 2 || m.status === 3));
      if (cfg.hc) kids.push(blok('Healthchecks', status.hc && status.hc[cfg.hc], (c) => ['up', 'grace', 'new'].includes(c.status), (c) => c.status === 'paused'));
      if (status.updated) kids.push(mk('p', 'w-sub st-tijd', TEXTS.updated + time(new Date(status.updated))));
      body.replaceChildren(...kids);
    });
  }
  // The helper keeps a cache; the page only asks for it while it is visible, once a minute.
  async function loadStatus() {
    if (document.hidden || !api) return;
    try {
      const r = await fetch('api/status', { cache: 'no-store' });
      if (r.ok && (r.headers.get('Content-Type') || '').includes('json')) { status = await r.json(); showStatus(); }
      else api = false;
    } catch (e) { api = false; }
    if (!api) $$('section.stat .st-body').forEach((b) => b.replaceChildren(mk('p', 'w-sub', TEXTS.noData)));
  }
  setInterval(loadStatus, 60000);
  document.addEventListener('visibilitychange', loadStatus);

  // ---------- Search ----------
  const q = $('#q');
  const empty = $('#empty');
  const search = () => {
    const term = q.value.trim().toLowerCase();
    document.body.classList.toggle('searching', !!term);
    let total = 0;
    sections().forEach((s) => {
      let n = 0;
      $$('li', s).forEach((li) => {
        const d = li._d;
        const tekst = [d.name, d.text, d.info, d.host, d.url, d.ts].join(' ');
        const hit = !term || tekst.toLowerCase().includes(term);
        li.hidden = !hit;
        if (hit) n++;
      });
      // Cards disappear while searching; empty groups too, except in edit mode (to fill or remove them)
      s.hidden = s._d.widget ? !!term : n === 0 && (!!term || !editing);
      $('.count', s).textContent = n;
      total += n;
    });
    empty.hidden = total > 0;
  };
  q.addEventListener('input', search);
  // Phone: the search box hides behind a magnifying glass. Tap = show and type; empty and leaving = hide again.
  $('#zoek').addEventListener('click', () => {
    const open = document.body.classList.toggle('zoek-open');
    if (open) q.focus();
    else { q.value = ''; search(); q.blur(); }
  });
  q.addEventListener('blur', () => { if (!q.value) document.body.classList.remove('zoek-open'); });
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      q.value = '';
      search();
      q.blur();
    } else if (e.key === 'Enter') {
      const first = $$('.grid li').find((li) => !li.hidden && !li.closest('section').hidden && $('a', li));
      if (first) window.open($('a', first).href, '_blank');
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== q && !editing) {
      e.preventDefault();
      q.focus();
    }
  });

  // ---------- Edit mode ----------
  // Dragging with the mouse (HTML5 drag and drop): links between groups, groups between columns.
  // Hovering over a tab at the top switches to that tab, so you can drag something to another tab.
  let drag = null;
  const editBtn = $('#edit');
  const editbar = $('#editbar');

  const setEditing = (on) => {
    editing = on;
    document.body.classList.toggle('editing', on);
    editbar.hidden = !on;
    editBtn.hidden = on;
    $$('li, section').forEach((el) => { el.draggable = on; });
    closePop();
    if (on) { q.value = ''; search(); }
  };
  editBtn.addEventListener('click', () => setEditing(true));
  $('#cancel').addEventListener('click', () => location.reload());

  const ask = (label, val) => {
    const r = prompt(label, val || '');
    return r == null ? null : r.trim();
  };
  const editLink = (li) => {
    const d = li._d;
    if (d.text != null) {
      const n = ask(TEXTS.name, d.name); if (n == null) return;
      const t = ask(TEXTS.text, d.text); if (t == null) return;
      Object.assign(d, { name: n, text: t });
    } else {
      const n = ask(TEXTS.name, d.name); if (n == null) return;
      const u = ask(TEXTS.url, d.url); if (u == null) return;
      const i = ask(TEXTS.note, d.info); if (i == null) return;
      const ic = ask(TEXTS.icon, d.icon); if (ic == null) return;
      Object.assign(d, { name: n, url: u });
      i ? (d.info = i) : delete d.info;
      ic ? (d.icon = ic) : delete d.icon;
    }
    const nieuw = linkEl(d);
    nieuw.draggable = true;
    li.replaceWith(nieuw);
    refresh();
  };
  const newLink = () => {
    const n = ask(TEXTS.newLink); if (!n) return null;
    const u = ask(TEXTS.url, 'https://'); if (!u) return null;
    const ic = ask(TEXTS.icon); if (ic == null) return null;
    const d = { name: n, url: u };
    if (ic) d.icon = ic;
    const li = linkEl(d);
    li.draggable = true;
    return li;
  };
  const uid = (title) => title.toLowerCase().replace(/[^\w-]+/g, '-') + '-' + Math.random().toString(36).slice(2, 6);

  document.addEventListener('click', (e) => {
    if (!editing) return;
    const t = e.target;
    // Links don't open while editing
    if (t.closest('a') && !t.closest('.etools')) { e.preventDefault(); return; }
    const btn = t.closest('.etools button');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    const sec = btn.closest('section');
    const li = btn.closest('li');
    if (btn.classList.contains('e-del')) {
      if (li) li.remove();
      else if (sec && (!$$('li', sec).length || confirm(TEXTS.removeGroup(sec._d.title)))) sec.remove();
    } else if (btn.classList.contains('e-edit')) {
      if (li) editLink(li);
      else if (sec) {
        const n = ask(TEXTS.groupName, sec._d.title);
        if (n) {
          sec._d.title = n;
          const el = $('.title, .fold-btn', sec);
          // A card title may contain its icon: only replace the text
          [...el.childNodes].filter((c) => c.nodeType === 3).forEach((c) => c.remove());
          el.append(n);
        }
      }
    } else if (btn.classList.contains('e-add') && sec) {
      const nieuw = newLink();
      if (nieuw) $('ul', sec).append(nieuw);
    }
    refresh();
  }, true);

  $('#addsec').addEventListener('click', () => {
    const n = ask(TEXTS.newGroup); if (!n) return;
    const s = sectionEl({ id: uid(n), title: n, links: [] });
    s.draggable = true;
    const g = $(`.grid[data-view="${view}"]`);
    $('.col', g).prepend(s);
    refresh();
  });

  // Where a dragged element lands: before the first element whose middle is below the mouse.
  const before = (container, sel, y) => $$(sel, container).filter((el) => el !== drag)
    .find((el) => { const r = el.getBoundingClientRect(); return y < r.top + r.height / 2; });

  document.addEventListener('dragstart', (e) => {
    if (!editing) return;
    drag = e.target.closest('li, section');
    if (!drag) return;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', '');
    setTimeout(() => drag && drag.classList.add('dragging'));
  });
  document.addEventListener('dragend', () => {
    if (drag) drag.classList.remove('dragging');
    drag = null;
    refresh();
  });
  let hoverTab = null;
  document.addEventListener('dragover', (e) => {
    if (!drag) return;
    const t = e.target;
    // Over a tab: after hovering a moment, switch to that tab
    const tabBtn = t.closest('#views button');
    if (tabBtn) {
      e.preventDefault();
      if (hoverTab !== tabBtn) {
        hoverTab = tabBtn;
        setTimeout(() => { if (hoverTab === tabBtn && view !== tabBtn.dataset.view) setView(tabBtn.dataset.view); }, 350);
      }
      return;
    }
    hoverTab = null;
    if (drag.matches('li')) {
      const ul = t.closest('section') && $('ul', t.closest('section'));
      if (!ul) return;
      e.preventDefault();
      ul.insertBefore(drag, before(ul, ':scope > li', e.clientY) || null);
    } else {
      const col = t.closest('.col');
      if (!col) return;
      e.preventDefault();
      col.insertBefore(drag, before(col, ':scope > section', e.clientY) || null);
    }
  });
  document.addEventListener('drop', (e) => { if (drag) e.preventDefault(); });

  // The order from the page back into links.json
  const collect = () => ({
    tabs: $$('.grid').map((g) => {
      const t = { ...g._d };
      t.columns = $$(':scope > .col', g).map((col) => $$(':scope > section', col).map((s) => ({
        ...s._d,
        links: $$(':scope > ul > li', s).map((li) => li._d),
      })));
      // Empty columns at the end don't need to be stored (the page always shows four)
      while (t.columns.length && !t.columns[t.columns.length - 1].length) t.columns.pop();
      return t;
    }),
  });

  // Without the helper: offer the new links.json as a download
  const download = (text) => {
    const a = mk('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = 'links.json';
    a.target = '_self';
    document.body.append(a);
    a.click();
    a.remove();
  };

  $('#save').addEventListener('click', async () => {
    const b = $('#save');
    const text = JSON.stringify(collect(), null, 1) + '\n';
    b.disabled = true;
    b.textContent = TEXTS.saving;
    try {
      const r = await fetch('api/links', {
        method: 'PUT',
        // X-Launchpad: another website can't send this header, so it can't change your links behind your back
        headers: { 'Content-Type': 'application/json', 'X-Links-Base': linksBase, 'X-Launchpad': '1' },
        body: text,
      });
      const j = (r.headers.get('Content-Type') || '').includes('json') ? await r.json().catch(() => ({})) : null;
      if (!j) {
        // No helper (static hosting): download instead
        if (confirm(TEXTS.offlineHint)) download(text);
        b.textContent = TEXTS.save;
        b.disabled = false;
        return;
      }
      if (!r.ok) throw new Error(j.error || r.status);
      b.textContent = TEXTS.saved;
      // After saving, the new version is the base for the next save
      location.reload();
    } catch (err) {
      alert(TEXTS.saveFailed + err.message);
      b.textContent = TEXTS.save;
      b.disabled = false;
    }
  });

  refresh();
  setView(view);
  loadStatus();

  // Starry sky: softly twinkling stars and now and then a shooting star
  const sky = document.createElement('canvas');
  sky.id = 'sky';
  sky.setAttribute('aria-hidden', 'true');
  document.body.prepend(sky);
  const ctx = sky.getContext('2d');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W, H, stars = [], meteor = null, nextMeteor = performance.now() + 4000;

  const resize = () => {
    const dpr = window.devicePixelRatio || 1;
    W = window.innerWidth;
    H = window.innerHeight;
    sky.width = W * dpr;
    sky.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    stars = Array.from({ length: Math.round((W * H) / 7000) }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      r: 0.5 + Math.random() * 0.9,
      a: 0.3 + Math.random() * 0.45,
      speed: 0.0004 + Math.random() * 0.0008,
      phase: Math.random() * Math.PI * 2
    }));
  };

  const draw = (t) => {
    ctx.clearRect(0, 0, W, H);
    for (const s of stars) {
      const a = still ? s.a : s.a * (0.6 + 0.4 * Math.sin(t * s.speed + s.phase));
      ctx.fillStyle = `rgba(237,237,233,${a})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (still) return;

    if (!meteor && t > nextMeteor) {
      const angle = (20 + Math.random() * 20) * Math.PI / 180;
      meteor = {
        x: Math.random() * W * 0.7,
        y: Math.random() * H * 0.4,
        dx: Math.cos(angle),
        dy: Math.sin(angle),
        len: 110 + Math.random() * 80,
        start: t,
        life: 900 + Math.random() * 500
      };
    }
    if (meteor) {
      const p = (t - meteor.start) / meteor.life;
      if (p >= 1) {
        meteor = null;
        nextMeteor = t + 5000 + Math.random() * 6000;
      } else {
        const dist = p * 420;
        const hx = meteor.x + meteor.dx * dist;
        const hy = meteor.y + meteor.dy * dist;
        const tx = hx - meteor.dx * meteor.len;
        const ty = hy - meteor.dy * meteor.len;
        const fade = Math.sin(p * Math.PI) * 0.8;
        const g = ctx.createLinearGradient(hx, hy, tx, ty);
        g.addColorStop(0, `rgba(255,236,210,${fade})`);
        g.addColorStop(1, 'rgba(255,236,210,0)');
        ctx.strokeStyle = g;
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }
    }
    requestAnimationFrame(draw);
  };

  resize();
  window.addEventListener('resize', () => {
    resize();
    if (still) draw(0);
  });
  requestAnimationFrame(draw);
})();
