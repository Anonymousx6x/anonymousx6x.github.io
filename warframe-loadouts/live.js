/* Live timers and "Now in game" panel. Cycle math runs on the client every second. */
(function (root) {
  "use strict";

  const esc = (t) => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  let live = null;
  let loadError = "";
  let timer = null;
  let fissureFilter = { path: "", tier: "" };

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
    return countdownMs(Date.parse(iso) - Date.now());
  }

  function stale(data) {
    if (!data || !data.fetchedAt) return true;
    return Date.now() - Date.parse(data.fetchedAt) > 6 * 60 * 60 * 1000;
  }

  function rollFromAnchor(anchorExpiry, state, next, durationFor, now) {
    let expiry = Date.parse(anchorExpiry);
    let cur = state;
    let nxt = next;
    if (!Number.isFinite(expiry) || !cur) return null;
    let guard = 0;
    while (expiry <= now && guard < 500) {
      cur = nxt;
      nxt = durationFor.other(cur);
      expiry += durationFor.ms(cur);
      guard += 1;
    }
    return { state: cur, next: nxt, expiry };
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

  async function load() {
    try {
      const res = await fetch("data/live.json", { cache: "no-store" });
      if (!res.ok) throw new Error("live.json " + res.status);
      live = await res.json();
      loadError = "";
    } catch (err) {
      live = null;
      loadError = err.message || "missing";
    }
    return live;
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

  function card(title, body, href, expiry) {
    const time = expiry ? `<span class="live-count" data-countdown="${esc(expiry)}">${esc(countdown(expiry))}</span>` : "";
    const inner = `<div class="live-card-head"><h3>${esc(title)}</h3>${time}</div>${body}`;
    return href
      ? `<a class="live-card" href="${esc(href)}">${inner}</a>`
      : `<article class="live-card">${inner}</article>`;
  }

  function fallback(weekly) {
    const note = weekly && weekly.note ? weekly.note : "Live world-state data is not available yet. Use the manual This Week notes below.";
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

  function render(weekly) {
    const now = Date.now();
    if (!live) return fallback(weekly);
    const sortie = live.sortie ? card(
      "Sortie · " + live.sortie.boss,
      `<p>${esc((live.sortie.missions || []).map((m) => m.mission + " · " + m.modifier).join(" · "))}</p>`,
      live.sortie.href,
      live.sortie.expiry
    ) : "";
    const archon = live.archonHunt ? card(
      live.archonHunt.archon,
      `<p>${esc((live.archonHunt.missions || []).map((m) => m.mission + " at " + m.node).join(" · "))}</p>`,
      live.archonHunt.href,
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
      `<p>${esc((live.primeResurgence.featured || []).slice(0, 6).join(", ") || "Current vault rotation")}</p>`,
      live.primeResurgence.href,
      live.primeResurgence.expiry
    ) : "";
    const circuit = live.circuit ? card(
      "The Circuit",
      `<p>Normal: ${esc((live.circuit.normal || []).join(", "))}</p><p>Steel Path Incarnon: ${esc((live.circuit.steelPath || []).join(", "))}</p>`,
      live.circuit.href,
      live.circuit.expiry
    ) : "";
    const arch = (live.archimedea || []).map((a) => card(
      a.name,
      `<p>${esc((a.missions || []).map((m) => m.mission).join(" · "))}</p>`,
      a.href,
      a.expiry
    )).join("");
    const desc = live.descendia ? card(
      "The Descendia",
      `<p>${esc((live.descendia.floors || []).slice(0, 4).map((f) => "Floor " + f.floor + " " + f.type).join(" · "))}</p>`,
      live.descendia.href,
      live.descendia.expiry
    ) : "";
    const fissureBits = (live.fissures || []).slice(0, 6).map((g) => `${g.tier}${g.steelPath ? " SP" : ""} (${g.missions.length})`).join(" · ");
    const stormBits = (live.voidStorms || []).map((g) => `${g.tier} (${g.missions.length})`).join(" · ");
    const fissures = card("Void Fissures", `<p>${esc(fissureBits || "None listed")}</p>`, "#live", ((live.fissures || [])[0] && live.fissures[0].missions[0] && live.fissures[0].missions[0].expiry) || null);
    const storms = card("Railjack Void Storms", `<p>${esc(stormBits || "None listed")}</p>`, "#live", ((live.voidStorms || [])[0] && live.voidStorms[0].missions[0] && live.voidStorms[0].missions[0].expiry) || null);

    return `<section class="live-panel">
      <div class="live-head">
        <h2>Now in game</h2>
        <span class="muted small" data-live-ago>Updated ${esc(ago(live.fetchedAt))}</span>
      </div>
      <p class="muted small">Game build ${esc(live.version || live.buildLabel || "")}. Cycle timers tick on this page from client-side math, even between world-state refreshes.</p>
      <p><a class="act primary" href="#live">Open Live Timers</a></p>
      ${summaryCycles(now)}
      <div class="live-grid">${sortie}${archon}${baro}${vault}${circuit}${arch}${desc}${fissures}${storms}</div>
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
    const rows = shown.map((g) => `<article class="live-card">
      <div class="live-card-head"><h3>${esc(g.tier)}${g.steelPath ? " · Steel Path" : " · Normal"}</h3></div>
      <ul class="modlist">${(g.missions || []).map((m) => `<li>${esc(m.node || m.mission || "")} · <span data-countdown="${esc(m.expiry || "")}">${esc(countdown(m.expiry))}</span></li>`).join("") || "<li>None listed</li>"}</ul>
    </article>`).join("");
    return `<section class="live-section" id="live-fissures">
      <h3 class="section-title">Active Void Fissures</h3>
      ${pills}
      <div class="live-grid">${rows || "<p class='muted'>No fissures in the current world-state snapshot.</p>"}</div>
      <p><a class="act" href="#activities/void-cascade">Open Void Cascade builds</a></p>
    </section>`;
  }

  function renderLivePage() {
    const rootEl = document.getElementById("live-root");
    if (!rootEl) return;
    const now = Date.now();
    const daily = nextDailyReset(now);
    const weekly = nextWeeklyReset(now);
    const resets = `<section class="live-section" id="live-resets">
      <h3 class="section-title">Daily & Weekly Resets</h3>
      <div class="live-grid">
        <article class="live-card"><div class="live-card-head"><h3>Daily reset</h3><span class="live-count" data-reset="daily">${esc(countdownMs(daily - now))}</span></div><p>00:00 UTC · your local time ${esc(localStamp(daily))}</p></article>
        <article class="live-card"><div class="live-card-head"><h3>Weekly reset</h3><span class="live-count" data-reset="weekly">${esc(countdownMs(weekly - now))}</span></div><p>Monday 00:00 UTC · your local time ${esc(localStamp(weekly))}</p></article>
      </div>
    </section>`;
    const cycleHtml = `<section class="live-section" id="live-cycles">
      <h3 class="section-title">Open-world cycles</h3>
      <p class="muted">These clocks roll forward on this device every second, so they stay current between 30-minute world-state refreshes.</p>
      <div class="live-cycles">${cyclesNow(now).map((c) => cycleCard(c, now)).join("")}</div>
    </section>`;
    let content = "";
    if (live) {
      const baroInv = live.baro && live.baro.here && live.baro.inventory && live.baro.inventory.length
        ? `<ul class="modlist">${live.baro.inventory.map((it) => `<li>${esc(it.name)} · ${esc(it.ducats)} ducats · ${esc(it.credits)} credits</li>`).join("")}</ul>`
        : `<p class="muted">${live.baro && live.baro.here ? "Baro is here. Inventory will list when the feed includes it." : "Baro is away. The timer counts down to arrival."}</p>`;
      content = `<section class="live-section" id="live-content">
        <h3 class="section-title">Active in-game content</h3>
        <p class="muted small" data-live-ago>Updated ${esc(ago(live.fetchedAt))} from the official world state.</p>
        <div class="live-grid">
          ${live.sortie ? card("Sortie · " + live.sortie.boss, `<p>${esc((live.sortie.missions || []).map((m) => m.mission + " · " + m.modifier + " · " + m.node).join(" · "))}</p><p><a href="${esc(live.sortie.href)}">Sortie builds</a></p>`, live.sortie.href, live.sortie.expiry) : ""}
          ${live.archonHunt ? card(live.archonHunt.archon, `<p>${esc((live.archonHunt.missions || []).map((m) => m.mission + " at " + m.node).join(" · "))}</p>`, live.archonHunt.href, live.archonHunt.expiry) : ""}
          ${live.circuit ? card("The Circuit", `<p>Normal: ${esc((live.circuit.normal || []).join(", "))}</p><p>Steel Path Incarnon: ${esc((live.circuit.steelPath || []).join(", "))}</p>`, live.circuit.href, live.circuit.expiry) : ""}
          ${live.baro ? card("Baro Ki'Teer · " + live.baro.status, `<p>${esc(live.baro.relay)}</p>${baroInv}`, "#live", live.baro.here ? live.baro.expiry : live.baro.activation) : ""}
          ${live.primeResurgence ? card("Prime Resurgence", `<p>${esc((live.primeResurgence.featured || []).join(", "))}</p>`, live.primeResurgence.href, live.primeResurgence.expiry) : ""}
          ${(live.archimedea || []).map((a) => card(a.name, `<p>${esc((a.missions || []).map((m) => m.mission + " · " + (m.faction || "")).join(" · "))}</p>`, a.href, a.expiry)).join("")}
          ${live.descendia ? card("The Descendia", `<p>${esc((live.descendia.floors || []).slice(0, 8).map((f) => "Floor " + f.floor + " " + f.type).join(" · "))}</p>`, live.descendia.href, live.descendia.expiry) : ""}
        </div>
        ${fissureBlock(now)}
        <section class="live-section" id="live-storms">
          <h3 class="section-title">Railjack Void Storms</h3>
          <div class="live-grid">${(live.voidStorms || []).map((g) => `<article class="live-card"><div class="live-card-head"><h3>${esc(g.tier)}</h3></div><ul class="modlist">${(g.missions || []).map((m) => `<li>${esc(m.node || "")} · <span data-countdown="${esc(m.expiry || "")}">${esc(countdown(m.expiry))}</span></li>`).join("")}</ul></article>`).join("") || "<p class='muted'>No Void Storms in the current snapshot.</p>"}</div>
          <p><a class="act" href="#activities/railjack">Open Railjack builds</a></p>
        </section>
      </section>`;
    } else {
      content = `<p class="muted">World-state content is unavailable (${esc(loadError || "missing")}). Cycle and reset clocks still tick from client-side math.</p>`;
    }
    rootEl.innerHTML = `<h2 class="section-title">Live Timers</h2>
      <p class="lead">Cetus, Earth, Orb Vallis, Cambion Drift, Duviri, daily reset, weekly reset, and the current world-state activities.</p>
      ${cycleHtml}${resets}${content}`;
  }

  function tickLiveDom() {
    const now = Date.now();
    const cycles = {};
    cyclesNow(now).forEach((c) => { cycles[c.id] = c; });
    document.querySelectorAll("[data-countdown]").forEach((el) => {
      el.textContent = countdown(el.getAttribute("data-countdown"));
    });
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
    const daily = document.querySelector("[data-reset='daily']");
    const weekly = document.querySelector("[data-reset='weekly']");
    if (daily) daily.textContent = countdownMs(nextDailyReset(now) - now);
    if (weekly) weekly.textContent = countdownMs(nextWeeklyReset(now) - now);
    document.querySelectorAll("[data-live-ago]").forEach((stamp) => {
      if (live) stamp.textContent = "Updated " + ago(live.fetchedAt);
    });
  }

  function mount(ids, weekly) {
    (ids || []).forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = render(weekly);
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
    load, render, mount, renderLivePage, bind, startTimer, cyclesNow, cetusCycle, earthCycle, vallisCycle, cambionCycle, duviriCycle,
    get data() { return live; }, get error() { return loadError; }
  };
})(typeof window !== "undefined" ? window : globalThis);
