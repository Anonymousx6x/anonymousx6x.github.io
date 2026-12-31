/* Wave 2: farming, where-to-farm, upgrade diff, mod drawer, mechanics calculator. */
(function (root) {
  "use strict";

  const state = {
    farming: null,
    mechanics: null,
    drops: null,
    relics: null,
    farmQ: "",
    farmCat: "",
    mechQ: "",
    relicQ: "",
    relicEra: "",
    relicJump: null,
    codexQ: "",
    codexSection: "enemies",
    fissureFilter: { path: "", tier: "" }
  };

  const esc = (t) => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const $ = (id) => document.getElementById(id);

  function slugify(text) {
    return String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }

  async function loadJson(url) {
    const res = await fetch(window.__dataUrl ? window.__dataUrl(url) : url, { cache: "force-cache" });
    if (!res.ok) throw new Error(url + " " + res.status);
    return res.json();
  }

  /* Candidate #52 (owner-approved): the heavy data files load on
     demand, per dataset, the first time a page or control needs them,
     instead of all of them at boot. Each dataset fetches at most once;
     ensure() starts whatever is missing and resolves when it lands.
     load() remains as "load everything", for callers that truly need
     the whole set. The fallbacks match what the old all-at-once load
     used, so a failed fetch degrades the same way it always did. */
  const pendingLoads = {};
  const loadedSets = new Set();
  let statsData = null;
  const LOADERS = {
    farming: async () => { state.farming = await loadJson("data/farming.json").catch(() => ({ resources: [], categories: [], lootFrames: [] })); },
    mechanics: async () => { state.mechanics = await loadJson("data/mechanics.json").catch(() => ({ playbooks: [] })); },
    drops: async () => {
      const [drops, drops2] = await Promise.all([
        loadJson("data/drops.json").catch(() => ({ items: {}, stats: { mods: {}, arcanes: {} } })),
        // The drops items list is split across two files since 2026-12-28:
        // the full dataset outgrew the publish size ceiling in one file, so
        // drops.json carries the meta block and the first part of the list
        // and drops-2.json carries the rest. Merged back into one list
        // here, before any consumer sees it.
        loadJson("data/drops-2.json").catch(() => ({ items: [] }))
      ]);
      if (drops && Array.isArray(drops.items) && drops2 && Array.isArray(drops2.items)) drops.items = drops.items.concat(drops2.items);
      if (statsData && typeof statsData === "object" && drops && typeof drops === "object") drops.stats = statsData;
      state.drops = drops;
    },
    relics: async () => { state.relics = await loadJson("data/relics.json").catch(() => ({ relics: {} })); },
    syndicates: async () => { state.syndicates = await loadJson("data/syndicates.json").catch(() => ({ syndicates: [] })); },
    // Vendor stock (candidate #71/#75, owner-approved): every vendor
    // in the wiki vendor data module — what each sells, the cost, and
    // the rank or quest each offer unlocks at, where the record
    // carries one. Pulled 2026-12-29; see data/vendors.json.
    vendors: async () => { state.vendors = await loadJson("data/vendors.json").catch(() => ({ vendors: [] })); },
    enemies: async () => { state.enemies = await loadJson("data/enemies.json").catch(() => ({ enemies: [] })); },
    nodes: async () => { state.nodes = await loadJson("data/nodes.json").catch(() => ({ nodes: [] })); },
    quests: async () => { state.quests = await loadJson("data/quests.json").catch(() => ({ quests: [] })); },
    // Stat blocks (mods, arcanes, weapons, frames, abilities) live in their
    // own file since 2026-12-27: drops.json alone exceeded the publish
    // size ceiling with them embedded. If this fetch fails, drops simply
    // carries no stats and every consumer already degrades gracefully.
    stats: async () => {
      statsData = await loadJson("data/stats.json").catch(() => null);
      if (statsData && typeof statsData === "object" && state.drops && typeof state.drops === "object") state.drops.stats = statsData;
    },
    // The five Tektolyst Artifacts (name, school, Tauron Strike and node
    // effect text, purchase cost and sources) live in their own file:
    // they are Operator weapons, not Forma ladders, so they do not ride
    // in builds.json with the weapon library.
    artifacts: async () => { state.artifacts = await loadJson("data/artifacts.json").catch(() => ({ items: [] })); }
  };
  function ensure(...names) {
    return Promise.all(names.map((name) => {
      if (!LOADERS[name]) return Promise.resolve();
      if (!pendingLoads[name]) {
        pendingLoads[name] = LOADERS[name]().then(() => { loadedSets.add(name); });
      }
      return pendingLoads[name];
    }));
  }
  function isLoaded(name) { return loadedSets.has(name); }
  async function load() {
    await ensure("farming", "mechanics", "drops", "relics", "syndicates", "vendors", "enemies", "nodes", "quests", "stats", "artifacts");
    return state;
  }

  function img(name, cls) {
    return window.WFImages ? window.WFImages.html(name, cls) : "";
  }

  function farmHref(id) {
    return "#farming/" + id;
  }

  let dropIndex = null;
  function dropItemsByName() {
    const items = (state.drops && state.drops.items) || [];
    if (!Array.isArray(items)) return items;
    if (dropIndex && dropIndex.src === items) return dropIndex.map;
    const map = {};
    items.forEach((it) => { if (it && it.name && !map[it.name]) map[it.name] = it; });
    dropIndex = { src: items, map };
    return map;
  }

  function lookupDrop(name) {
    const items = dropItemsByName();
    if (items[name]) return items[name];
    const key = Object.keys(items).find((k) => k.toLowerCase() === String(name || "").toLowerCase());
    if (key) return items[key];
    if (/ Incarnon$/i.test(name || "")) return lookupDrop(String(name).replace(/ Incarnon$/i, ""));
    return null;
  }

  function lookupFarm(query) {
    const q = String(query || "").toLowerCase().trim();
    if (!q) return null;
    const list = (state.farming && state.farming.resources) || [];
    const exact = list.find((r) => r.id === q || r.name.toLowerCase() === q
      || (r.aliases || []).some((a) => String(a).toLowerCase() === q));
    if (exact) return exact;
    // An exact item name beats a farming-card prefix match: when the query is
    // exactly a drops item's name, the caller shows that item, not a card
    // whose alias merely starts with the query (Mire itself, not Mirewinder).
    const dropNames = dropItemsByName();
    if (Object.keys(dropNames).some((n) => n.toLowerCase() === q)) return null;
    if (q.length < 4) return null;
    let bestMatch = null;
    let bestLen = Infinity;
    for (const r of list) {
      for (const a of r.aliases || []) {
        const al = String(a).toLowerCase();
        if (al.startsWith(q) && al.length < bestLen) { bestMatch = r; bestLen = al.length; }
      }
    }
    return bestMatch;
  }

  function farmBest(r) {
    if (r && r.best && (r.best.method || r.best.node)) return r.best;
    return {
      rank: null,
      label: "Fastest path",
      method: (r && r.fastest) || "",
      why: "",
      steelPath: (r && r.steelPath) || ""
    };
  }

  function farmAlts(r) {
    if (r && Array.isArray(r.alternatives) && r.alternatives.length) return r.alternatives;
    return [];
  }

  function farmHay(r) {
    const best = farmBest(r);
    const alts = farmAlts(r);
    return [
      r.name, r.category, r.questGate, r.questGateNote, r.fastest, r.steelPath, r.tips,
      best.label, best.node, best.planet, best.mission, best.method, best.why, best.steelPath,
      ...alts.map((a) => [a.label, a.node, a.planet, a.mission, a.method, a.note].join(" ")),
      ...(r.aliases || [])
    ].join(" ").toLowerCase();
  }

  function bestBlock(r) {
    const best = farmBest(r);
    const nodeLine = [best.node, best.planet].filter(Boolean).join(", ");
    const mission = best.mission ? ` · ${esc(best.mission)}` : "";
    return `<section class="farm-best">
      <div class="farm-best-head">
        <span class="farm-badge">${esc(best.label || "#1 Most Efficient")}</span>
        ${nodeLine ? `<span class="farm-node">${esc(nodeLine)}${mission}</span>` : ""}
      </div>
      <p class="farm-method">${esc(best.method || r.fastest || "")}</p>
      ${best.why ? `<p>${esc(best.why)}</p>` : ""}
      ${(best.steelPath || r.steelPath) ? `<p class="muted"><b>Steel Path vs Normal:</b> ${esc(best.steelPath || r.steelPath || "")}</p>` : ""}
    </section>`;
  }

  function altList(r) {
    const alts = farmAlts(r);
    if (!alts.length) {
      if (!r.fastest && !r.steelPath) return "";
      return `<dl class="kv">
        <dt>Fastest node / method</dt><dd>${esc(r.fastest || "")}</dd>
        <dt>Steel Path vs Normal</dt><dd>${esc(r.steelPath || "")}</dd>
      </dl>`;
    }
    return `<ol class="farm-alts">${alts.map((a, i) => {
      const rank = a.rank || (i + 2);
      const nodeLine = [a.node, a.planet].filter(Boolean).join(", ");
      return `<li class="farm-alt">
        <div class="farm-alt-head"><span class="farm-rank">#${esc(rank)}</span><span class="farm-alt-label">${esc(a.label || "Backup")}</span></div>
        <p class="farm-method">${esc(a.method || nodeLine)}</p>
        ${a.note ? `<p class="muted">${esc(a.note)}</p>` : ""}
      </li>`;
    }).join("")}</ol>`;
  }

  function lootLinks(ids) {
    const frames = (state.farming && state.farming.lootFrames) || [];
    return (ids || []).map((id) => frames.find((f) => f.id === id)).filter(Boolean).map((f) =>
      `<a class="farm-loot" href="${esc(f.href)}">${img(f.name, "wf-thumb wf-thumb-sm")}<span>${esc(f.name)}</span><span class="muted small">${esc(f.role)}</span></a>`
    ).join("");
  }

  /* Quest gate chip (G79): a card whose farms all sit behind a quest
     names that quest on a short chip, with the plain reason behind
     Learn more. Only cards whose record carries questGate get one;
     the field is set only where a site record settles the gate. */
  function resourceCard(r) {
    return `<article class="farm-card" id="farm-${esc(r.id)}" data-farm-card="${esc(r.id)}">
      <div class="farm-card-head">
        ${img(r.image || r.name, "wf-thumb wf-thumb-lg")}
        <div>
          <span class="group-tag">${esc(r.category)}</span>
          <h3>${esc(r.name)}</h3>
          ${r.questGate ? `<div class="quest-gate-row"><span class="quest-gate-chip">Opens after ${esc(r.questGate)}</span></div>` : ""}
        </div>
      </div>
      ${r.questGate && r.questGateNote ? `<details class="learn-more quest-gate-note"><summary>Learn more</summary><p>${esc(r.questGateNote)}</p></details>` : ""}
      ${bestBlock(r)}
      <p class="muted farm-alts-title">Backup choices</p>
      ${altList(r)}
      ${r.tips ? `<p class="muted" style="margin:10px 0 6px">Pro tips / boosters</p>
      <p>${esc(r.tips || "")}</p>` : ""}
      <p class="muted" style="margin:10px 0 6px">Best loot frame / squad synergy</p>
      <div class="farm-loot-row">${lootLinks(r.loot) || "<span class='muted'>No loot frame is required for this farm.</span>"}</div>
    </article>`;
  }

  function renderFarming(opts) {
    const rootEl = $("farming-root");
    if (!rootEl) return;
    const data = state.farming || { resources: [], categories: [] };
    const q = (opts && opts.q != null ? opts.q : state.farmQ) || "";
    const cat = (opts && opts.cat != null ? opts.cat : state.farmCat) || "";
    state.farmQ = q;
    state.farmCat = cat;
    const needle = q.toLowerCase().trim();
    const shown = (data.resources || []).filter((r) => {
      if (cat && r.category !== cat) return false;
      if (!needle) return true;
      return farmHay(r).includes(needle);
    }).sort((a, b) => a.name.localeCompare(b.name));
    const pills = [`<button type="button" class="chip" data-farm-cat="" aria-pressed="${cat ? "false" : "true"}">All</button>`]
      .concat((data.categories || []).map((c) => `<button type="button" class="chip" data-farm-cat="${esc(c)}" aria-pressed="${cat === c ? "true" : "false"}">${esc(c)}</button>`))
      .join("");
    const presentLetters = new Set(shown.map((r) => r.name.charAt(0).toUpperCase()));
    const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((ch) =>
      presentLetters.has(ch)
        ? `<button type="button" class="az-btn" data-az="${ch}" data-az-list="farming">${ch}</button>`
        : `<button type="button" class="az-btn" data-az="${ch}" data-az-list="farming" disabled aria-disabled="true">${ch}</button>`).join("");
    const letterCounts = {};
    const cardsFor = (list) => {
      let last = "";
      return list.map((r) => {
        const letter = r.name.charAt(0).toUpperCase();
        let head = "";
        if (letter !== last) {
          letterCounts[letter] = (letterCounts[letter] || 0) + 1;
          const id = letterCounts[letter] === 1 ? `fm-letter-${esc(letter)}` : `fm-letter-${esc(letter)}-${letterCounts[letter]}`;
          head = `<h3 class="frame-letter" id="${id}">${esc(letter)}</h3>`;
        }
        last = letter;
        return head + resourceCard(r);
      }).join("");
    };
    let cards;
    if (cat) {
      cards = cardsFor(shown);
    } else {
      const order = (data.categories || []).filter((c) => shown.some((r) => r.category === c));
      const extra = [...new Set(shown.map((r) => r.category))].filter((c) => !order.includes(c));
      cards = order.concat(extra).map((c) =>
        `<h3 class="farm-cat-title">${esc(c)}</h3>` + cardsFor(shown.filter((r) => r.category === c))
      ).join("");
    }
    rootEl.innerHTML = `<h1 class="section-title">Resource Farming</h1>
      <p class="lead">${esc((data.meta && data.meta.note) || "Where to farm the materials builds actually spend.")}</p>
      <div class="list-tools">
        <input class="search" id="farming-search" data-farm-q type="search" placeholder="Search resources, aliases, nodes" aria-label="Search resources, aliases, nodes" value="${esc(q)}" autocomplete="off">
        <div class="chips">${pills}</div>
        <div class="az-bar" aria-label="Jump A to Z">${letters}</div>
      </div>
      <div class="farm-grid">${cards || "<p class='muted'>No resources match that filter.</p>"}</div>
      <h3>Syndicates and vendors</h3>
      <p class="muted">Full offering tables: everything each syndicate and vendor sells, with prices and the rank each offer unlocks at.</p>
      <div class="chip-row">${((state.syndicates || {}).syndicates || []).map((o) => `<button type="button" class="chip" data-syn-org="${esc(o.name)}">${esc(o.name)} (${o.offerings.length})</button>`).join("")}</div>`;
    const jump = opts && opts.jump;
    if (jump) {
      /* A jump slug that names no resource card, drop item, mod, or
         arcane is a dead link: say so instead of silently showing the
         list as if the link had worked. */
      const dropItems0 = (state.drops && state.drops.items) || {};
      const stats0 = (state.drops && state.drops.stats) || {};
      const resolves = (data.resources || []).some((r) => r.id === jump)
        || Object.values(dropItems0).some((e) => e && e.slug === jump)
        || Object.keys(stats0.mods || {}).some((n) => slugify(n) === jump || (stats0.mods[n] && stats0.mods[n].slug === jump))
        || Object.keys(stats0.arcanes || {}).some((n) => slugify(n) === jump || (stats0.arcanes[n] && stats0.arcanes[n].slug === jump));
      if (!resolves) rootEl.insertAdjacentHTML("afterbegin", `<p class="error">That farming page was not found. <a href="#farming">Open the Farming list</a> and search from there.</p>`);
      const go = () => {
        const target = document.getElementById("farm-" + jump);
        if (!target) {
          const dropItems = (state.drops && state.drops.items) || {};
          const hit = Object.values(dropItems).find((e) => e && e.slug === jump);
          if (hit) { farmDrawer(hit.name); return; }
          const stats = (state.drops && state.drops.stats) || {};
          const modHit = Object.keys(stats.mods || {}).find((n) => slugify(n) === jump || (stats.mods[n] && stats.mods[n].slug === jump));
          if (modHit) { modDrawer(modHit, "mod"); return; }
          const arcHit = Object.keys(stats.arcanes || {}).find((n) => slugify(n) === jump || (stats.arcanes[n] && stats.arcanes[n].slug === jump));
          if (arcHit) { modDrawer(arcHit, "arcane"); return; }
          return;
        }
        target.classList.add("farm-card-target");
        const header = document.getElementById("top-bar");
        const offset = (header ? header.getBoundingClientRect().height : 88) + 10;
        const top = window.scrollY + target.getBoundingClientRect().top - offset;
        window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
      };
      requestAnimationFrame(() => {
        setTimeout(go, 40);
        setTimeout(go, 220);
        setTimeout(go, 520);
      });
    }
    if (window.WFImages) window.WFImages.bind(rootEl);
  }

  /* Distinct enemy records can share one display name (three Jackal
     records, two Vapos Moa records, and so on). They are genuinely
     different records. different base stats, and for Attack Drone a
     different description. so the Codex never merges them. Instead,
     each record in a repeated-name group carries a label built only
     from the fields that actually differ inside its group: base
     Health, Shield, or Armor, and the description where that is the
     differing field. A group whose records differ in nothing the
     record carries gets no label rather than an invented one. */
  function enemyVariantLabel(e, all) {
    const group = (all || []).filter((x) => x.name === e.name);
    if (group.length < 2) return "";
    const differs = (k) => new Set(group.map((x) => JSON.stringify(x[k] == null ? null : x[k]))).size > 1;
    const parts = [];
    if (differs("health") && e.health != null) parts.push("Health " + Number(e.health).toLocaleString("en-US"));
    if (differs("shield") && e.shield != null) parts.push("Shield " + Number(e.shield).toLocaleString("en-US"));
    if (differs("armor") && e.armor != null) parts.push("Armor " + Number(e.armor).toLocaleString("en-US"));
    if (differs("description") && e.description) parts.push(e.description);
    return parts.join(" · ");
  }

  function enemyDrawer(name, idx) {
    const all = ((state.enemies || {}).enemies || []);
    const rec = (idx != null && all[idx] && all[idx].name === name) ? all[idx] : all.find((e) => e.name === name);
    if (!rec) { farmDrawer(name); return; }
    const variant = enemyVariantLabel(rec, all);
    const kv = [];
    if (rec.faction) kv.push(`<dt>Faction</dt><dd>${esc(rec.faction)}</dd>`);
    if (rec.health != null) kv.push(`<dt>Health</dt><dd>${esc(rec.health)}</dd>`);
    if (rec.shield != null) kv.push(`<dt>Shield</dt><dd>${esc(rec.shield)}</dd>`);
    if (rec.armor != null) kv.push(`<dt>Armor</dt><dd>${esc(rec.armor)}</dd>`);
    const res = (rec.resistances || []).map((r) => {
      const aff = (r.affectors || []).map((a) => `${esc(a.element)} ${a.modifier > 0 ? "+" : ""}${Math.round(a.modifier * 100)}%`).join(", ");
      return `<li>${esc(r.type)} ${esc(r.amount)}${aff ? `. ${aff}` : ""}</li>`;
    }).join("");
    const drops = (rec.drops || []).map((d) => `<li>${esc(d.name)}, ${esc(d.rarity || "")} ${d.chance != null ? esc(d.chance) + "%" : ""}${d.chance != null && Number(d.chance) > 0 ? ` · ${runsLine(d.chance)}` : ""} ${farmButton(d.name, "item")}</li>`).join("");
    openDrawer(`<h3 id="drawer-title">${esc(rec.name)}</h3>
      ${variant ? `<p class="muted small">Variant: ${esc(variant)}</p>` : ""}
      ${img(rec.name, "wf-thumb wf-thumb-lg")}
      ${rec.description ? `<p>${esc(rec.description)}</p>` : ""}
      ${kv.length ? `<dl class="kv">${kv.join("")}</dl>` : ""}
      ${res ? `<h4>Resistances</h4><ul class="tight">${res}</ul>` : ""}
      <h4>Drops</h4>
      ${drops ? `<ul class="tight">${drops}</ul>` : `<p class="muted">This enemy has no itemized drops in the record.</p>`}`);
  }

  function abilitiesHtml(frameName) {
    const all = (state.drops && state.drops.stats && state.drops.stats.abilities) || [];
    let abilities = all.filter((a) => a.frame === frameName);
    if (!abilities.length) {
      // A frame with no ability records under its exact name (a Prime
      // whose records were never added) falls back to the base frame's
      // records rather than rendering no Abilities section at all.
      const baseName = String(frameName || "").replace(/ Prime$/, "");
      if (baseName !== frameName) abilities = all.filter((a) => a.frame === baseName);
    }
    if (!abilities.length) return "";
    return `<section class="abilities-block"><h3 class="section-title">Abilities</h3>
      <div class="week-grid">${abilities.map((a) => `<article class="week-card"><span class="group-tag">${esc(a.frame)}</span><h3>${esc(a.name)}</h3><p>${esc(a.description || "")}</p><p class="kit-actions">${farmButton(a.name, "item")}</p></article>`).join("")}</div></section>`;
  }

  function renderCodex(opts) {
    const rootEl = $("codex-root");
    if (!rootEl) return;
    const jump = (opts && opts.jump) || "";
    const jumpParts = jump.split("/").filter(Boolean);
    let section = state.codexSection || "enemies";
    const jumpSection = { enemy: "enemies", node: "nodes", quest: "quests", artifact: "artifacts" }[jumpParts[0]];
    if (jumpSection) {
      section = jumpSection;
      state.codexSection = section;
    }
    const q = state.codexQ || "";
    const needle = q.toLowerCase().trim();
    /* Candidate #29 (owner-approved): the hub prints the true total
       and per-section counts, counted from the loaded data itself
       never a number carried in from anywhere else. */
    const codexCounts = {
      enemies: ((state.enemies || {}).enemies || []).length,
      nodes: ((state.nodes || {}).nodes || []).length,
      quests: ((state.quests || {}).quests || []).length,
      artifacts: ((state.artifacts || {}).items || []).length,
      syndicates: ((state.syndicates || {}).syndicates || []).length,
      vendors: ((state.vendors || {}).vendors || []).length
    };
    const codexTotal = codexCounts.enemies + codexCounts.nodes + codexCounts.quests + codexCounts.artifacts + codexCounts.syndicates + codexCounts.vendors;
    const tabs = [["enemies", "Enemies"], ["nodes", "Nodes"], ["quests", "Quests"], ["artifacts", "Artifacts"], ["syndicates", "Syndicates"], ["vendors", "Vendors"]]
      .map(([id, label]) => `<button type="button" class="chip" data-codex-section="${id}" aria-pressed="${section === id ? "true" : "false"}">${label} (${codexCounts[id].toLocaleString("en-US")})</button>`).join("");
    let body = "";
    if (section === "enemies") {
      const allEnemies = ((state.enemies || {}).enemies || []);
      const list = allEnemies.filter((e) => {
        if (!needle) return true;
        const hay = [e.name, e.faction || "", e.description || "", enemyVariantLabel(e, allEnemies)].join(" ").toLowerCase();
        return hay.includes(needle);
      })
        .sort((a, b) => a.name.localeCompare(b.name));
      body = `<div class="chip-row">${list.map((e) => { const v = enemyVariantLabel(e, allEnemies); return `<button type="button" class="chip" data-enemy="${esc(e.name)}" data-enemy-idx="${allEnemies.indexOf(e)}">${esc(e.name)}${v ? ` · ${esc(v)}` : ""}${e.faction ? ` · ${esc(e.faction)}` : ""}${(e.drops || []).length ? ` · ${(e.drops || []).length} drops` : ""}</button>`; }).join("") || "<p class='muted'>No enemies match that filter.</p>"}</div>`;
    } else if (section === "nodes") {
      const list = ((state.nodes || {}).nodes || []).filter((n) => !needle || n.name.toLowerCase().includes(needle) || (n.planet || "").toLowerCase().includes(needle))
        .sort((a, b) => (a.planet || "").localeCompare(b.planet || "") || a.name.localeCompare(b.name));
      const byPlanet = {};
      list.forEach((n) => { (byPlanet[n.planet || "Unknown"] = byPlanet[n.planet || "Unknown"] || []).push(n); });
      body = Object.keys(byPlanet).sort().map((p) => `<h3 class="farm-cat-title">${esc(p)}</h3><div class="week-grid">${byPlanet[p].map((n) => `<article class="week-card" id="node-${esc(slugify(n.name))}"><h3>${esc(n.name)}</h3><p>${esc(n.planet)}${n.faction ? ` · ${esc(n.faction)}` : ""}${Array.isArray(n.levels) && n.levels.length ? ` · Levels ${esc(n.levels.join(" to "))}` : ""}</p></article>`).join("")}</div>`).join("") || "<p class='muted'>No nodes match that filter.</p>";
    } else if (section === "artifacts") {
      /* Candidate #28 (owner-approved): the five Tektolyst Artifacts
         join the Codex. School, slots, and purchase cost come from
         the artifact records; the strike and its four nodes print at
         max rank. Each school's own Passive and Way-Bound ways are
         named from the wiki Focus tree (cross-checked against the
         site's Focus playbooks, which carry their effects). The
         records carry no pool-cost field. Focus ways no longer
         charge pool capacity — so no pool number is printed. */
      const SCHOOL_WAYS = {
        Madurai: { passive: ["Phoenix Talons", "Power Transfer"], wayBound: ["Inner Gaze", "Eternal Gaze"] },
        Vazarin: { passive: ["Mending Unity", "Mending Soul"], wayBound: ["Enduring Tides", "Rejuvenating Tides"] },
        Naramon: { passive: ["Power Spike", "Affinity Spike"], wayBound: ["Mind Step", "Far Sling"] },
        Unairu: { passive: ["Poise", "Stone Skin"], wayBound: ["Last Gasp", "Vengeance"] },
        Zenurik: { passive: ["Energy Pulse", "Inner Might"], wayBound: ["Void Siphon", "Void Flow"] }
      };
      const list = ((state.artifacts || {}).items || []).filter((a) => {
        if (!needle) return true;
        const hay = [a.name, a.school || "", a.type || "", (a.strike || {}).name || ""].join(" ").toLowerCase();
        return hay.includes(needle);
      }).sort((a, b) => a.name.localeCompare(b.name));
      body = `<div class="week-grid">${list.map((a) => {
        const ways = SCHOOL_WAYS[a.school] || { passive: [], wayBound: [] };
        const cost = (a.cost || []).map((c) => `${c.amount} ${esc(c.item)}`).join(", ");
        const strikeTop = a.strike && a.strike.ranks && a.strike.ranks.length ? a.strike.ranks[a.strike.ranks.length - 1] : "";
        const nodeLines = (a.nodes || []).map((n) => `<dt>${esc(n.name)}</dt><dd>${esc(n.ranks && n.ranks.length ? n.ranks[n.ranks.length - 1] : "")}</dd>`).join("");
        return `<article class="week-card" id="artifact-${esc(a.slug)}">
          <span class="group-tag">Tektolyst Artifact · ${esc(a.school)}</span>
          <h3>${esc(a.name)}</h3>
          <p>${esc(a.intro || "")}</p>
          <dl class="kv">
            <dt>School</dt><dd>${esc(a.school)}</dd>
            <dt>Type</dt><dd>${esc(a.type || "")}</dd>
            <dt>Slots</dt><dd>${esc(a.slots || "")}</dd>
            ${cost ? `<dt>Cost</dt><dd>${cost}, from ${esc(a.fastest || "Marie Leroux")}</dd>` : ""}
            ${a.strike ? `<dt>Tauron Strike</dt><dd><b>${esc(a.strike.name)}</b>. ${esc(strikeTop)}</dd>` : ""}
            ${nodeLines}
            ${ways.passive.length ? `<dt>${esc(a.school)} Passive ways</dt><dd>${ways.passive.map(esc).join(", ")}</dd>` : ""}
            ${ways.wayBound.length ? `<dt>${esc(a.school)} Way-Bound ways</dt><dd>${ways.wayBound.map(esc).join(", ")}</dd>` : ""}
          </dl>
          <p><a class="act" href="#artifact/${esc(a.slug)}">Open the artifact page</a></p>
        </article>`;
      }).join("") || "<p class='muted'>No artifacts match that filter.</p>"}</div>`;
    } else if (section === "syndicates") {
      /* Candidate #66 (owner-approved): syndicates join the Codex
         with the rank names from their own records. the ladder each
         record carries, in rank order. and each card opens the
         syndicate's full offering table (prices and unlock ranks) in
         the drawer. The records carry no standing-cost-per-rank or
         daily-cap fields, so no cost or cap numbers are printed;
         inventing them would be worse than the gap. Fornax Alliance
         prints exactly the five ranks its record carries (Curiosity,
         Feature, Headliner, Celebrity, Blockbuster. DE's Update 45
         notes give the same five); a sixth "Exalted" rank appears in
         no record on file, so it is not printed. */
      const list = ((state.syndicates || {}).syndicates || []).filter((o) => !needle || o.name.toLowerCase().includes(needle))
        .sort((a, b) => a.name.localeCompare(b.name));
      body = `<div class="week-grid">${list.map((o) => {
        const ranks = o.ladder ? Object.entries(o.ladder).sort((x, y) => x[1] - y[1]).map(([title, rank]) => `${rank} · ${esc(title)}`).join(" &nbsp; ") : "";
        return `<article class="week-card"><span class="group-tag">Syndicate</span><h3>${esc(o.name)}</h3>
          ${ranks ? `<p>Ranks: ${ranks}</p>` : ""}
          <p class="muted">${(o.offerings || []).length} offerings</p>
          <p><button type="button" class="act" data-syn-org="${esc(o.name)}">See offerings and prices</button></p></article>`;
      }).join("") || "<p class='muted'>No syndicates match that filter.</p>"}</div>`;
    } else if (section === "vendors") {
      /* Candidates #71/#75 (owner-approved): the vendor pages join
         the Codex. every vendor in the wiki vendor data module, what
         each sells and what it costs, pulled 2026-12-29. Each card
         opens the vendor's full stock table in the drawer. Only what
         the record carries is printed: a vendor with no rank list in
         the record shows none. */
      const list = ((state.vendors || {}).vendors || []).filter((o) => !needle || o.name.toLowerCase().includes(needle) || (o.type || "").toLowerCase().includes(needle))
        .sort((a, b) => a.name.localeCompare(b.name));
      body = `<div class="week-grid">${list.map((o) => {
        return `<article class="week-card"><span class="group-tag">${esc(o.type || "Vendor")}</span><h3>${esc(o.name)}</h3>
          ${o.currency ? `<p>Takes: ${esc(o.currency)}</p>` : ""}
          ${(o.ranks || []).length ? `<p>Ranks: ${o.ranks.map((r) => esc(r)).join(" · ")}</p>` : ""}
          <p class="muted">${(o.offerings || []).length} things for sale</p>
          <p><button type="button" class="act" data-vendor-org="${esc(o.name)}">See stock and prices</button></p></article>`;
      }).join("") || "<p class='muted'>No vendors match that filter.</p>"}</div>`;
    } else {
      const list = ((state.quests || {}).quests || []).filter((x) => !needle || x.name.toLowerCase().includes(needle) || (x.description || "").toLowerCase().includes(needle))
        .sort((a, b) => a.name.localeCompare(b.name));
      body = `<div class="week-grid">${list.map((x) => `<article class="week-card" id="quest-${esc(slugify(x.name))}"><span class="group-tag">${esc(x.type || "Quest")}</span><h3>${esc(x.name)}</h3><p>${esc(x.description || "")}</p>${x.requirement ? `<p><b>Do these first:</b> ${esc(x.requirement)}</p>` : ""}</article>`).join("") || "<p class='muted'>No quests match that filter.</p>"}</div>`;
    }
    rootEl.innerHTML = `<h1 class="section-title">Codex</h1>
      <p class="lead">Every enemy, mission node, quest, Tektolyst Artifact, syndicate, and vendor the site carries data for: enemy drop lists, node factions and levels, quest briefings, the artifacts' schools, costs, strikes, and ways, each syndicate's ranks and offerings, and each vendor's stock and prices. ${codexTotal.toLocaleString("en-US")} entries in all.</p>
      <div class="list-tools">
        <input class="search" id="codex-search" data-codex-q type="search" placeholder="Search enemies, nodes, quests, artifacts, syndicates, vendors" aria-label="Search enemies, nodes, quests, artifacts, syndicates, vendors" value="${esc(q)}" autocomplete="off">
        <div class="chips">${tabs}</div>
      </div>
      ${body}`;
    if (!rootEl.dataset.codexBound) {
      rootEl.dataset.codexBound = "1";
      rootEl.addEventListener("click", (ev) => {
        const sec = ev.target.closest("[data-codex-section]");
        if (sec) { state.codexSection = sec.dataset.codexSection; renderCodex(); return; }
        const en = ev.target.closest("[data-enemy]");
        if (en) { enemyDrawer(en.dataset.enemy, en.dataset.enemyIdx != null ? Number(en.dataset.enemyIdx) : null); }
      });
      rootEl.addEventListener("input", (ev) => {
        if (ev.target.matches("[data-codex-q]")) { state.codexQ = ev.target.value; renderCodex(); const el = $("codex-search"); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }
      });
    }
    if (jump && !jumpSection) {
      rootEl.insertAdjacentHTML("afterbegin", `<p class="error">That Codex page was not found. <a href="#codex">Open the Codex</a> and search from there.</p>`);
    } else if (jumpParts[1]) {
      const slug = jumpParts[1];
      const found = section === "enemies"
        ? ((state.enemies || {}).enemies || []).some((e) => slugify(e.name) === slug)
        : section === "nodes"
          ? ((state.nodes || {}).nodes || []).some((n) => slugify(n.name) === slug)
          : ((state.quests || {}).quests || []).some((x) => slugify(x.name) === slug);
      if (!found) rootEl.insertAdjacentHTML("afterbegin", `<p class="error">That Codex entry was not found. <a href="#codex">Open the Codex</a> and search from there.</p>`);
      requestAnimationFrame(() => setTimeout(() => {
        if (section === "enemies") {
          const allE = ((state.enemies || {}).enemies || []);
          const rec = allE.find((e) => slugify(e.name) === slug);
          if (rec) enemyDrawer(rec.name, allE.indexOf(rec));
        } else {
          const target = document.getElementById((section === "nodes" ? "node-" : "quest-") + slug);
          if (target) target.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 60));
    }
    if (window.WFImages) window.WFImages.bind(rootEl);
  }

  function renderMechanics(opts) {
    const rootEl = $("mechanics-root");
    if (!rootEl) return;
    const data = state.mechanics || { playbooks: [] };
    const q = ((opts && opts.q != null ? opts.q : state.mechQ) || "").toLowerCase().trim();
    state.mechQ = q;
    const books = (data.playbooks || []).filter((p) => {
      if (!q) return true;
      return [p.title, p.summary, ...(p.aliases || []), ...(p.body || [])].join(" ").toLowerCase().includes(q);
    });
    const cards = books.map((p) => `<article class="mech-card" id="mech-${esc(p.id)}">
      <h3>${esc(p.title)}</h3>
      <p>${esc(p.summary)}</p>
      ${(p.body || []).map((line) => `<p class="muted">${esc(line)}</p>`).join("")}
      <div class="farm-loot-row">${(p.builds || []).map((b) => `<a class="act" href="${esc(b.href)}">${esc(b.label)}</a>`).join("")}</div>
    </article>`).join("");
    rootEl.innerHTML = `<h1 class="section-title">Mechanics & Broken Synergies</h1>
      <p class="lead">Plain-English playbooks for Update 45 armor, Toxin, shield gating, Overguard, and the synergies that still work.</p>
      <input class="search" id="mechanics-search" data-mech-q type="search" placeholder="Search mechanics" aria-label="Search mechanics" value="${esc(state.mechQ)}" autocomplete="off">
      ${calculatorHtml()}
      <div class="mech-grid">${cards || "<p class='muted'>No mechanics match that search.</p>"}</div>`;
    bindCalculator(rootEl);
    const jump = opts && opts.jump;
    if (jump) {
      const target = document.getElementById("mech-" + jump) || (jump === "armor-calc" ? document.getElementById("armor-calc") : null);
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      else rootEl.insertAdjacentHTML("afterbegin", `<p class="error">That mechanics page was not found. <a href="#mechanics">Open the Mechanics list</a> and search from there.</p>`);
    }
  }

  function armorDR(armor) {
    const a = Math.max(0, Number(armor) || 0);
    if (a <= 0) return 0;
    return 0.9 * Math.sqrt(a / 2700);
  }

  function pct(n) {
    return (n * 100).toFixed(2) + "%";
  }

  function calculatorHtml() {
    const heatArmor = 1350;
    const corrArmor = 540;
    return `<section class="calc-card" id="armor-calc">
      <h3>Live Armor & Eximus Breakpoint Calculator</h3>
      <p class="muted">Jade Shadows formula: damage reduction = 90% × √(armor / 2700). Level 9999 Eximus reference: 12,418,719.93 Overguard and 14,660,000 Health.</p>
      <div class="calc-grid">
        <label>Base armor <input class="search" id="calc-armor" type="number" min="0" step="1" value="2700"></label>
        <label>Strip % <input class="search" id="calc-strip" type="number" min="0" max="100" step="1" value="50"></label>
      </div>
      <p class="calc-out" id="calc-out"></p>
      <ul class="modlist">
        <li>50% Heat strip = ${heatArmor.toLocaleString()} armor = <b data-heat-dr>${pct(armorDR(heatArmor))}</b> DR</li>
        <li>10 Corrosive stacks = ${corrArmor.toLocaleString()} armor = <b data-corr-dr>${pct(armorDR(corrArmor))}</b> DR</li>
        <li>Level 9999 Eximus Overguard: <b>12,418,719.93</b></li>
        <li>Level 9999 Eximus Health: <b>14,660,000</b></li>
      </ul>
    </section>`;
  }

  function bindCalculator(rootEl) {
    const armorEl = rootEl.querySelector("#calc-armor");
    const stripEl = rootEl.querySelector("#calc-strip");
    const out = rootEl.querySelector("#calc-out");
    if (!armorEl || !stripEl || !out) return;
    const run = () => {
      const base = Math.max(0, Number(armorEl.value) || 0);
      const strip = Math.min(100, Math.max(0, Number(stripEl.value) || 0));
      const remain = base * (1 - strip / 100);
      out.innerHTML = `Remaining armor <b>${remain.toLocaleString(undefined, { maximumFractionDigits: 2 })}</b> · Damage reduction <b data-calc-dr>${pct(armorDR(remain))}</b>`;
    };
    armorEl.addEventListener("input", run);
    stripEl.addEventListener("input", run);
    run();
  }

  function farmButton(name, kind) {
    if (!name) return "";
    return `<button type="button" class="farm-pill" data-farm-item="${esc(name)}" data-farm-kind="${esc(kind || "")}">Where to Farm</button>`;
  }

  function modChip(name, kind) {
    if (!name) return "";
    const k = kind || "mod";
    return `<button type="button" class="mod-chip" data-mod-detail="${esc(name)}" data-mod-kind="${esc(k)}">${img(name, "wf-thumb wf-thumb-xs")}<span>${esc(name)}</span></button>`;
  }

  function itemChip(name, kind) {
    if (!name) return "";
    return `<button type="button" class="item-chip" data-farm-item="${esc(name)}" data-farm-kind="${esc(kind || "item")}">${img(name, "wf-thumb wf-thumb-xs")}<span>${esc(name)}</span></button>`;
  }

  function enhanceBuildDom(rootEl) {
    if (!rootEl) return;
    rootEl.querySelectorAll(".bcard, .loadout-slot, .build").forEach((card) => {
      if (card.dataset.wave2 === "1") return;
      card.dataset.wave2 = "1";
      card.querySelectorAll(".modlist li").forEach((li) => {
        if (li.querySelector("[data-mod-detail]")) return;
        const raw = li.textContent.replace(/^\d+\.\s*/, "").replace(/\s*Where to Farm\s*/g, " ").replace(/\s+/g, " ").trim();
        const text = raw.replace(/\s*\(rank \d+ of \d+\)\s*$/, "").trim();
        if (!text || /^empty$/i.test(text)) return;
        const helmLine = text.match(/^Helminth:\s*(.+)$/i);
        if (helmLine) {
          li.innerHTML = `${esc(text)} ${farmButton(helminthName(helmLine[1]), "helminth")}`;
          return;
        }
        const slotLine = text.match(/^(Aura \/ stance|Exilus):\s*(.+)$/i);
        if (slotLine) {
          li.innerHTML = `${esc(slotLine[1])}: ${modChip(slotLine[2], "mod")} ${farmButton(slotLine[2], "mod")}`;
          return;
        }
        const rank = (raw.match(/\(rank \d+ of \d+\)/) || [""])[0];
        li.innerHTML = `${modChip(text, "mod")} ${rank ? `<span class="muted small">${esc(rank)}</span>` : ""} ${farmButton(text, "mod")}`;
      });
      card.querySelectorAll("dd").forEach((dd) => {
        if (dd.querySelector("[data-mod-detail], [data-farm-item]")) return;
        const dt = dd.previousElementSibling;
        const label = dt ? dt.textContent : "";
        const value = dd.textContent.trim();
        if (!value || value === "none listed") return;
        if (/^(Frame|Weapon|Aura|Stance|Exilus)$/i.test(label)) {
          const kind = /frame/i.test(label) ? "warframe" : /aura|stance|exilus/i.test(label) ? "mod" : "item";
          dd.innerHTML = kind === "mod" ? `${modChip(value, "mod")} ${farmButton(value, "mod")}` : `${itemChip(value, kind)} ${farmButton(value, kind)}`;
        } else if (/^Arcane/i.test(label)) {
          dd.innerHTML = value.split(/\s*,\s*/).map((n) => `${modChip(n, "arcane")} ${farmButton(n, "arcane")}`).join(" ");
        } else if (/^Helminth$/i.test(label)) {
          const donor = helminthName(value);
          dd.innerHTML = `${esc(value)} ${farmButton(donor, "helminth")}`;
        }
      });
      card.querySelectorAll(".kit-shards, .arcane-line").forEach((p) => {
        const text = p.textContent || "";
        if (/^Arcanes:/i.test(text)) {
          const names = text.replace(/^Arcanes:\s*/i, "").split(/\s*,\s*/).filter(Boolean);
          p.innerHTML = `Arcanes: ${names.map((n) => `${modChip(n, "arcane")} ${farmButton(n, "arcane")}`).join(" ")}`;
        }
      });
    });
    linkifyNames(rootEl);
    if (window.WFImages) window.WFImages.bind(rootEl);
  }

  function polarName(p) {
    return { V: "Madurai", D: "Vazarin", "-": "Naramon", "=": "Zenurik", R: "Unairu", Y: "Penjaga", U: "Umbra", "*": "Universal" }[p] || (p || "none");
  }

  let drawerOpener = null;
  function openDrawer(html) {
    const overlay = $("farm-drawer");
    const body = overlay && overlay.querySelector(".drawer-body");
    if (!overlay || !body) return;
    /* Candidate #25 (owner-approved): remember what had focus when
       the drawer opened, so closing returns the reader to the exact
       spot they came from instead of dropping focus at the top of
       the page. */
    drawerOpener = document.activeElement;
    body.innerHTML = html;
    overlay.hidden = false;
    overlay.setAttribute("aria-hidden", "false");
    document.body.classList.add("drawer-open");
    if (window.WFImages) window.WFImages.bind(overlay);
    const close = overlay.querySelector("[data-close-drawer]");
    if (close) close.focus();
  }

  function closeDrawer() {
    const overlay = $("farm-drawer");
    if (!overlay) return;
    overlay.hidden = true;
    overlay.setAttribute("aria-hidden", "true");
    document.body.classList.remove("drawer-open");
    if (drawerOpener && document.contains(drawerOpener) && drawerOpener.focus) drawerOpener.focus();
    drawerOpener = null;
  }

  const HELMINTH_DONORS = {
    "Airburst": "Zephyr", "Aquablades": "Yareli", "Astral Shell": "Sirius & Orion", "Banish": "Limbo",
    "Blood Altar": "Garuda", "Breach Surge": "Wisp", "Brightbonnet": "Nokko", "Chyrinka Pillar": "Qorvex",
    "Coil Horizon": "Gyre", "Condemn": "Harrow", "Dark Verse": "Dante", "Deadman's Hand": "Brysko",
    "Decoy": "Loki", "Defy": "Wukong", "Desiccation": "Inaros", "Dispensary": "Protea",
    "Eclipse": "Mirage", "Elemental Ward": "Chroma", "Ensnare": "Khora", "Evade": "Cyte-09",
    "Fire Blast": "Ember", "Fire Walker": "Nezha", "Fractured Blast": "Citrine", "Gloom": "Sevagoth",
    "Ice Wave": "Frost", "Jade Stars": "Sirius & Orion", "Larva": "Nidus", "Lull": "Baruuk",
    "Lycath's Hunt": "Voruna", "Mind Control": "Nyx", "Molt": "Saryn", "Neote": "Narin",
    "Nourish": "Grendel", "Null Star": "Nova", "Omamori": "Koumei", "Ophanim Eyes": "Jade",
    "Petrify": "Atlas", "Pillage": "Hildryn", "Pull": "Mag", "Pyrotechnics": "Temple",
    "Quiver": "Ivara", "Radial Blind": "Excalibur", "Reave": "Revenant", "Remedium": "Uriel",
    "Resonator": "Octavia", "Rest & Rage": "Equinox", "Roar": "Rhino", "Self Portrait": "Follie",
    "Sentient Wrath": "Caliban", "Shock": "Volt", "Shooting Gallery": "Mesa", "Shuriken": "Ash",
    "Silence": "Banshee", "Smite": "Oberon", "Spectrorage": "Gara", "Spellbind": "Titania",
    "Tempest Barrage": "Hydroid", "Terrify": "Nekros", "Tesla Nervos": "Vauban", "Tharros Strike": "Styanax",
    "Thermal Sunder": "Gauss", "Vial Rush": "Lavos", "Warcry": "Valkyr", "Webbed Embrace": "Oraxia",
    "Well of Life": "Trinity", "Wrathful Advance": "Kullervo", "Wyrd Scythes": "Dagath", "Xata's Whisper": "Xaku"
  };

  function helminthName(value) {
    return String(value || "").split(/\s+(?:over|in place of)\s+/i)[0].replace(/\.$/, "").trim();
  }

  function helminthDrawer(ability) {
    ability = helminthName(ability);
    const donor = HELMINTH_DONORS[ability];
    if (!donor) {
      const stats = (state.drops && state.drops.stats) || { mods: {}, arcanes: {} };
      const modRec = (stats.mods || {})[ability];
      const arcRec = (stats.arcanes || {})[ability];
      if (modRec || arcRec) {
        const kind = arcRec ? "arcane" : "mod";
        openDrawer(`<h3 id="drawer-title">${esc(ability)}</h3>
          <p><b>${esc(ability)}</b> is not a Helminth donor ability. It is an ${kind === "arcane" ? "arcane" : "augment mod"} that a build lists next to its Helminth choice, so there is no donor Warframe for it.</p>
          <p class="kit-actions">${modChip(ability, kind)} ${farmButton(ability, kind)}</p>
          <p><a class="act" href="#find-by-mod">Find builds by mod, arcane, or Helminth</a></p>`);
      } else {
        openDrawer(`<h3 id="drawer-title">${esc(ability)}</h3>
          <p><b>${esc(ability)}</b> is not a Helminth donor ability, and the site carries no mod or arcane record under this name, so there is no donor Warframe or farm source to show for it.</p>
          <p><a class="act" href="#find-by-mod">Find builds by mod, arcane, or Helminth</a></p>`);
      }
      return;
    }
    openDrawer(`<h3 id="drawer-title">${esc(ability)} (Helminth)</h3>
      ${img(ability, "wf-thumb wf-thumb-lg")}
      <p><b>${esc(ability)}</b> is ${esc(donor)}'s ability, unlocked for every Warframe through the Helminth.</p>
      <dl class="kv">
        <dt>Donor</dt><dd>${esc(donor)}</dd>
        <dt>How to unlock it</dt><dd>Install the Helminth Segment in your Orbiter (from Son on Deimos, after the Heart of Deimos quest), then sacrifice a non-Prime copy of ${esc(donor)} to the Helminth. The sacrifice consumes that copy and unlocks ${esc(ability)} for infusion onto any Warframe.</dd>
        <dt>Cost to infuse</dt><dd>Helminth resources (secretions from materials fed to the Helminth), paid per infusion. The infused ability replaces one chosen ability slot until removed.</dd>
      </dl>
      <p class="kit-actions">
        <button type="button" class="act" data-farm-item="${esc(donor)}" data-farm-kind="warframe">Where to Farm: ${esc(donor)}</button>
        <a class="act" href="#warframe/${esc(slugify(donor))}">Open the ${esc(donor)} ladder</a>
        <a class="act" href="#find-by-mod?helminth=${encodeURIComponent(ability)}">See all builds using ${esc(ability)}</a>
      </p>`);
  }

  const LINK_STOP = new Set(["Credits", "Relics", "Chips", "Overview", "Juice", "Kuva", "Focus"]);
  let linkDict = null;

  function buildLinkDict() {
    const map = new Map();
    const drops = state.drops || { items: {}, stats: { mods: {}, arcanes: {} } };
    Object.keys(dropItemsByName()).forEach((n) => map.set(n, "item"));
    ((state.farming && state.farming.resources) || []).forEach((r) => { if (!map.has(r.name)) map.set(r.name, "item"); });
    Object.keys((drops.stats && drops.stats.arcanes) || {}).forEach((n) => map.set(n, "arcane"));
    Object.keys((drops.stats && drops.stats.mods) || {}).forEach((n) => map.set(n, "mod"));
    Object.keys((state.relics && state.relics.relics) || {}).forEach((n) => { if (!map.has(n)) map.set(n, "relic"); });
    ["Crimson", "Azure", "Amber", "Topaz", "Violet", "Emerald", "Coalescent"].forEach((c) => {
      map.set(c + " Archon Shard", "shard");
      map.set("Tauforged " + c + " Archon Shard", "shard");
    });
    const names = [...map.keys()].filter((n) => n && n.length >= 4 && !LINK_STOP.has(n))
      .sort((a, b) => b.length - a.length);
    if (!names.length) return null;
    const escRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp("(?<![A-Za-z0-9])(" + names.map(escRe).join("|") + ")(?![A-Za-z0-9])", "g");
    return { map, re };
  }

  function linkifyNames(rootEl) {
    if (!rootEl || !rootEl.querySelectorAll) return;
    if (!linkDict) linkDict = buildLinkDict();
    if (!linkDict) return;
    const { map, re } = linkDict;
    const skipTags = new Set(["A", "BUTTON", "INPUT", "TEXTAREA", "SELECT", "SCRIPT", "STYLE", "H1", "H2", "H3", "H4", "H5", "H6", "SVG"]);
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || node.nodeValue.length < 4) return NodeFilter.FILTER_REJECT;
        let el = node.parentElement;
        while (el && el !== rootEl) {
          if (skipTags.has(el.tagName)) return NodeFilter.FILTER_REJECT;
          if (el.hasAttribute && (el.hasAttribute("data-mod-detail") || el.hasAttribute("data-farm-item"))) return NodeFilter.FILTER_REJECT;
          /* Prose containers stay unlinked: farming cards, their best /
             backup blocks, and drawer bodies are ordinary description
             text, so a frame or item named in passing (Baruuk in a
             fishing tip, Longwinder in a bait note) must not turn into a
             farm button. Deliberate links live in the curated fields
             chips, buttons and loot rows — which render as real controls. */
          if (el.classList && (el.classList.contains("az-bar") || el.classList.contains("chips") || el.classList.contains("farm-loot-row") || el.classList.contains("farm-card") || el.classList.contains("farm-best") || el.classList.contains("farm-alts") || el.classList.contains("drawer-body"))) return NodeFilter.FILTER_REJECT;
          el = el.parentElement;
        }
        re.lastIndex = 0;
        return re.test(node.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    const targets = [];
    while (walker.nextNode()) targets.push(walker.currentNode);
    targets.forEach((node) => {
      const text = node.nodeValue;
      re.lastIndex = 0;
      if (!re.test(text)) return;
      re.lastIndex = 0;
      const frag = document.createDocumentFragment();
      let last = 0;
      let m;
      re.lastIndex = 0;
      while ((m = re.exec(text)) !== null) {
        if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
        const name = m[1];
        const kind = map.get(name);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "name-link";
        btn.textContent = name;
        if (kind === "mod") { btn.dataset.modDetail = name; btn.dataset.modKind = "mod"; }
        else if (kind === "arcane") { btn.dataset.modDetail = name; btn.dataset.modKind = "arcane"; }
        else if (kind === "relic") { btn.dataset.relicDetail = name; }
        else if (kind === "shard") { btn.dataset.farmItem = "Archon Shard"; btn.dataset.farmKind = "item"; }
        else { btn.dataset.farmItem = name; btn.dataset.farmKind = "item"; }
        frag.appendChild(btn);
        last = m.index + name.length;
      }
      if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
      node.parentNode.replaceChild(frag, node);
    });
  }

  function cleanName(name) {
    return String(name || "").replace(/\s*Where to Farm\s*/gi, " ").replace(/\s+/g, " ").trim();
  }

  function statBlockHtml(name) {
    const stats = (state.drops && state.drops.stats) || {};
    const fr = (stats.frames || {})[name];
    if (fr) {
      const rows = [["Health", fr.health], ["Shield", fr.shield], ["Armor", fr.armor],
        ["Energy", fr.power], ["Sprint speed", fr.sprintSpeed], ["Mastery rank", fr.masteryReq]]
        .filter((r) => r[1] != null).map((r) => `<dt>${r[0]}</dt><dd>${esc(r[1])}</dd>`).join("");
      /* Frame records are rank 0 values (the same figures the game's
         own data export carries); say so on the block, since a rank 30
         frame's health, shields and energy are higher in play. */
      return `<p class="muted">Base stats at rank 0</p><dl class="kv">${rows}</dl>${fr.passive ? `<p><b>Passive:</b> ${esc(fr.passive)}</p>` : ""}`;
    }
    const wp = (stats.weapons || {})[name];
    if (wp) {
      const dmg = wp.damage ? Object.entries(wp.damage).filter(([k, v]) => k !== "total" && v).map(([k, v]) => `${v} ${k}`).join(", ") : "";
      /* The speed stat is Attack speed on a melee weapon and Fire rate
         on a gun. The record's own type decides ("Melee", "Arch-Melee");
         an exalted weapon carries no melee type of its own, so its own
         melee-only stats (combo duration, follow through) decide there. */
      const meleeSpeed = wp.type === "Melee" || wp.type === "Arch-Melee" || wp.comboDuration != null || wp.followThrough != null;
      const rows = [["Damage", dmg || wp.totalDamage], ["Critical chance", wp.criticalChance != null ? Math.round(wp.criticalChance * 100) + "%" : null],
        ["Critical multiplier", wp.criticalMultiplier], ["Status chance", wp.procChance != null ? Math.round(wp.procChance * 100) + "%" : null],
        [meleeSpeed ? "Attack speed" : "Fire rate", wp.fireRate], ["Magazine", wp.magazineSize], ["Reload", wp.reloadTime],
        ["Trigger", wp.trigger], ["Disposition", wp.disposition], ["Range", wp.range],
        ["Combo duration", wp.comboDuration], ["Follow through", wp.followThrough]]
        .filter((r) => r[1] != null && r[1] !== "").map((r) => `<dt>${r[0]}</dt><dd>${esc(r[1])}</dd>`).join("");
      /* Weapons with more than one attack record (an alt-fire, a
         charge shot, an explosion beside the impact) show every mode:
         the block above is the primary mode only, and pricing or
         judging the weapon on it alone hides the mode that often
         carries the build. */
      let modes = "";
      if (Array.isArray(wp.attacks) && wp.attacks.length > 1) {
        const modeRows = wp.attacks.map((a) => {
          const ad = a.damage ? Object.entries(a.damage).filter(([k, v]) => k !== "total" && v).map(([k, v]) => `${v} ${k}`).join(", ") : "";
          const bits = [[ad ? "Damage " + ad : null], [a.crit != null ? `Crit ${a.crit}%` : null], [a.mult != null ? `×${a.mult}` : null],
            [a.status != null ? `Status ${a.status}%` : null], [a.speed != null ? `${meleeSpeed ? "Attack speed" : "Fire rate"} ${a.speed}` : null]]
            .map((b) => b[0]).filter(Boolean).join(" · ");
          return `<li><b>${esc(a.name || "Attack")}</b>. ${esc(bits)}</li>`;
        }).join("");
        modes = `<p class="muted">Fire modes</p><ul class="modlist">${modeRows}</ul>`;
      }
      return rows ? `<p class="muted">Base stats</p><dl class="kv">${rows}</dl>${modes}` : "";
    }
    return "";
  }

  function statKindFor(name) {
    const stats = (state.drops && state.drops.stats) || {};
    if ((stats.mods || {})[name]) return "mod";
    if ((stats.arcanes || {})[name]) return "arcane";
    const lk = String(name || "").toLowerCase();
    if (Object.keys(stats.mods || {}).some((k) => k.toLowerCase() === lk)) return "mod";
    if (Object.keys(stats.arcanes || {}).some((k) => k.toLowerCase() === lk)) return "arcane";
    return null;
  }

  /* Candidate #17 (owner-approved): a drop record can carry a dozen
     or more sources (the largest carries 173). Show the lead source
     and fold the full list behind one "All sources" expand instead of
     printing every line. Short lists (three or fewer) print whole. */
  /* Candidate #94 (owner-approved): turn a stored drop chance into
     plain runs. one short line, computed from the chance on the
     entry itself, never estimated from anywhere else. */
  function runsLine(chance) {
    const c = Number(chance);
    if (!Number.isFinite(c) || c <= 0) return "";
    const runs = Math.max(1, Math.round(100 / c));
    return `about ${runs.toLocaleString("en-US")} run${runs === 1 ? "" : "s"} on average`;
  }

  function detailHasChance(detail, chance) {
    if (chance == null || detail == null) return false;
    const n = String(chance).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp("(^|[^0-9.])" + n + "\\s*%").test(String(detail));
  }

  function sourceLine(s) {
    const detail = s.detail || s.kind || "";
    const chance = s.chance;
    const showChance = chance != null && Number(chance) > 0;
    const chanceBit = showChance
      ? `${detailHasChance(detail, chance) ? "" : ` · ${esc(chance)}%`} · ${runsLine(chance)}`
      : "";
    return `<li><b>${esc(s.place)}</b>. ${esc(detail)}${s.rotation ? " · rotation " + esc(s.rotation) : ""}${chanceBit}</li>`;
  }

  function fastestPlaceSources(sources, fastest) {
    const want = String(fastest || "").trim();
    if (want) {
      const exact = sources.filter((s) => String(s.place || "").trim() === want);
      if (exact.length) return exact;
    }
    const first = sources[0] && String(sources[0].place || "").trim();
    if (!first) return sources.slice(0, 1);
    return sources.filter((s) => String(s.place || "").trim() === first);
  }

  function sourcesHtml(sources, fastest) {
    if (!sources || !sources.length) return "";
    if (sources.length <= 3) return `<ul class="modlist">${sources.map(sourceLine).join("")}</ul>`;
    const preview = fastestPlaceSources(sources, fastest);
    return `<ul class="modlist">${preview.map(sourceLine).join("")}</ul><details class="all-sources"><summary>All sources (${sources.length})</summary><ul class="modlist">${sources.map(sourceLine).join("")}</ul></details>`;
  }

  function farmDrawer(name) {
    name = cleanName(name);
    if (/^(Tauforged )?(Crimson|Azure|Amber|Topaz|Violet|Emerald|Coalescent) Archon Shard/.test(name || "") && !lookupDrop(dropKeyFor(name))) name = "Archon Shard";
    if (!lookupDrop(dropKeyFor(name)) && /^(Tauforged )?(Crimson|Azure|Amber|Topaz|Violet|Emerald): /.test(name || "")) name = "Archon Shard";
    if (/ Incarnon$/.test(name || "") && !lookupDrop(dropKeyFor(name))) name = name.replace(/ Incarnon$/, "");
    const farm = lookupFarm(name);
    let drop = lookupDrop(dropKeyFor(name));
    let abilityTitle = false;
    if (!drop && !farm && state.drops && state.drops.stats && Array.isArray(state.drops.stats.abilities)) {
      const ab = state.drops.stats.abilities.find((a) => cleanName(a.name) === name);
      if (ab && ab.frame === "Helminth") {
        drop = { name, fastest: "Unlocked from the Helminth itself as it gains Metamorphosis ranks", sources: [{ kind: "note", place: "Helminth (Orbiter)", detail: "One of the Helminth's own abilities, unlocked as the Helminth gains Metamorphosis ranks from feeding and subsuming. It is not farmed from a Warframe. Once unlocked, any Warframe can equip it through the Helminth." }] };
        abilityTitle = true;
      } else if (ab && ab.frame) {
        const frameDrop = lookupDrop(dropKeyFor(ab.frame)) || lookupDrop(dropKeyFor(String(ab.frame).replace(/ Prime$/, "")));
        if (frameDrop) { drop = frameDrop; abilityTitle = true; }
      }
    }
    const title = abilityTitle ? name : ((farm && farm.name) || (drop && drop.name) || name);
    const sources = (drop && drop.sources) || [];
    const farmBlock = farm ? `${bestBlock(farm)}
      <p class="muted farm-alts-title">Backup choices</p>
      ${altList(farm)}
      ${farm.tips ? `<p class="muted">Pro tips / boosters</p>
      <p>${esc(farm.tips || "")}</p>` : ""}
      <p><a class="act" href="${esc(farmHref(farm.id))}">Open farming card</a></p>` : "";
    const vendorHtml = vendorBlockHtml(title, name);
    const src = sources.length
      ? sourcesHtml(sources, drop && drop.fastest)
      : farm
        ? `<p class="muted">Drop locations and methods are on the farming card above.</p>`
        : drop && drop.fastest
          ? `<p class="muted">Fastest path: ${esc(drop.fastest)}. Full source list is not stored for this name yet.</p>`
          : vendorHtml
            ? `<p class="muted">No drop location is stored for this name yet. It is sold by the vendors below.</p>`
            : `<p class="muted">No farmed or vendor source is stored for this name yet. It is earned or built by another path. The Farming tab and Find by Mod cover everything this site can source.</p><p><a class="act" href="#farming">Open Farming</a> <a class="act" href="#find-by-mod">Find builds that use it</a></p>`;
    openDrawer(`<h3 id="drawer-title">Where to Farm: ${esc(title)}</h3>
      ${img(title, "wf-thumb wf-thumb-lg")}
      ${statBlockHtml(title)}
      ${farmBlock}
      <p class="muted">Fastest path: ${esc((drop && drop.fastest) || (farm && ((farm.best && farm.best.method) || farm.fastest)) || "See sources")}</p>
      ${drop && drop.steelPath ? `<p class="muted"><b>Steel Path vs Normal:</b> ${esc(drop.steelPath)}</p>` : ""}
      ${src}
      ${vendorHtml}
      ${drop && drop.href ? (String(drop.href).startsWith("http") ? `<p><a class="act" href="${esc(drop.href)}" target="_blank" rel="noopener">Open the wiki page</a></p>` : (String(drop.href).startsWith("#find-by-mod") && statKindFor(drop.name) ? `<p><button type="button" class="act" data-mod-detail="${esc(drop.name)}" data-mod-kind="${esc(statKindFor(drop.name))}">Open on this site</button></p>` : `<p><a class="act" href="${esc(drop.href)}">Open on this site</a></p>`)) : ""}`);
  }

  function relicRec(name) {
    const all = (state.relics && state.relics.relics) || {};
    if (all[name]) return all[name];
    const key = Object.keys(all).find((k) => k.toLowerCase() === String(name || "").toLowerCase());
    return key ? all[key] : null;
  }

  function relicStatus(rec) {
    if (!rec) return "";
    if ((rec.sources && rec.sources.length) || rec.dropsNow) return "Dropping now";
    if (rec.vaulted) return "Vaulted";
    return "Not currently dropping";
  }

  function dropKeyFor(itemName) {
    const items = dropItemsByName();
    if (items[itemName]) return itemName;
    const stripped = String(itemName || "").replace(/ Blueprint$/, "");
    if (items[stripped]) return stripped;
    const key = Object.keys(items).find((k) => k.toLowerCase() === String(itemName || "").toLowerCase());
    return key || itemName;
  }

  function relicRewardRows(rec) {
    return (rec.rewards || []).map((rw) => {
      const c = rw.chance || {};
      const key = dropKeyFor(rw.item);
      return `<tr>
        <td><button type="button" class="name-link" data-farm-item="${esc(key)}" data-farm-kind="item">${esc(rw.item)}</button></td>
        <td>${esc(rw.rarity || "")}</td>
        <td>${esc(c.Intact != null ? c.Intact + "%" : "")}</td>
        <td>${esc(c.Exceptional != null ? c.Exceptional + "%" : "")}</td>
        <td>${esc(c.Flawless != null ? c.Flawless + "%" : "")}</td>
        <td>${esc(c.Radiant != null ? c.Radiant + "%" : "")}</td>
      </tr>`;
    }).join("");
  }

  function relicSourcesHtml(rec) {
    const srcs = rec.sources || [];
    if (!srcs.length) {
      return rec.vaulted
        ? `<p class="muted">Vaulted${rec.vaultedIn ? " in update " + esc(rec.vaultedIn) : ""}. It does not drop from missions right now. It returns through Prime Resurgence and Baro Ki'Teer relic offerings.</p>`
        : `<p class="muted">No current mission source is listed for this relic. Watch Prime Resurgence and Baro Ki'Teer offerings.</p>`;
    }
    return `<ul class="modlist">${srcs.map((s) => `<li><b>${esc(s.place)}</b>. ${esc(s.detail || s.kind || "")}${s.chance != null ? " · " + esc(s.chance) + "%" : ""}</li>`).join("")}</ul>`;
  }

  /* Candidate #98 (owner-approved, narrow form): in a four-person
     squad where everyone runs the same relic at the same refinement,
     the chance at least one copy of a reward drops is
     1 - (1 - p)^4, from the stored per-refinement chance. Printed
     for Radiant, the refinement squads run together. */
  function squadChance(pct) {
    const p = Number(pct) / 100;
    if (!Number.isFinite(p) || p <= 0) return "";
    const squad = (1 - Math.pow(1 - p, 4)) * 100;
    return (Math.round(squad * 100) / 100).toLocaleString("en-US") + "%";
  }
  function relicSquadHtml(rec) {
    const rows = (rec.rewards || []).filter((rw) => rw.chance && rw.chance.Radiant != null).map((rw) =>
      `<tr><td>${esc(rw.item)}</td><td>${esc(rw.chance.Radiant)}%</td><td>${squadChance(rw.chance.Radiant)}</td></tr>`).join("");
    if (!rows) return "";
    return `<p class="muted">Four-person squad, everyone running this relic Radiant. The chance that at least one copy drops:</p>
      <table class="relic-table"><thead><tr><th>Reward</th><th>One run (Radiant)</th><th>Squad of 4</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function relicDrawer(name) {
    const rec = relicRec(name);
    if (!rec) { farmDrawer(name); return; }
    openDrawer(`<h3 id="drawer-title">${esc(rec.name)} Relic</h3>
      <dl class="kv">
        <dt>Era</dt><dd>${esc(rec.era)}</dd>
        <dt>Status</dt><dd>${esc(relicStatus(rec))}</dd>
        ${rec.primeLegends ? `<dt>Program</dt><dd>Prime Legends</dd>` : ""}
        ${rec.introduced ? `<dt>Introduced</dt><dd>${esc(rec.introduced)}</dd>` : ""}
        ${rec.fastest ? `<dt>Fastest source</dt><dd>${esc(rec.fastest)}</dd>` : ""}
      </dl>
      ${rec.primeLegends ? `<p class="muted">A Prime Legends relic: this classic Prime gear stays available. The relic drops on Perita and is also sold by Catulast in the World-Seeder Oasis.</p>` : ""}
      <p class="muted">Rewards by refinement. Tap a reward to see where else it comes from and what it builds.</p>
      <table class="relic-table">
        <thead><tr><th>Reward</th><th>Rarity</th><th>Intact</th><th>Exceptional</th><th>Flawless</th><th>Radiant</th></tr></thead>
        <tbody>${relicRewardRows(rec)}</tbody>
      </table>
      ${relicSquadHtml(rec)}
      <p class="muted">Where this relic drops</p>
      ${relicSourcesHtml(rec)}
      <p class="kit-actions">
        <a class="act" href="#relics/${esc(rec.slug)}">Open in the Relics list</a>
        <a class="act" href="#live">See open fissures</a>
      </p>`);
  }

  const RELIC_ERAS = ["Lith", "Meso", "Neo", "Axi", "Requiem", "Vanguard"];

  /* Candidate C104 (owner-approved, narrowed form): the 22 Prime
     Legends relics carry a primeLegends tag in the data (the relics
     whose only mission sources are the five Perita star-chart nodes,
     per DE's drop tables and DE's Prime Legends pages), shown as a
     badge on the list card and a Program row in the drawer, and the
     tag is searchable. The Catulast standing source on those relics
     rests on DE's Prime Legends page; no per-relic price or rank is
     printed because no record carries one. */
  function relicHay(rec) {
    return [rec.name, rec.era, relicStatus(rec), rec.primeLegends ? "prime legends" : "", ...(rec.rewards || []).map((r) => r.item)].join(" ").toLowerCase();
  }

  function renderRelics(opts) {
    const rootEl = $("relics-root");
    if (!rootEl) return;
    const all = Object.values((state.relics && state.relics.relics) || {});
    const q = (opts && opts.q != null ? opts.q : state.relicQ) || "";
    const era = (opts && opts.era != null ? opts.era : state.relicEra) || "";
    state.relicQ = q;
    state.relicEra = era;
    const needle = q.toLowerCase().trim();
    const shown = all.filter((r) => {
      if (era && r.era !== era) return false;
      if (!needle) return true;
      return relicHay(r).includes(needle);
    });
    const pills = [`<button type="button" class="chip" data-relic-era="" aria-pressed="${era ? "false" : "true"}">All eras (${all.length})</button>`]
      .concat(RELIC_ERAS.map((e) => {
        const n = all.filter((r) => r.era === e).length;
        return `<button type="button" class="chip" data-relic-era="${esc(e)}" aria-pressed="${era === e ? "true" : "false"}">${esc(e)} (${n})</button>`;
      })).join("");
    const card = (r) => `<article class="farm-card relic-card" id="relic-${esc(r.slug)}" data-relic-card="${esc(r.slug)}">
      <div class="farm-card-head">
        <div>
          <span class="group-tag">${esc(r.era)}</span>
          <h3>${esc(r.name)}</h3>
        </div>
      </div>
      <p><span class="farm-badge">${esc(relicStatus(r))}</span>${r.primeLegends ? ` <span class="farm-badge">Prime Legends</span>` : ""}${r.fastest ? ` <span class="muted">Fastest: ${esc(r.fastest)}</span>` : ""}</p>
      <table class="relic-table">
        <thead><tr><th>Reward</th><th>Rarity</th><th>Intact</th><th>Exceptional</th><th>Flawless</th><th>Radiant</th></tr></thead>
        <tbody>${relicRewardRows(r)}</tbody>
      </table>
      <p class="muted" style="margin:10px 0 6px">Where it drops</p>
      ${relicSourcesHtml(r)}
    </article>`;
    let cards;
    if (era) {
      cards = shown.slice().sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map(card).join("");
    } else {
      cards = RELIC_ERAS.map((e) => {
        const list = shown.filter((r) => r.era === e).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        if (!list.length) return "";
        return `<h3 class="farm-cat-title">${esc(e)} Era</h3>` + list.map(card).join("");
      }).join("");
    }
    rootEl.innerHTML = `<h1 class="section-title">Void Relics</h1>
      <p class="lead">Every Void Relic in the drop tables: what is inside it at each refinement, and where the relic itself drops. Tap any reward name for its own farming page.</p>
      <p class="muted">Relics tagged Prime Legends hold classic Prime gear that stays available: they drop on Perita and are sold by Catulast in the World-Seeder Oasis. Search "Prime Legends" to see only those.</p>
      <div class="list-tools">
        <input class="search" id="relics-search" data-relic-q type="search" placeholder="Search relics or a reward, e.g. Nikana Prime" aria-label="Search relics or a reward, e.g. Nikana Prime" value="${esc(q)}" autocomplete="off">
        <div class="chips">${pills}</div>
      </div>
      <div class="farm-grid">${cards || "<p class='muted'>No relics match that filter.</p>"}</div>`;
    if (window.WFImages) window.WFImages.bind(rootEl);
    linkifyNames(rootEl);
    const jump = (opts && opts.jump) || state.relicJump;
    if (jump) {
      state.relicJump = null;
      if (!all.some((r) => r.slug === jump)) {
        rootEl.insertAdjacentHTML("afterbegin", `<p class="error">That relic was not found. <a href="#relics">Open the Relics list</a> and search from there.</p>`);
      }
      const go = () => {
        const target = document.getElementById("relic-" + jump);
        if (!target) return;
        target.classList.add("farm-card-target");
        const header = document.getElementById("top-bar");
        const offset = (header ? header.getBoundingClientRect().height : 88) + 10;
        const top = window.scrollY + target.getBoundingClientRect().top - offset;
        window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
      };
      requestAnimationFrame(() => { setTimeout(go, 40); setTimeout(go, 220); });
    }
  }

  function drainAt(base, rank) {
    const b = Number(base);
    if (!Number.isFinite(b)) return null;
    return b + Number(rank || 0);
  }

  function capacityLine(base, maxRank) {
    const atMax = drainAt(base, maxRank);
    if (atMax == null) return "n/a";
    if (Number(base) < 0) return Math.abs(atMax) + " capacity granted at rank " + maxRank;
    return atMax + " drain at rank " + maxRank;
  }

  function modDrawer(name, kind) {
    name = cleanName(name);
    const stats = ((state.drops && state.drops.stats) || {})[kind === "arcane" ? "arcanes" : "mods"] || {};
    let statsKey = stats[name] ? name : null;
    if (!statsKey) {
      const lk = Object.keys(stats).find((k) => k.toLowerCase() === name.toLowerCase());
      if (lk) statsKey = lk;
    }
    const rec = statsKey ? stats[statsKey] : {};
    const hasStats = !!statsKey;
    const drop = lookupDrop(dropKeyFor(name));
    const maxRank = rec.maxRank != null ? rec.maxRank : ((rec.ranks || []).length ? rec.ranks.length - 1 : 0);
    const base = rec.baseDrain;
    const ranks = (rec.ranks || []).map((r) => `<li>Rank ${r.rank}: ${esc((r.text || "").replace(/\\n/g, " "))}</li>`).join("");
    const findHref = kind === "arcane"
      ? "#find-by-mod?arcane=" + encodeURIComponent(name)
      : "#find-by-mod?q=" + encodeURIComponent(name);
    openDrawer(`<h3 id="drawer-title">${esc(name)}</h3>
      ${img(name, "wf-thumb wf-thumb-lg")}
      ${hasStats ? `<dl class="kv">
        <dt>Type</dt><dd>${esc(rec.type || kind)}</dd>
        ${kind !== "arcane" ? `<dt>Polarity</dt><dd>${esc(polarName(rec.polarity))}</dd>
        <dt>${Number(base) < 0 ? "Base capacity bonus" : "Base drain"}</dt><dd>${esc(base != null ? Math.abs(base) : "n/a")}</dd>
        <dt>Max rank</dt><dd>${esc(maxRank)}</dd>
        <dt>${Number(base) < 0 ? "Max capacity bonus" : "Max drain"}</dt><dd>${esc(capacityLine(base, maxRank))}</dd>
        <dt>Capacity math</dt><dd>${Number(base) < 0 ? "Aura and stance mods grant capacity. Matching polarity doubles the bonus. Opposite polarity keeps 80% of the bonus." : "Matching polarity halves drain, rounded up. A mismatched polarity raises drain by 25%, rounded to the nearest whole number with halves up. Drain at rank R is base + R."}</dd>` : ""}
        ${rec.rarity ? `<dt>Rarity</dt><dd>${esc(rec.rarity)}</dd>` : ""}
      </dl>` : `<p class="muted">No stat data stored for this ${kind === "arcane" ? "arcane" : "mod"} yet.</p>`}
      <p>${esc(rec.description || "")}</p>
      ${ranks ? `<p class="muted">Rank-by-rank stats</p><ul class="modlist">${ranks}</ul>` : ""}
      <p class="muted">Where to farm</p>
      <p>${esc((drop && drop.fastest) || "See sources")}</p>
      ${sourcesHtml((drop && drop.sources) || [], drop && drop.fastest)}
      ${drop && drop.steelPath ? `<p class="muted"><b>Steel Path vs Normal:</b> ${esc(drop.steelPath)}</p>` : ""}
      <p class="kit-actions">
        <button type="button" class="act" data-farm-item="${esc(name)}" data-farm-kind="${esc(kind)}">Where to Farm</button>
        <a class="act" href="${esc(findHref)}">See all builds using this ${kind === "arcane" ? "arcane" : "mod"}</a>
      </p>`);
  }

  function namesOf(build) {
    const mods = [];
    if (build.top) mods.push(build.top);
    if (build.exilus) mods.push(build.exilus);
    (build.mods || []).forEach((m) => { if (m) mods.push(m); });
    return mods;
  }

  function upgradeHtml(prev, next, label) {
    if (!prev || !next) return "";
    const a = new Set(namesOf(prev));
    const b = new Set(namesOf(next));
    const added = [...b].filter((m) => !a.has(m));
    const removed = [...a].filter((m) => !b.has(m));
    const kept = [...b].filter((m) => a.has(m));
    const formaA = (prev.forma && prev.forma.total) || 0;
    const formaB = (next.forma && next.forma.total) || 0;
    /* Polarity codes print as polarity names, from the engine's own
       polarity map (D is Vazarin, U is Umbra, and so on). */
    const polName = (p) => ((root.WFEngine && root.WFEngine.POL && root.WFEngine.POL[p]) || {}).name || p || "None";
    const stepsA = ((prev.forma && prev.forma.steps) || []).map((s) => (s.mod || s.slot) + ": " + polName(s.pol || ""));
    const stepsB = ((next.forma && next.forma.steps) || []).map((s) => (s.mod || s.slot) + ": " + polName(s.pol || ""));
    const newPol = stepsB.filter((s) => !stepsA.includes(s));
    const arcA = new Set((prev.arcanes || []).filter(Boolean));
    const arcB = (next.arcanes || []).filter(Boolean);
    const newArcs = arcB.filter((x) => !arcA.has(x));
    const shardA = JSON.stringify(prev.shards || []);
    const shardB = JSON.stringify(next.shards || []);
    const why = [];
    if (added.length) why.push("New mods raise the stats this step is missing.");
    if (formaB > formaA) why.push("Extra Forma pays for the higher-drain mods.");
    if (newArcs.length) why.push("New arcanes are the jump in damage or energy.");
    if (shardA !== shardB) why.push("Archon Shards change at this step.");
    if (next.helminth && next.helminth !== prev.helminth) why.push("Helminth changes to " + next.helminth + ".");
    return `<section class="upgrade-panel" data-upgrade-panel>
      <h3 class="section-title">Compare Steps / What to Farm Next</h3>
      <p class="lead">${esc(label)}. Farm the new mods and arcanes before you spend the Forma.</p>
      <div class="upgrade-grid">
        <article class="upgrade-col"><h4>${esc(prev.title || "Previous")}</h4><p class="muted">${formaA} Forma</p></article>
        <article class="upgrade-col"><h4>${esc(next.title || "Next")}</h4><p class="muted">${formaB} Forma</p></article>
      </div>
      <p><b>Mods added</b></p>
      <div class="chip-row">${added.map((m) => modChip(m, "mod") + farmButton(m, "mod")).join("") || "<span class='muted'>None</span>"}</div>
      <p><b>Mods removed</b></p>
      <div class="chip-row">${removed.map((m) => modChip(m, "mod")).join("") || "<span class='muted'>None</span>"}</div>
      <p><b>Mods kept</b></p>
      <p class="muted">${esc(kept.join(", ") || "None")}</p>
      <p><b>Forma & polarity additions</b></p>
      <p>${formaB - formaA} Forma this step. ${newPol.length ? esc(newPol.join(", ")) : "No new polarity rows."}</p>
      <p><b>Arcane & Archon Shard upgrades</b></p>
      <div class="chip-row">${newArcs.map((m) => modChip(m, "arcane") + farmButton(m, "arcane")).join("") || "<span class='muted'>No new arcanes</span>"}</div>
      <p class="muted">${shardA !== shardB ? "Shards change on this step: " + esc((root.WFUI && root.WFUI.shardSetLines ? root.WFUI.shardSetLines(next.shards || []).map((l) => l.text) : (next.shards || []).map((s) => root.WFUI ? root.WFUI.formatShard(s) : (s.tau ? "Tauforged " : "") + s.color + " " + s.bonus)).join(", ")) : "Shards stay the same."}</p>
      <p><b>Why this upgrade matters</b></p>
      <p>${esc(why.join(" ") || "This step is a capacity or rank cleanup toward the next Forma count.")}</p>
    </section>`;
  }

  function mountUpgrade(rootEl, ladder, selectedIndex, labelFor) {
    if (!rootEl || !ladder || ladder.length < 2) return;
    const wrap = document.createElement("div");
    wrap.className = "upgrade-wrap";
    const pairs = [];
    for (let i = 0; i < ladder.length - 1; i++) {
      const from = labelFor(ladder[i], i);
      const to = labelFor(ladder[i + 1], i + 1);
      pairs.push({ i, label: from + " → " + to });
    }
    const current = Math.min(selectedIndex, ladder.length - 2);
    wrap.innerHTML = `<div class="chips" role="group" aria-label="Upgrade comparisons">${pairs.map((p) =>
      `<button type="button" class="chip" data-upgrade-pair="${p.i}" aria-pressed="${p.i === current ? "true" : "false"}">${esc(p.label)}</button>`
    ).join("")}</div>
    <div id="upgrade-body">${upgradeHtml(ladder[current], ladder[current + 1], pairs[current].label)}</div>`;
    rootEl.appendChild(wrap);
    wrap.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-upgrade-pair]");
      if (!btn) return;
      const i = Number(btn.dataset.upgradePair) || 0;
      wrap.querySelectorAll("[data-upgrade-pair]").forEach((el) => el.setAttribute("aria-pressed", el === btn ? "true" : "false"));
      const body = wrap.querySelector("#upgrade-body");
      if (body) body.innerHTML = upgradeHtml(ladder[i], ladder[i + 1], pairs[i].label);
      enhanceBuildDom(wrap);
      if (window.WFImages) window.WFImages.bind(wrap);
    });
    enhanceBuildDom(wrap);
  }

  function syndDrawer(orgName) {
    const org = ((state.syndicates || {}).syndicates || []).find((o) => o.name === orgName);
    if (!org) return;
    const ladder = org.ladder ? `<p class="muted">Ranks: ${Object.entries(org.ladder).map(([r, t]) => `${r} ${esc(t)}`).join(" · ")}</p>` : "";
    /* Extra candidate C107 (owner-approved): a syndicate whose record
       carries a specimen table shows it under its offerings. the
       items its standing is traded from, what each one pays, and where
       it comes from, all as the record carries them. Only Cleaving
       Glaive carries one today: its standing comes from Rare Specimens
       traded to Catulast, and the wiki record settles the six specimen
       values; no per-specimen drop spot beyond the family sources is
       in the record, so none is printed. */
    const specimens = (org.specimens || []).length ? `<p class="muted" style="margin-top:10px">Standing comes from Rare Specimens, traded to Catulast at the World-Seeder Oasis.</p>
      <table class="wf-table"><thead><tr><th>Specimen</th><th>Standing</th><th>Where it comes from</th></tr></thead>
      <tbody>${org.specimens.map((x) => `<tr><td>${esc(x.name)}</td><td>${Number(x.standing).toLocaleString("en-US")}</td><td>${esc(x.source)}</td></tr>`).join("")}</tbody></table>` : "";
    openDrawer(`<h3 id="drawer-title">${esc(org.name)}</h3>${ladder}
      <table class="wf-table"><thead><tr><th>Item</th><th>Price</th><th>Rank</th></tr></thead>
      <tbody>${org.offerings.map((x) => `<tr><td><button type="button" class="linklike" data-farm-item="${esc(x.item)}">${esc(x.item)}</button></td><td>${esc(x.price)}</td><td>${x.rank != null ? `Rank ${x.rank}` : ""}${x.title ? ` (${esc(x.title)})` : ""}</td></tr>`).join("")}</tbody></table>${specimens}`);
  }

  /* Candidates #71/#75 (owner-approved): a vendor's full stock table
    . every offer in the vendor record, with its cost in the vendor's
     own currency, the rank or quest it unlocks at where the record
     carries one, and the restock time where the record carries one. */
  function vendorDrawer(orgName) {
    const org = ((state.vendors || {}).vendors || []).find((o) => o.name === orgName);
    if (!org) return;
    const ranks = (org.ranks || []).length ? `<p class="muted">Ranks: ${org.ranks.map((r) => esc(r)).join(" · ")}</p>` : "";
    const unlock = (x) => x.rank ? esc(x.rank) : (x.prereq != null ? `Rank ${x.prereq}` : (x.requires ? `Needs ${esc(x.requires)}` : ""));
    const restock = (x) => x.timerDays ? (x.timerDays === 1 ? "Every day" : `Every ${x.timerDays} days`) : "";
    openDrawer(`<h3 id="drawer-title">${esc(org.name)}</h3>${ranks}
      ${org.currency ? `<p class="muted">Takes: ${esc(org.currency)}</p>` : ""}
      <table class="wf-table"><thead><tr><th>Item</th><th>Price</th><th>Unlocks</th><th>Restock</th></tr></thead>
      <tbody>${(org.offerings || []).map((x) => `<tr><td><button type="button" class="linklike" data-farm-item="${esc(x.item)}">${esc(x.item)}${x.qty > 1 ? ` ×${Number(x.qty).toLocaleString("en-US")}` : ""}</button></td><td>${esc(x.cost)}${org.currency ? ` ${esc(org.currency)}` : ""}</td><td>${unlock(x)}</td><td>${restock(x)}</td></tr>`).join("")}</tbody></table>
      <p><a class="act" href="https://wiki.warframe.com/w/${encodeURIComponent(org.link || org.name)}" target="_blank" rel="noopener">Open the wiki page</a></p>`);
  }

  /* Vendor offers for one item name, from the vendor records: the
     Where to Farm drawer's "Sold by" lines (candidates #71/#75. a
     farming answer can point at a vendor instead of stopping at a
     drop). Only exact item-name matches print; nothing is guessed. */
  function vendorOffersFor(...names) {
    const list = ((state.vendors || {}).vendors || []);
    if (!list.length) return [];
    const want = new Set(names.filter(Boolean).map((n) => String(n).toLowerCase()));
    const hits = [];
    for (const v of list) {
      for (const o of v.offerings || []) {
        if (o.item && want.has(String(o.item).toLowerCase())) hits.push({ vendor: v, offer: o });
      }
    }
    return hits;
  }
  function vendorBlockHtml(...names) {
    const hits = vendorOffersFor(...names);
    if (!hits.length) return "";
    return `<p class="muted" style="margin-top:10px">Sold by vendors</p>
      <ul class="modlist">${hits.map(({ vendor, offer }) => `<li><b>${esc(vendor.name)}</b>. ${esc(offer.cost)}${vendor.currency ? ` ${esc(vendor.currency)}` : ""}${offer.qty > 1 ? `, you get ${Number(offer.qty).toLocaleString("en-US")}` : ""}${offer.rank ? ` · unlocks at ${esc(offer.rank)}` : (offer.prereq != null ? ` · unlocks at Rank ${offer.prereq}` : "")}${offer.requires ? ` · needs ${esc(offer.requires)}` : ""}</li>`).join("")}</ul>`;
  }

  function bind() {
    document.body.addEventListener("click", (event) => {
      const synOrg = event.target.closest("[data-syn-org]");
      if (synOrg) { const orgName = synOrg.getAttribute("data-syn-org"); ensure("syndicates").then(() => syndDrawer(orgName)); return; }
      const venOrg = event.target.closest("[data-vendor-org]");
      if (venOrg) { const orgName = venOrg.getAttribute("data-vendor-org"); ensure("vendors").then(() => vendorDrawer(orgName)); return; }
      if (event.target.closest("[data-close-drawer]")) {
        closeDrawer();
        return;
      }
      if (event.target.id === "farm-drawer") {
        closeDrawer();
        return;
      }
      const farmCat = event.target.closest("[data-farm-cat]");
      if (farmCat) {
        state.farmCat = farmCat.dataset.farmCat || "";
        renderFarming();
        return;
      }
      const relicBtn = event.target.closest("[data-relic-detail]");
      if (relicBtn) {
        event.preventDefault();
        const relicName = relicBtn.dataset.relicDetail;
        ensure("relics", "drops", "stats").then(() => relicDrawer(relicName));
        return;
      }
      const relicEra = event.target.closest("[data-relic-era]");
      if (relicEra) {
        state.relicEra = relicEra.dataset.relicEra || "";
        renderRelics();
        return;
      }
      const farmItem = event.target.closest("[data-farm-item]");
      if (farmItem) {
        event.preventDefault();
        const itemName = farmItem.dataset.farmItem;
        if ((farmItem.dataset.farmKind || "") === "helminth") ensure("drops", "stats").then(() => helminthDrawer(itemName));
        else ensure("drops", "farming", "stats", "vendors").then(() => farmDrawer(itemName));
        return;
      }
      const mod = event.target.closest("[data-mod-detail]");
      if (mod) {
        event.preventDefault();
        const modName = mod.dataset.modDetail, modKind = mod.dataset.modKind || "mod";
        ensure("drops", "stats", "farming").then(() => modDrawer(modName, modKind));
        return;
      }
      const az = event.target.closest("[data-az-list='farming']");
      if (az) {
        const target = document.getElementById("fm-letter-" + az.dataset.az);
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
    document.body.addEventListener("input", (event) => {
      if (event.target.matches("[data-farm-q]")) {
        const pos = event.target.selectionStart;
        state.farmQ = event.target.value;
        renderFarming();
        const again = $("farming-search");
        if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (e) { /* */ } }
      }
      if (event.target.matches("[data-mech-q]")) {
        const pos = event.target.selectionStart;
        state.mechQ = event.target.value;
        renderMechanics();
        const again = $("mechanics-search");
        if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (e) { /* */ } }
      }
      if (event.target.matches("[data-relic-q]")) {
        const pos = event.target.selectionStart;
        state.relicQ = event.target.value;
        renderRelics();
        const again = $("relics-search");
        if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (e) { /* */ } }
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeDrawer();
    });
  }

  /* Does a drops item belong to the given route kind? The item's own
     record decides: its canonical href carries its route ("#weapon/…"
     vs "#warframe/…"), its kind field names its class where the data
     carries one (a few weapon entries carry the generic kind "item",
     Prova among them. their href still names the weapon route), and
     the stats tables hold a weapon or frame entry under its name.
     Without this gate the weapon route's fallback resolved Warframes:
     #weapon/hydroid found the Hydroid drops entry and rendered the
     frame's stats under a "Back to Weapons" head. */
  function itemMatchesKind(item, kind) {
    if (!item) return false;
    if (!kind) return true;
    if (String(item.href || "").startsWith("#" + kind + "/")) return true;
    const stats = (state.drops && state.drops.stats) || {};
    if (kind === "weapon") {
      if (["primary", "secondary", "melee", "archgun", "archmelee", "companionWeapon"].includes(item.kind)) return true;
      return !!((stats.weapons || {})[item.name]);
    }
    if (kind === "warframe") {
      if (item.kind === "warframe") return true;
      return !!((stats.frames || {})[item.name]);
    }
    if (kind === "companion") return item.kind === "companion" || item.kind === "companionWeapon";
    return false;
  }

  function itemBySlug(slug, kind) {
    const items = (state.drops && state.drops.items) || [];
    const arr = Array.isArray(items) ? items : Object.values(items);
    const hit = arr.find((it) => it && it.name && (it.slug === slug || slugify(it.name) === slug)) || arr.find((it) => it && it.name && slugify(it.name) === String(slug || "").replace(/-incarnon$/, "")) || null;
    return itemMatchesKind(hit, kind) ? hit : null;
  }

  function frameAbilitiesHtml(name) {
    const abs = ((state.drops && state.drops.stats && state.drops.stats.abilities) || [])
      .filter((a) => a && a.frame === name);
    if (!abs.length) return "";
    return `<h3 class="section-title">Abilities</h3>
      <ul class="modlist">${abs.map((a) => `<li><b>${esc(a.name)}</b>${a.description ? ". " + esc(a.description) : ""}</li>`).join("")}</ul>`;
  }

  /* Body of a standalone item page for an item that has site data but no
     Forma ladder yet: type line, stat block, abilities (frames), and the
     full where-to-farm record. Used by the weapon/warframe/companion
     routes so a drops href never lands on a "not found" page. */
  function itemInfoHtml(name) {
    const drop = lookupDrop(dropKeyFor(name));
    const farm = lookupFarm(name);
    const title = (drop && drop.name) || (farm && farm.name) || name;
    const stats = (state.drops && state.drops.stats) || {};
    const typeLine = ((stats.weapons || {})[title] && (stats.weapons || {})[title].type)
      || ((stats.frames || {})[title] && (stats.frames || {})[title].type) || "";
    const desc = ((stats.frames || {})[title] && (stats.frames || {})[title].description)
      || ((stats.weapons || {})[title] && (stats.weapons || {})[title].description) || "";
    const note = ((stats.weapons || {})[title] && (stats.weapons || {})[title].note) || "";
    const sources = (drop && drop.sources) || [];
    const srcHtml = sourcesHtml(sources, drop && drop.fastest);
    const farmCard = farm ? `<p><a class="act" href="${esc(farmHref(farm.id))}">Open the farming card</a></p>` : "";
    return `${typeLine ? `<p class="muted">${esc(typeLine)}</p>` : ""}
      ${desc ? `<p>${esc(desc)}</p>` : ""}
      ${note ? `<p>${esc(note)}</p>` : ""}
      ${statBlockHtml(title)}
      ${frameAbilitiesHtml(title)}
      <h3 class="section-title">Where to Farm</h3>
      <p class="muted">Fastest path: ${esc((drop && drop.fastest) || (farm && ((farm.best && farm.best.method) || farm.fastest)) || "See sources")}</p>
      ${drop && drop.steelPath ? `<p class="muted"><b>Steel Path vs Normal:</b> ${esc(drop.steelPath)}</p>` : ""}
      ${srcHtml}
      ${farmCard}`;
  }

  root.WFWave2 = {
    load, ensure, isLoaded, state, renderFarming, renderMechanics, renderRelics, renderCodex, enemyDrawer, abilitiesHtml, enhanceBuildDom, mountUpgrade,
    farmDrawer, modDrawer, helminthDrawer, relicDrawer, linkifyNames, closeDrawer, bind, armorDR, lookupFarm, slugify, calculatorHtml,
    itemBySlug, itemInfoHtml, lookupDrop
  };
})(typeof window !== "undefined" ? window : globalThis);
