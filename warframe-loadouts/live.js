/* Live timers and "Now in game" panel. World state is fetched live in the
   browser from the community world-state API and refreshed every few minutes;
   countdowns tick on the client every second from the activity timestamps.
   The committed data/live.json is only a fallback for when the live fetch
   cannot be reached, and the page says so when that snapshot is stale. */
(function (root) {
  "use strict";

  const esc = (t) => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  let live = null;
  let loadError = "";
  let timer = null;
  let fissureFilter = { path: "", tier: "" };

  const API_URL = "https://api.warframestat.us/pc/";
  const REFRESH_MS = 3 * 60 * 1000;
  const NOTICE_STALE_MS = 60 * 60 * 1000;
  const BOSS_FULL = {
    "Lech Kril": "Lieutenant Lech Kril",
    "Vay Hek": "Councilor Vay Hek",
    "Sargas Ruk": "General Sargas Ruk"
  };
  const DESCENDIA_TYPES = {
    DT_BREAK_TARGETS: "Destroy Hologlobes",
    DT_LOOT_CREATURES: "Gruzzling Plunder",
    DT_ALCHEMY: "Alchemy",
    DT_INTERCEPTION: "Mobile Interception",
    DT_INFESTED_SALVAGE: "Infested Salvage",
    DT_SABOTAGE_HIVE: "Hive",
    DT_PROTOFRAME: "Protoframe room",
    DT_CAPTURE: "Capture",
    DT_MIMICS: "Plunder Roulette",
    DT_COLLECTION: "Void Flood",
    DT_BOSS: "Assassination",
    DT_EXTERMINATE: "Exterminate",
    DT_NETRACELLS: "Targeted Elimination",
    DT_SABOTAGE_DEFENSE: "Defense",
    DT_DEFENSE: "Defense",
    DT_EXCAVATION: "Excavation",
    DT_PRESURE_GAUGE: "Volatile",
    DT_UNIQUE: "Special challenge",
    DT_SHRINE_DEFENSE: "Shrine Defense",
    DT_LOOT: "Loot"
  };
  const MOOD_ORDER = ["Sorrow", "Fear", "Joy", "Anger", "Envy"];

  let fileLive = null;
  let liveSource = "file";
  let lastLiveOk = 0;
  let mountedIds = null;
  let mountedWeekly = null;
  let livePageShown = false;
  let refreshTimer = null;

  const CETUS_DAY = 100 * 60 * 1000;
  const CETUS_NIGHT = 50 * 60 * 1000;
  const CETUS_CYCLE = CETUS_DAY + CETUS_NIGHT;
  const CETUS_EPOCH = 1391992660 * 1000;
  const EARTH_HALF = 4 * 60 * 60 * 1000;
  const VALLIS_START = Date.parse("2026-02-04T19:46:48Z");
  const VALLIS_LOOP = 1600000;
  const VALLIS_WARM = 400000;
  const VALLIS_COLD = VALLIS_LOOP - VALLIS_WARM;
  const DUVIRI_MOODS = ["Sorrow", "Fear", "Joy", "Anger", "Envy"];

  function ago(iso) {
    if (!iso) return "";
    const ms = Date.now() - Date.parse(iso);
    if (!Number.isFinite(ms) || ms < 0) return "just now";
    const min = Math.round(ms / 60000);
    if (min < 1) return "just now";
    if (min === 1) return "1 min ago";
    if (min < 120) return min + " min ago";
    const hr = Math.round(min / 60);
    return hr + " hr ago";
  }

  function countdownMs(ms) {
    if (!Number.isFinite(ms)) return "";
    if (ms <= 0) return "0s";
    const total = Math.floor(ms / 1000);
    const d = Math.floor(total / 86400);
    const h = Math.floor((total % 86400) / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (d) return d + "d " + h + "h " + m + "m " + s + "s";
    if (h) return h + "h " + m + "m " + s + "s";
    if (m) return m + "m " + s + "s";
    return s + "s";
  }

  function countdown(iso) {
    if (!iso) return "";
    const t = Date.parse(iso);
    if (Number.isFinite(t) && t <= Date.now()) return "Expired";
    return countdownMs(t - Date.now());
  }

  /* Soonest still-active mission expiry across fissure/storm groups, so a
     summary card counts down to the next real activity instead of pinning
     the first listed mission and sitting at 0s once that mission ends. */
  function soonestActiveExpiry(groups) {
    const now = Date.now();
    let best = null;
    (groups || []).forEach((g) => (g.missions || []).forEach((m) => {
      const t = Date.parse(m.expiry || "");
      if (Number.isFinite(t) && t > now && (best === null || t < best)) best = t;
    }));
    return best ? new Date(best).toISOString() : null;
  }

  function asOfStamp(iso) {
    const t = Date.parse(iso || "");
    if (!Number.isFinite(t)) return "";
    // The reader's own local date (candidate #60): no UTC stamp.
    return new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }

  /* The featured Resurgence list has no live-feed equivalent (see
     mapWorldState), so wherever it renders it carries the date of the
     snapshot it was recorded in instead of posing as live data. */
  function resurgenceNote() {
    const pr = live && live.primeResurgence;
    if (!pr) return "";
    const stamp = asOfStamp(pr.featuredAsOf || live.fetchedAt || "");
    return `<p class="muted small">Featured list recorded ${esc(stamp || "in the saved snapshot")} — it is maintained in the saved snapshot, not pulled from the live feed.</p>`;
  }

  function stale(data) {
    if (!data || !data.fetchedAt) return true;
    return Date.now() - Date.parse(data.fetchedAt) > 6 * 60 * 60 * 1000;
  }

  function rollFromAnchor(anchorExpiry, state, next, durationFor, now) {
    let expiry = Date.parse(anchorExpiry);
    const cur = state;
    const nxt = next;
    if (!Number.isFinite(expiry) || !cur) return null;
    if (expiry > now) return { state: cur, next: nxt, expiry };
    const dA = durationFor.ms(cur);
    const dB = durationFor.ms(nxt);
    const period = dA + dB;
    if (!(period > 0)) return null;
    let elapsed = now - expiry;
    const pairs = Math.floor(elapsed / period);
    expiry += pairs * period;
    elapsed -= pairs * period;
    if (elapsed < dB) return { state: nxt, next: cur, expiry: expiry + dB };
    return { state: cur, next: nxt, expiry: expiry + dB + dA };
  }

  function cetusCycle(now) {
    const liveC = live && live.cycles && live.cycles.cetus;
    if (liveC && liveC.expiry) {
      const rolled = rollFromAnchor(liveC.expiry, liveC.state, liveC.next, {
        ms: (state) => (state === "Day" ? CETUS_DAY : CETUS_NIGHT),
        other: (state) => (state === "Day" ? "Night" : "Day")
      }, now);
      if (rolled) {
        return {
          id: "cetus",
          place: "Cetus / Plains of Eidolon",
          aliases: "cetus eidolon night day plains",
          note: "Day 100m / Night 50m",
          href: "#activities/eidolon-hunts",
          ...rolled
        };
      }
    }
    const elapsed = ((now - CETUS_EPOCH) % CETUS_CYCLE + CETUS_CYCLE) % CETUS_CYCLE;
    const nightEnd = now + (CETUS_CYCLE - elapsed);
    const untilNightEnd = nightEnd - now;
    const isDay = untilNightEnd > CETUS_NIGHT;
    const expiry = isDay ? nightEnd - CETUS_NIGHT : nightEnd;
    return {
      id: "cetus",
      place: "Cetus / Plains of Eidolon",
      aliases: "cetus eidolon night day plains",
      note: "Day 100m / Night 50m",
      state: isDay ? "Day" : "Night",
      next: isDay ? "Night" : "Day",
      expiry,
      href: "#activities/eidolon-hunts"
    };
  }

  function earthCycle(now) {
    const d = new Date(now);
    const utcMs = ((d.getUTCHours() * 60 + d.getUTCMinutes()) * 60 + d.getUTCSeconds()) * 1000 + d.getUTCMilliseconds();
    const slot = Math.floor(utcMs / EARTH_HALF);
    const isDay = slot % 2 === 0;
    const expiry = now + (EARTH_HALF - (utcMs % EARTH_HALF));
    return {
      id: "earth",
      place: "Earth",
      aliases: "earth day night",
      note: "Day 4h / Night 4h. Turns to Day at 00:00 UTC. Grineer Forest nodes currently follow the Cetus cycle.",
      state: isDay ? "Day" : "Night",
      next: isDay ? "Night" : "Day",
      expiry,
      href: "#activities"
    };
  }

  function vallisCycle(now) {
    const liveV = live && live.cycles && live.cycles.vallis;
    if (liveV && liveV.expiry) {
      const rolled = rollFromAnchor(liveV.expiry, liveV.state, liveV.next, {
        ms: (state) => (state === "Warm" ? VALLIS_WARM : VALLIS_COLD),
        other: (state) => (state === "Warm" ? "Cold" : "Warm")
      }, now);
      if (rolled) {
        return {
          id: "vallis",
          place: "Orb Vallis",
          aliases: "vallis orb warm cold",
          note: "Warm 6m 40s / Cold 20m",
          href: "#activities/profit-taker",
          ...rolled
        };
      }
    }
    const since = ((now - VALLIS_START) % VALLIS_LOOP + VALLIS_LOOP) % VALLIS_LOOP;
    const toNextFull = VALLIS_LOOP - since;
    const isWarm = toNextFull > VALLIS_COLD;
    const remain = isWarm ? toNextFull - VALLIS_COLD : toNextFull;
    return {
      id: "vallis",
      place: "Orb Vallis",
      aliases: "vallis orb warm cold",
      note: "Warm 6m 40s / Cold 20m",
      state: isWarm ? "Warm" : "Cold",
      next: isWarm ? "Cold" : "Warm",
      expiry: now + remain,
      href: "#activities/profit-taker"
    };
  }

  function cambionCycle(now) {
    const cetus = cetusCycle(now);
    const isFass = cetus.state === "Day";
    return {
      id: "cambion",
      place: "Cambion Drift / Deimos",
      aliases: "deimos cambion fass vome",
      note: "Fass 100m / Vome 50m, synced with Cetus",
      state: isFass ? "Fass" : "Vome",
      next: isFass ? "Vome" : "Fass",
      expiry: cetus.expiry,
      href: "#activities"
    };
  }

  function duviriCycle(now) {
    const liveD = live && live.cycles && live.cycles.duviri;
    if (liveD && liveD.expiry) {
      const rolled = rollFromAnchor(liveD.expiry, liveD.state, liveD.next, {
        ms: () => 2 * 60 * 60 * 1000,
        other: (state) => {
          const i = DUVIRI_MOODS.indexOf(state);
          return DUVIRI_MOODS[(i + 1) % DUVIRI_MOODS.length];
        }
      }, now);
      if (rolled) {
        return {
          id: "duviri",
          place: "Duviri Spiral",
          aliases: "duviri joy anger envy sorrow fear spiral",
          note: "Joy, Anger, Envy, Sorrow, Fear · 2h each",
          href: "#activities/duviri-circuit",
          ...rolled
        };
      }
    }
    const nowSec = Math.floor(now / 1000);
    const cycleDelta = (nowSec - 52) % 36000;
    const idx = Math.floor(cycleDelta / 7200);
    const remain = 7200 - (cycleDelta % 7200);
    return {
      id: "duviri",
      place: "Duviri Spiral",
      aliases: "duviri joy anger envy sorrow fear spiral",
      note: "Joy, Anger, Envy, Sorrow, Fear · 2h each",
      state: DUVIRI_MOODS[idx] || DUVIRI_MOODS[0],
      next: DUVIRI_MOODS[(idx + 1) % DUVIRI_MOODS.length],
      expiry: (nowSec + remain) * 1000,
      href: "#activities/duviri-circuit"
    };
  }

  function nextDailyReset(now) {
    const d = new Date(now);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0);
  }

  function nextWeeklyReset(now) {
    const d = new Date(now);
    const day = d.getUTCDay();
    const add = day === 1 ? 7 : ((8 - day) % 7);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + add, 0, 0, 0, 0);
  }

  function localStamp(ms) {
    try {
      return new Date(ms).toLocaleString();
    } catch (e) {
      return new Date(ms).toISOString();
    }
  }

  function cyclesNow(now) {
    return [cetusCycle(now), earthCycle(now), vallisCycle(now), cambionCycle(now), duviriCycle(now)];
  }

  function cap(s) {
    s = String(s || "");
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  }

  function weekWindow(now) {
    const d = new Date(now);
    const sinceMon = (d.getUTCDay() + 6) % 7;
    const start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - sinceMon, 0, 0, 0, 0);
    return { activation: new Date(start).toISOString(), expiry: new Date(start + 7 * 24 * 60 * 60 * 1000).toISOString() };
  }

  function groupApiFissures(rows, storm) {
    const groups = {};
    (rows || []).filter((f) => !!f.isStorm === storm).forEach((f) => {
      const steel = storm ? false : !!f.isHard;
      const key = f.tier + "|" + (steel ? "sp" : "n");
      if (!groups[key]) groups[key] = { tier: f.tier, tierNum: f.tierNum || 99, steelPath: steel, missions: [] };
      groups[key].missions.push({ node: f.node || "", nodeId: "", mission: f.missionType || "", expiry: f.expiry || "", activation: f.activation || "" });
    });
    return Object.values(groups)
      .sort((a, b) => a.tierNum - b.tierNum || Number(a.steelPath) - Number(b.steelPath))
      .map((g) => {
        g.missions.sort((a, b) => Date.parse(a.expiry) - Date.parse(b.expiry));
        return { tier: g.tier, steelPath: g.steelPath, missions: g.missions };
      });
  }

  /* ---------- activity build attachment ----------
     app.js hands the activity list over through setActivities; every live
     card below then names the site's filled build for the content that is
     live right now, so a rotation change swaps the build on its own. */
  let buildIndex = null;

  function filledBuild(b) {
    return !!(b && !b.held && b.warframe && String(b.warframe.name || "").trim());
  }

  function setActivities(activities) {
    const idx = {};
    (activities || []).forEach((a) => {
      if (filledBuild(a.build)) idx[a.id] = { name: a.name, frame: a.build.warframe.name, href: "#activities/" + a.id };
      (a.subActivities || []).forEach((s) => {
        if (filledBuild(s.build)) idx[a.id + "/" + s.id] = { name: s.name, frame: s.build.warframe.name, href: "#activities/" + a.id + "/" + s.id };
      });
    });
    buildIndex = idx;
    rerenderLive();
  }

  function buildEntry(key) {
    return (key && buildIndex && buildIndex[key]) || null;
  }

  /* Plain labeled line, safe inside the whole-card links render() builds. */
  function buildLine(key, label) {
    const e = buildEntry(key);
    if (!e) return "";
    return `<p class="live-build">${esc(label || "Build for this")}: <strong>${esc(e.frame)}</strong> · ${esc(e.name)} build</p>`;
  }

  /* Real link, for article contexts that are not already one big link. */
  function buildLink(key, label) {
    const e = buildEntry(key);
    if (!e) return "";
    return `<p class="live-build"><a href="${esc(e.href)}">${esc(label || "Build for this")}: ${esc(e.frame)} · ${esc(e.name)} build</a></p>`;
  }

  function buildHref(key, fallback) {
    const e = buildEntry(key);
    return e ? e.href : fallback;
  }

  function keyFromHref(href) {
    return String(href || "").replace(/^#activities\//, "");
  }

  function archonKey(archonName) {
    const n = String(archonName || "").toLowerCase();
    if (n.includes("amar")) return "archon-hunt/archon-amar";
    if (n.includes("nira")) return "archon-hunt/archon-nira";
    if (n.includes("boreal")) return "archon-hunt/archon-boreal";
    return "archon-hunt";
  }

  /* Mission type (or free text naming one) -> the activity build that fits.
     First match wins, so specific types are listed before their parents. */
  const TYPE_MATCH = [
    [/void cascade/i, "void-cascade"],
    [/void flood/i, "void-flood"],
    [/void armageddon/i, "void-armageddon"],
    [/mirror defense/i, "mirror-defense"],
    [/conjunction survival/i, "lua"],
    [/mobile defense/i, "star-chart-modes/mobile-defense"],
    [/infested salvage/i, "star-chart-modes/infested-salvage"],
    [/sanctuary onslaught/i, "elite-sanctuary-onslaught"],
    [/survival/i, "survival"],
    [/disruption/i, "disruption"],
    [/alchemy/i, "alchemy"],
    [/ascension/i, "ascension"],
    [/netracell/i, "netracells"],
    [/archon/i, "archon-hunt"],
    [/sortie/i, "sortie"],
    [/arbitration/i, "arbitrations"],
    [/defense/i, "star-chart-modes/defense"],
    [/interception/i, "star-chart-modes/interception"],
    [/excavation/i, "star-chart-modes/excavation"],
    [/exterminat/i, "star-chart-modes/exterminate"],
    [/capture/i, "star-chart-modes/capture"],
    [/spy/i, "star-chart-modes/spy"],
    [/rescue/i, "star-chart-modes/rescue"],
    [/sabotage/i, "star-chart-modes/sabotage"],
    [/assassination/i, "star-chart-modes/assassination"],
    [/defection/i, "star-chart-modes/defection"],
    [/hijack/i, "star-chart-modes/hijack"],
    [/railjack|skirmish|orphix/i, "railjack"]
  ];

  function matchType(text) {
    const t = String(text || "");
    for (const pair of TYPE_MATCH) if (pair[0].test(t)) return pair[1];
    return "";
  }

  /* Nightwave acts: a build applies when the act names a mission type, a
     Sortie, or missions in general. Pure kill or item acts get none. */
  function matchNightwaveAct(act) {
    const text = ((act && act.title) || "") + " " + ((act && act.desc) || "");
    const byType = matchType(text);
    if (byType) return byType;
    if (/complete.*missions/i.test(text)) return "star-chart-modes";
    return "";
  }

  /* One labeled line per distinct build a set of missions maps to. */
  function missionBuildLines(missions, getType) {
    const seen = new Set();
    const lines = [];
    (missions || []).forEach((m) => {
      const type = getType(m);
      const key = matchType(type);
      if (!key || seen.has(key)) return;
      seen.add(key);
      const e = buildEntry(key);
      if (e) lines.push(`<p class="live-build">${esc(type)} build: <strong>${esc(e.frame)}</strong> · ${esc(e.name)}</p>`);
    });
    return lines.join("");
  }

  /* Map one community-API world-state payload into the exact shape the
     renderers below already consume. Anything the API cannot supply keeps
     the fallback file's value (Prime Resurgence picks are the one rendered
     field with no clean API equivalent, so they stay on the file). */
  function mapWorldState(api, base) {
    if (!api || typeof api !== "object") return null;
    const out = Object.assign({}, base || {});
    const now = Date.now();
    out.source = API_URL;
    out.fetchedAt = api.timestamp || new Date(now).toISOString();
    out.worldTime = api.timestamp || out.fetchedAt;
    if (api.buildLabel) {
      out.buildLabel = api.buildLabel;
      out.version = String(api.buildLabel).split("/")[0];
    }
    if (api.sortie && Array.isArray(api.sortie.variants)) {
      out.sortie = {
        boss: BOSS_FULL[api.sortie.boss] || api.sortie.boss || "",
        bossId: "",
        activation: api.sortie.activation || "",
        expiry: api.sortie.expiry || "",
        href: (base && base.sortie && base.sortie.href) || "#activities/sortie",
        missions: api.sortie.variants.map((v) => ({ mission: v.missionType || "", modifier: v.modifier || "", node: v.node || "" }))
      };
    }
    if (api.archonHunt && Array.isArray(api.archonHunt.missions)) {
      out.archonHunt = {
        archon: api.archonHunt.boss || "",
        bossId: "",
        activation: api.archonHunt.activation || "",
        expiry: api.archonHunt.expiry || "",
        href: (base && base.archonHunt && base.archonHunt.href) || "#activities/archon-hunt",
        missions: api.archonHunt.missions.map((m) => ({ mission: m.type || "", node: m.node || "" }))
      };
    }
    if (api.voidTrader) {
      const vt = api.voidTrader;
      const here = Date.parse(vt.activation) <= now && now < Date.parse(vt.expiry);
      out.baro = {
        name: vt.character || "Baro Ki'Teer",
        here,
        status: here ? "Here now" : "Arriving",
        relay: vt.location || "",
        node: "",
        activation: vt.activation || "",
        expiry: vt.expiry || "",
        href: (base && base.baro && base.baro.href) || "#weekly",
        inventory: (vt.inventory || []).map((it) => ({ name: it.item || "", ducats: it.ducats, credits: it.credits }))
      };
    }
    if (api.vaultTrader) {
      const prev = (base && base.primeResurgence) || {};
      out.primeResurgence = {
        activation: api.vaultTrader.activation || prev.activation || "",
        expiry: api.vaultTrader.expiry || prev.expiry || "",
        href: prev.href || "#weekly",
        featured: prev.featured || [],
        featuredAsOf: prev.featuredAsOf || ""
      };
    }
    const cycles = Object.assign({}, out.cycles || {});
    if (api.duviriCycle) {
      const dc = api.duviriCycle;
      const choices = {};
      (dc.choices || []).forEach((c) => { choices[c.category] = c.choices || []; });
      if (choices.normal || choices.hard) {
        const win = weekWindow(now);
        out.circuit = {
          activation: win.activation,
          expiry: win.expiry,
          href: (base && base.circuit && base.circuit.href) || "#activities/duviri-circuit",
          normal: choices.normal || [],
          steelPath: choices.hard || []
        };
      }
      const mood = cap(dc.state);
      const mi = MOOD_ORDER.indexOf(mood);
      cycles.duviri = {
        place: "Duviri",
        state: mood,
        next: mi >= 0 ? MOOD_ORDER[(mi + 1) % MOOD_ORDER.length] : "",
        expiry: dc.expiry || "",
        href: "#activities/duviri-circuit"
      };
    }
    if (api.cetusCycle) {
      const cc = api.cetusCycle;
      const isDay = cc.isDay != null ? !!cc.isDay : String(cc.state).toLowerCase() === "day";
      const expMs = Date.parse(cc.expiry);
      cycles.cetus = {
        place: "Plains of Eidolon / Cetus",
        state: isDay ? "Day" : "Night",
        next: isDay ? "Night" : "Day",
        expiry: cc.expiry || "",
        bountyExpiry: Number.isFinite(expMs) ? new Date(expMs + (isDay ? CETUS_NIGHT : 0)).toISOString() : "",
        href: "#activities"
      };
    }
    if (api.vallisCycle) {
      const vc = api.vallisCycle;
      const isWarm = vc.isWarm != null ? !!vc.isWarm : String(vc.state).toLowerCase() === "warm";
      cycles.vallis = {
        place: "Orb Vallis",
        state: isWarm ? "Warm" : "Cold",
        next: isWarm ? "Cold" : "Warm",
        expiry: vc.expiry || "",
        href: "#activities"
      };
    }
    if (api.cambionCycle) {
      const kc = api.cambionCycle;
      const isFass = String(kc.state || kc.active || "").toLowerCase() === "fass";
      cycles.cambion = {
        place: "Cambion Drift",
        state: isFass ? "Fass" : "Vome",
        next: isFass ? "Vome" : "Fass",
        expiry: kc.expiry || "",
        href: "#activities"
      };
    }
    out.cycles = cycles;
    if (Array.isArray(api.fissures) && api.fissures.length) {
      out.fissures = groupApiFissures(api.fissures, false);
      out.voidStorms = groupApiFissures(api.fissures, true);
    }
    if (Array.isArray(api.archimedeas) && api.archimedeas.length) {
      out.archimedea = api.archimedeas.map((a) => {
        const type = String(a.typeKey || a.type || "").replace(/\s+/g, "");
        return {
          name: type === "CT_HEX" ? "Temporal Archimedea" : "Deep Archimedea",
          type,
          activation: a.activation || "",
          expiry: a.expiry || "",
          href: type === "CT_HEX" ? "#activities/temporal-archimedea" : "#activities/deep-archimedea",
          missions: (a.missions || []).map((m) => ({
            faction: m.faction || "",
            mission: m.missionType || "",
            deviations: m.deviation && m.deviation.name ? [m.deviation.name] : [],
            risks: (m.risks || []).map((r) => r.name || "").filter(Boolean)
          })),
          personal: (a.personalModifiers || []).map((p) => p.name || "").filter(Boolean)
        };
      });
    }
    if (api.descendia && Array.isArray(api.descendia.challenges)) {
      out.descendia = {
        activation: api.descendia.activation || "",
        expiry: api.descendia.expiry || "",
        href: (base && base.descendia && base.descendia.href) || "#activities/the-descendia",
        floors: api.descendia.challenges.map((c) => ({
          floor: c.index,
          type: DESCENDIA_TYPES[c.typeKey] || String(c.typeKey || "").replace(/^DT_/, "").replace(/_/g, " "),
          challenge: c.challenge || ""
        }))
      };
    }
    if (api.nightwave && Array.isArray(api.nightwave.activeChallenges)) {
      out.nightwave = {
        season: api.nightwave.season || "",
        activation: api.nightwave.activation || "",
        expiry: api.nightwave.expiry || "",
        href: "#activities/nightwave",
        acts: api.nightwave.activeChallenges.map((c) => ({
          title: c.title || "",
          desc: c.desc || "",
          daily: !!c.isDaily,
          elite: !!c.isElite,
          expiry: c.expiry || ""
        }))
      };
    }
    if (Array.isArray(api.invasions)) {
      out.invasions = api.invasions.filter((i) => i && !i.completed).map((i) => ({
        node: i.node || "",
        desc: i.desc || "",
        attacker: (i.attacker && i.attacker.faction) || "",
        defender: (i.defender && i.defender.faction) || "",
        vsInfestation: !!i.vsInfestation,
        completion: typeof i.completion === "number" ? i.completion : null,
        eta: i.eta || ""
      }));
    }
    if (Array.isArray(api.alerts)) {
      out.alerts = api.alerts.map((a) => {
        const m = (a && a.mission) || {};
        return {
          desc: m.description || "Alert",
          mission: m.type || "",
          node: m.node || "",
          faction: m.faction || "",
          activation: (a && a.activation) || "",
          expiry: (a && a.expiry) || ""
        };
      });
    }
    if (Array.isArray(api.events)) {
      out.events = api.events.map((e) => {
        const m = (e && e.mission) || {};
        return {
          name: (e && (e.description || e.tooltip)) || "Event",
          node: (e && e.node) || m.node || "",
          mission: m.type || (e && e.missionType) || "",
          activation: (e && e.activation) || "",
          expiry: (e && e.expiry) || ""
        };
      });
    }
    return out;
  }

  function rerenderLive() {
    if (mountedIds) mount(mountedIds, mountedWeekly);
    if (livePageShown) renderLivePage();
  }

  async function fetchLiveApi(timeoutMs) {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const t = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs || 15000) : null;
    try {
      const res = await fetch(API_URL, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined, headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error("live feed " + res.status);
      const mapped = mapWorldState(await res.json(), fileLive || live);
      if (!mapped) throw new Error("live feed shape");
      live = mapped;
      liveSource = "live";
      lastLiveOk = Date.now();
      loadError = "";
      rerenderLive();
      return live;
    } catch (err) {
      return null;
    } finally {
      if (t) clearTimeout(t);
    }
  }

  function startRefresh() {
    if (refreshTimer) return;
    refreshTimer = setInterval(() => { fetchLiveApi(15000); }, REFRESH_MS);
    if (typeof document !== "undefined" && document.addEventListener) {
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden && Date.now() - lastLiveOk > REFRESH_MS) fetchLiveApi(15000);
      });
    }
  }

  async function load() {
    try {
      const res = await fetch(window.__dataUrl ? window.__dataUrl("data/live.json") : "data/live.json", { cache: "no-store" });
      if (!res.ok) throw new Error("live.json " + res.status);
      fileLive = await res.json();
      if (!live) live = fileLive;
      loadError = "";
    } catch (err) {
      if (!live) {
        live = null;
        loadError = err.message || "missing";
      }
    }
    startRefresh();
    await fetchLiveApi(10000);
    return live;
  }

  /* Shown whenever the page is running on the saved snapshot rather
     than the live feed, with the snapshot's date and age, so stored
     data never silently reads as live. Never shown during normal
     live operation. It carries role="status" so screen readers
     announce it (C119); the ticking countdowns themselves stay out
     of every live region. */
  function fallbackNote() {
    if (liveSource === "live" || !live || !live.fetchedAt) return "";
    return `<p class="muted small live-stale-note" role="status">The live feed could not be reached, so this page is showing the saved snapshot from ${esc(localStamp(Date.parse(live.fetchedAt)))} (${esc(ago(live.fetchedAt))}). Countdowns still tick from that snapshot.</p>`;
  }

  function cycleCard(c, now) {
    return `<article class="live-cycle live-cycle-lg" data-cycle="${esc(c.id)}">
      <strong>${esc(c.place)}</strong>
      <span data-cycle-state>${esc(c.state)}</span>
      <span class="muted small">Next: <span data-cycle-next>${esc(c.next)}</span></span>
      <span class="live-count" data-cycle-count>${esc(countdownMs(c.expiry - now))}</span>
      <span class="muted small">${esc(c.note)}</span>
      <a class="act slim-act" href="${esc(c.href)}">Open builds</a>
    </article>`;
  }

  /* Candidate #24 (owner-approved): anything on the Live Timers page
     ending within two hours carries a red "Ending soon" tag. The tag
     is printed at render time when the end is already close, and the
     per-second tick adds or removes it as ends cross the boundary. */
  const ENDING_SOON_MS = 2 * 60 * 60 * 1000;
  function endingSoon(expiry, now) {
    const t = Date.parse(expiry || "");
    return Number.isFinite(t) && t - (now || Date.now()) > 0 && t - (now || Date.now()) <= ENDING_SOON_MS;
  }
  function endingSoonTag(expiry, now) {
    return endingSoon(expiry, now) ? `<span class="ending-soon" data-ending-soon>Ending soon</span>` : "";
  }

  function card(title, body, href, expiry) {
    const past = !!expiry && Number.isFinite(Date.parse(expiry)) && Date.parse(expiry) <= Date.now();
    const time = expiry ? (past
      ? `<span class="live-count">Expired</span>`
      : `<span class="live-count" data-countdown="${esc(expiry)}">${esc(countdown(expiry))}</span>${endingSoonTag(expiry)}`) : "";
    const inner = `<div class="live-card-head"><h3>${esc(title)}</h3>${time}</div>${body}`;
    return href
      ? `<a class="live-card" href="${esc(href)}">${inner}</a>`
      : `<article class="live-card">${inner}</article>`;
  }

  function fallback(weekly) {
    const note = weekly && weekly.note ? weekly.note : "Live data is not available yet. Use the manual This Week notes below.";
    return `<section class="live-panel is-fallback">
      <div class="live-head"><h2>Now in game</h2><span class="muted small">Manual notes</span></div>
      <p class="muted">${esc(note)}</p>
      <p><a class="act" href="#live">Open Live Timers</a></p>
    </section>`;
  }

  function summaryCycles(now) {
    return `<div class="live-cycles">${cyclesNow(now).map((c) =>
      `<a class="live-cycle" href="#live"><strong>${esc(c.place)}</strong><span data-cycle-state="${esc(c.id)}">${esc(c.state)}</span><span class="live-count" data-cycle-count="${esc(c.id)}">${esc(countdownMs(c.expiry - now))}</span></a>`
    ).join("")}</div>`;
  }

  function render(weekly, forHome) {
    const now = Date.now();
    if (!live) return fallback(weekly);
    const sortie = live.sortie ? card(
      "Sortie · " + live.sortie.boss,
      `<p>${esc((live.sortie.missions || []).map((m) => m.mission + " · " + m.modifier).join(" · "))}</p>${buildLine("sortie", "Build for today's Sortie")}`,
      live.sortie.href,
      live.sortie.expiry
    ) : "";
    const aKey = live.archonHunt ? archonKey(live.archonHunt.archon) : "";
    const archon = live.archonHunt ? card(
      live.archonHunt.archon,
      `<p>${esc((live.archonHunt.missions || []).map((m) => m.mission + " at " + m.node).join(" · "))}</p>${buildLine(aKey, "Build for this Archon")}`,
      buildHref(aKey, live.archonHunt.href),
      live.archonHunt.expiry
    ) : "";
    const baro = live.baro ? card(
      "Baro Ki'Teer · " + live.baro.status,
      `<p>${esc(live.baro.relay)}${live.baro.inventory && live.baro.inventory.length ? " · " + live.baro.inventory.length + " items listed" : ""}</p>`,
      live.baro.href,
      live.baro.here ? live.baro.expiry : live.baro.activation
    ) : "";
    const vault = live.primeResurgence ? card(
      "Prime Resurgence",
      `<p>${esc((live.primeResurgence.featured || []).slice(0, 6).join(", ") || "Current vault rotation")}</p>${resurgenceNote()}`,
      live.primeResurgence.href,
      live.primeResurgence.expiry
    ) : "";
    const circuit = live.circuit ? card(
      "The Circuit",
      `<p>Normal: ${esc((live.circuit.normal || []).join(", "))}</p><p>Steel Path Incarnon: ${esc((live.circuit.steelPath || []).join(", "))}</p>${buildLine("duviri-circuit", "Build for The Circuit")}`,
      live.circuit.href,
      live.circuit.expiry
    ) : "";
    const arch = (live.archimedea || []).map((a) => card(
      a.name,
      `<p>${esc((a.missions || []).map((m) => m.mission).join(" · "))}</p>${buildLine(keyFromHref(a.href), "Build for this")}`,
      a.href,
      a.expiry
    )).join("");
    const desc = live.descendia ? card(
      "The Descendia",
      `<p>${esc((live.descendia.floors || []).slice(0, 4).map((f) => "Floor " + f.floor + " " + f.type).join(" · "))}</p>${buildLine("the-descendia", "Build for this")}`,
      live.descendia.href,
      live.descendia.expiry
    ) : "";
    const fissureBits = (live.fissures || []).slice(0, 6).map((g) => `${g.tier}${g.steelPath ? " SP" : ""} (${g.missions.length})`).join(" · ");
    const stormBits = (live.voidStorms || []).map((g) => `${g.tier} (${g.missions.length})`).join(" · ");
    const fissExp = soonestActiveExpiry(live.fissures);
    const fissures = card("Void Fissures", `<p>${esc(fissureBits || "None listed")}</p>${fissExp ? "" : `<p class="muted small">Expired — waiting for the next refresh.</p>`}${buildLine("void-fissure", "Build for Void Fissures")}`, "#live", fissExp);
    const stormExp = soonestActiveExpiry(live.voidStorms);
    const storms = card("Railjack Void Storms", `<p>${esc(stormBits || "None listed")}</p>${stormExp ? "" : `<p class="muted small">Expired — waiting for the next refresh.</p>`}${buildLine("void-storm", "Build for Void Storms")}`, "#live", stormExp);
    const nwActs = live.nightwave ? (live.nightwave.acts || []).map((act) => ({ act, key: matchNightwaveAct(act) })).filter((x) => x.key && buildEntry(x.key)) : [];
    const nightwave = live.nightwave ? card(
      "Nightwave" + (live.nightwave.season ? " · Season " + live.nightwave.season : ""),
      nwActs.length
        ? nwActs.slice(0, 4).map((x) => `<p>${esc(x.act.desc || x.act.title)} — build: ${esc(buildEntry(x.key).frame)} · ${esc(buildEntry(x.key).name)}</p>`).join("")
        : `<p>${esc((live.nightwave.acts || []).length + " acts live. Open the Nightwave card for the general build.")}</p>`,
      live.nightwave.href || "#activities/nightwave",
      live.nightwave.expiry
    ) : "";
    const invasions = (live.invasions && live.invasions.length) ? card(
      "Invasions · " + live.invasions.length + " active",
      `<p>${esc(live.invasions.slice(0, 3).map((i) => i.node).join(" · "))}</p>${buildLine("star-chart-modes", "Build for invasions")}`,
      "#live",
      null
    ) : "";
    const liveEvents = [].concat(live.alerts || [], live.events || []);
    const eventsCard = liveEvents.length ? card(
      "Alerts & Events · " + liveEvents.length + " active",
      liveEvents.slice(0, 3).map((e) => {
        const key = matchType(e.mission || e.name || "");
        const be = key ? buildEntry(key) : null;
        return `<p>${esc(e.desc || e.name || "Event")}${e.mission ? " · " + esc(e.mission) : ""}${be ? " — build: " + esc(be.frame) + " · " + esc(be.name) : ""}</p>`;
      }).join(""),
      "#live",
      liveEvents[0].expiry || null
    ) : "";

    const cardEntries = [
      { h: sortie, e: live.sortie && live.sortie.expiry },
      { h: archon, e: live.archonHunt && live.archonHunt.expiry },
      { h: baro, e: live.baro && (live.baro.here ? live.baro.expiry : live.baro.activation) },
      { h: vault, e: live.primeResurgence && live.primeResurgence.expiry },
      { h: circuit, e: live.circuit && live.circuit.expiry },
      { h: arch, e: (live.archimedea || []).map((a) => a.expiry).filter(Boolean).sort()[0] },
      { h: desc, e: live.descendia && live.descendia.expiry },
      { h: fissures, e: fissExp },
      { h: storms, e: stormExp },
      { h: nightwave, e: live.nightwave && live.nightwave.expiry },
      { h: invasions, e: null },
      { h: eventsCard, e: liveEvents.length ? liveEvents[0].expiry : null }
    ].filter((x) => x.h);
    let gridHtml;
    if (forHome) {
      /* Home live block (improvement candidate #4): the cards that end
         soonest come first, and the rest fold behind one expander, so
         the top of Home stays short. Cards with no upcoming end keep
         their usual order at the back. */
      const keyed = cardEntries.map((x, i) => {
        const t = Date.parse(x.e || "");
        return { h: x.h, i, t: Number.isFinite(t) && t > now ? t : Infinity };
      });
      keyed.sort((a, b) => (a.t - b.t) || (a.i - b.i));
      const shown = keyed.slice(0, 4);
      const rest = keyed.slice(4);
      gridHtml = `<div class="live-grid">${shown.map((x) => x.h).join("")}</div>`
        + (rest.length ? `<details class="live-more"><summary>More live now (${rest.length} more)</summary><div class="live-grid">${rest.map((x) => x.h).join("")}</div></details>` : "");
    } else {
      gridHtml = `<div class="live-grid">${cardEntries.map((x) => x.h).join("")}</div>`;
    }

    return `<section class="live-panel">
      <div class="live-head">
        <h2>Now in game</h2>
        <span class="muted small" data-live-ago>Updated ${esc(ago(live.fetchedAt))}</span>
      </div>
      <p class="muted small">Game build ${esc(live.version || live.buildLabel || "")}. Everything here is the PC feed. Cycle timers tick on this page from the clock on your device, even between updates.</p>
      ${fallbackNote()}
      <p><a class="act primary" href="#live">Open Live Timers</a></p>
      ${summaryCycles(now)}
      ${gridHtml}
    </section>`;
  }

  function fissureBlock(now) {
    const groups = live && live.fissures ? live.fissures : [];
    const path = fissureFilter.path;
    const tier = fissureFilter.tier;
    const shown = groups.filter((g) => {
      if (path === "normal" && g.steelPath) return false;
      if (path === "sp" && !g.steelPath) return false;
      if (tier && g.tier !== tier) return false;
      return true;
    });
    const tiers = [...new Set(groups.map((g) => g.tier))];
    const pills = `<div class="chips">
      <button type="button" class="chip" data-fissure-path="" aria-pressed="${path ? "false" : "true"}">All paths</button>
      <button type="button" class="chip" data-fissure-path="normal" aria-pressed="${path === "normal" ? "true" : "false"}">Normal</button>
      <button type="button" class="chip" data-fissure-path="sp" aria-pressed="${path === "sp" ? "true" : "false"}">Steel Path</button>
      ${tiers.map((t) => `<button type="button" class="chip" data-fissure-tier="${esc(t)}" aria-pressed="${tier === t ? "true" : "false"}">${esc(t)}</button>`).join("")}
    </div>`;
    const rows = shown.map((g) => {
      const liveMissions = (g.missions || []).filter((m) => !m.expiry || Date.parse(m.expiry) > now);
      return `<article class="live-card">
      <div class="live-card-head"><h3>${esc(g.tier)}${g.steelPath ? " · Steel Path" : " · Normal"}</h3></div>
      <ul class="modlist">${liveMissions.map((m) => {
        const key = g.steelPath ? "steel-path" : (matchType(m.mission) || "void-fissure");
        const e = buildEntry(key);
        const chip = e ? ` <a class="live-chip" href="${esc(e.href)}">Build: ${esc(e.frame)} · ${esc(e.name)}</a>` : "";
        return `<li>${esc(m.node || m.mission || "")}${m.mission ? " · " + esc(m.mission) : ""} · <span data-countdown="${esc(m.expiry || "")}">${esc(countdown(m.expiry))}</span>${endingSoonTag(m.expiry, now)}${chip}</li>`;
      }).join("") || "<li>None active right now</li>"}</ul>
    </article>`;
    }).join("");
    return `<section class="live-section" id="live-fissures">
      <h3 class="section-title">Active Void Fissures</h3>
      ${buildLink("void-fissure", "Build for Void Fissures")}
      ${pills}
      <div class="live-grid">${rows || "<p class='muted'>No fissures right now.</p>"}</div>
      <p><a class="act" href="#activities/void-fissure">Open Void Fissure builds</a></p>
    </section>`;
  }

  function renderLivePage() {
    const rootEl = document.getElementById("live-root");
    if (!rootEl) return;
    livePageShown = true;
    const now = Date.now();
    const daily = nextDailyReset(now);
    const weekly = nextWeeklyReset(now);
    const resets = `<section class="live-section" id="live-resets">
      <h3 class="section-title">Daily & Weekly Resets</h3>
      <div class="live-grid">
        <article class="live-card"><div class="live-card-head"><h3>Daily reset</h3><span class="live-count" data-reset="daily">${esc(countdownMs(daily - now))}</span><span class="ending-soon" data-reset-soon="daily"${daily - now <= ENDING_SOON_MS ? "" : " hidden"}>Ending soon</span></div><p>00:00 UTC · your local time ${esc(localStamp(daily))}</p></article>
        <article class="live-card"><div class="live-card-head"><h3>Weekly reset</h3><span class="live-count" data-reset="weekly">${esc(countdownMs(weekly - now))}</span><span class="ending-soon" data-reset-soon="weekly"${weekly - now <= ENDING_SOON_MS ? "" : " hidden"}>Ending soon</span></div><p>Monday 00:00 UTC · your local time ${esc(localStamp(weekly))}</p></article>
      </div>
    </section>`;
    const cycleHtml = `<section class="live-section" id="live-cycles">
      <h3 class="section-title">Open-world cycles</h3>
      <p class="muted">These clocks roll forward on this device every second, so they stay current between live refreshes.</p>
      <div class="live-cycles">${cyclesNow(now).map((c) => cycleCard(c, now)).join("")}</div>
    </section>`;
    let content = "";
    if (live) {
      const baroInv = live.baro && live.baro.here && live.baro.inventory && live.baro.inventory.length
        ? `<ul class="modlist">${live.baro.inventory.map((it) => `<li>${esc(it.name)} · ${esc(it.ducats)} ducats · ${esc(it.credits)} credits</li>`).join("")}</ul>`
        : `<p class="muted">${live.baro && live.baro.here ? "Baro is here. Inventory will list when the feed includes it." : "Baro is away. The timer counts down to arrival."}</p>`;
      content = `<section class="live-section" id="live-content">
        <h3 class="section-title">Active in-game content</h3>
        <p class="muted small" data-live-ago>Updated ${esc(ago(live.fetchedAt))} from the official PC world state.</p>
        ${fallbackNote()}
        <div class="live-grid">
          ${live.sortie ? card("Sortie · " + live.sortie.boss, `<p>${esc((live.sortie.missions || []).map((m) => m.mission + " · " + m.modifier + " · " + m.node).join(" · "))}</p>${buildLine("sortie", "Build for today's Sortie")}${missionBuildLines(live.sortie.missions, (m) => m.mission)}`, live.sortie.href, live.sortie.expiry) : ""}
          ${live.archonHunt ? card(live.archonHunt.archon, `<p>${esc((live.archonHunt.missions || []).map((m) => m.mission + " at " + m.node).join(" · "))}</p>${buildLine(archonKey(live.archonHunt.archon), "Build for this Archon")}${missionBuildLines(live.archonHunt.missions, (m) => m.mission)}`, buildHref(archonKey(live.archonHunt.archon), live.archonHunt.href), live.archonHunt.expiry) : ""}
          ${live.circuit ? card("The Circuit", `<p>Normal: ${esc((live.circuit.normal || []).join(", "))}</p><p>Steel Path Incarnon: ${esc((live.circuit.steelPath || []).join(", "))}</p>${buildLine("duviri-circuit", "Build for The Circuit")}`, live.circuit.href, live.circuit.expiry) : ""}
          ${live.baro ? card("Baro Ki'Teer · " + live.baro.status, `<p>${esc(live.baro.relay)}</p>${baroInv}`, "#live", live.baro.here ? live.baro.expiry : live.baro.activation) : ""}
          ${live.primeResurgence ? card("Prime Resurgence", `<p>${esc((live.primeResurgence.featured || []).join(", "))}</p>${resurgenceNote()}`, live.primeResurgence.href, live.primeResurgence.expiry) : ""}
          ${(live.archimedea || []).map((a) => card(a.name, `<p>${esc((a.missions || []).map((m) => m.mission + " · " + (m.faction || "")).join(" · "))}</p>${buildLine(keyFromHref(a.href), "Build for this")}`, a.href, a.expiry)).join("")}
          ${live.descendia ? card("The Descendia", `<p>${esc((live.descendia.floors || []).slice(0, 8).map((f) => "Floor " + f.floor + " " + f.type).join(" · "))}</p>${buildLine("the-descendia", "Build for this")}`, live.descendia.href, live.descendia.expiry) : ""}
        </div>
        ${fissureBlock(now)}
        <section class="live-section" id="live-storms">
          <h3 class="section-title">Railjack Void Storms</h3>
          ${buildLink("void-storm", "Build for Void Storms")}
          <div class="live-grid">${(live.voidStorms || []).map((g) => `<article class="live-card"><div class="live-card-head"><h3>${esc(g.tier)}</h3></div><ul class="modlist">${(g.missions || []).map((m) => `<li>${esc(m.node || "")} · <span data-countdown="${esc(m.expiry || "")}">${esc(countdown(m.expiry))}</span>${endingSoonTag(m.expiry, now)}</li>`).join("")}</ul></article>`).join("") || "<p class='muted'>No Void Storms in the current snapshot.</p>"}</div>
          <p><a class="act" href="#activities/void-storm">Open Void Storm builds</a></p>
        </section>
        ${live.nightwave ? `<section class="live-section" id="live-nightwave">
          <h3 class="section-title">Nightwave${live.nightwave.season ? " · Season " + esc(live.nightwave.season) : ""}</h3>
          ${buildLink("nightwave", "Build for Nightwave acts")}
          <div class="live-grid">${(live.nightwave.acts || []).map((act) => {
            const key = matchNightwaveAct(act);
            return `<article class="live-card"><div class="live-card-head"><h3>${esc(act.title || "Act")}</h3>${act.expiry ? `<span class="live-count" data-countdown="${esc(act.expiry)}">${esc(countdown(act.expiry))}</span>${endingSoonTag(act.expiry, now)}` : ""}</div><p>${esc(act.desc || "")}</p><p class="muted small">${act.elite ? "Elite weekly" : act.daily ? "Daily" : "Weekly"}</p>${key ? buildLink(key, "Build for this act") : ""}</article>`;
          }).join("") || "<p class='muted'>No Nightwave acts in the current snapshot.</p>"}</div>
        </section>` : ""}
        ${(live.invasions && live.invasions.length) ? `<section class="live-section" id="live-invasions">
          <h3 class="section-title">Invasions</h3>
          ${buildLink("star-chart-modes", "Build for invasions")}
          <div class="live-grid">${live.invasions.map((i) => `<article class="live-card"><div class="live-card-head"><h3>${esc(i.node || "Invasion")}</h3>${i.completion != null ? `<span class="live-count">${esc(Math.round(i.completion))}%</span>` : ""}</div><p>${esc(i.desc || "")}</p><p class="muted small">${esc(i.attacker || "")}${i.attacker && i.defender ? " vs " : ""}${esc(i.defender || "")}${i.vsInfestation ? " · Infested outbreak" : ""}</p></article>`).join("")}</div>
        </section>` : ""}
        ${(live.alerts && live.alerts.length) || (live.events && live.events.length) ? `<section class="live-section" id="live-events">
          <h3 class="section-title">Alerts & Events</h3>
          <div class="live-grid">${[].concat((live.alerts || []).map((a) => ({ title: a.desc, mission: a.mission, node: a.node, faction: a.faction, expiry: a.expiry, kind: "Alert" })), (live.events || []).map((e) => ({ title: e.name, mission: e.mission, node: e.node, faction: "", expiry: e.expiry, kind: "Event" }))).map((e) => {
            const key = matchType(e.mission || e.title || "");
            return `<article class="live-card"><div class="live-card-head"><h3>${esc(e.title || e.kind)}</h3>${e.expiry ? `<span class="live-count" data-countdown="${esc(e.expiry)}">${esc(countdown(e.expiry))}</span>${endingSoonTag(e.expiry, now)}` : ""}</div><p>${esc(e.mission || "")}${e.node ? " · " + esc(e.node) : ""}${e.faction ? " · " + esc(e.faction) : ""}</p>${key ? buildLink(key, "Build for this " + e.kind.toLowerCase()) : ""}</article>`;
          }).join("")}</div>
        </section>` : ""}
      </section>`;
    } else {
      content = `<p class="muted" role="status">Live timers are unavailable right now. Cycle and reset clocks still tick from client-side math.</p>`;
    }
    rootEl.innerHTML = `<h1 class="section-title">Live Timers</h1>
      <p class="lead">Cetus, Earth, Orb Vallis, Cambion Drift, Duviri, daily reset, weekly reset, and what is running in the game right now. All of it is the PC live feed.</p>
      ${cycleHtml}${resets}${content}`;
  }

  function tickLiveDom() {
    const now = Date.now();
    const cycles = {};
    cyclesNow(now).forEach((c) => { cycles[c.id] = c; });
    let crossed = false;
    document.querySelectorAll("[data-countdown]").forEach((el) => {
      const t = Date.parse(el.getAttribute("data-countdown") || "");
      if (Number.isFinite(t) && t <= now && el.textContent !== "Expired") crossed = true;
      el.textContent = countdown(el.getAttribute("data-countdown"));
      /* Keep the "Ending soon" tag in step as ends cross the two-hour
         line, without waiting for a re-render. */
      const want = Number.isFinite(t) && t - now > 0 && t - now <= ENDING_SOON_MS;
      const sib = el.nextElementSibling;
      const has = !!(sib && sib.hasAttribute("data-ending-soon"));
      if (want && !has) {
        const tag = document.createElement("span");
        tag.className = "ending-soon";
        tag.setAttribute("data-ending-soon", "");
        tag.textContent = "Ending soon";
        el.after(tag);
      } else if (!want && has) {
        sib.remove();
      }
    });
    if (crossed) {
      /* A countdown reached its end: re-render once so summary cards roll
         to the next still-active activity (or settle on the Expired
         label) instead of sitting at 0s until the next feed refresh. */
      (mountedIds || []).forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = render(mountedWeekly, id === "home-live");
      });
      if (livePageShown) renderLivePage();
    }
    document.querySelectorAll("[data-cycle]").forEach((el) => {
      const c = cycles[el.getAttribute("data-cycle")];
      if (!c) return;
      const state = el.querySelector("[data-cycle-state]");
      const next = el.querySelector("[data-cycle-next]");
      const count = el.querySelector("[data-cycle-count]");
      if (state) state.textContent = c.state;
      if (next) next.textContent = c.next;
      if (count) count.textContent = countdownMs(c.expiry - now);
    });
    document.querySelectorAll("[data-cycle-count]").forEach((el) => {
      const id = el.getAttribute("data-cycle-count");
      if (id && cycles[id] && !el.closest("[data-cycle]")) el.textContent = countdownMs(cycles[id].expiry - now);
    });
    document.querySelectorAll("[data-cycle-state]").forEach((el) => {
      const id = el.getAttribute("data-cycle-state");
      if (id && cycles[id] && !el.closest("[data-cycle]")) el.textContent = cycles[id].state;
    });
    /* Every reset span on the page ticks, not just the first: the
       This Week lead carries a weekly span of its own (candidate
       #39), and both pages must stay correct at once. */
    document.querySelectorAll("[data-reset='daily']").forEach((el) => { el.textContent = countdownMs(nextDailyReset(now) - now); });
    document.querySelectorAll("[data-reset='weekly']").forEach((el) => { el.textContent = countdownMs(nextWeeklyReset(now) - now); });
    const dailySoon = document.querySelector("[data-reset-soon='daily']");
    const weeklySoon = document.querySelector("[data-reset-soon='weekly']");
    if (dailySoon) dailySoon.hidden = nextDailyReset(now) - now > ENDING_SOON_MS;
    if (weeklySoon) weeklySoon.hidden = nextWeeklyReset(now) - now > ENDING_SOON_MS;
    document.querySelectorAll("[data-live-ago]").forEach((stamp) => {
      if (live) stamp.textContent = "Updated " + ago(live.fetchedAt);
    });
  }

  function mount(ids, weekly) {
    mountedIds = ids || [];
    mountedWeekly = weekly;
    (ids || []).forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = render(weekly, id === "home-live");
    });
    startTimer();
  }

  function startTimer() {
    if (timer) clearInterval(timer);
    timer = setInterval(tickLiveDom, 1000);
  }

  function bind() {
    document.body.addEventListener("click", (event) => {
      const path = event.target.closest("[data-fissure-path]");
      if (path) {
        fissureFilter.path = path.dataset.fissurePath || "";
        renderLivePage();
        return;
      }
      const tier = event.target.closest("[data-fissure-tier]");
      if (tier) {
        fissureFilter.tier = fissureFilter.tier === tier.dataset.fissureTier ? "" : (tier.dataset.fissureTier || "");
        renderLivePage();
      }
    });
  }

  root.WFLive = {
    load, render, mount, renderLivePage, bind, startTimer, cyclesNow, cetusCycle, earthCycle, vallisCycle, cambionCycle, duviriCycle, mapWorldState, setActivities,
    get source() { return liveSource; },
    get data() { return live; }, get error() { return loadError; }
  };
})(typeof window !== "undefined" ? window : globalThis);
