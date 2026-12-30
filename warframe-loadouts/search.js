/* Universal instant search for Warframe Loadouts. */
(function (root) {
  "use strict";

  const ALIASES = {
    sp: ["steel path"],
    "steel path": ["steel path", "steel-path"],
    eda: ["deep archimedea", "eda"],
    eta: ["temporal archimedea", "eta"],
    plat: ["platinum", "plat"],
    "umbra forma": ["umbra forma", "forma"],
    riven: ["riven slivers", "riven"],
    "lua thrax plasm": ["voidplumes", "lua thrax plasm", "thrax plasm"],
    eso: ["elite sanctuary onslaught", "eso"],
    so: ["sanctuary onslaught", "so"],
    pt: ["profit taker", "profit taker orb", "pt"],
    poe: ["plains of eidolon", "cetus", "poe"],
    nw: ["nightwave", "nw"],
    mr: ["mastery rank", "mr"],
    gs: ["galvanized", "gs"],
    tridolon: ["eidolon", "tridolon"],
    potato: ["orokin catalyst", "orokin reactor", "potato"],
    potatoes: ["orokin catalyst", "orokin reactor", "potatoes"],
    "blue potato": ["orokin catalyst", "blue potato"],
    "gold potato": ["orokin reactor", "gold potato"],
    "golden potato": ["orokin reactor", "golden potato"],
    "potato seeds": ["orokin cell", "potato seeds"],
    tomato: ["exilus adapter", "exilus warframe adapter", "exilus weapon adapter", "tomato"],
    cabbage: ["relics", "void relics", "cabbage"],
    "space mom": ["lotus", "space mom"],
    clem: ["clem"],
    nightwave: ["nightwave", "cred offerings"],
    "level cap": ["steel path", "level cap", "endurance"],
    "this week": ["this week", "weekly"],
    weekly: ["this week", "weekly"],
    baro: ["baro", "baro ki teer", "baro ki'teer"],
    "known issues": ["known issues", "issues"],
    bugs: ["known issues", "bugs"],
    exploits: ["known issues", "exploits"],
    issues: ["known issues"],
    byo: ["build your own", "editor"],
    "build your own": ["build your own", "editor"],
    "find by mod": ["find by mod", "quick builds"],
    companions: ["companions"],
    panzer: ["panzer vulpaphyla", "panzer"],
    venari: ["venari", "venari prime"],
    live: ["live timers", "live", "timers"],
    timers: ["live timers", "timers"],
    cycles: ["live timers", "cycles"],
    cetus: ["cetus", "plains of eidolon", "live timers"],
    eidolon: ["eidolon", "cetus", "live timers"],
    night: ["night", "cetus", "earth", "live timers"],
    vallis: ["orb vallis", "vallis", "live timers"],
    deimos: ["cambion drift", "deimos", "live timers"],
    duviri: ["duviri", "live timers"],
    fissures: ["void fissures", "fissures", "live timers"],
    reset: ["daily reset", "weekly reset", "live timers"],
    farming: ["farming", "resource farming"],
    argon: ["argon crystals", "argon"],
    "argon crystals": ["argon crystals", "argon"],
    "orokin cell": ["orokin cells", "orokin cell"],
    "orokin cells": ["orokin cells", "orokin cell", "cells"],
    cells: ["orokin cells", "cells"],
    orokin: ["orokin cells", "orokin"],
    endo: ["endo"],
    kuva: ["kuva"],
    lanthorn: ["entrati lanthorns", "lanthorn"],
    lanthorns: ["entrati lanthorns", "lanthorns"],
    "entrati lanthorn": ["entrati lanthorns"],
    "entrati lanthorns": ["entrati lanthorns"],
    plastids: ["plastids"],
    plastid: ["plastids"],
    credits: ["credits"],
    credit: ["credits"],
    forma: ["forma"],
    tellurium: ["tellurium"],
    oxium: ["oxium"],
    polymer: ["polymer bundles", "polymer"],
    "polymer bundles": ["polymer bundles"],
    "neural sensors": ["neural sensors"],
    neurodes: ["neurodes"],
    cryotic: ["cryotic"],
    "mutagen samples": ["mutagen samples"],
    gallium: ["gallium"],
    "control modules": ["control modules"],
    aya: ["aya"],
    relics: ["relics"],
    relic: ["relics"],
    "void traces": ["void traces"],
    "steel essence": ["steel essence"],
    "vitus essence": ["vitus essence"],
    "pathos clamps": ["pathos clamps"],
    holokeys: ["corrupted holokeys"],
    "riven slivers": ["riven sliver", "riven slivers"],
    "archon shards": ["archon shard", "archon shards"],
    vosfor: ["vosfor"],
    voidplumes: ["voidplumes"],
    "chimeric distillate": ["chimeric distillate"],
    mechanics: ["mechanics", "armor", "toxin"]
  };

  function slugify(text) {
    return String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }

  function norm(text) {
    return String(text || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/['’]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function compact(text) {
    return norm(text).replace(/\s+/g, "");
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    if (Math.abs(a.length - b.length) > 2) return 99;
    const prev = new Array(b.length + 1);
    const cur = new Array(b.length + 1);
    for (let j = 0; j <= b.length; j++) prev[j] = j;
    for (let i = 1; i <= a.length; i++) {
      cur[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      }
      for (let j = 0; j <= b.length; j++) prev[j] = cur[j];
    }
    return prev[b.length];
  }

  function expandQuery(q) {
    const n = norm(q);
    const extra = ALIASES[n] || [];
    return [n, compact(q), ...extra.map(norm), ...extra.map(compact)].filter(Boolean);
  }

  function tokenFuzzy(query, target) {
    const qt = norm(query).split(" ").filter(Boolean);
    const tt = norm(target).split(" ").filter(Boolean);
    if (!qt.length || !tt.length) return 99;
    let worst = 0;
    for (const q of qt) {
      let best = 99;
      for (const t of tt) {
        if ((t.includes(q) || q.includes(t)) && Math.min(t.length, q.length) >= 4) best = Math.min(best, 0);
        else best = Math.min(best, levenshtein(q, t));
      }
      worst = Math.max(worst, best);
    }
    return worst;
  }

  function scoreEntry(query, entry) {
    const variants = expandQuery(query);
    const hay = entry.hay;
    const hayC = entry.compact;
    const qCompact = compact(query);
    const short = qCompact.length <= 3;
    let best = 0;
    for (const v of variants) {
      if (!v) continue;
      const vc = compact(v);
      if (hay === v || hayC === vc || norm(entry.title) === v || compact(entry.title) === vc) best = Math.max(best, 145);
      else if ((entry.aliases || []).some((a) => norm(a) === v || compact(a) === vc)) best = Math.max(best, 135);
      else if (norm(entry.title).startsWith(v) || compact(entry.title).startsWith(vc)) best = Math.max(best, 110);
      else if (!short && (hay.startsWith(v) || hayC.startsWith(vc))) best = Math.max(best, 100);
      else if (!short && (hay.includes(" " + v) || hay.startsWith(v + " ") || hay.includes(v) || hayC.includes(vc))) best = Math.max(best, 80);
      else if (!short) {
        /* Fuzzy distance runs two ways: the whole-string edit distance
           (compact query against compact title), and a per-token fuzzy
           match. The per-token match is only meaningful for a spaced
           phrase: run on the space-stripped variant it compares one
           long token against each title word, and any title word that
           happens to be a substring of the whole query ("forma" inside
           "kronenprime0forma") scores a perfect 0, flooding results
           with every ladder step on the site. Spaced variants only. */
        const dist = v.includes(" ")
          ? Math.min(levenshtein(vc, compact(entry.title)), tokenFuzzy(v, entry.title))
          : levenshtein(vc, compact(entry.title));
        if (dist <= 1) best = Math.max(best, 70 - dist * 5);
        else if (dist === 2 && vc.length >= 5) best = Math.max(best, 55);
      }
    }
    const tokens = norm(query).split(" ").filter(Boolean);
    if (tokens.length > 1 && tokens.every((t) => hay.includes(t) || hayC.includes(t))) {
      best = Math.max(best, 90);
    }
    if (tokens.length > 1 && tokens.some((t) => norm(entry.title) === t)) {
      best += 25;
    }
    if (entry.step && tokens.some((t) => entry.step.includes(t) || t === "forma" || t === "god" || t === "budget")) {
      best += 8;
    }
    const groupBoost = { Warframes: 12, Weapons: 12, Companions: 14, Activities: 10, Pages: 10, Events: 8, "Ladder steps": 4, Mods: 0, Arcanes: 2, Helminth: 2, "Known Issues": 3, Farming: 16, Mechanics: 12, "Live Timers": 14, Relics: 12, Items: 6 };
    if (best) best += groupBoost[entry.group] || 0;
    return best;
  }

  function add(index, entry) {
    const hay = norm([entry.title, entry.subtitle, ...(entry.aliases || [])].join(" "));
    index.push({
      ...entry,
      hay,
      compact: hay.replace(/\s+/g, "")
    });
  }

  /* Same variant-name rule as the site's pages: the name a build title
     carries between the item name and the step words, with
     parenthetical descriptors (an activity, a Helminth note) not
     counting as variant names. */
  /* Candidate #8 (owner-approved): the same differentiator as
     app.js — when two steps on one ladder share a Forma count, a
     tied step's search title carries one short difference (variant
     name, title note, subsumed ability, or first unshared mod or
     arcane) so the two results can be told apart. */
  function stepDiff(build, siblings) {
    if (!build || !build.forma) return "";
    const tied = (siblings || []).filter((b) => b && b !== build && b.forma && b.forma.total === build.forma.total);
    if (!tied.length) return "";
    const variant = variantNameOf(build, build.item || "");
    if (variant && tied.some((b) => variantNameOf(b, b.item || "") !== variant)) return variant;
    const parenOf = (b) => { const m = /\(([^)]+)\)/.exec(b.title || ""); return m ? m[1] : ""; };
    if (parenOf(build) && tied.some((b) => parenOf(b) !== parenOf(build))) return parenOf(build);
    const helmOf = (b) => String(b.helminth || "").split(/\s+(?:over|in place of)\s+/i)[0].replace(/\.$/, "").trim();
    if (helmOf(build) && tied.some((b) => helmOf(b) !== helmOf(build))) return helmOf(build);
    const firstUnique = (listOf) => {
      for (const name of listOf(build) || []) {
        if (name && tied.some((b) => !(listOf(b) || []).includes(name))) return name;
      }
      return "";
    };
    return firstUnique((b) => b.mods) || firstUnique((b) => b.arcanes) || "";
  }

  /* A plain Forma step whose total is tied with a sibling step gets
     the difference appended; God and Budget steps are already told
     apart by their labels. */
  function tiedSuffix(build, siblings, isPlain) {
    if (!isPlain) return "";
    const d = stepDiff(build, siblings);
    return d ? " · " + d : "";
  }

  function variantNameOf(build, itemName) {
    const t = String((build && build.title) || "");
    if (!t.startsWith(itemName)) return "";
    let rest = t.slice(itemName.length).trim();
    rest = rest.replace(/\s*\([^)]*\)\s*$/, "").trim();
    rest = rest.replace(/\s+(?:\d+\s+Forma|Budget|God)\s+Build$/, "").trim();
    return rest.startsWith("(") ? "" : rest;
  }

  function baseStepSlug(build, index, top, isBest) {
    if (index === top) return "god";
    if (isBest || /budget/i.test((build && build.title) || "")) return "budget";
    const n = build && build.forma ? build.forma.total : index;
    return n + "-forma";
  }

  /* Same rule as the site router: the first step with a given slug
     keeps it, so long-standing links are unchanged, and a later step
     tied on Forma count appends the tail of its entry id
     (roster-octavia-forma-2b -> "2-forma-2b") so its search link
     opens that step rather than the first tied one. */
  function uniqueStepSlugs(baseSlugs, ids) {
    const used = new Set();
    return baseSlugs.map((base, i) => {
      if (!used.has(base)) { used.add(base); return base; }
      const tail = String(ids[i] || "").split("-").pop() || "";
      let candidate = tail && tail !== base ? base + "-" + tail : "";
      if (!candidate || used.has(candidate)) candidate = base + "-" + (i + 1);
      let n = i + 1;
      while (used.has(candidate)) { n += 1; candidate = base + "-" + n; }
      used.add(candidate);
      return candidate;
    });
  }

  function stepSlugForFrame(rec, buildsById, index) {
    const ids = rec.ladder || [];
    const base = ids.map((id, i) => baseStepSlug(buildsById[id], i, ids.length - 1, id === rec.best));
    return uniqueStepSlugs(base, ids)[index];
  }

  function stepSlugForLadder(ladder, index) {
    const base = ladder.map((b, i) => baseStepSlug(b, i, ladder.length - 1, false));
    return uniqueStepSlugs(base, ladder.map((b) => b && b.id))[index];
  }

  function buildIndex(data, events, issues, extra) {
    const index = [];
    extra = extra || {};
    const builds = data.quickBuilds || [];
    const byId = {};
    builds.forEach((b) => { byId[b.id] = b; });

    add(index, { group: "Pages", title: "This Week", subtitle: "Weekly resets and fitting builds", href: "#weekly", aliases: ["this week", "weekly", "reset"] });
    add(index, { group: "Pages", title: "Known Issues", subtitle: "In-game Warframe bugs, exploits, and broken interactions", href: "#issues", aliases: ["known issues", "bugs", "exploits", "issues"] });
    add(index, { group: "Pages", title: "Best All-Round", subtitle: "Uriel loadout", href: "#all-round", aliases: ["best all round", "all round", "uriel"] });
    add(index, { group: "Pages", title: "Build Your Own", subtitle: "Arsenal editor", href: "#editor", aliases: ["build your own", "editor", "arsenal"] });
    add(index, { group: "Pages", title: "Find by Mod / Arcane / Helminth", subtitle: "Filter builds by mod, arcane, Helminth, mode, and Forma", href: "#find-by-mod", aliases: ["find by mod", "quick builds", "helminth"] });
    add(index, { group: "Pages", title: "Nightwave", subtitle: "Weekly challenge track and Cred Offerings — Vauban parts and Nitain Extract rotate here", href: "#weekly", aliases: ["nightwave", "nw", "cred offerings"] });
    add(index, { group: "Pages", title: "Clem", subtitle: "Darvo's Grineer ally — his weekly mission is on the This Week page", href: "#weekly", aliases: ["clem", "grakata"] });
    add(index, { group: "Pages", title: "Kaithe", subtitle: "Your Duviri mount, earned and upgraded in Duviri", href: "#activities", aliases: ["kaithe", "horse", "duviri mount"] });
    add(index, { group: "Pages", title: "Platinum", subtitle: "Premium currency. Every build on this site is farmable without spending it", href: "#mechanics/platinum", aliases: ["platinum", "plat"] });
    add(index, { group: "Pages", title: "Mastery Rank", subtitle: "Mastery Rank gates gear, daily caps, and Steel Path access", href: "#mechanics/mastery-rank", aliases: ["mastery rank", "mr"] });
    add(index, { group: "Pages", title: "Lotus", subtitle: "The Lotus — your guide through the Origin System", href: "#mechanics/lotus", aliases: ["lotus", "space mom"] });
    add(index, { group: "Pages", title: "Saved", subtitle: "Pinned and recently viewed builds", href: "#saved", aliases: ["saved", "favorites", "recent"] });
    add(index, { group: "Pages", title: "Builds", subtitle: "Every build in one place: loadouts, Warframes, weapons, companions, vehicles", href: "#builds", aliases: ["builds", "build", "loadouts"] });
    add(index, { group: "Pages", title: "Loadouts", subtitle: "Full loadouts: the entire kit at every Forma step", href: "#builds/loadouts", aliases: ["loadouts", "loadout", "full loadout", "entire loadout", "kit"] });
    add(index, { group: "Pages", title: "Warframe Builds", subtitle: "Warframe Forma ladders, under Builds", href: "#warframes", aliases: ["warframe builds", "warframes", "frames"] });
    add(index, { group: "Pages", title: "Weapon Builds", subtitle: "Weapon Forma ladders, under Builds", href: "#weapons", aliases: ["weapon builds", "weapons"] });
    add(index, { group: "Pages", title: "Vehicle Builds", subtitle: "Archwing, Archgun, Archmelee, Necramech, K-Drive, and Parazon builds, under Builds", href: "#builds/vehicles", aliases: ["vehicle builds", "vehicles", "archwing", "necramech", "k-drive", "kdrive"] });
    add(index, { group: "Pages", title: "Companions", subtitle: "Companion Forma ladders, under Builds", href: "#companions", aliases: ["companions", "pets"] });
    add(index, { group: "Understanding the Game", title: "Understanding the Game", subtitle: "The learning path: how builds, damage, status, armor, and modding work", href: "#learn", aliases: ["understanding the game", "learn", "guide", "how it works", "tutorial"] });
    add(index, { group: "Understanding the Game", title: "Start Here — How a Build Works", subtitle: "Base stats, mods, capacity, and Forma ladders", href: "#learn/start", aliases: ["start here", "how a build works", "capacity", "beginner"] });
    add(index, { group: "Understanding the Game", title: "Damage — Match the Element to the Faction", subtitle: "Vulnerable ×1.5, resistant ×0.5, by faction", href: "#learn/damage", aliases: ["damage types", "faction damage", "vulnerable", "resistant", "damage 3.0"] });
    add(index, { group: "Understanding the Game", title: "Status Effects — What Procs Actually Do", subtitle: "Bleed, Viral, Corrosive, and every other proc, stack by stack", href: "#learn/status", aliases: ["status effects", "procs", "status chance", "bleed", "viral stacks"] });
    add(index, { group: "Understanding the Game", title: "Heat Inheritance", subtitle: "Heat procs merge into one burn, and the first proc's Heat and faction bonuses feed every tick after it", href: "#learn/status", aliases: ["heat inheritance", "heat inherit", "heat stacking", "ignite"] });
    add(index, { group: "Understanding the Game", title: "Armor — And the Three Ways Around It", subtitle: "Strip it, bypass it, or outscale it", href: "#learn/armor", aliases: ["armor", "armor strip", "damage reduction"] });
    add(index, { group: "Understanding the Game", title: "Modding, Polarities, and Forma", subtitle: "Capacity, matching polarities, Forma, and Umbral Forma", href: "#learn/modding", aliases: ["modding", "polarities", "polarity", "forma", "umbral forma", "capacity"] });
    add(index, { group: "Understanding the Game", title: "Deep Mechanics — The Math Under the Numbers", subtitle: "Quantization, crit tiers, and enemy scaling", href: "#learn/deep", aliases: ["deep mechanics", "quantization", "crit tiers", "enemy scaling", "math"] });
    add(index, { group: "Live Timers", title: "Live Timers", subtitle: "Cycles, resets, Baro, fissures, Sortie, Archon Hunt", href: "#live", aliases: ["live", "timers", "cycles", "cetus", "eidolon", "night", "vallis", "deimos", "duviri", "fissures", "baro", "sortie", "archon", "reset", "live timers"] });
    add(index, { group: "Pages", title: "Farming", subtitle: "Resource farming cards", href: "#farming", aliases: ["farming", "farm", "resources"] });
    add(index, { group: "Pages", title: "Relics", subtitle: "Every Void Relic, its rewards by refinement, and where it drops", href: "#relics", aliases: ["relics", "relic", "void relics", "void relic", "prime parts"] });
    add(index, { group: "Mechanics", title: "Mechanics", subtitle: "Armor, Toxin, shield gating, Overguard, broken synergies", href: "#mechanics", aliases: ["mechanics", "armor", "toxin", "shield gating", "overguard"] });
    ((extra.farming && extra.farming.resources) || []).forEach((r) => {
      const bestMethod = (r.best && (r.best.method || r.best.node)) || r.fastest || "Farming card";
      const altBits = (r.alternatives || []).map((a) => [a.label, a.method, a.note, a.node, a.planet, a.mission].filter(Boolean).join(" "));
      add(index, {
        group: "Farming",
        title: r.name,
        subtitle: bestMethod,
        href: "#farming/" + r.id,
        aliases: [r.name, r.id, String(r.id || "").replace(/-/g, " "), ...(r.aliases || []), r.category, bestMethod, r.fastest, r.tips, ...altBits]
      });
    });
    ((extra.mechanics && extra.mechanics.playbooks) || []).forEach((p) => {
      add(index, { group: "Mechanics", title: p.title, subtitle: p.summary || "Mechanics playbook", href: "#mechanics/" + p.id, aliases: [p.title, ...(p.aliases || [])] });
    });
    Object.values((extra.relics && extra.relics.relics) || {}).forEach((r) => {
      const status = r.dropsNow ? "Dropping now" : r.vaulted ? "Vaulted" : "Not currently dropping";
      add(index, {
        group: "Relics",
        title: r.name + " Relic",
        subtitle: r.era + " relic · " + status + (r.primeLegends ? " · Prime Legends" : ""),
        href: "#relics/" + r.slug,
        aliases: [r.name, r.era + " " + r.name.split(" ").slice(1).join(" "), ...(r.primeLegends ? ["Prime Legends"] : []), ...(r.rewards || []).map((rw) => rw.item)]
      });
    });
    add(index, { group: "Pages", title: "Codex", subtitle: "Enemies and their drops, mission nodes, and quests", href: "#codex", aliases: ["codex", "enemies", "enemy", "nodes", "quests", "quest"] });
    const enemyArr = (extra.enemies && extra.enemies.enemies) || [];
    enemyArr.forEach((e) => {
      /* Repeated-name records (three Jackals, two Vapos Moas) are
         distinct enemies; index the fields that tell them apart —
         base stats and description — so a search can find the
         variant, matching the labels the Codex itself shows. */
      const group = enemyArr.filter((x) => x.name === e.name);
      let variant = "";
      if (group.length > 1) {
        const differs = (k) => new Set(group.map((x) => JSON.stringify(x[k] == null ? null : x[k]))).size > 1;
        const parts = [];
        if (differs("health") && e.health != null) parts.push("Health " + e.health);
        if (differs("shield") && e.shield != null) parts.push("Shield " + e.shield);
        if (differs("armor") && e.armor != null) parts.push("Armor " + e.armor);
        if (differs("description") && e.description) parts.push(e.description);
        variant = parts.join(" · ");
      }
      add(index, {
        group: "Enemies",
        title: e.name,
        subtitle: (e.faction || "Enemy") + (variant ? ` · ${variant}` : "") + ((e.drops || []).length ? ` · ${(e.drops || []).length} drops` : " · no itemized drops"),
        href: "#codex/enemy/" + slugify(e.name),
        aliases: [e.name, e.faction, e.description, variant, ...((e.drops || []).map((d) => d.name))]
      });
    });
    ((extra.nodes && extra.nodes.nodes) || []).forEach((n) => {
      add(index, {
        group: "Nodes",
        title: n.name,
        subtitle: [n.planet, n.faction, Array.isArray(n.levels) && n.levels.length ? "Levels " + n.levels.join("–") : ""].filter(Boolean).join(" · "),
        href: "#codex/node/" + slugify(n.name),
        aliases: [n.name, n.planet, (n.planet || "") + " " + n.name]
      });
    });
    ((extra.quests && extra.quests.quests) || []).forEach((q) => {
      add(index, {
        group: "Quests",
        title: q.name,
        subtitle: q.type || "Quest",
        href: "#codex/quest/" + slugify(q.name),
        aliases: [q.name]
      });
    });
    add(index, { group: "Activities", title: "Steel Path", subtitle: "Level cap and general Steel Path", href: "#activities/steel-path", aliases: ["sp", "steel path", "level cap"] });
    add(index, { group: "Activities", title: "Deep Archimedea", subtitle: "EDA", href: "#activities/deep-archimedea", aliases: ["eda", "deep archimedea"] });
    add(index, { group: "Activities", title: "Temporal Archimedea", subtitle: "ETA", href: "#activities/temporal-archimedea", aliases: ["eta", "temporal archimedea"] });
    add(index, { group: "Activities", title: "Elite Sanctuary Onslaught", subtitle: "ESO", href: "#activities/elite-sanctuary-onslaught", aliases: ["eso", "elite sanctuary onslaught"] });
    add(index, { group: "Pages", title: "Baro Ki'Teer", subtitle: "This Week vendor notes and live inventory", href: "#weekly", aliases: ["baro", "baro kiteer"] });

    (data.frames || []).forEach((f) => {
      const slug = slugify(f.name);
      add(index, { group: "Warframes", title: f.name, subtitle: "Warframe ladder", href: "#warframe/" + slug, aliases: [f.name, f.name.replace(/ Prime$/, "")] });
      const ladderBuilds = (f.ladder || []).map((id) => byId[id]);
      const ladderLabels = (f.ladder || []).map((id, i) => {
        const step = stepSlugForFrame(f, byId, i);
        return step === "god" ? "God" : step === "budget" ? "Budget" : step.replace(/-/g, " ");
      });
      (f.ladder || []).forEach((id, i) => {
        const b = byId[id];
        const step = stepSlugForFrame(f, byId, i);
        const label = ladderLabels[i];
        add(index, {
          group: "Ladder steps",
          title: f.name + " · " + label + tiedSuffix(b, ladderBuilds, step !== "god" && step !== "budget"),
          subtitle: "Warframe step",
          href: "#warframe/" + slug + "/" + step,
          aliases: [f.name, label, step, (b && b.title) || ""],
          step
        });
      });
      /* Named variant families (Rocky on Atlas Prime) are not steps of
         the frame's ladder, so index them explicitly: a search for the
         variant name lands on the variant build, at its God step from
         the family entry or at the exact step from a step entry. */
      const std = new Set([...(f.ladder || []), f.god, f.best].filter(Boolean));
      const groups = new Map();
      builds.forEach((b) => {
        if (!b || b.ladder == null || std.has(b.id)) return;
        if (b.kind !== "frame" && b.kind !== "warframe") return;
        if (b.item !== f.name) return;
        const vname = variantNameOf(b, f.name);
        if (!vname) return;
        if (!groups.has(vname)) groups.set(vname, []);
        groups.get(vname).push(b);
      });
      groups.forEach((steps, vname) => {
        if (steps.length < 2) return;
        steps.sort((a, b) => a.ladder - b.ladder);
        const bestStep = steps.find((s) => /budget/i.test(s.title || ""));
        const base = steps.map((s, i) => baseStepSlug(s, i, steps.length - 1, s === bestStep));
        const uniq = uniqueStepSlugs(base, steps.map((s) => s.id));
        const key = slugify(vname);
        add(index, { group: "Warframes", title: f.name + " · " + vname, subtitle: "Variant build", href: "#warframe/" + slug + "/" + key, aliases: [vname, f.name + " " + vname, vname + " build"] });
        const vLabels = uniq.map((u) => u === "god" ? "God" : u === "budget" ? "Budget" : u.replace(/-/g, " "));
        steps.forEach((s, i) => {
          const step = key + "-" + uniq[i];
          const label = vLabels[i];
          add(index, {
            group: "Ladder steps",
            title: f.name + " · " + vname + " · " + label + tiedSuffix(s, steps, uniq[i] !== "god" && uniq[i] !== "budget"),
            subtitle: "Warframe variant step",
            href: "#warframe/" + slug + "/" + step,
            aliases: [vname, s.title, f.name, label],
            step
          });
        });
      });
    });

    const weaponFams = new Map();
    const companionFams = new Map();
    builds.forEach((b) => {
      if (b.ladder == null) return;
      if (b.kind === "companion" || b.kind === "companionWeapon") {
        if (!companionFams.has(b.item)) companionFams.set(b.item, []);
        companionFams.get(b.item).push(b);
      } else if (b.kind !== "warframe" && b.kind !== "frame") {
        if (!weaponFams.has(b.item)) weaponFams.set(b.item, []);
        weaponFams.get(b.item).push(b);
      }
    });
    weaponFams.forEach((steps, name) => {
      const ladder = steps.slice().sort((a, b) => a.forma.total - b.forma.total);
      const slug = slugify(name);
      add(index, { group: "Weapons", title: name, subtitle: "Weapon ladder", href: "#weapon/" + slug, aliases: [name] });
      const wLabels = ladder.map((b, i) => { const s = stepSlugForLadder(ladder, i); return s === "god" ? "God" : s === "budget" ? "Budget" : s.replace(/-/g, " "); });
      ladder.forEach((b, i) => {
        const step = stepSlugForLadder(ladder, i);
        const label = wLabels[i];
        add(index, { group: "Ladder steps", title: name + " · " + label + tiedSuffix(b, ladder, step !== "god" && step !== "budget"), subtitle: "Weapon step", href: "#weapon/" + slug + "/" + step, aliases: [name, label, b.title], step });
      });
    });
    companionFams.forEach((steps, name) => {
      const ladder = steps.slice().sort((a, b) => a.forma.total - b.forma.total);
      const slug = slugify(name);
      add(index, { group: "Companions", title: name, subtitle: "Companion ladder", href: "#companion/" + slug, aliases: [name, name.replace(" Vulpaphyla", ""), name.replace(" Prime", "")] });
      const cLabels = ladder.map((b, i) => { const s = stepSlugForLadder(ladder, i); return s === "god" ? "God" : s === "budget" ? "Budget" : s.replace(/-/g, " "); });
      ladder.forEach((b, i) => {
        const step = stepSlugForLadder(ladder, i);
        const label = cLabels[i];
        add(index, { group: "Ladder steps", title: name + " · " + label + tiedSuffix(b, ladder, step !== "god" && step !== "budget"), subtitle: "Companion step", href: "#companion/" + slug + "/" + step, aliases: [name, label, b.title], step });
      });
    });

    ["Nautilus Prime", "Diriga", "Vasca Kavat"].forEach((name) => {
      add(index, { group: "Companions", title: name, subtitle: "Used on activity builds", href: "#companion/" + slugify(name), aliases: [name] });
    });

    /* Every remaining weapon in the game: a catalog weapon without a
       ladder still gets a Weapons entry, landing on its base stats and
       where-to-farm page. Laddered weapons and companion-weapon ladders
       are already indexed above, so they are skipped here. */
    ((data && data.weaponCatalog) || []).forEach((w) => {
      if (!w || !w.n || weaponFams.has(w.n) || companionFams.has(w.n)) return;
      add(index, { group: "Weapons", title: w.n, subtitle: "Weapon page · base stats and where to farm", href: "#weapon/" + slugify(w.n), aliases: [w.n] });
    });

    const mods = new Set();
    const arcanes = new Set();
    const helminths = new Set();
    builds.forEach((b) => {
      (b.mods || []).forEach((m) => { if (m) mods.add(m); });
      if (b.top) mods.add(b.top);
      if (b.exilus) mods.add(b.exilus);
      (b.arcanes || []).forEach((a) => { if (a) arcanes.add(a); });
      if (b.helminth) helminths.add(String(b.helminth).split(/\s+(?:over|in place of)\s+/i)[0].replace(/\.$/, "").trim());
    });
    mods.forEach((name) => add(index, { group: "Mods", title: name, subtitle: "Find builds that use this mod", href: "#find-by-mod?q=" + encodeURIComponent(name), aliases: [name] }));
    arcanes.forEach((name) => add(index, { group: "Arcanes", title: name, subtitle: "Find builds that use this arcane", href: "#find-by-mod?arcane=" + encodeURIComponent(name), aliases: [name, name.replace(/^Arcane /, "")] }));
    helminths.forEach((name) => { if (name) add(index, { group: "Helminth", title: name, subtitle: "Find builds that subsume this ability", href: "#find-by-mod?helminth=" + encodeURIComponent(name), aliases: [name] }); });

    const artifactsData = extra.artifacts || {};
    (artifactsData.items || []).forEach((a) => {
      if (!a || !a.name) return;
      add(index, {
        group: "Artifacts",
        title: a.name,
        subtitle: "Tektolyst Artifact · " + a.school + " · " + a.type,
        href: "#artifact/" + (a.slug || slugify(a.name)),
        aliases: [a.name, a.name + " Tauron Strike", "Tektolyst Artifact", "Tektolyst", a.school, a.type]
      });
    });

    const dropsData = extra.drops || {};
    const pageTitles = new Set(index.filter((x) => /^#(warframe|weapon|companion|artifact)\//.test(x.href || "")).map((x) => x.title));
    Object.values(dropsData.items || {}).forEach((e) => {
      if (!e || !e.name) return;
      if (pageTitles.has(e.name)) return;
      add(index, {
        group: "Items",
        title: e.name,
        subtitle: e.fastest || "Where to Farm",
        href: "#farming/" + (e.slug || slugify(e.name)),
        aliases: [e.name, e.name.replace(/ Blueprint$/, ""), e.kind || ""]
      });
    });
    const indexedMods = new Set([...mods]);
    Object.keys((dropsData.stats && dropsData.stats.mods) || {}).forEach((name) => {
      if (indexedMods.has(name)) return;
      indexedMods.add(name);
      add(index, { group: "Mods", title: name, subtitle: "Mod stats, ranks, and where to farm", href: "#farming/" + slugify(name), aliases: [name] });
    });
    const indexedArcanes = new Set([...arcanes]);
    Object.keys((dropsData.stats && dropsData.stats.arcanes) || {}).forEach((name) => {
      if (indexedArcanes.has(name)) return;
      indexedArcanes.add(name);
      add(index, { group: "Arcanes", title: name, subtitle: "Arcane stats, ranks, and where to farm", href: "#farming/" + slugify(name), aliases: [name, name.replace(/^Arcane /, "")] });
    });

    (data.activities || []).forEach((a) => {
      add(index, { group: "Activities", title: a.name, subtitle: a.group || "Activity", href: "#activities/" + a.id, aliases: [a.name, a.group, a.summary] });
      (a.subActivities || []).forEach((s) => {
        add(index, { group: "Activities", title: s.name, subtitle: a.name, href: "#activities/" + a.id + "/" + s.id, aliases: [s.name, a.name] });
      });
    });

    ((events && events.events) || []).forEach((e) => {
      add(index, { group: "Events", title: e.name, subtitle: e.kind || "Event", href: "#events/" + e.id, aliases: [e.name, e.kind, e.group] });
    });

    ((issues && issues.items) || []).forEach((it) => {
      add(index, { group: "Known Issues", title: it.title, subtitle: it.status || "Issue", href: "#issues", aliases: [it.title, it.summary, ...(it.affected || []), ...(it.symptoms || [])] });
    });

    return index;
  }

  function search(index, query, limit) {
    const q = String(query || "").trim();
    if (!q) return [];
    const scored = [];
    for (const entry of index) {
      const score = scoreEntry(q, entry);
      if (score >= 55) scored.push({ entry, score });
    }
    scored.sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title));
    const seen = new Set();
    const out = [];
    const groupCap = { Relics: 6, Items: 10 };
    const counts = {};
    const lim = limit || 40;
    for (const row of scored) {
      const key = row.entry.href + "|" + row.entry.title;
      if (seen.has(key)) continue;
      const cap = groupCap[row.entry.group] || 14;
      if ((counts[row.entry.group] || 0) >= cap) continue;
      seen.add(key);
      counts[row.entry.group] = (counts[row.entry.group] || 0) + 1;
      out.push(row.entry);
      if (out.length >= lim) break;
    }
    if (out.length < lim) {
      for (const row of scored) {
        const key = row.entry.href + "|" + row.entry.title;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(row.entry);
        if (out.length >= lim) break;
      }
    }
    return out;
  }

  function groupResults(results) {
    const map = new Map();
    results.forEach((r) => {
      if (!map.has(r.group)) map.set(r.group, []);
      map.get(r.group).push(r);
    });
    return [...map.entries()].map(([group, items]) => ({ group, items }));
  }

  /* Combobox state for the global search input: the markup gives the
     input role="combobox" with aria-controls pointing at the results
     dropdown, and aria-expanded mirrors the dropdown here. The site
     opens and closes the dropdown by toggling its hidden class and
     filling its contents, so watch both. */
  function syncCombobox() {
    const input = document.getElementById("global-search-input");
    const drop = document.getElementById("global-search-drop");
    if (!input || !drop) return;
    const open = !drop.classList.contains("hidden") && drop.innerHTML.trim() !== "";
    input.setAttribute("aria-expanded", open ? "true" : "false");
  }
  if (typeof document !== "undefined") {
    const startComboboxSync = () => {
      const drop = document.getElementById("global-search-drop");
      if (drop && typeof MutationObserver !== "undefined") {
        new MutationObserver(syncCombobox).observe(drop, { attributes: true, attributeFilter: ["class"], childList: true });
      }
      document.addEventListener("input", (event) => { if (event.target && event.target.id === "global-search-input") syncCombobox(); }, true);
      document.addEventListener("click", syncCombobox, true);
      syncCombobox();
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", startComboboxSync);
    else startComboboxSync();
  }

  root.WFSearch = { buildIndex, search, groupResults, slugify, norm, compact };
})(typeof window !== "undefined" ? window : globalThis);
