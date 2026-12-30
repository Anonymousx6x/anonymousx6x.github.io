/* Warframe Loadouts v2: in-game style mod screen and Quick Builds list. Needs engine.js. */
(function () {
  "use strict";
  const E = window.WFEngine;
  const STATUS = "Not yet team-reviewed";
  const STATUS_AGREED = "Team-reviewed";
  function statusText(b) {
    return window.WFUI && window.WFUI.statusLabel ? window.WFUI.statusLabel(b) : ((b && b.status) || STATUS);
  }
  function statusPillHtml(b) {
    const st = statusText(b);
    const cls = st === STATUS_AGREED ? "pill status-team-reviewed" : "pill pending";
    return `<span class="${cls}">${esc(st)}</span>`;
  }
  const KIND_LABEL = { warframe: "Warframe", primary: "Primary", secondary: "Secondary", melee: "Melee", companion: "Companion", companionWeapon: "Companion weapon" };
  const SLOT_KINDS = ["warframe", "primary", "secondary", "melee", "companion", "companionWeapon"];
  const EMPTY_LOADOUT = () => ({ warframe: null, primary: null, secondary: null, melee: null, companion: null, companionWeapon: null });
  const kindHasExilus = (kind) => E.hasExilusSlot ? E.hasExilusSlot(kind) : (kind === "warframe" || kind === "primary" || kind === "secondary" || kind === "melee");
  const S = {
    game: null, builds: null, mods: {}, items: {}, pools: {},
    cfg: null, innate: null, item: null, selected: "s0", panel: "mods", search: "", polFilter: "", showAll: false,
    loadedBuild: null, ready: false, arcaneNote: "", loadout: EMPTY_LOADOUT(), quietSave: false,
    notOwned: {}, notOwnedNames: {}, altPick: {}, preVariant: null, swapOffers: {}, sheet: null, swapNote: "",
    itemNotOwned: {}, itemNotOwnedNames: {}, itemOffers: [], wstats: {}, wabilities: [], arcaneStats: {},
    arcaneNotOwned: {}, shardNotOwned: {}, shardNotOwnedKeys: {}, arcaneOffers: {}, shardOffers: {},
    undo: null
  };

  /* Candidate #13 (owner-approved): the three bulk editor actions —
     Auto Forma, Remove all Forma, and Clear mods — each snapshot the
     board first, so one Undo button brings back exactly what was
     there. The snapshot is replaced by the next bulk action and
     dropped when the item or the loaded build changes. */
  function snapshotUndo(a) {
    const label = a === "apply" ? "Auto Forma" : a === "reset" ? "Remove all Forma" : "Clear mods";
    const copy = (o) => JSON.parse(JSON.stringify(o || {}));
    S.undo = {
      label,
      cfg: JSON.parse(JSON.stringify(S.cfg)),
      build: S.loadedBuild ? S.loadedBuild.id : null,
      notOwned: copy(S.notOwned), altPick: copy(S.altPick),
      preVariant: S.preVariant ? copy(S.preVariant) : null,
      arcaneNotOwned: copy(S.arcaneNotOwned), shardNotOwned: copy(S.shardNotOwned)
    };
  }
  function doUndo() {
    const u = S.undo;
    if (!u) return;
    S.cfg = u.cfg;
    S.loadedBuild = u.build ? (S.builds.quickBuilds || []).find((b) => b.id === u.build) || null : null;
    S.notOwned = u.notOwned; S.altPick = u.altPick; S.preVariant = u.preVariant;
    S.arcaneNotOwned = u.arcaneNotOwned; S.shardNotOwned = u.shardNotOwned;
    S.undo = null; S.sheet = null;
    stashCurrent();
    save();
  }
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const polName = (p) => (E.POL[p] || E.POL[""]).name;
  const glyph = (p) => (p ? `<span class="pol pol-${polClass(p)}" title="${esc(polName(p))}" aria-label="${esc(polName(p))} polarity">${esc(E.POL[p].glyph)}</span>` : "");
  function polClass(p) { return { V: "madurai", D: "vazarin", "-": "naramon", "=": "zenurik", R: "unairu", Y: "penjaga", U: "umbra", "*": "universal" }[p] || "none"; }
  const slotLabel = (key, kind) => key === "top" ? (kind === "warframe" ? "Aura" : kind === "companionWeapon" ? "Posture" : "Stance") : key === "exilus" ? "Exilus" : key[0] === "a" ? "Arcane " + (Number(key.slice(1)) + 1) : key[0] === "h" ? "Archon Shard " + (Number(key.slice(1)) + 1) : "Slot " + (Number(key.slice(1)) + 1);

  async function load() {
    const res = await fetch(window.__dataUrl ? window.__dataUrl("data/game.json") : "data/game.json", { cache: "force-cache" });
    if (!res.ok) throw new Error("Could not load data/game.json (" + res.status + ")");
    S.game = await res.json();
    S.game.mods.forEach((m) => (S.mods[m.n] = m));
    S.game.items.forEach((i) => (S.items[i.k + ":" + i.n] = i));
    try {
      const sr = await fetch(window.__dataUrl ? window.__dataUrl("data/stats.json") : "data/stats.json", { cache: "force-cache" });
      if (sr.ok) { const st = await sr.json(); S.wstats = st.weapons || {}; S.wabilities = st.abilities || []; S.arcaneStats = st.arcanes || {}; }
    } catch (e) { /* item substitution falls back to category ranking without stats */ }
  }

  function innateOf(item) {
    // Companions carry 10 mod slots; everything else the editor
    // supports carries 8. Companion claws carry a posture (stance)
    // polarity like melee does; robotic companion weapons do not.
    const n = item.k === "companion" ? 10 : 8;
    const sl = (item.pl || []).slice(0, n); while (sl.length < n) sl.push("");
    return { top: item.k === "warframe" ? item.a || "" : (item.k === "melee" || item.k === "companionWeapon") ? item.st || "" : "", exilus: item.ex || "", slots: sl };
  }
  function maxRankOf() { return (S.item && S.item.rk) || 30; }
  function isOver() { return maxRankOf() > 30; }
  function syncRank(raiseToMax) {
    if (!S.cfg || !S.item) return;
    if (!isOver()) { S.cfg.rank = Math.max(0, Math.min(S.cfg.rank || 30, S.item.rk || 30)); return; }
    const used = E.formaUsed(S.cfg, S.innate).total;
    const reach = E.rankForForma(used, maxRankOf());
    if (raiseToMax || S.cfg.rank > reach || S.cfg.rank == null) S.cfg.rank = reach;
    else S.cfg.rank = Math.max(0, Math.min(S.cfg.rank, reach));
  }
  function optOpts() { return { exalted: isExalted(), maxRank: maxRankOf() }; }
  function evOpts() { return { maxRank: maxRankOf(), formaCount: E.formaUsed(S.cfg, S.innate).total }; }
  function newCfg(item) {
    const inn = innateOf(item);
    const over = (item.rk || 30) > 30;
    // Companions and their weapons have no Exilus slot and take no
    // arcanes in game; the exilus entry stays in the config shape
    // (empty, and locked by the engine) but is never rendered, and
    // the arcane list is empty so no arcane row renders either.
    const companionKind = item.k === "companion" || item.k === "companionWeapon";
    return {
      kind: item.k, item: item.n, rank: over ? 30 : (item.rk || 30), reactor: true,
      top: item.k === "warframe" || item.k === "melee" || (item.k === "companionWeapon" && item.st != null) ? { mod: "", pol: inn.top } : null,
      exilus: { mod: "", pol: inn.exilus },
      slots: inn.slots.map((p) => ({ mod: "", pol: p })),
      arcanes: item.k === "warframe" ? ["", ""] : companionKind ? [] : [""],
      arcaneRanks: item.k === "warframe" ? [5, 5] : companionKind ? [] : [5],
      shards: item.k === "warframe" ? (window.WFUI ? window.WFUI.emptyShards() : [{ color: "", tau: false, bonus: "" }, { color: "", tau: false, bonus: "" }, { color: "", tau: false, bonus: "" }, { color: "", tau: false, bonus: "" }, { color: "", tau: false, bonus: "" }]) : []
    };
  }
  function setItem(kind, name, keepMods) {
    const item = S.items[kind + ":" + name];
    if (!item) return false;
    S.notOwned = {}; S.altPick = {}; S.preVariant = null; S.sheet = null; S.undo = null;
    S.arcaneNotOwned = {}; S.shardNotOwned = {}; S.arcaneOffers = {}; S.shardOffers = {};
    const old = S.cfg;
    S.item = item; S.innate = innateOf(item); S.cfg = newCfg(item); S.loadedBuild = null;
    if (keepMods && old && old.kind === kind) {
      S.cfg.slots.forEach((s, i) => (s.mod = old.slots[i].mod));
      if (S.cfg.top && old.top) S.cfg.top.mod = old.top.mod;
      S.cfg.exilus.mod = old.exilus.mod;
      if (old.arcanes) S.cfg.arcanes = S.cfg.arcanes.map((_, i) => old.arcanes[i] || "");
      if (old.arcaneRanks) S.cfg.arcaneRanks = S.cfg.arcaneRanks.map((_, i) => old.arcaneRanks[i] == null ? 5 : old.arcaneRanks[i]);
      if (kind === "warframe" && old.shards) S.cfg.shards = old.shards.map((s) => ({ color: s.color || "", tau: !!s.tau, bonus: s.bonus || "" }));
    }
    S.pools[item.k + ":" + item.n] = E.modPool(item, S.game.mods);
    save();
    return true;
  }
  function entry(key) {
    if (key === "top") return S.cfg.top; if (key === "exilus") return S.cfg.exilus;
    if (key[0] === "s") return S.cfg.slots[Number(key.slice(1))];
    return null;
  }
  function innatePol(key) {
    if (key === "top") return S.innate.top; if (key === "exilus") return S.innate.exilus;
    if (key[0] === "s") return S.innate.slots[Number(key.slice(1))]; return "";
  }
  function isExalted() { return S.item && S.item.c === "Exalted Weapon"; }

  /* ---------- The tap-a-mod sheet is the editor's interaction ----------
     The sheet flow (tap a filled slot and one focused sheet opens with
     the mod's cost, a rank stepper, a remove button, and the "I do not
     have this mod" swaps in the same sheet) shipped first as an Atlas
     Prime demo and is now the standard behavior for every item the
     editor supports. The deep link #editor/atlas-prime still loads
     Atlas Prime's recommended build, which now simply lands in the
     standard editor. */
  const DEEP_LINK_BUILD = "roster-atlas-prime-god";
  // The app router canonicalizes #editor/atlas-prime down to #editor as
  // it opens the tab, so the deep-link segment is read from the raw hash
  // index.html captured before any app script ran (window.__bootHash).
  const bootParts = (window.__bootHash || location.hash || "").replace(/^#/, "").split("?")[0].split("/").filter(Boolean);
  let deepLinkBooted = false;
  function maybeDeepLinkBoot() {
    if (deepLinkBooted || !S.builds || !S.game) return;
    const now = (location.hash || "").replace(/^#/, "").split("?")[0].split("/").filter(Boolean);
    const parts = (now[0] === "editor" && now[1] === "atlas-prime") ? now : bootParts;
    if (parts[0] !== "editor" || parts[1] !== "atlas-prime") return;
    let done = false;
    try {
      const frame = (S.builds.quickBuilds || []).find((b) => b.id === DEEP_LINK_BUILD);
      // The app's runtime build list carries this build's kind as "frame"
      // while the editor's item index keys it "warframe"; align the
      // build object so the editor can load it at all.
      if (frame && frame.kind === "frame") frame.kind = "warframe";
      const UI = window.WFUI;
      if (frame && UI && UI.assembleLoadout) {
        const ctx = UI.contextFor ? UI.contextFor({ name: frame.activity || "", summary: frame.activity || "" }, null, null) : null;
        const kit = UI.assembleLoadout(frame, S.builds.quickBuilds, ctx);
        if (kit && kit.frame) done = loadLoadout(kit);
      }
      if (!done) done = loadBuild(DEEP_LINK_BUILD);
    } catch (e) { done = false; }
    if (done) { deepLinkBooted = true; renderModScreen(); }
    // else: data not in yet; a later render retries
  }

  function loadBuild(id) {
    const b = (S.builds.quickBuilds || []).find((x) => x.id === id);
    if (!b) return false;
    S.notOwned = {}; S.altPick = {}; S.preVariant = null; S.sheet = null; S.undo = null;
    S.arcaneNotOwned = {}; S.shardNotOwned = {}; S.arcaneOffers = {}; S.shardOffers = {};
    // A build whose item the arsenal data does not carry cannot be
    // edited here; fail safe instead of loading it into a wrong screen.
    // A few published builds carry kind "frame" where the item index
    // keys the same kind "warframe"; align it here so those builds
    // (the Atlas Prime ladder among them) load on every path, not
    // only through the deep link's one-off fix-up.
    const kind = b.kind === "frame" ? "warframe" : b.kind;
    if (!setItem(kind, b.item, false)) return false;
    /* Seat the build exactly as its record stores it: the engine's
       recordConfig places mods at the slots the record's Forma plan
       names (keeping any slot the plan leaves empty), and applies the
       plan's polarities and per-mod ranks as stored. The editor used
       to seat mods compactly in list order and then re-run the Forma
       optimizer, which invented a different plan — a stance Forma on
       Kronen Prime, an Umbra seat on Atlas Prime — and so printed a
       different capacity than the build card for the same step. With
       the stored plan applied, the editor's evaluate() and the card's
       recordCapacity() are the same computation on the same config.
       Only a record with no plan at all falls back to the optimizer. */
    const rc = E.recordConfig ? E.recordConfig(b, S.item) : null;
    if (rc) {
      if (S.cfg.top && rc.cfg.top) {
        S.cfg.top.mod = rc.cfg.top.mod || "";
        S.cfg.top.pol = rc.cfg.top.pol || "";
        if (rc.cfg.top.rank != null) S.cfg.top.rank = rc.cfg.top.rank;
      }
      S.cfg.exilus.mod = rc.cfg.exilus.mod || "";
      S.cfg.exilus.pol = rc.cfg.exilus.pol || "";
      if (rc.cfg.exilus.rank != null) S.cfg.exilus.rank = rc.cfg.exilus.rank;
      S.cfg.slots = rc.cfg.slots.map((s) => ({ ...s }));
    } else {
      if (S.cfg.top) S.cfg.top.mod = b.top || "";
      S.cfg.exilus.mod = b.exilus || "";
      b.mods.forEach((m, i) => (S.cfg.slots[i].mod = m || ""));
      // Per-mod ranks: a build's forma.plan entry may carry "rank" for a mod seated
      // below max rank (e.g. Dual Ichor's rank-0 Virulent Scourge and Vicious Frost,
      // priced at drain 4, not the max-rank 7). Apply it to the slot holding that mod.
      ((b.forma && b.forma.plan) || []).forEach((p) => {
        if (!p || p.rank == null || !p.mod) return;
        const slot = S.cfg.slots.find((s) => s.mod === p.mod);
        if (slot) slot.rank = p.rank;
        else if (S.cfg.top && S.cfg.top.mod === p.mod) S.cfg.top.rank = p.rank;
        else if (S.cfg.exilus && S.cfg.exilus.mod === p.mod) S.cfg.exilus.rank = p.rank;
      });
    }
    S.cfg.arcanes = S.cfg.arcanes.map((_, i) => (b.arcanes || [])[i] || "");
    // Published builds seat their arcanes at max rank; the rank is the
    // editor's to lower afterwards in the arcane's sheet.
    S.cfg.arcaneRanks = S.cfg.arcanes.map(() => 5);
    if (S.cfg.kind === "warframe") {
      const src = b.shards && b.shards.length ? b.shards : [];
      S.cfg.shards = (window.WFUI ? window.WFUI.emptyShards() : []).map((empty, i) => {
        const s = src[i];
        return s ? { color: s.color || "", tau: !!s.tau, bonus: s.bonus || "" } : (empty || { color: "", tau: false, bonus: "" });
      });
    } else {
      S.cfg.shards = [];
    }
    S.loadedBuild = b;
    if (rc) {
      /* A stored total can exceed the Forma its plan's polarities
         imply — the extra Forma are the rank-raising spares the
         optimizer itself records on overlevel weapons. Carry the
         difference as extraForma (the same spare-Forma count
         applyPlan sets) so formaUsed, the rank sync, and the
         capacity bar all see the record's own Forma count, exactly
         as the card's recordCapacity does. */
      const spare = Math.max(0, ((b.forma && b.forma.total) || 0) - E.formaUsed(S.cfg, S.innate).total);
      if (spare) S.cfg.extraForma = spare;
      syncRank(true);
    }
    else applyPlan(); // no stored plan: show the build already polarized with the fewest Forma
    S.selected = "s0";
    save();
    return true;
  }

  function evaluateAll() {
    const used = E.formaUsed(S.cfg, S.innate);
    const ev = E.evaluate(S.cfg, S.mods, evOpts());
    const opt = E.optimize(S.cfg, S.innate, S.mods, optOpts());
    const problems = E.validate(S.cfg, S.item, S.mods);
    return { ev, used, opt, problems };
  }
  function applyPlan() {
    const opt = E.optimize(S.cfg, S.innate, S.mods, optOpts());
    if (!opt.fits) return false;
    opt.plan.forEach((p) => { const e = entry(p.key); if (e) e.pol = p.pol; });
    if ((S.cfg.kind === "melee" || S.cfg.kind === "companionWeapon") && S.cfg.top && opt.stancePol != null) S.cfg.top.pol = opt.stancePol;
    let spare = opt.spareForma || 0;
    const keys = (kindHasExilus(S.cfg.kind) ? ["exilus"] : []).concat((S.cfg.slots || []).map((_, i) => "s" + i));
    for (const key of keys) {
      if (!spare) break;
      const e = entry(key);
      if (!e || e.pol) continue;
      e.pol = (e.mod && S.mods[e.mod] && S.mods[e.mod].p) || "V";
      spare--;
    }
    S.cfg.extraForma = spare || 0;
    syncRank(true);
    save();
    return true;
  }
  function resetForma() {
    if (S.cfg.top) S.cfg.top.pol = S.innate.top;
    S.cfg.exilus.pol = S.innate.exilus;
    S.cfg.slots.forEach((s, i) => (s.pol = S.innate.slots[i]));
    S.cfg.extraForma = 0;
    syncRank(false);
    save();
  }
  function stashCurrent() {
    if (!S.cfg) return;
    S.loadout[S.cfg.kind] = { cfg: S.cfg, item: S.item, innate: S.innate, build: S.loadedBuild };
  }
  function normalizeShards(cfg) {
    if (!cfg) return cfg;
    if (cfg.kind === "warframe") {
      const empty = window.WFUI ? window.WFUI.emptyShards() : [{ color: "", tau: false, bonus: "" }, { color: "", tau: false, bonus: "" }, { color: "", tau: false, bonus: "" }, { color: "", tau: false, bonus: "" }, { color: "", tau: false, bonus: "" }];
      const src = cfg.shards || [];
      cfg.shards = empty.map((e, i) => {
        const s = src[i];
        return s ? { color: s.color || "", tau: !!s.tau, bonus: s.bonus || "" } : e;
      });
    } else if (!cfg.shards) {
      cfg.shards = [];
    }
    return cfg;
  }
  // Saved configs from before arcane ranks existed carry no
  // arcaneRanks; give every config the full shape with max-rank
  // defaults so the arcane sheet and cards can rely on it.
  function normalizeArcanes(cfg) {
    if (!cfg) return cfg;
    const want = cfg.kind === "warframe" ? 2 : (cfg.kind === "companion" || cfg.kind === "companionWeapon") ? 0 : 1;
    const src = Array.isArray(cfg.arcaneRanks) ? cfg.arcaneRanks : [];
    cfg.arcaneRanks = Array.from({ length: want }, (_, i) => {
      const r = src[i];
      return r == null ? 5 : Math.max(0, Math.min(5, r));
    });
    return cfg;
  }
  function applySavedCfg(cfg, buildId) {
    if (!cfg || !S.items[cfg.kind + ":" + cfg.item]) return false;
    const prev = S.quietSave;
    S.quietSave = true;
    setItem(cfg.kind, cfg.item, false);
    S.quietSave = prev;
    S.cfg = normalizeArcanes(normalizeShards(cfg));
    S.loadedBuild = buildId ? (S.builds.quickBuilds || []).find((b) => b.id === buildId) || null : null;
    if (S.item) S.pools[S.item.k + ":" + S.item.n] = E.modPool(S.item, S.game.mods);
    syncRank(false);
    stashCurrent();
    return true;
  }
  function activateSlot(kind) {
    if (!KIND_LABEL[kind]) return false;
    stashCurrent();
    const slot = S.loadout[kind];
    if (slot && slot.cfg && S.items[slot.cfg.kind + ":" + slot.cfg.item]) {
      S.cfg = slot.cfg;
      S.item = slot.item;
      S.innate = slot.innate;
      S.loadedBuild = slot.build;
      if (S.item) S.pools[S.item.k + ":" + S.item.n] = E.modPool(S.item, S.game.mods);
      if (!S.item || !S.innate) {
        const item = S.items[slot.cfg.kind + ":" + slot.cfg.item];
        S.item = item;
        S.innate = innateOf(item);
      }
    } else {
      const defaults = { warframe: "Baruuk", primary: "Phenmor", secondary: "Kunai", melee: "Nikana Prime", companion: "Panzer Vulpaphyla", companionWeapon: "Panzer Vulpaphyla Claws" };
      const first = S.game.items.find((i) => i.k === kind && i.n === defaults[kind]) || S.game.items.find((i) => i.k === kind);
      if (!first) return false;
      setItem(kind, first.n, false);
      S.loadedBuild = null;
    }
    S.selected = "s0";
    S.panel = "mods";
    save();
    return true;
  }
  function loadLoadout(kit) {
    if (!kit) return false;
    const pieces = {
      warframe: kit.frame,
      primary: (kit.primarySlot && kit.primarySlot.build) || kit.primary,
      secondary: (kit.secondarySlot && kit.secondarySlot.build) || kit.secondary,
      melee: (kit.meleeSlot && kit.meleeSlot.build) || kit.melee,
      companion: (kit.companionSlot && kit.companionSlot.build) || kit.companion,
      companionWeapon: (kit.companionWeaponSlot && kit.companionWeaponSlot.build) || kit.companionWeapon
    };
    S.loadout = EMPTY_LOADOUT();
    let firstKind = null;
    S.quietSave = true;
    for (const kind of SLOT_KINDS) {
      const b = pieces[kind];
      if (!b || !b.id) continue;
      loadBuild(b.id);
      stashCurrent();
      if (!firstKind) firstKind = kind;
    }
    S.quietSave = false;
    if (!firstKind) { save(); return false; }
    activateSlot(firstKind);
    renderModScreen();
    return true;
  }
  function slotBar() {
    return `<div class="loadout-slot-bar" role="tablist" aria-label="Loadout slots to edit">${SLOT_KINDS.map((kind) => {
      const slot = S.loadout[kind];
      const current = S.cfg && S.cfg.kind === kind;
      const name = current ? S.cfg.item : (slot && slot.cfg && slot.cfg.item);
      const label = name || "No build for this slot yet";
      return `<button type="button" class="loadout-slot-btn${current ? " is-active" : ""}${name ? "" : " is-empty"}" data-edit-slot="${kind}" role="tab" aria-selected="${current ? "true" : "false"}">
        <span class="kicker">${esc(KIND_LABEL[kind])}</span>
        <span>${esc(label)}</span>
      </button>`;
    }).join("")}</div>`;
  }
  function save() {
    if (S.quietSave) return;
    try {
      stashCurrent();
      const loadout = {};
      for (const kind of SLOT_KINDS) {
        const s = S.loadout[kind];
        if (s && s.cfg) loadout[kind] = { cfg: s.cfg, build: s.build && s.build.id };
      }
      localStorage.setItem("wf-modscreen-v2", JSON.stringify({ cfg: S.cfg, build: S.loadedBuild && S.loadedBuild.id, loadout, activeKind: S.cfg && S.cfg.kind, notOwned: S.notOwned, notOwnedNames: S.notOwnedNames, altPick: S.altPick, preVariant: S.preVariant, itemNotOwned: S.itemNotOwned, itemNotOwnedNames: S.itemNotOwnedNames, arcaneNotOwned: S.arcaneNotOwned, shardNotOwned: S.shardNotOwned, shardNotOwnedKeys: S.shardNotOwnedKeys }));
    } catch (e) { /* private mode */ }
  }
  function restore() {
    try {
      const raw = JSON.parse(localStorage.getItem("wf-modscreen-v2") || "null");
      if (!raw || !raw.cfg || !S.items[raw.cfg.kind + ":" + raw.cfg.item]) return false;
      S.quietSave = true;
      S.loadout = EMPTY_LOADOUT();
      if (raw.loadout) {
        for (const kind of SLOT_KINDS) {
          const piece = raw.loadout[kind];
          if (piece && piece.cfg) applySavedCfg(piece.cfg, piece.build);
        }
      }
      const ok = applySavedCfg(raw.cfg, raw.build);
      S.notOwned = raw.notOwned || {};
      S.notOwnedNames = raw.notOwnedNames || {};
      S.altPick = raw.altPick || {};
      S.preVariant = raw.preVariant || null;
      S.itemNotOwned = raw.itemNotOwned || {};
      S.itemNotOwnedNames = raw.itemNotOwnedNames || {};
      S.arcaneNotOwned = raw.arcaneNotOwned || {};
      S.shardNotOwned = raw.shardNotOwned || {};
      S.shardNotOwnedKeys = raw.shardNotOwnedKeys || {};
      S.quietSave = false;
      if (ok) { save(); return true; }
    } catch (e) { /* ignore */ }
    S.quietSave = false;
    return false;
  }

  /* ---------- rendering ---------- */
  function costLine(key, modName) {
    const e = entry(key); const m = S.mods[modName];
    if (!e || !m) return "";
    const isTop = key === "top";
    const v = E.evaluate({ ...S.cfg, top: isTop ? { ...e, mod: modName, rank: null } : S.cfg.top && { ...S.cfg.top, mod: "" }, exilus: key === "exilus" ? { ...e, mod: modName, rank: null } : { ...S.cfg.exilus, mod: "" }, slots: S.cfg.slots.map((s, i) => ("s" + i === key ? { ...s, mod: modName, rank: null } : { ...s, mod: "" })) }, S.mods);
    const part = isTop ? v.top : key === "exilus" ? v.exilus : v.slots[Number(key.slice(1))];
    const rel = part.rel;
    const word = rel === "match" ? "matches" : rel === "mismatch" ? "wrong polarity" : "no polarity";
    if (isTop && m.b < 0) return `<span class="cost ${rel}">+${part.value}</span> <span class="muted">${word}</span>`;
    return `<span class="cost ${rel}">${part.drain}</span> <span class="muted">${word}</span>`;
  }

  function modCard(key, e, part) {
    const m = e && e.mod ? S.mods[e.mod] : null;
    const kind = S.cfg.kind;
    const label = slotLabel(key, kind);
    const formad = (e && e.pol || "") !== (innatePol(key) || "");
    const sel = S.selected === key;
    const slotPol = e ? e.pol : "";
    const cls = ["mslot", key === "top" ? "mslot-top" : key === "exilus" ? "mslot-ex" : "", sel ? "selected" : "", m ? "filled rar-" + (m.n.startsWith("Primed ") ? "P" : (m.q || "C")) : "empty"].join(" ");
    let inner;
    if (m) {
      const rank = e.rank == null ? m.r : e.rank;
      const pips = m.r ? `<span class="pips" aria-label="Rank ${rank} of ${m.r}">${"\u25CF".repeat(Math.min(rank, 10))}${"\u25CB".repeat(Math.max(0, Math.min(m.r, 10) - Math.min(rank, 10)))}</span>` : "";
      const num = key === "top" && m.b < 0 ? "+" + part.value : part.drain;
      inner = `<span class="mc-top"><span class="mc-drain ${part.rel}">${num}</span>${glyph(m.p)}</span>
        <span class="mc-name">${esc(m.n)}</span>${pips}${S.notOwned[key] ? `<span class="notown-badge">Not owned</span>` : ""}`;
    } else {
      inner = `<span class="mc-empty">${key === "exilus" ? "Exilus: tap to add" : key === "top" ? (kind === "warframe" ? "Aura: tap to add" : kind === "companionWeapon" ? "Posture: tap to add" : "Stance: tap to add") : "Tap to add a mod"}</span>`;
    }
    return `<button type="button" class="${cls}" data-slot="${key}" aria-pressed="${sel}" aria-label="${esc(label)}${m ? ": " + esc(m.n) : ": empty"}${slotPol ? ", " + esc(polName(slotPol)) + " slot" : ""}">
      <span class="slot-pol">${glyph(slotPol)}${formad ? `<span class="forma-dot" title="Forma applied here">F</span>` : ""}</span>
      ${inner}
      <span class="slot-name">${esc(label)}</span>
    </button>`;
  }
  function arcaneCard(i) {
    const a = S.cfg.arcanes[i]; const key = "a" + i; const sel = S.selected === key;
    const rk = arcaneRank(i);
    return `<button type="button" class="aslot ${a ? "filled" : "empty"} ${sel ? "selected" : ""}" data-slot="${key}" aria-pressed="${sel}" aria-label="Arcane ${i + 1}: ${esc(a ? a + ", rank " + rk + " of 5" : "empty")}">
      <span class="a-gem" aria-hidden="true">\u25C6</span><span class="a-name">${esc(a || "Arcane: tap to add")}</span>${a ? `<span class="a-rank muted">Rank ${rk} of 5</span>` : ""}${S.arcaneNotOwned[key] ? `<span class="notown-badge">Not owned</span>` : ""}</button>`;
  }
  function shardCard(i) {
    const sh = (S.cfg.shards || [])[i] || { color: "", tau: false, bonus: "" };
    const key = "h" + i; const sel = S.selected === key;
    const UI = window.WFUI;
    const entryB = resolveShardBonus(sh);
    const label = UI && sh.color ? UI.formatShard(entryB ? { color: sh.color, tau: sh.tau, bonus: entryB.id } : sh) : "Archon Shard " + (i + 1);
    const colorCls = sh.color ? " shard-" + sh.color.toLowerCase() : "";
    return `<button type="button" class="sslot ${sh.color ? "filled" : "empty"}${colorCls} ${sel ? "selected" : ""}" data-slot="${key}" aria-pressed="${sel}" aria-label="${esc(label)}">
      <span class="s-gem" aria-hidden="true"></span>
      <span class="s-name">${esc(sh.color ? ((sh.tau ? "Tauforged " : "") + sh.color) : "Shard")}</span>
      <span class="s-bonus muted">${esc(sh.color && entryB ? entryB.label + " " + (sh.tau ? entryB.tau : entryB.regular) : sh.color ? "bonus not in the shard table" : "empty")}</span>${S.shardNotOwned[key] ? `<span class="notown-badge">Not owned</span>` : ""}
    </button>`;
  }

  function formaPanel(r) {
    const { ev, used, opt } = r;
    const k = S.cfg.kind;
    const sup = k === "warframe" || k === "companion" ? "Orokin Reactor" : "Orokin Catalyst";
    const reqs = [];
    if (S.cfg.reactor) reqs.push(sup);
    if (S.cfg.exilus.mod) reqs.push(k === "warframe" ? "Exilus Warframe Adapter" : "Exilus Weapon Adapter");
    if (k !== "warframe" && S.cfg.arcanes.some(Boolean)) reqs.push((KIND_LABEL[k]) + " Arcane Adapter");
    const shortBy = ev.remaining < 0 ? -ev.remaining : 0;
    let advice = "";
    if (shortBy) {
      if (opt.fits) {
        const steps = opt.steps.map((s) => `<li>${s.stance ? (k === "companionWeapon" ? "Posture slot" : "Stance slot") : esc(s.mod)}: Forma to <b>${esc(polName(s.pol))}</b> ${glyph(s.pol)}${s.umbra ? " (needs an Umbra Forma)" : ""}</li>`).join("");
        advice = `<div class="short-warn" role="alert"><b>${shortBy} capacity short.</b> You need more capacity. Fewest Forma that fits this build: <b>${opt.total}</b>${opt.umbra ? ` (${opt.regular} Forma + ${opt.umbra} Umbra Forma)` : ""}.
          <ol class="forma-steps">${steps}</ol>
          <button type="button" class="act primary" data-act="apply">Apply these Forma</button></div>`;
      } else {
        advice = `<div class="short-warn" role="alert"><b>${shortBy} capacity short.</b> This set cannot fit even with every slot matched. Swap a mod for a cheaper one or lower a mod's rank.</div>`;
      }
    }
    const minTxt = opt.fits ? `${opt.total}${opt.umbra ? ` (${opt.regular} Forma + ${opt.umbra} Umbra)` : ""}${opt.stanceForma ? " incl. stance slot" : ""}` : "no fit";
    const usedTxt = `${used.total}${used.umbra ? ` (${used.regular} + ${used.umbra} Umbra)` : ""}${used.omni ? ` + ${used.omni} Omni` : ""}`;
    const pct = ev.capacity > 0 ? Math.min(100, Math.round((ev.used / ev.capacity) * 100)) : 100;
    return `<div class="cap-wrap ${shortBy ? "over" : ""}">
        <div class="cap-head"><span class="cap-label">Capacity</span><span class="cap-num" aria-live="polite">${ev.used} <small>/ ${ev.capacity} (${ev.capacity - ev.used} left)</small></span></div>
        <div class="cap-bar" role="meter" aria-valuemin="0" aria-valuemax="${ev.capacity}" aria-valuenow="${ev.used}" aria-label="Capacity used"><span style="width:${pct}%"></span></div>
        <div class="cap-sub muted">${ev.used} used. Base ${ev.base}${S.cfg.reactor ? ` (${sup} doubles it)` : ""}${ev.bonus ? `, ${k === "warframe" ? "aura" : k === "companionWeapon" ? "posture" : "stance"} adds +${ev.bonus}` : ""}${isOver() ? `. This weapon gains 2 ranks per Forma, up to ${maxRankOf()} at 5 Forma, so ${used.total} Forma reaches rank ${E.rankForForma(used.total, maxRankOf())}` : ""}.</div>
        <p class="cap-gloss">Capacity is the room you have for mods. Every mod takes up some of it. Forma changes a slot's symbol, and a mod with the same symbol costs half, so Forma is how you make room when the bar goes over.</p>
      </div>
      <div class="forma-box">
        <div class="forma-big"><span class="fb-num">${usedTxt}</span><span class="fb-label">Forma on this setup</span></div>
        <div class="forma-big alt"><span class="fb-num">${minTxt}</span><span class="fb-label">Fewest Forma that fits</span></div>
      </div>
      <p class="reqs"><b>Also needs:</b> ${reqs.length ? reqs.map(esc).join(", ") : "nothing extra"}. Each Forma resets the item to rank 0, so you re-level it.${isOver() ? " Forma used to raise rank counts in the Forma total." : ""}</p>
      ${advice}`;
  }

  /* ---------- Plain-language picker furniture ---------- */
  function purposeHtml(key) {
    let t = "";
    if (key === "top") t = S.cfg.kind === "warframe" ? "Aura slot. One Aura helps your whole squad, and it adds capacity instead of using it." : S.cfg.kind === "companionWeapon" ? "Posture slot. A Posture adds capacity and sets how this companion fights." : "Stance slot. A Stance adds capacity and sets how this weapon swings.";
    else if (key === "exilus") t = "Exilus slot. Only utility mods fit here: movement and handling, not damage.";
    else if (key[0] === "a") t = "Arcane slot. Arcanes add a special effect and use no capacity.";
    else if (key[0] === "h") t = "";
    else t = "Mod slot. Any mod for this item can go here. If the mod's symbol matches the slot's symbol, it costs half as much capacity.";
    return t ? `<p class="slot-purpose">${esc(t)}</p>` : "";
  }
  function pickBtn(m, key, inUse) {
    return `<li><button type="button" class="pick ${inUse.has(m.n) ? "inuse" : ""}" data-mod="${esc(m.n)}" draggable="true">
        <span class="pk-top">${glyph(m.p)}<span class="pk-name">${esc(m.n)}</span><span class="pk-cost">${costLine(key, m.n)}</span></span>
        <span class="pk-desc muted">${esc((m.d || "").replace(/\n/g, " "))}${inUse.has(m.n) ? " (already equipped)" : ""}</span></button></li>`;
  }
  function pickListHtml(list, key, inUse) {
    if (!list.length) return `<ul class="modpick"><li class="muted">No mods match.</li></ul>`;
    const e = entry(key);
    const slotPol = e ? e.pol : "";
    if (slotPol) {
      const match = [], rest = [];
      list.forEach((m) => (E.relation(m.p, slotPol) === "match" ? match : rest).push(m));
      if (match.length && rest.length) {
        const topName = S.cfg.kind === "warframe" ? "Aura" : S.cfg.kind === "companionWeapon" ? "Posture" : "Stance";
        const head = key === "top" ? "Same symbol as the " + topName + " slot: double bonus" : "Same symbol as this slot: half cost";
        const restHead = key === "top" ? (S.cfg.kind === "warframe" ? "Other auras" : S.cfg.kind === "companionWeapon" ? "Other postures" : "Other stances") : "Other mods";
        return `<ul class="modpick"><li class="pick-group">${head}</li>${match.map((m) => pickBtn(m, key, inUse)).join("")}<li class="pick-group">${restHead}</li>${rest.map((m) => pickBtn(m, key, inUse)).join("")}</ul>`;
      }
    }
    return `<ul class="modpick">${list.map((m) => pickBtn(m, key, inUse)).join("")}</ul>`;
  }

  function sidePanel(r) {
    const key = S.selected; const k = S.cfg.kind;
    const tabs = `<div class="ptabs" role="tablist" aria-label="Slot options">
      ${[["mods", key[0] === "a" ? "Arcanes" : key[0] === "h" ? "Shards" : "Mods"], ["polarity", "Forma / Polarity"], ["builds", "Recommended builds"]].map(([id, l]) => `<button type="button" role="tab" class="ptab" aria-selected="${S.panel === id}" data-ptab="${id}">${l}</button>`).join("")}
    </div>`;
    let body = "";
    const e = entry(key);
    if (S.panel === "mods") {
      if (key[0] === "h") {
        const UI = window.WFUI;
        const i = Number(key.slice(1));
        const sh = (S.cfg.shards || [])[i] || { color: "", tau: false, bonus: "" };
        const colors = UI ? UI.shardColors() : ["Crimson", "Amber", "Azure", "Violet", "Topaz", "Emerald"];
        const bonuses = (UI && sh.color) ? UI.bonusList(sh.color) : [];
        body = `<p class="muted small">Values from the Archon Shard wiki page. Regular first, Tauforged in parentheses. Source: ${esc(UI && UI.shardSource ? UI.shardSource() : "https://wiki.warframe.com/w/Archon_Shard")}</p>
          <p class="muted small">Taking a shard back out in game costs Helminth secretions: 15% for a regular shard, 30% for a Tauforged one.</p>
          <p class="muted">Color</p>
          <div class="chips shard-colors">${colors.map((c) => `<button type="button" class="chip shard-${c.toLowerCase()}" data-shard-color="${esc(c)}" aria-pressed="${sh.color === c}">${esc(c)}</button>`).join("")}</div>
          <label class="toggle"><input type="checkbox" data-shard-tau ${sh.tau ? "checked" : ""} ${sh.color ? "" : "disabled"}> Tauforged</label>
          <p class="muted">Bonus</p>
          <ul class="modpick">${bonuses.map((b) => `<li><button type="button" class="pick ${sh.bonus === b.id ? "on" : ""}" data-shard-bonus="${esc(b.id)}" aria-pressed="${sh.bonus === b.id}">
            <span class="pk-name">${esc(b.label)}</span>
            <span class="pk-desc muted">${esc(b.regular)} (${esc(b.tau)} Tauforged)</span></button></li>`).join("") || `<li class="muted">Pick a color first.</li>`}</ul>
          ${(() => { const warn = UI && sh.bonus ? UI.shardIneligible(S.cfg.item, sh.color, sh.bonus) : ""; return warn ? `<p class="warn-list" role="status">${esc(warn)}</p>` : ""; })()}
          ${sh.color ? `<button type="button" class="act sm danger" data-act="clear-shard">Clear this shard</button>` : ""}`;
      } else if (key[0] === "a") {
        const want = k === "warframe" ? ["Warframe"] : k === "primary" ? ["Primary", "Bow", "Shotgun"] : k === "secondary" ? ["Secondary"] : ["Melee"];
        const q = S.search.toLowerCase();
        const list = S.game.arcanes.filter((a) => want.includes(a.t) && (!q || a.n.toLowerCase().includes(q)));
        body = `${purposeHtml(key)}<input class="search" type="search" placeholder="Search arcanes" value="${esc(S.search)}" data-input="search" aria-label="Search arcanes">
          ${S.arcaneNote ? `<p class="warn-list" role="status">${esc(S.arcaneNote)}</p>` : ""}
          <ul class="modpick">${list.map((a) => `<li><button type="button" class="pick" data-arcane="${esc(a.n)}"><span class="pk-name">${esc(a.n)}</span><span class="pk-desc muted">${esc(a.d)}</span></button></li>`).join("")}</ul>`;
      } else {
        const pool = S.showAll ? S.game.mods : (S.pools[S.item.k + ":" + S.item.n] || []);
        const q = S.search.toLowerCase();
        const want = (m) => {
          const stance = (m.ct || []).some((t) => /_STANCE$/.test(t));
          if (key === "top") return k === "warframe" ? m.t === "Aura" : k === "companionWeapon" ? (m.b < 0 && / Posture$/.test(m.n)) : stance;
          if (m.t === "Aura" || stance) return false;
          if ((k === "companion" || k === "companionWeapon") && m.b < 0) return false; // postures never sit in a normal slot
          if (key === "exilus") return !!m.x;
          return true;
        };
        const inUse = new Set([S.cfg.top && S.cfg.top.mod, S.cfg.exilus.mod, ...S.cfg.slots.map((s) => s.mod)].filter(Boolean));
        const list = pool.filter((m) => want(m) && (!q || m.n.toLowerCase().includes(q) || (m.d || "").toLowerCase().includes(q)) && (!S.polFilter || m.p === S.polFilter)).slice(0, 250);
        body = `${purposeHtml(key)}<input class="search" type="search" placeholder="Search ${esc(slotLabel(key, k).toLowerCase().startsWith("slot") ? "mods" : slotLabel(key, k) + " mods")}" value="${esc(S.search)}" data-input="search" aria-label="Search mods">
          <div class="chips polchips" aria-label="Filter by polarity">${["", "V", "D", "-", "=", "R", "Y", "U"].map((p) => `<button type="button" class="chip" aria-pressed="${S.polFilter === p}" data-polfilter="${p}">${p ? glyph(p) + " " + polName(p) : "All"}</button>`).join("")}</div>
          <label class="toggle small"><input type="checkbox" data-input="showall" ${S.showAll ? "checked" : ""}> Show every mod (skip weapon type filter)</label>
          ${e && e.mod ? `<p class="muted small cur-hint">Tap <b>${esc(e.mod)}</b> on the board: one sheet opens with its rank, its cost, a remove button, and the "I do not have this mod" swaps.</p>` : ""}
          ${pickListHtml(list, key, inUse)}`;
      }
    } else if (S.panel === "polarity") {
      if (key[0] === "a") body = `<p class="muted">Arcane slots have no polarity and use no capacity.</p>`;
      else if (key[0] === "h") body = `<p class="muted">Archon Shard slots have no polarity and use no capacity.</p>`;
      else {
        const isTop = key === "top"; const isEx = key === "exilus";
        const umbraOk = (k === "warframe" || k === "melee" || k === "secondary") && !isTop && !isEx;
        const stanceLocked = isTop && k === "melee" && isExalted();
        const opts = ["V", "D", "-", "=", "R", "Y"].concat(umbraOk ? ["U"] : []).concat(["*"]);
        const inn = innatePol(key);
        body = stanceLocked ? `<p class="muted">An exalted weapon's stance slot cannot take Forma (wiki Forma page).</p>` :
          `<p class="muted">Pick the polarity for <b>${esc(slotLabel(key, k))}</b>. Its built-in polarity is <b>${esc(polName(inn))}</b>. Each change from the built-in polarity costs one Forma${isTop && k === "melee" ? " (Universal on a stance slot needs a Stance Forma)" : ""}. Universal needs an ${isTop && k === "warframe" ? "Aura Forma or Omni Forma" : "Omni Forma"}.${umbraOk ? " Umbra needs an Umbra Forma." : ""}</p>
          <div class="polgrid">${[inn].concat(opts.filter((p) => p !== inn)).map((p) => `<button type="button" class="polbtn ${e && e.pol === p ? "on" : ""}" data-setpol="${p}" aria-pressed="${e && e.pol === p}">${p ? glyph(p) : '<span class="pol pol-none">\u2205</span>'}<span>${esc(polName(p))}${p === inn ? " (built in)" : ""}</span>${e && e.mod ? `<span class="pb-cost">${costWith(key, p)}</span>` : ""}</button>`).join("")}</div>
          <p class="muted small">After the first Forma you can swap polarities between slots for free (Arsenal, Swap Polarity), so the counter treats built-in polarities as movable.</p>
          <p class="muted small">A matching polarity costs half the drain, rounded up. A mismatched polarity costs drain × 1.25, rounded to the nearest number, per the wiki Mods table. A mismatched aura or stance gives 80% of its bonus, rounded down.</p>`;
      }
    } else {
      const list = (S.builds.quickBuilds || []).filter((b) => b.kind === k);
      list.sort((a, b) => (b.item === S.cfg.item) - (a.item === S.cfg.item) || a.title.localeCompare(b.title));
      body = `<p class="muted">Loads the whole build into the screen with its Forma already placed. </p>
        <ul class="buildpick">${list.map((b) => `<li><button type="button" class="pick" data-loadbuild="${esc(b.id)}">
          <span class="pk-top"><span class="pk-name">${esc(b.title)}</span><span class="forma-badge">${b.forma.total} Forma</span></span>
          <span class="pk-desc muted">${esc(b.date)} \u00B7 ${esc(b.activity)} \u00B7 ${esc(statusText(b))}</span></button></li>`).join("") || `<li class="muted">No recommended builds for this slot yet.</li>`}</ul>
        <p class="muted small">More builds will be added here as they are finished.</p>`;
    }
    return `<div class="side-head"><span class="kicker">Selected</span><h3>${esc(slotLabel(key, k))}</h3></div>${tabs}<div class="pbody">${body}</div>`;
  }
  function costWith(key, pol) {
    const e = entry(key); const m = S.mods[e.mod]; if (!m) return "";
    const rel = E.relation(m.p, pol);
    const raw = E.drainAt(m, e.rank);
    if (key === "top" && m.b < 0) { const r = e.rank == null ? m.r : e.rank; return "+" + E.bonusValue(-m.b + r, rel); }
    return E.slotCost(raw, rel);
  }

  /* ---------- Arcanes and Archon Shards in the editor ----------
     Frame builds carry their arcanes and shards into the editor with
     the mods. Arcanes seat at a rank (0 to 5, published builds at max
     rank) and their effect text at that rank comes from the per-rank
     records in data/stats.json. Shards resolve to their bonus entry in
     the shard table; a build may record a bonus under the id another
     color uses for the same stat line (the Atlas Prime build records
     its Violet shards as "melee_crit_damage", the Crimson id, where
     Violet's own entry is "melee_crit_damage_violet"), so resolution
     falls back to this color's entry carrying the same base stat.
     Neither costs capacity, so the Forma math never sees them. */
  function arcaneRec(name) { return (S.game.arcanes || []).find((a) => a.n === name) || null; }
  function arcaneRank(i) {
    const r = (S.cfg.arcaneRanks || [])[i];
    return r == null ? 5 : Math.max(0, Math.min(5, r));
  }
  function cleanArcaneText(t) {
    // The stats export repeats the rank 3+ revive line; show it once.
    return String(t || "").replace(/(\s*\+1 Arcane Revive)+/g, " +1 Arcane Revive").replace(/\s+/g, " ").trim();
  }
  function arcaneRankText(name, rank) {
    const st = (S.arcaneStats || {})[name];
    if (st && Array.isArray(st.ranks) && st.ranks.length) {
      const hit = st.ranks.find((x) => x.rank === rank);
      if (hit) return cleanArcaneText(hit.text);
      if (rank === 5 && st.description) return cleanArcaneText(st.description);
      const below = st.ranks.filter((x) => x.rank < rank).sort((a, b) => b.rank - a.rank)[0];
      if (below) return cleanArcaneText(below.text);
    }
    if (st && st.description) return cleanArcaneText(st.description);
    const rec = arcaneRec(name);
    return rec ? cleanArcaneText(String(rec.d || "").replace(/\n/g, " ")) : "";
  }
  function arcaneTypesFor(kind) {
    return kind === "warframe" ? ["Warframe"] : kind === "primary" ? ["Primary", "Bow", "Shotgun"] : kind === "secondary" ? ["Secondary"] : kind === "melee" ? ["Melee"] : [];
  }
  function shardBaseLabel(label) { return String(label || "").split(" (")[0].trim(); }
  function resolveShardBonus(sh) {
    const UI = window.WFUI;
    if (!UI || !sh || !sh.color || !sh.bonus) return null;
    const exact = UI.bonusById(sh.color, sh.bonus);
    if (exact) return exact;
    let home = null;
    (UI.shardColors() || []).forEach((c) => { const b = UI.bonusById(c, sh.bonus); if (b) home = b; });
    if (!home) return null;
    const base = shardBaseLabel(home.label);
    return (UI.bonusList(sh.color) || []).find((b) => shardBaseLabel(b.label) === base) || null;
  }
  function resolvedShards() {
    return (S.cfg.shards || []).map((s) => {
      if (!s || !s.color) return s;
      const b = resolveShardBonus(s);
      return b ? { color: s.color, tau: s.tau, bonus: b.id } : s;
    });
  }
  function shardTotalsHtml() {
    const UI = window.WFUI;
    if (!UI || S.cfg.kind !== "warframe") return "";
    const lines = UI.shardTotals(resolvedShards());
    if (!lines.length) return `<p class="muted small shard-totals">No shard bonuses yet. Pick a color and a bonus for each slot. Values are from the wiki Archon Shard page.</p>`;
    return `<ul class="shard-totals" aria-label="Shard bonus totals">${lines.map((l) => `<li>${esc(l.text)}</li>`).join("")}</ul>`;
  }
  // The board's derived readout for arcanes: each seated arcane's
  // effect at the rank it currently sits at, so the numbers on the
  // board match the build as published (and follow the rank stepper).
  function arcaneEffectsHtml() {
    if (!S.cfg || !S.cfg.arcanes || !S.cfg.arcanes.some(Boolean)) return "";
    const lines = S.cfg.arcanes.map((a, i) => a ? `<li><b>${esc(a)}</b> <span class="muted">rank ${arcaneRank(i)} of 5:</span> ${esc(arcaneRankText(a, arcaneRank(i)))}</li>` : "").filter(Boolean);
    if (!lines.length) return "";
    return `<ul class="shard-totals arcane-effects" aria-label="Arcane effects at their ranks">${lines.join("")}</ul>`;
  }
  /* ---------- mod alternatives (phase 6) ---------- */
  function partOf(ev, key) {
    return key === "top" ? ev.top : key === "exilus" ? ev.exilus : ev.slots[Number(key.slice(1))];
  }
  /* ---------- Offer eligibility: ONE gate (M-01) ----------
     Every alternative this editor offers, a mod swap in the sheet or
     an item substitute, passes through offerEligible(). The not-owned
     registries are keyed by name because ownership is a fact about
     the item in the user's inventory, not about a slot: a name marked
     not owned stays excluded on every path until the user reverses
     the mark, and reversing it deletes the registry entry outright,
     so eligibility comes back in full (M-02). No other code filters
     candidates on its own. */
  function offerEligible(name, kind) {
    return kind === "item" ? !S.itemNotOwnedNames[name] : !S.notOwnedNames[name];
  }
  function eligibleAlternatives(key, limit) {
    const A = window.WFAlts;
    if (!A) return [];
    return A.rankAlternatives(E, S.game, S.item, S.cfg, key, S.mods, limit || 14)
      .filter((c) => offerEligible(c.name));
  }

  /* ---------- In-place not-owned replacement ----------
     When a mod is marked not owned, rank the substitutes with the same
     alternatives engine the variant panel uses. Mods the user has marked
     not owned at any point this session are never offered back. The
     closest one is offered in place with a one-line reason and a single
     tap to accept; the next two sit under it.
     Owner ruling (2026-12-27): his God builds stay at god mode. The
     published build never changes and is never presented as adjustable
     downward; a swap is the user's own choice, so offers are ranked by
     closeness to what the marked mod does for this build, not by what
     happens to fit untouched, and a mod whose headline effect works
     against the build can be listed as an option with its tradeoff but
     can never be the recommended pick. An offer that only fits once the
     Forma plan adjusts carries that note instead of being demoted. */
  function fitFor(key, name) {
    const m = S.mods[name];
    if (!m) return null;
    const clone = JSON.parse(JSON.stringify(S.cfg));
    const ce = key === "top" ? clone.top : key === "exilus" ? clone.exilus : clone.slots[Number(key.slice(1))];
    if (!ce) return null;
    for (let r = m.r; r >= 0; r--) {
      ce.mod = name; ce.rank = r === m.r ? null : r;
      const ev = E.evaluate(clone, S.mods, evOpts());
      if (ev.remaining >= 0) return { rank: r, part: partOf(ev, key), ev };
    }
    return null;
  }
  function givesText(m) {
    const A = window.WFAlts;
    const p = A ? A.primaryOf(m) : null;
    if (p && p.stat) return { text: (p.value > 0 ? "+" : "") + p.value + (p.unit || "") + " " + p.stat, parsed: true };
    return { text: descText(m), parsed: false };
  }
  // The mod's FULL effect description on one line: every line of the
  // record text, never just the first. Some records lead with a header
  // line ("On Ability Cast:") and put the effect itself on the next
  // line; showing the first line alone renders a truncated, garbled
  // description.
  function descText(m) {
    if (!m) return "";
    return String(m.d || "").split("\n").map((s) => s.trim()).filter(Boolean).join(" ") || m.n;
  }
  function costText(key, cand) {
    const m = S.mods[cand.name];
    const part = cand.fit.part;
    const base = m.b < 0 ? "+" + part.value + " capacity" : part.drain + " capacity";
    return cand.fit.rank < m.r ? base + " at rank " + cand.fit.rank + " of " + m.r : base;
  }
  function whyLine(key, cand) {
    const m = S.mods[cand.name];
    const g = givesText(m);
    const part = cand.fit.part;
    const slotPol = (entry(key) || {}).pol || "";
    if (m.b < 0) {
      const what = key === "top" && S.cfg.kind === "warframe" ? "Aura slot" : key === "top" && S.cfg.kind === "companionWeapon" ? "Posture slot" : "Stance slot";
      const tail = part.rel === "match" ? "Its symbol matches the " + what + ", so the bonus is doubled." : part.rel === "mismatch" ? "Its symbol does not match the " + what + ", so the bonus is cut." : "The " + what + " has no symbol set.";
      return (g.parsed ? cand.name + " gives " + g.text + ", and adds +" + part.value + " capacity to this build. " : cand.name + ": " + g.text + (/[.!?]$/.test(g.text) ? " " : ". ") + "It adds +" + part.value + " capacity to this build. ") + tail;
    }
    const rankNote = cand.fit.rank < m.r ? ", at rank " + cand.fit.rank + " of " + m.r + " (all that fits right now)" : "";
    const tail = part.rel === "match" ? "its symbol matches this slot, so the cost is halved" : slotPol ? "its symbol does not match this slot" : "this slot has no symbol, so it pays full cost";
    return (g.parsed ? cand.name + " gives " + g.text + ". It costs " : cand.name + ": " + g.text + (/[.!?]$/.test(g.text) ? " " : ". ") + "It costs ") + part.drain + " capacity in this slot" + rankNote + ", and " + tail + ".";
  }
  // The plain loss and gain of a swap (M-04), stated only where the
  // data supports it: both the marked mod and the candidate must have
  // a parsed headline stat. Where either side is prose the engine
  // cannot parse, this returns "" and the offer keeps the honest
  // "closest swap" framing instead of implying the swap preserves
  // performance.
  function deltaLine(key, cand) {
    const A = window.WFAlts;
    if (!A) return "";
    const e = entry(key);
    const marked = e && S.mods[e.mod];
    const cm = S.mods[cand.name];
    if (!marked || !cm) return "";
    const a = A.primaryOf(marked), b = A.primaryOf(cm);
    if (!a.stat || !b.stat) return "";
    const fmt = (p) => (p.value > 0 ? "+" : "") + p.value + (p.unit || "") + " " + p.stat;
    if (a.stat === b.stat) {
      if (a.value === b.value) return "Same headline effect as " + marked.n + ": " + fmt(b) + ".";
      return "Against " + marked.n + " (" + fmt(a) + "), this gives " + fmt(b) + ".";
    }
    return "You give up " + marked.n + "'s " + fmt(a) + " and gain " + fmt(b) + ".";
  }
  function retuneFit(key, name) {
    const A = window.WFAlts;
    if (!A || !A.retune) return null;
    const m = S.mods[name];
    if (!m) return null;
    const clone = JSON.parse(JSON.stringify(S.cfg));
    const ce = key === "top" ? clone.top : key === "exilus" ? clone.exilus : clone.slots[Number(key.slice(1))];
    if (!ce) return null;
    ce.mod = name; ce.rank = null;
    const rt = A.retune(E, clone, S.innate, S.mods, optOpts());
    if (!rt || !rt.fits) return null;
    const re = key === "top" ? rt.cfg.top : key === "exilus" ? rt.cfg.exilus : rt.cfg.slots[Number(key.slice(1))];
    return { rank: re && re.rank != null ? re.rank : m.r, part: partOf(rt.ev, key), ev: rt.ev, rtCfg: rt.cfg };
  }
  let statVocabCache = null;
  function statVocab() {
    if (statVocabCache) return statVocabCache;
    const A = window.WFAlts;
    const set = new Set();
    if (A) Object.keys(S.mods).forEach((n) => A.familyOf(S.mods[n]).forEach((s) => { if (s) set.add(s); }));
    statVocabCache = [...set].sort((a, b) => b.length - a.length);
    return statVocabCache;
  }
  // The stats a mod's text actually names, longest match first, in the
  // order the text gives them. The alternatives engine only parses
  // standard-format stat lines, so prose mods (most auras) parse to no
  // stat there and all rank alike; matching the dataset's own stat
  // vocabulary into the prose recovers what the mod does.
  function statsInText(m) {
    let d = String((m && m.d) || "");
    const found = [];
    statVocab().forEach((s) => {
      // A match counts only when it stands as its own phrase. When a
      // capitalized content word runs straight into it ("Rifle" in
      // "Sniper Rifle Damage", a stat the vocabulary does not carry),
      // the match is that longer phrase's tail, not this stat.
      for (let i = d.indexOf(s); i >= 0; i = d.indexOf(s, i + 1)) {
        const after = i + s.length >= d.length ? "" : d[i + s.length];
        if (/[A-Za-z]/.test(after)) continue;
        const prevWord = (d.slice(0, i).trimEnd().split(/\s+/).pop() || "").replace(/[^A-Za-z]/g, "");
        if (/^[A-Z]/.test(prevWord) && !/^(Squad|Squadmates)$/.test(prevWord)) continue;
        found.push({ stat: s, at: i });
        d = d.slice(0, i) + " ".repeat(s.length) + d.slice(i + s.length);
        break;
      }
    });
    return found.sort((a, b) => a.at - b.at).map((f) => f.stat);
  }
  // A mod works against the build when ANY of its effect lines
  // penalizes the holder (M-03), not just its headline stat:
  //   - a parsed stat line with a negative value, on any line
  //     (every corrupted mod carries one: Blind Rage's second line is
  //     "-55% Ability Efficiency"), except a negative Weapon Recoil
  //     line, which is a benefit (less recoil);
  //   - a parsed stat line that raises Weapon Recoil (more recoil is
  //     a penalty stated as a positive number);
  //   - prose the stat parser cannot read, on any line: the holder
  //     losing something ("You lose 10 Health on kill", "..., but lose
  //     90 Shields per hit"), suffering damage, a stated penalty, a
  //     cost-of clause, or a percentage reduction of one of the
  //     holder's own stats. Enemy-directed lines are benefits, never
  //     penalties, and are skipped first.
  // Such a mod may be listed as an option with its tradeoff stated;
  // it is never the recommended pick. When no candidate's impact can
  // be established as clean, no recommendation is offered at all, and
  // the offer's language stays at "closest swap" everywhere.
  function worksAgainstDesc(desc) {
    const A = window.WFAlts;
    if (A) {
      const lines = A.statLines({ d: desc || "" });
      if (lines.some((l) => l.value < 0 && !/^weapon recoil\b/i.test(l.stat))) return true;
      if (lines.some((l) => l.value > 0 && /^weapon recoil\b/i.test(l.stat))) return true;
    }
    return String(desc || "").split("\n").some((raw) => {
      const t = raw.trim();
      if (!t || /enem/i.test(t)) return false;
      return /^you lose\b/i.test(t)
        || /\bbut (you )?lose\s+\d/i.test(t)
        || /\bsuffer\s+\d/i.test(t)
        || /\bpenalt/i.test(t)
        || /at the cost of/i.test(t)
        || /\d+(?:\.\d+)?%\s+reduced\s+(range|duration|strength|efficiency|speed)\b/i.test(t);
    });
  }
  function worksAgainst(name) {
    const m = S.mods[name];
    if (!m) return false;
    return worksAgainstDesc(m.d);
  }
  // How close a candidate's effect sits to the marked mod's effect on
  // this build: 0 = it gives a stat the marked mod gives, 1 = it gives
  // a stat the rest of the build already builds around, 2 = neither.
  function closeness(candName, markedStats, buildStats) {
    const cs = statsInText(S.mods[candName]);
    if (cs.some((s) => markedStats.indexOf(s) >= 0)) return 0;
    if (cs.some((s) => buildStats.has(s))) return 1;
    return 2;
  }
  function bestReplacements(key) {
    const A = window.WFAlts;
    if (!A) return [];
    const e = entry(key);
    if (!e || !e.mod) return [];
    const raw = eligibleAlternatives(key, 14);
    const markedStats = statsInText(S.mods[e.mod]);
    const buildStats = new Set();
    const collect = (en, k) => { if (en && en.mod && k !== key) statsInText(S.mods[en.mod]).forEach((s) => buildStats.add(s)); };
    collect(S.cfg.top, "top"); collect(S.cfg.exilus, "exilus");
    (S.cfg.slots || []).forEach((s, i) => collect(s, "s" + i));
    const all = [];
    raw.forEach((c) => {
      const fit = fitFor(key, c.name);
      if (fit) { all.push({ ...c, fit }); return; }
      const rt = retuneFit(key, c.name);
      if (rt) all.push({ ...c, fit: rt, retuned: true });
    });
    all.forEach((c) => { c.against = worksAgainst(c.name); c.close = closeness(c.name, markedStats, buildStats); });
    // Ranked by closeness to the marked mod's effect on this build
    // first; a candidate that fits as the build stands wins ties over
    // one that needs the Forma plan to adjust, and accepting a retuned
    // one applies that plan, so the build still fits after the tap.
    const byRank = (a, b) => a.close - b.close || a.tier - b.tier || (a.retuned ? 1 : 0) - (b.retuned ? 1 : 0) || ((b.fit.rank === S.mods[b.name].r ? 1 : 0) - (a.fit.rank === S.mods[a.name].r ? 1 : 0)) || b.value - a.value || Math.abs(a.drainDelta) - Math.abs(b.drainDelta) || a.name.localeCompare(b.name);
    all.sort(byRank);
    // The recommended pick is the closest honest option: a mod that
    // works against the build keeps its closeness place among the
    // alternatives, with its tradeoff stated, but never headlines.
    const head = all.findIndex((c) => !c.against);
    if (head < 0) return [];
    if (head > 0) { const h = all.splice(head, 1)[0]; all.unshift(h); }
    return all.slice(0, 3);
  }
  function swapOfferHtml(key) {
    const e = entry(key);
    const cands = bestReplacements(key);
    S.swapOffers = S.swapOffers || {};
    S.swapOffers[key] = cands;
    if (!cands.length) {
      return `<div class="swap-offer"><h4>You do not have ${esc(e.mod)}</h4>
        <p class="swap-why">No swap to offer for this slot right now. The published build stays as it is. Free up capacity somewhere, add Forma, or pick from the full list below.</p></div>`;
    }
    const best = cands[0];
    const bestDelta = deltaLine(key, best);
    const alts = cands.slice(1).map((c) => { const d = deltaLine(key, c); return `<li><button type="button" class="pick" data-act="swap-pick" data-swap="${esc(c.name)}">
        <span class="pk-top">${glyph(c.pol)}<span class="pk-name">${esc(c.name)}</span><span class="pk-cost">${esc(costText(key, c))}</span></span>
        <span class="pk-desc muted">${c.against ? "Tradeoff: " : ""}${esc(descText(S.mods[c.name]))}</span>${d ? `
        <span class="pk-desc muted">${esc(d)}</span>` : ""}${c.retuned ? `
        <span class="pk-note muted">Taking it adjusts the Forma plan so the build still fits.</span>` : ""}</button></li>`; }).join("");
    return `<div class="swap-offer" role="group" aria-label="Replacement for ${esc(e.mod)}">
      <h4>You do not have ${esc(e.mod)}. The published build stays as it is, and swapping is your choice. Closest swap for this slot:</h4>
      <p class="swap-best"><span class="swap-best-name">${esc(best.name)}</span> ${glyph(best.pol)}</p>
      <p class="swap-why">${esc(whyLine(key, best))}</p>
      ${bestDelta ? `<p class="swap-why">${esc(bestDelta)}</p>` : ""}
      ${best.retuned ? `<p class="swap-why">Taking it adjusts the Forma plan so the build still fits.</p>` : ""}
      <button type="button" class="act primary" data-act="swap-best">Use ${esc(best.name)} instead</button>
      ${alts ? `<p class="muted small swap-alt-head">Other options:</p><ul class="modpick">${alts}</ul>` : ""}
    </div>`;
  }
  // Applying a swap revalidates it at the moment of the tap (M-05).
  // The offer was rendered against an earlier build state, so nothing
  // from render time is trusted here: ownership is re-checked through
  // the one eligibility gate, slot legality through the alternatives
  // engine, capacity by re-running the fit (and the Forma retune)
  // against the build as it stands now, and the resulting config is
  // validated whole (duplicates, incompatibilities, item rules). If
  // anything no longer holds, the swap is refused and the sheet stays
  // open on a freshly rendered offer.
  function swapIn(key, candName) {
    const e = entry(key);
    if (!e || !e.mod || !candName) return false;
    const m = S.mods[candName];
    if (!m) return false;
    if (!offerEligible(candName)) return false;
    const A = window.WFAlts;
    if (A && !A.slotLegal(m, key, S.cfg.kind)) return false;
    // The ranker's other hard rule, re-checked against the build as
    // it stands now: the candidate must not already be seated in
    // another slot.
    const seatedElsewhere = ["top", "exilus"].concat((S.cfg.slots || []).map((_, i) => "s" + i))
      .some((k) => { if (k === key) return false; const en = entry(k); return en && en.mod === candName; });
    if (seatedElsewhere) return false;
    let fit = fitFor(key, candName);
    let rtCfg = null;
    if (!fit) {
      const rt = retuneFit(key, candName);
      if (rt) { fit = rt; rtCfg = rt.rtCfg; }
    }
    if (!fit) return false;
    let next;
    if (rtCfg) {
      next = rtCfg; // the retuned build: swap plus its Forma plan
    } else {
      next = JSON.parse(JSON.stringify(S.cfg));
      const ce = key === "top" ? next.top : key === "exilus" ? next.exilus : next.slots[Number(key.slice(1))];
      if (!ce) return false;
      ce.mod = candName;
      ce.rank = fit.rank < m.r ? fit.rank : null;
    }
    // The swap must not make the build less legal than it already
    // was: a problem the loaded build already carries is not the
    // swap's to answer for, but any NEW problem refuses it.
    const before = E.validate(S.cfg, S.item, S.mods);
    const after = E.validate(next, S.item, S.mods);
    if (after.some((p) => before.indexOf(p) < 0)) return false;
    S.cfg = next;
    delete S.notOwned[key]; delete S.altPick[key];
    S.swapNote = "";
    if (S.loadedBuild) S.loadedBuild = { ...S.loadedBuild, title: S.loadedBuild.title.replace(/ \(edited\)$/, "") + " (edited)" };
    save();
    return true;
  }
  function markEdited() {
    if (S.loadedBuild) S.loadedBuild = { ...S.loadedBuild, title: S.loadedBuild.title.replace(/ \(edited\)$/, "") + " (edited)" };
  }

  /* ---------- Not-owned swaps for arcanes and shards ----------
     The same treatment the mods get, under the same rules: one
     eligibility gate (offerEligible for arcane names, shardEligible
     for shard combinations), marked pieces never offered back, the
     offer revalidated at the moment it is taken, and the published
     build framed as staying as it is with the swap the user's own
     choice. Arcane offers rank by closeness to the marked arcane's
     effect on this build and state the plain loss and gain where the
     data supports it. Shard offers only ever grant the marked
     shard's own stat line: the same shard in its other form first,
     then the same bonus from another color, with the size difference
     and the line's new total stated. An unrelated bonus never
     headlines a shard offer. */
  function arcaneHeadline(name, rank) {
    const text = arcaneRankText(name, rank);
    const stats = statsInText({ d: text });
    if (!stats.length) return { stat: "", value: 0, unit: "" };
    const stat = stats[0];
    const at = text.indexOf(stat);
    const before = at >= 0 ? text.slice(0, at) : "";
    const nums = [...before.matchAll(/([+-]?[\d.]+)\s*(%|x)?/g)];
    const last = nums[nums.length - 1];
    return { stat, value: last ? parseFloat(last[1]) : 0, unit: last && last[2] ? last[2] : "" };
  }
  function bestArcaneSwaps(key) {
    const i = Number(key.slice(1));
    const marked = S.cfg.arcanes[i];
    if (!marked || !arcaneRec(marked)) return [];
    const head = arcaneHeadline(marked, arcaneRank(i));
    const markedStats = statsInText({ d: arcaneRankText(marked, arcaneRank(i)) });
    const buildStats = new Set();
    const collect = (en) => { if (en && en.mod && S.mods[en.mod]) statsInText(S.mods[en.mod]).forEach((s) => buildStats.add(s)); };
    collect(S.cfg.top); collect(S.cfg.exilus); (S.cfg.slots || []).forEach(collect);
    const types = arcaneTypesFor(S.cfg.kind);
    const seated = new Set(S.cfg.arcanes.filter(Boolean));
    const out = [];
    (S.game.arcanes || []).forEach((c) => {
      if (!types.includes(c.t) || c.n === marked || seated.has(c.n)) return;
      if (!offerEligible(c.n)) return;
      const cStats = statsInText({ d: arcaneRankText(c.n, 5) });
      let close = 2;
      if (head.stat && cStats.includes(head.stat)) close = 0;
      else if (cStats.some((s) => markedStats.includes(s)) || cStats.some((s) => buildStats.has(s))) close = 1;
      out.push({ name: c.n, close, value: arcaneHeadline(c.n, 5).value || 0, against: worksAgainstDesc(arcaneRankText(c.n, 5)) });
    });
    out.sort((a, b) => a.close - b.close || b.value - a.value || a.name.localeCompare(b.name));
    // A candidate that works against the build keeps its closeness
    // place among the alternatives with its tradeoff stated, but
    // never headlines; if every candidate does, no offer is made.
    const headIdx = out.findIndex((c) => !c.against);
    if (headIdx < 0) return [];
    if (headIdx > 0) { const h = out.splice(headIdx, 1)[0]; out.unshift(h); }
    return out.slice(0, 3);
  }
  function arcaneDeltaLine(key, cand) {
    const i = Number(key.slice(1));
    const marked = S.cfg.arcanes[i];
    const a = arcaneHeadline(marked, arcaneRank(i));
    const b = arcaneHeadline(cand.name, 5);
    if (!a.stat || !b.stat) return "";
    const fmt = (p) => (p.value > 0 ? "+" : "") + p.value + (p.unit || "") + " " + p.stat;
    if (a.stat === b.stat) {
      if (a.value === b.value) return "Same headline effect as " + marked + ": " + fmt(b) + ".";
      return "Against " + marked + " (" + fmt(a) + "), this gives " + fmt(b) + ".";
    }
    return "You give up " + marked + "'s " + fmt(a) + " and gain " + fmt(b) + ".";
  }
  function arcaneOfferHtml(key) {
    const i = Number(key.slice(1));
    const marked = S.cfg.arcanes[i];
    const cands = bestArcaneSwaps(key);
    S.arcaneOffers[key] = cands;
    if (!cands.length) {
      return `<div class="swap-offer"><h4>You do not have ${esc(marked)}</h4>
        <p class="swap-why">No swap to offer for this arcane right now. The published build stays as it is. Pick from the full arcane list in the panel, or leave the slot as the build has it.</p></div>`;
    }
    const best = cands[0];
    const bestDelta = arcaneDeltaLine(key, best);
    const alts = cands.slice(1).map((c) => { const d = arcaneDeltaLine(key, c); return `<li><button type="button" class="pick" data-act="aswap-pick" data-aswap="${esc(c.name)}">
        <span class="pk-top"><span class="pk-name">${esc(c.name)}</span><span class="pk-cost">rank 5</span></span>
        <span class="pk-desc muted">${c.against ? "Tradeoff: " : ""}${esc(arcaneRankText(c.name, 5))}</span>${d ? `
        <span class="pk-desc muted">${esc(d)}</span>` : ""}</button></li>`; }).join("");
    return `<div class="swap-offer" role="group" aria-label="Replacement for ${esc(marked)}">
      <h4>You do not have ${esc(marked)}. The published build stays as it is, and swapping is your choice. Closest swap for this arcane:</h4>
      <p class="swap-best"><span class="swap-best-name">${esc(best.name)}</span></p>
      <p class="swap-why">${esc(best.name)} at rank 5: ${esc(arcaneRankText(best.name, 5))}</p>
      ${bestDelta ? `<p class="swap-why">${esc(bestDelta)}</p>` : ""}
      <button type="button" class="act primary" data-act="aswap-best">Use ${esc(best.name)} instead</button>
      ${alts ? `<p class="muted small swap-alt-head">Other options:</p><ul class="modpick">${alts}</ul>` : ""}
    </div>`;
  }
  function swapInArcane(key, name) {
    const i = Number(key.slice(1));
    if (!S.cfg.arcanes[i] || !name) return false;
    const rec = arcaneRec(name);
    if (!rec) return false;
    if (!offerEligible(name)) return false;
    if (!arcaneTypesFor(S.cfg.kind).includes(rec.t)) return false;
    if (S.cfg.arcanes.some((a, j) => j !== i && a === name)) return false;
    S.cfg.arcanes[i] = name;
    S.cfg.arcaneRanks[i] = 5;
    delete S.arcaneNotOwned[key];
    markEdited();
    save();
    return true;
  }
  function toggleArcaneNotOwned(key) {
    const i = Number(key.slice(1));
    const name = S.cfg.arcanes[i];
    if (!name) return;
    if (S.arcaneNotOwned[key]) { delete S.arcaneNotOwned[key]; delete S.notOwnedNames[name]; }
    else { S.arcaneNotOwned[key] = true; S.notOwnedNames[name] = true; }
    save();
  }
  // Registry keys use the RESOLVED bonus id, so a shard marked not
  // owned under a build's raw recorded id stays excluded when the
  // same shard is later described by its resolved table entry.
  function shardKeyOf(sh) {
    if (!sh) return "";
    const b = resolveShardBonus(sh);
    return (sh.color || "") + "|" + (sh.tau ? "1" : "0") + "|" + (b ? b.id : (sh.bonus || ""));
  }
  function shardEligible(sh) { return !S.shardNotOwnedKeys[shardKeyOf(sh)]; }
  function shardNum(b, tau) { return parseFloat(String(tau ? b.tau : b.regular).replace(/[^\d.]/g, "")) || 0; }
  function shardFmtNum(x) { return Number.isInteger(x) ? String(x) : String(Math.round(x * 10) / 10); }
  function shardUnit(b) { return b && b.stack === "percent" ? "%" : ""; }
  // The summed size of one stat line across the seated shards, with
  // an optional single slot replaced, so an offer states the line's
  // total before and after rather than one shard's share alone.
  function shardLineTotal(base, overrideIdx, override) {
    let sum = 0;
    (S.cfg.shards || []).forEach((s, j) => {
      const sh = j === overrideIdx && override ? override : s;
      if (!sh || !sh.color) return;
      const b = resolveShardBonus(sh);
      if (b && shardBaseLabel(b.label) === base) sum += shardNum(b, sh.tau);
    });
    return sum;
  }
  function bestShardSwaps(key) {
    const UI = window.WFUI;
    if (!UI) return [];
    const i = Number(key.slice(1));
    const sh = (S.cfg.shards || [])[i];
    if (!sh || !sh.color) return [];
    const marked = resolveShardBonus(sh);
    if (!marked) return [];
    const base = shardBaseLabel(marked.label);
    const seen = new Set([shardKeyOf(sh)]);
    const out = [];
    const push = (color, tau, entryB, tier) => {
      const cand = { color, tau, bonus: entryB.id };
      const k = shardKeyOf(cand);
      if (seen.has(k)) return;
      seen.add(k);
      if (!shardEligible(cand)) return;
      if (UI.shardIneligible(S.cfg.item, color, entryB.id)) return;
      out.push({ color, tau, bonus: entryB.id, entry: entryB, tier, value: shardNum(entryB, tau) });
    };
    push(sh.color, !sh.tau, marked, 0);
    (UI.shardColors() || []).forEach((c) => {
      if (c === sh.color) return;
      (UI.bonusList(c) || []).forEach((b) => { if (shardBaseLabel(b.label) === base) push(c, sh.tau, b, 1); });
    });
    (UI.shardColors() || []).forEach((c) => {
      if (c === sh.color) return;
      (UI.bonusList(c) || []).forEach((b) => { if (shardBaseLabel(b.label) === base) push(c, !sh.tau, b, 2); });
    });
    out.sort((a, b) => a.tier - b.tier || b.value - a.value || a.color.localeCompare(b.color));
    return out.slice(0, 3);
  }
  function shardSwapWhy(key, cand, marked, sh) {
    const i = Number(key.slice(1));
    const base = shardBaseLabel(marked.label);
    const unit = shardUnit(marked);
    const before = shardLineTotal(base, -1, null);
    const after = shardLineTotal(base, i, { color: cand.color, tau: cand.tau, bonus: cand.bonus });
    const lineTxt = `The ${base} line across your shards goes from +${shardFmtNum(before)}${unit} to +${shardFmtNum(after)}${unit}.`;
    if (cand.color === sh.color && cand.bonus === marked.id) {
      return `The same ${sh.color} shard in its ${cand.tau ? "Tauforged" : "regular"} form: ${cand.entry.label} ${cand.tau ? cand.entry.tau : cand.entry.regular} instead of ${sh.tau ? marked.tau : marked.regular} on this slot. ${lineTxt}`;
    }
    let t = `A ${cand.tau ? "Tauforged " : ""}${cand.color} shard grants the same ${base}: ${cand.entry.label} ${cand.tau ? cand.entry.tau : cand.entry.regular} on this slot, against ${sh.tau ? marked.tau : marked.regular} now. ${lineTxt}`;
    if (cand.entry.label !== marked.label) t += ` The bonus text differs from the ${sh.color} version: this one reads "${cand.entry.label}" where yours reads "${marked.label}".`;
    return t;
  }
  function shardOfferHtml(key) {
    const i = Number(key.slice(1));
    const sh = (S.cfg.shards || [])[i];
    const marked = sh && resolveShardBonus(sh);
    const label = sh && sh.color ? ((sh.tau ? "Tauforged " : "") + sh.color + (marked ? " (" + marked.label + " " + (sh.tau ? marked.tau : marked.regular) + ")" : "")) : "this shard";
    const cands = marked ? bestShardSwaps(key) : [];
    S.shardOffers[key] = cands;
    if (!cands.length) {
      return `<div class="swap-offer"><h4>You do not have ${esc(label)}</h4>
        <p class="swap-why">${marked ? "No other shard grants the same stat line, so there is no honest swap to offer. The published build stays as it is." : "This shard's bonus is not in the shard table, so no swap can be priced against it. The published build stays as it is."}</p></div>`;
    }
    const best = cands[0];
    const bestName = (best.tau ? "Tauforged " : "") + best.color;
    const alts = cands.slice(1).map((c) => `<li><button type="button" class="pick" data-act="hswap-pick" data-hswap="${esc(shardKeyOf(c))}">
        <span class="pk-top"><span class="pk-name">${esc((c.tau ? "Tauforged " : "") + c.color)}</span><span class="pk-cost">${esc(c.entry.label + " " + (c.tau ? c.entry.tau : c.entry.regular))}</span></span>
        <span class="pk-desc muted">${esc(shardSwapWhy(key, c, marked, sh))}</span></button></li>`).join("");
    return `<div class="swap-offer" role="group" aria-label="Replacement for ${esc(label)}">
      <h4>You do not have ${esc(label)}. The published build stays as it is, and swapping is your choice. Closest swap for this shard:</h4>
      <p class="swap-best"><span class="swap-best-name">${esc(bestName)}</span></p>
      <p class="swap-why">${esc(shardSwapWhy(key, best, marked, sh))}</p>
      <button type="button" class="act primary" data-act="hswap-best">Use ${esc(bestName)} instead</button>
      ${alts ? `<p class="muted small swap-alt-head">Other options:</p><ul class="modpick">${alts}</ul>` : ""}
    </div>`;
  }
  function swapInShard(key, encoded) {
    const UI = window.WFUI;
    if (!UI || !encoded) return false;
    const i = Number(key.slice(1));
    const sh = (S.cfg.shards || [])[i];
    if (!sh || !sh.color) return false;
    const parts = String(encoded).split("|");
    const cand = { color: parts[0] || "", tau: parts[1] === "1", bonus: parts[2] || "" };
    if (!cand.color || !cand.bonus) return false;
    if (!shardEligible(cand)) return false;
    const entryB = UI.bonusById(cand.color, cand.bonus);
    if (!entryB) return false;
    if (UI.shardIneligible(S.cfg.item, cand.color, cand.bonus)) return false;
    // The candidate must still grant the marked shard's stat line.
    const marked = resolveShardBonus(sh);
    if (!marked || shardBaseLabel(entryB.label) !== shardBaseLabel(marked.label)) return false;
    S.cfg.shards[i] = cand;
    delete S.shardNotOwned[key];
    markEdited();
    save();
    return true;
  }
  function toggleShardNotOwned(key) {
    const i = Number(key.slice(1));
    const sh = (S.cfg.shards || [])[i];
    if (!sh || !sh.color) return;
    if (S.shardNotOwned[key]) { const k = S.shardNotOwned[key]; delete S.shardNotOwned[key]; if (k) delete S.shardNotOwnedKeys[k]; }
    else { const k = shardKeyOf(sh); S.shardNotOwned[key] = k; S.shardNotOwnedKeys[k] = true; }
    save();
  }
  // Seating the marked shard combo by hand in the panel is the user
  // saying they have it after all: reverse the mark in full (M-02).
  function shardManualFix(key) {
    const stored = S.shardNotOwned[key];
    if (!stored) return;
    const i = Number(key.slice(1));
    const sh = (S.cfg.shards || [])[i];
    if (sh && shardKeyOf(sh) === stored) { delete S.shardNotOwned[key]; delete S.shardNotOwnedKeys[stored]; save(); }
  }
  function arcaneSheetHtml(key) {
    const i = Number(key.slice(1));
    const name = S.cfg.arcanes[i];
    if (!name) return "";
    const head = `<div class="msheet-head"><div class="msheet-title"><span class="kicker">${esc(slotLabel(key, S.cfg.kind))} \u00B7 ${esc(S.cfg.item)}</span><h3>\u25C6 ${esc(name)}</h3></div>
      <button type="button" class="act sm msheet-x" data-act="sheet-x" aria-label="Close">Close</button></div>`;
    if (S.arcaneNotOwned[key]) {
      return `<div class="msheet-back" data-act="sheet-close"><div class="msheet" role="dialog" aria-modal="true" aria-label="Swaps for ${esc(name)}">
        ${head}
        ${S.swapNote ? `<p class="warn-list" role="status">${esc(S.swapNote)}</p>` : ""}
        ${arcaneOfferHtml(key)}
        <div class="msheet-acts"><button type="button" class="act sm" data-act="notown">I do have ${esc(name)} after all</button></div>
      </div></div>`;
    }
    const rank = arcaneRank(i);
    const stepper = `<div class="msheet-rank"><span>Rank</span>
        <button type="button" class="act" data-act="rank-" ${rank <= 0 ? "disabled" : ""} aria-label="Lower rank">\u2212</button>
        <b class="msheet-ranknum">${rank}</b><span class="muted">of 5</span>
        <button type="button" class="act" data-act="rank+" ${rank >= 5 ? "disabled" : ""} aria-label="Raise rank">+</button></div>`;
    return `<div class="msheet-back" data-act="sheet-close"><div class="msheet" role="dialog" aria-modal="true" aria-label="Options for ${esc(name)}">
      ${head}
      <p class="msheet-cost">Arcanes use <b>no capacity</b>. This one sits at rank <b>${rank} of 5</b>.</p>
      <p class="msheet-desc muted">${esc(arcaneRankText(name, rank))}</p>
      ${stepper}
      <div class="msheet-acts">
        <button type="button" class="act" data-act="notown">I do not have this arcane</button>
        <button type="button" class="act danger" data-act="remove">Remove this arcane</button>
      </div>
    </div></div>`;
  }
  function shardSheetHtml(key) {
    const i = Number(key.slice(1));
    const sh = (S.cfg.shards || [])[i];
    if (!sh || !sh.color) return "";
    const entryB = resolveShardBonus(sh);
    const title = (sh.tau ? "Tauforged " : "") + sh.color;
    const head = `<div class="msheet-head"><div class="msheet-title"><span class="kicker">${esc(slotLabel(key, S.cfg.kind))} \u00B7 ${esc(S.cfg.item)}</span><h3>${esc(title)}</h3></div>
      <button type="button" class="act sm msheet-x" data-act="sheet-x" aria-label="Close">Close</button></div>`;
    if (S.shardNotOwned[key]) {
      return `<div class="msheet-back" data-act="sheet-close"><div class="msheet" role="dialog" aria-modal="true" aria-label="Swaps for ${esc(title)}">
        ${head}
        ${S.swapNote ? `<p class="warn-list" role="status">${esc(S.swapNote)}</p>` : ""}
        ${shardOfferHtml(key)}
        <div class="msheet-acts"><button type="button" class="act sm" data-act="notown">I do have this shard after all</button></div>
      </div></div>`;
    }
    const bonusLine = entryB ? `${esc(entryB.label)} <b>${esc(sh.tau ? entryB.tau : entryB.regular)}</b>` : "Its bonus is not in the shard table.";
    return `<div class="msheet-back" data-act="sheet-close"><div class="msheet" role="dialog" aria-modal="true" aria-label="Options for ${esc(title)}">
      ${head}
      <p class="msheet-cost">Archon Shards use <b>no capacity</b>. Bonus on this frame: ${bonusLine}.</p>
      <p class="msheet-desc muted">${esc(sh.color)}${sh.tau ? ", Tauforged" : ", regular"}. Change the color or bonus from the panel list, or mark it not owned and the closest swaps appear here.</p>
      <div class="msheet-acts">
        <button type="button" class="act" data-act="notown">I do not have this shard</button>
        <button type="button" class="act danger" data-act="remove">Remove this shard</button>
      </div>
    </div></div>`;
  }

  /* ---------- One sheet per mod ----------
     Owner's instruction: tapping a mod opens ONE focused sheet for
     that mod, and everything else comes off the page. The sheet shows
     the mod's drain at its current rank, a rank stepper (the drain
     and the build's capacity line update on every re-render), a
     remove button and the "I do not have this mod" button. Marking
     the mod not owned turns the same sheet into the alternatives
     view (swapOfferHtml, with the god-mode ranking untouched);
     taking a swap closes the sheet and returns to the board. */
  function sheetHtml(r) {
    if (!S.sheet) return "";
    const key = S.sheet;
    if (key[0] === "a") return arcaneSheetHtml(key);
    if (key[0] === "h") return shardSheetHtml(key);
    const e = entry(key);
    if (!e || !e.mod) return "";
    const m = S.mods[e.mod];
    if (!m) return "";
    const part = partOf(r.ev, key);
    const rank = e.rank == null ? m.r : e.rank;
    const relWord = part.rel === "match" ? "Its polarity matches this slot, so the cost is halved" : part.rel === "mismatch" ? "Its polarity does not match this slot" : "This slot has no polarity, so it pays full cost";
    const head = `<div class="msheet-head"><div class="msheet-title"><span class="kicker">${esc(slotLabel(key, S.cfg.kind))} \u00B7 ${esc(S.cfg.item)}</span><h3>${glyph(m.p)} ${esc(m.n)}</h3></div>
      <button type="button" class="act sm msheet-x" data-act="sheet-x" aria-label="Close">Close</button></div>`;
    if (S.notOwned[key]) {
      return `<div class="msheet-back" data-act="sheet-close"><div class="msheet" role="dialog" aria-modal="true" aria-label="Swaps for ${esc(m.n)}">
        ${head}
        ${S.swapNote ? `<p class="warn-list" role="status">${esc(S.swapNote)}</p>` : ""}
        ${swapOfferHtml(key)}
        <div class="msheet-acts"><button type="button" class="act sm" data-act="notown">I do have ${esc(m.n)} after all</button></div>
      </div></div>`;
    }
    const costLineHtml = m.b < 0
      ? `Adds <b>+${part.value} capacity</b> in this slot. ${relWord}.`
      : `Costs <b>${part.drain} capacity</b> in this slot. ${relWord}.`;
    const stepper = m.r > 0 ? `<div class="msheet-rank"><span>Rank</span>
        <button type="button" class="act" data-act="rank-" ${rank <= 0 ? "disabled" : ""} aria-label="Lower rank">\u2212</button>
        <b class="msheet-ranknum">${rank}</b><span class="muted">of ${m.r}</span>
        <button type="button" class="act" data-act="rank+" ${rank >= m.r ? "disabled" : ""} aria-label="Raise rank">+</button></div>` : `<p class="muted">This mod has no ranks.</p>`;
    return `<div class="msheet-back" data-act="sheet-close"><div class="msheet" role="dialog" aria-modal="true" aria-label="Options for ${esc(m.n)}">
      ${head}
      <p class="msheet-cost">${costLineHtml}</p>
      ${m.d ? `<p class="msheet-desc muted">${esc(String(m.d).replace(/\n/g, " "))}</p>` : ""}
      ${stepper}
      <p class="msheet-cap muted" aria-live="polite">Build capacity at this rank: <b>${r.ev.used} of ${r.ev.capacity}</b> used (${r.ev.remaining} left).</p>
      <div class="msheet-acts">
        <button type="button" class="act" data-act="notown">I do not have this mod</button>
        <button type="button" class="act danger" data-act="remove">Remove this mod</button>
      </div>
    </div></div>`;
  }

  function stepsStripHtml() {
    return `<div class="ed-steps" role="note">
      <span><b>1.</b> Tap a slot on your item</span>
      <span><b>2.</b> Tap a mod to change it, or tap an empty slot and pick from the list</span>
      <span><b>3.</b> Keep an eye on the capacity bar: if it goes over, Forma fixes it</span>
      <button type="button" class="act sm" data-act="goto-builds">Start from a ready-made build</button>
    </div>`;
  }

  /* ---------- Item substitution ----------
     The not-owned idea applied to whole items: if the player does not
     have the weapon a build uses, offer the best substitutes for that
     slot, one tap to swap, mods carried over. Ranking is role first,
     from the app's own data:
       1. Stat stick: when the loadout's frame has an ability whose
          record says "Install mods on ..." (a pseudo-exalted such as
          Landslide), the melee slot's job is feeding that ability, so
          substitutes are melee in the top riven disposition bands,
          ranked by the critical and status stats the ability inherits.
       2. Damage profile: otherwise the item's dominant damage type and
          its share of total damage (from stats.json) define the job;
          substitutes must share that dominant type, ranked by share.
          A high-Slash weapon is never replaced by an Impact or
          Puncture weapon, however strong on paper.
       3. Category: same item class from game.json, closest damage.
     The ranker is written for any item kind the data carries
     (weapons, companions, vehicles); the editor itself only surfaces
     the kinds it has slots for. */
  function dominantDamage(st) {
    if (!st || !st.damage) return null;
    let type = null, val = 0;
    Object.keys(st.damage).forEach((t) => { if (t !== "total" && (st.damage[t] || 0) > val) { val = st.damage[t]; type = t; } });
    const total = st.totalDamage || st.damage.total || 0;
    return type ? { type, share: total ? val / total : 0, total } : null;
  }
  function statStickAbility() {
    const wf = S.loadout && S.loadout.warframe;
    const frameName = (wf && wf.cfg && wf.cfg.item) || (S.cfg && S.cfg.kind === "warframe" ? S.cfg.item : "");
    if (!frameName) return "";
    const base = frameName.replace(/ Prime$/, "");
    const hit = (S.wabilities || []).find((a) => (a.frame === frameName || a.frame === base) && /install mods on/i.test(a.description || ""));
    return hit ? hit.name : "";
  }
  function itemRole(kind, name) {
    if (kind === "melee") { const ab = statStickAbility(); if (ab) return { type: "statstick", ability: ab }; }
    const dom = dominantDamage(S.wstats[name]);
    if (dom && dom.share >= 0.35) return { type: "profile", dmg: dom.type, share: dom.share, total: dom.total };
    const item = S.items[kind + ":" + name];
    return { type: "category", cat: item ? item.c : "", total: dom ? dom.total : 0 };
  }
  const pctOf = (x) => Math.round((x || 0) * 100) + "%";
  const capType = (t) => t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
  function rankItemSubs(kind, name) {
    const role = itemRole(kind, name);
    const scored = [];
    (S.game.items || []).forEach((it) => {
      if (it.k !== kind || it.n === name || !offerEligible(it.n, "item")) return;
      const st = S.wstats[it.n];
      if (role.type === "statstick") {
        if (!st) return;
        const dispo = st.disposition || 0;
        if (dispo < 4) return; // every proven stat stick sits in the top disposition bands
        const score = (st.criticalChance || 0) * (st.criticalMultiplier || 1) + (st.procChance || 0) + dispo * 0.05;
        scored.push({ name: it.n, score,
          why: `${it.n} is a proven stat stick for ${role.ability}: riven disposition ${dispo} of 5, with ${pctOf(st.criticalChance)} critical chance and ${pctOf(st.procChance)} status chance for ${role.ability} to inherit. Your current mods move over unchanged.`,
          short: `Disposition ${dispo}/5 \u00B7 ${pctOf(st.criticalChance)} crit \u00B7 ${pctOf(st.procChance)} status` });
      } else if (role.type === "profile") {
        const dom = dominantDamage(st);
        if (!dom || dom.type !== role.dmg) return; // never a different dominant damage type
        const score = dom.share * 1000 - Math.abs(dom.share - role.share) * 100 - Math.abs(dom.total - role.total) / Math.max(50, role.total);
        scored.push({ name: it.n, score,
          why: `${it.n} deals ${pctOf(dom.share)} ${capType(role.dmg)} damage, the same damage profile as ${name} (${pctOf(role.share)} ${capType(role.dmg)}), so it does the same job in this slot. Your current mods move over unchanged.`,
          short: `${pctOf(dom.share)} ${capType(role.dmg)} damage \u00B7 ${Math.round(dom.total)} total` });
      } else {
        if (!role.cat || it.c !== role.cat) return;
        const tot = st ? (st.totalDamage || (st.damage && st.damage.total) || 0) : 0;
        scored.push({ name: it.n, score: -Math.abs(tot - role.total),
          why: `${it.n} is another ${role.cat} with similar damage (${Math.round(tot)} against ${Math.round(role.total)}). Your current mods move over unchanged.`,
          short: `${esc(it.c)} \u00B7 ${Math.round(tot)} damage` });
      }
    });
    scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    return { role, list: scored.slice(0, 3) };
  }
  function itemOwnHtml() {
    const kind = S.cfg.kind;
    const name = S.cfg.item;
    if (S.itemNotOwned[kind] !== name) {
      return `<div class="item-own"><button type="button" class="act sm" data-act="item-notown">I do not have this ${kind === "companion" || kind === "companionWeapon" ? "companion" : "weapon"}</button></div>`;
    }
    const { list } = rankItemSubs(kind, name);
    S.itemOffers = list;
    if (!list.length) {
      return `<div class="swap-offer item-offer"><h4>You do not have ${esc(name)}</h4>
        <p class="swap-why">No substitute in the data fills the same job for this slot. The full item list is in the Name box above.</p></div>`;
    }
    const best = list[0];
    const alts = list.slice(1).map((c) => `<li><button type="button" class="pick" data-act="item-swap-pick" data-item="${esc(c.name)}">
        <span class="pk-top"><span class="pk-name">${esc(c.name)}</span></span>
        <span class="pk-desc muted">${esc(c.short)}</span></button></li>`).join("");
    return `<div class="swap-offer item-offer" role="group" aria-label="Substitute for ${esc(name)}">
      <h4>You do not have ${esc(name)}. Closest substitute for this slot:</h4>
      <p class="swap-best"><span class="swap-best-name">${esc(best.name)}</span></p>
      <p class="swap-why">${esc(best.why)}</p>
      <button type="button" class="act primary" data-act="item-swap-best">Use ${esc(best.name)} instead</button>
      ${alts ? `<p class="muted small swap-alt-head">Other good substitutes:</p><ul class="modpick">${alts}</ul>` : ""}
    </div>`;
  }
  function itemSwapIn(name) {
    const kind = S.cfg.kind;
    if (!name || !S.items[kind + ":" + name]) return;
    // Revalidate at apply time (M-05): an item marked not owned since
    // its offer rendered is never swapped in.
    if (!offerEligible(name, "item")) return;
    if (setItem(kind, name, true)) {
      delete S.itemNotOwned[kind];
      save();
    }
  }

  /* Extra candidate C86 (owner-approved): Build Your Own keeps
     several named setups in the reader's own browser. A setup is the
     whole current loadout (every slot kind's config) under a name the
     reader types, stored in localStorage on this device only.
     Named setups ONLY — there is no export or import: the owner
     killed export on privacy grounds and that kill stands. */
  const SETUPS_KEY = "wf-named-setups";
  function namedSetups() {
    try { return JSON.parse(localStorage.getItem(SETUPS_KEY) || "[]") || []; } catch (e) { return []; }
  }
  function storeSetups(list) {
    try { localStorage.setItem(SETUPS_KEY, JSON.stringify(list)); } catch (e) { /* private mode */ }
  }
  function snapshotLoadout() {
    stashCurrent();
    const loadout = {};
    for (const kind of SLOT_KINDS) {
      const s = S.loadout[kind];
      if (s && s.cfg) loadout[kind] = { cfg: JSON.parse(JSON.stringify(s.cfg)), build: s.build && s.build.id };
    }
    return loadout;
  }
  function namedSetupsHtml() {
    const list = namedSetups();
    const rows = list.map((s, i) => `<li><button type="button" class="pick" data-act="setup-load" data-setup="${i}">${esc(s.name)}</button> <button type="button" class="act sm danger" data-act="setup-del" data-setup="${i}">Delete</button></li>`).join("");
    return `<div class="named-setups"><span class="kicker">Your named setups (saved in this browser only)</span>
      <div class="setup-save"><input id="ms-setup-name" class="search" type="text" placeholder="Name this setup" aria-label="Name this setup" maxlength="60"> <button type="button" class="act" data-act="setup-save">Save setup</button></div>
      ${list.length ? `<ul class="setup-list">${rows}</ul>` : `<p class="muted small">No named setups yet. Build something, name it, and save it here — it stays on this device.</p>`}
    </div>`;
  }

  function altPanel() {
    // The alternatives panel that used to sit under the board is gone:
    // not-owned swaps live in the tap-a-mod sheet now. What remains is
    // the restore bar for a variant opened under the old flow and saved
    // in a returning session, so that state can still be undone.
    return S.preVariant ? `<div class="alt-restore"><span>A variant is open in the editor. The original build is untouched and saved.</span> <button type="button" class="act sm" data-act="alt-restore">Restore the original</button></div>` : "";
  }

  function renderModScreen() {
    const root = $("mods-root");
    if (!root || !S.ready) return;
    if (!S.cfg) { root.innerHTML = `<p class="muted" role="status">Loading…</p>`; return; }
    syncRank(false);
    const r = evaluateAll();
    const k = S.cfg.kind;
    const itemsOfKind = S.game.items.filter((i) => i.k === k);
    const sup = k === "warframe" || k === "companion" ? "Orokin Reactor" : "Orokin Catalyst";
    const grid = `
      <div class="mod-top-row">
        ${S.cfg.top ? modCard("top", S.cfg.top, r.ev.top) : `<div class="mslot-spacer"></div>`}
        ${kindHasExilus(k) ? modCard("exilus", S.cfg.exilus, r.ev.exilus) : `<div class="mslot-spacer mslot-spacer-ex"></div>`}
      </div>
      <div class="mod-grid">${S.cfg.slots.map((s, i) => modCard("s" + i, s, r.ev.slots[i])).join("")}</div>`;
    const problems = r.problems.length ? `<ul class="warn-list probs">${r.problems.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : "";
    const srcLabel = (S.loadedBuild && window.WFUI && window.WFUI.formatSource) ? window.WFUI.formatSource(S.loadedBuild.source) : "";
    const lb = S.loadedBuild ? `<div class="loaded">Loaded: <b>${esc(S.loadedBuild.title)}</b> ${statusPillHtml(S.loadedBuild)} <span class="muted">${esc(S.loadedBuild.date)}${srcLabel ? " \u00B7 " + esc(srcLabel) : ""}</span> <button type="button" class="act" data-guide-build="${esc(S.loadedBuild.id)}">How to use this build</button></div>` : "";
    root.innerHTML = `
      <div class="arsenal">
        ${stepsStripHtml()}
        ${slotBar()}
        <div class="ars-bar">
          <div class="field inline"><label for="ms-kind">Editing</label>
            <select id="ms-kind" class="select">${SLOT_KINDS.map((x) => `<option value="${x}" ${x === k ? "selected" : ""}>${KIND_LABEL[x]}</option>`).join("")}</select></div>
          <div class="field inline grow"><label for="ms-item">Name</label>
            <input id="ms-item" class="search" list="ms-items" value="${esc(S.cfg.item)}" autocomplete="off" spellcheck="false">
            <datalist id="ms-items">${itemsOfKind.map((i) => `<option value="${esc(i.n)}"></option>`).join("")}</datalist></div>
          <div class="field inline"><label for="ms-rank">Item level</label>
            <input id="ms-rank" type="number" min="0" max="${isOver() ? E.rankForForma(r.used.total, maxRankOf()) : (S.item.rk || 30)}" value="${S.cfg.rank}" class="search num"></div>
          <label class="toggle"><input type="checkbox" id="ms-reactor" ${S.cfg.reactor ? "checked" : ""}> ${sup} (doubles capacity)</label>
          <button type="button" class="act" data-act="start-empty">Start with an empty loadout</button>
        </div>
        ${namedSetupsHtml()}
        ${lb}
        <div class="ars-main">
          <div class="ars-left">
            <div class="ars-title"><h2>${esc(S.cfg.item)}</h2><span class="muted">${esc(S.item.c || KIND_LABEL[k])} \u00B7 built-in polarities: ${[S.innate.top && (k === "warframe" ? "aura " : k === "companionWeapon" ? "posture " : "stance ") + polName(S.innate.top), kindHasExilus(k) && S.innate.exilus && "exilus " + polName(S.innate.exilus), ...S.innate.slots.filter(Boolean).map(polName)].filter(Boolean).join(", ") || "none"}</span></div>
            ${k !== "warframe" ? itemOwnHtml() : ""}
            ${formaPanel(r)}
            <div class="board">
              <div class="board-mods">${grid}</div>
              ${S.cfg.arcanes.length ? `<div class="board-arc"><span class="kicker">Arcanes</span>${S.cfg.arcanes.map((_, i) => arcaneCard(i)).join("")}${arcaneEffectsHtml()}</div>` : ""}
              ${k === "warframe" ? `<div class="board-shards"><span class="kicker">Archon Shards</span><div class="shard-row">${(S.cfg.shards || [0,1,2,3,4]).map((_, i) => shardCard(i)).join("")}</div>${shardTotalsHtml()}</div>` : ""}
            </div>
            ${problems}
            <div class="ars-actions">
              <button type="button" class="act primary" data-act="apply" ${r.opt.fits ? "" : "disabled"}>Auto Forma (fewest to fit)</button>
              <button type="button" class="act" data-act="reset">Remove all Forma</button>
              <button type="button" class="act" data-act="clear">Clear mods</button>
              ${S.undo ? `<button type="button" class="act" data-act="undo">Undo ${esc(S.undo.label)}</button>` : ""}
            </div>
            ${altPanel(r)}
            <p class="muted small">Tap a mod on the board and one sheet opens for just that mod: change its rank, remove it, or tap "I do not have this mod" and the closest swaps appear in the same sheet. Arcanes and Archon Shards work the same way: tap one for its sheet, its rank or bonus, and its own "I do not have this" swaps. Tap an empty slot, then pick from the list on the right to fill it. The bar at the top of the board shows how much capacity your mods use. If it goes over, Forma is the fix.</p>
          </div>
          <aside class="ars-side" aria-label="Slot options">${sidePanel(r)}</aside>
        </div>
        ${sheetHtml(r)}
      </div>`;
    document.body.classList.toggle("sheet-open", !!S.sheet);
  }

  /* A build is its item's God step when a frame record's ladder ends
     at it (the same top step the frame page labels God). */
  function isGodBuild(b) {
    if (!b || (b.kind !== "warframe" && b.kind !== "frame")) return false;
    const frames = (S.builds && S.builds.frames) || [];
    return frames.some((f) => f && (f.god === b.id || ((f.ladder || []).length && f.ladder[f.ladder.length - 1] === b.id)));
  }
  function shardRowForBuild(b) {
    const UI = window.WFUI;
    const list = b.shards || [];
    const filled = list.filter((s) => s && s.color && s.bonus);
    if (!filled.length) {
      if (isGodBuild(b)) return `<p class="shard-none">Archon Shards not set yet</p>`;
      return `<p class="shard-none">Shards: not specified</p>`;
    }
    /* One line per shard type with its combined total, through the
       shard resolver (UI.shardSetLines), never the raw stored bonus
       id: a Violet shard stored with the Crimson bonus id
       "melee_crit_damage" resolves to the Violet entry for the same
       stat, so the chip prints its stat instead of a bare color. */
    const lines = UI && UI.shardSetLines ? UI.shardSetLines(filled) : filled.map((s) => UI ? UI.formatShard(s) : ((s.tau ? "Tauforged " : "") + s.color));
    const gems = lines.map((l) => `<li class="shard-chip shard-${esc((l.color || "").toLowerCase())}">${esc(l.text)}</li>`).join("");
    /* Extra candidate C83 (owner-approved, short form): one plain
       line saying why these shards — what the set adds up to, from
       the same totals the chips print — with the longer read behind
       a learn more link. One line only; the card does not grow a
       text block. */
    const totals = UI && UI.shardTotals ? UI.shardTotals(filled) : [];
    const why = totals.length ? `<p class="muted small shard-why">Why these shards: together they add ${totals.map((t) => esc(t.text)).join("; ")}. <a href="#learn/deep">Learn more</a></p>` : "";
    return `<p class="muted" style="margin:4px 0">Archon Shards</p><ul class="shard-chips">${gems}</ul>${why}`;
  }
  /* Card labels for the kinds KIND_LABEL does not carry: the vehicle
     kinds and the "frame" kind the Atlas entries use. KIND_LABEL itself
     also gates editor slot activation, so these live at the card layer. */
  const CARD_KIND_LABEL = { archwing: "Archwing", archgun: "Arch-gun", archmelee: "Arch-melee", necramech: "Necramech", kdrive: "K-Drive", parazon: "Parazon", frame: "Warframe" };
  function buildCard(b) {
    const f = b.forma;
    const kindLabel = CARD_KIND_LABEL[b.kind] || KIND_LABEL[b.kind] || b.kind;
    const frameKind = b.kind === "warframe" || b.kind === "frame";
    /* Archwings and Necramechs take a Reactor and a frame-style Exilus
       adapter, like a Warframe; everything else takes a Catalyst. */
    const reactorKind = frameKind || b.kind === "archwing" || b.kind === "necramech";
    const sup = reactorKind ? "Orokin Reactor" : "Orokin Catalyst";
    const steps = f.steps.length ? f.steps.map((s) => s.spare || s.slot === "spare" ? `<li>${esc(s.count || 1)} Forma on any remaining slot, to raise rank (these weapons gain 2 ranks per Forma, up to 40 at 5 Forma)</li>` : `<li>${s.slot === "top" ? (b.kind === "melee" ? "Stance slot" : "Aura slot") : s.slot === "exilus" ? "Exilus slot" : "Slot with " + esc(s.mod)}${s.slot === "top" || s.slot === "exilus" ? " (" + esc(s.mod) + ")" : ""}: <b>${esc(polName(s.pol))}</b> ${glyph(s.pol)}${s.pol === "U" ? " Umbra Forma" : ""}</li>`).join("") : "<li>No Forma needed</li>";
    const planByKey = {};
    ((f && f.plan) || []).forEach((p) => { if (p && p.key) planByKey[p.key] = p; });
    const rankSuffix = (p) => {
      if (!p || p.rank == null || !p.mod) return "";
      const rec = S.mods[p.mod];
      if (!rec || p.rank >= rec.r) return "";
      return ` (rank ${p.rank} of ${rec.r})`;
    };
    const slotPlans = Object.keys(planByKey).filter((k) => /^s\d+$/.test(k)).sort().map((k) => planByKey[k]).filter((p) => p.mod);
    const mods = b.mods.map((m, i) => {
      if (!m) return `<li>${i + 1}. <span class="muted">Empty</span></li>`;
      let p = slotPlans[i];
      if (!p || p.mod !== m) p = slotPlans.find((q) => q.mod === m) || null;
      return `<li>${i + 1}. <button type="button" class="mod-chip" data-mod-detail="${esc(m)}" data-mod-kind="mod">${esc(m)}</button>${rankSuffix(p)} <button type="button" class="farm-pill" data-farm-item="${esc(m)}" data-farm-kind="mod">Where to Farm</button></li>`;
    }).join("");
    /* Needs follow the site's own slot logic: a kind is only listed an
       adapter when it actually has that slot. Vehicles (Archwing,
       Necramech, K-Drive) and companions have no Exilus or Arcane slot,
       and the Parazon has no capacity system at all, so it needs nothing.
       Arcane adapter names are the exact in-game item names. */
    const ARCANE_ADAPTER = { primary: "Primary Arcane Adapter", secondary: "Secondary Arcane Adapter", melee: "Melee Arcane Adapter", archgun: "Archgun Arcane Adapter" };
    const needs = [];
    if (f.capacity) {
      needs.push(sup);
      if (frameKind) needs.push("Exilus Warframe Adapter");
      else if (kindHasExilus(b.kind)) needs.push("Exilus Weapon Adapter");
      if (ARCANE_ADAPTER[b.kind]) needs.push(ARCANE_ADAPTER[b.kind]);
    }
    /* Capacity: computed from the record itself through the engine's
       recordCapacity — the same config and the same evaluate() the
       editor loads — never from the stored claimed count or the
       stored forma.capacity. Those stored fields disagree with each
       other across records (some store the base alone, some store
       the aura-inclusive total), which is how the card and the editor
       used to print different numbers for the same step. Print the
       computed total and, when a top-slot bonus applies, its split. */
    const capItem = S.items[(frameKind ? "warframe" : b.kind) + ":" + b.item] || null;
    const capEv = capItem && E.recordCapacity ? E.recordCapacity(b, capItem, S.mods) : null;
    const topLabel = b.kind === "warframe" || b.kind === "frame" ? "the aura" : b.kind === "companionWeapon" ? "the posture" : "the stance";
    const capText = capEv ? ` (${capEv.capacity} capacity${capEv.bonus ? `: ${capEv.base} plus ${capEv.bonus} from ${topLabel}` : ""} at rank ${capEv.rank})` : "";
    /* Overlevel weapons (Kuva, Tenet, Coda, Paracesis) print a rank
       above 30 on the card; link the explanation of why. */
    const overHelp = capItem && E.isOverlevel && E.isOverlevel(capItem) ? ` <a href="#learn/modding">How overleveling works</a>` : "";
    return `<article class="bcard">
      <div class="bc-head">
        <div><span class="group-tag">${esc(kindLabel)} \u00B7 ${esc(b.date)}</span><h3>${esc(b.title)}</h3><p class="muted">${esc(b.activity)}</p></div>
        <div class="forma-total" aria-label="Total Forma ${f.total}"><span class="ft-num">${f.total}</span><span class="ft-lab">Forma total</span>${f.umbra ? `<span class="ft-sub">${f.regular} Forma + ${f.umbra} Umbra</span>` : ""}</div>
      </div>
      ${statusPillHtml(b)}
      <dl class="kv">
        <dt>${esc(b.kind === "warframe" ? "Frame" : "Weapon")}</dt><dd><button type="button" class="item-chip" data-farm-item="${esc(b.item)}" data-farm-kind="${esc(b.kind)}">${esc(b.item)}</button> <button type="button" class="farm-pill" data-farm-item="${esc(b.item)}" data-farm-kind="${esc(b.kind)}">Where to Farm</button></dd>
        ${b.top ? `<dt>${b.kind === "warframe" ? "Aura" : "Stance"}</dt><dd><button type="button" class="mod-chip" data-mod-detail="${esc(b.top)}" data-mod-kind="mod">${esc(b.top)}</button>${rankSuffix(planByKey.top)}</dd>` : ""}
        ${b.exilus ? `<dt>Exilus</dt><dd><button type="button" class="mod-chip" data-mod-detail="${esc(b.exilus)}" data-mod-kind="mod">${esc(b.exilus)}</button>${rankSuffix(planByKey.exilus)}</dd>` : ""}
        <dt>Arcane${b.arcanes.length > 1 ? "s" : ""}</dt><dd class="arcane-line">${(b.arcanes || []).filter(Boolean).map((a) => `<button type="button" class="mod-chip" data-mod-detail="${esc(a)}" data-mod-kind="arcane">${esc(a)}</button>`).join(" ") || "none listed"}</dd>
        ${b.helminth ? `<dt>Helminth</dt><dd>${esc(b.helminth)} <button type="button" class="farm-pill" data-farm-item="${esc(String(b.helminth).split(/\s+(?:over|in place of)\s+/i)[0].replace(/\.$/, "").trim())}" data-farm-kind="helminth">Where to Farm</button></dd>` : ""}
        <dt>Capacity</dt><dd>${capEv ? capEv.remaining : f.remaining} spare after Forma${capText}${overHelp}</dd>
        ${needs.length ? `<dt>Needs</dt><dd>${needs.map((n) => `<button type="button" class="item-chip" data-farm-item="${esc(n)}" data-farm-kind="item">${esc(n)}</button> <button type="button" class="farm-pill" data-farm-item="${esc(n)}" data-farm-kind="item">Where to Farm</button>`).join(" ")}</dd>` : ""}
      </dl>
      <p class="muted small why-numbers">Why these numbers? They are worked out from the base stats through the mods on this card. <a href="#learn/modding">How the math works</a></p>
      <div class="shard-block">${shardRowForBuild(b)}</div>
      <p class="muted" style="margin:8px 0 4px">Mods</p><ul class="modlist">${mods}</ul>
      ${b.kind !== "warframe" && b.bestRiven && window.WFUI && window.WFUI.formatBestRiven ? `<p class="muted small">${esc(window.WFUI.formatBestRiven(b.bestRiven))}</p>` : ""}
      <p class="muted" style="margin:10px 0 4px">Where the Forma go</p><ol class="forma-steps">${steps}</ol>
      <p class="muted small">Claimed count: ${esc(b.claimed || "not stated")}. Source: ${esc(window.WFUI && window.WFUI.formatSource ? window.WFUI.formatSource(b.source) : "")}</p>
      <div class="card-acts">
        <button type="button" class="act primary" data-openbuild="${esc(b.id)}">Open in Build Your Own</button>
        <button type="button" class="act" data-guide-build="${esc(b.id)}">How to use this build</button>
      </div>
      <p class="card-err"><button type="button" class="err-link" data-open-feedback data-feedback-item="${esc(b.title)}">Found an error?</button></p>
    </article>`;
  }
  function uniqueSorted(arr) { return [...new Set(arr.filter(Boolean))].sort((a, b) => a.localeCompare(b)); }
  function renderQuickBuilds(opts) {
    const root = $("quick-builds-root");
    if (!root || !S.ready) return;
    const UI = window.WFUI;
    const list = S.builds.quickBuilds || [];
    const f = UI ? UI.getFilters("quick-builds") : {};
    const matched = UI ? list.filter((b) => UI.matchBuild(b, f, S.items)) : list;
    const frames = uniqueSorted(list.filter((b) => b.kind === "warframe").map((b) => b.item));
    if (f.frame && !frames.includes(f.frame)) frames.unshift(f.frame);
    const types = uniqueSorted(S.game.items.map((i) => i.c).filter(Boolean));
    const modes = uniqueSorted(["Steel Path", "Circuit", "Archon Hunt", "Netracells", "Disruption", "Survival", "Defense"].concat(list.flatMap((b) => [...(UI ? UI.allModeTags(b) : [b.activity])])));
    const helms = uniqueSorted(list.map((b) => (b.helminth || "").split(/\s+(?:over|in place of)\s+/)[0].trim()));
    const arcanes = uniqueSorted(list.flatMap((b) => b.arcanes || []));
    const shardColors = (UI && UI.shardColors()) || ["Crimson", "Amber", "Azure", "Violet", "Topaz", "Emerald"];
    const mods = uniqueSorted(list.flatMap((b) => [b.top, b.exilus, ...(b.mods || [])]));
    const controls = [
      UI.select("frame", f.frame || "", frames, "Any Warframe", "Warframe"),
      UI.select("cat", f.cat || "", [{ value: "frame", label: "Warframe" }, { value: "weapon", label: "Weapon" }], "Any category", "Item category"),
      UI.select("kind", f.kind || f.weapon || "", [{ value: "primary", label: "Primary" }, { value: "secondary", label: "Secondary" }, { value: "melee", label: "Melee" }, { value: "companion", label: "Companion" }], "Any slot", "Weapon type"),
      UI.select("type", f.type || "", types, "Any subtype", "Subtype"),
      UI.select("mode", f.mode || "", modes, "Any mode", "Game mode"),
      UI.select("forma", UI.formaValue(f), [{ value: "le2", label: "2 or fewer" }, { value: "3-4", label: "3 to 4" }, { value: "ge5", label: "5 or more" }], "Any Forma count", "Forma"),
      UI.select("helminth", f.helminth || "", helms, "Any Helminth", "Helminth"),
      UI.select("incarnon", f.incarnon || "", [{ value: "1", label: "Incarnon only" }, { value: "0", label: "No Incarnon" }], "Any", "Incarnon"),
      UI.select("mod", f.mod || "", mods, "Any mod", "Mod"),
      UI.select("arcane", f.arcane || "", arcanes, "Any arcane", "Arcane"),
      UI.select("shard", f.shard || "", shardColors, "Any shard color", "Shard color"),
      UI.select("status", f.status || "", [{ value: "Not yet team-reviewed", label: "Not yet team-reviewed" }, { value: "Team-reviewed", label: "Team-reviewed" }], "Any review status", "Review status")
    ].join("");
    const bar = UI.filterBar({
      label: "Search builds by mod, arcane, or Helminth",
      searchId: "quick-builds-search",
      placeholder: "Search a mod, arcane, Helminth, or build",
      filters: f,
      shown: matched.length,
      total: list.length,
      controls
    });
    const hasFilter = !!(f.q || f.frame || f.cat || f.kind || f.weapon || f.type || f.mode || f.forma || f.formaMax || f.formaMin || f.helminth || f.incarnon || f.mod || f.arcane || f.shard || f.status);
    const shownList = hasFilter ? matched : [];
    const groups = Object.keys(KIND_LABEL).map((k) => {
      const items = shownList.filter((b) => b.kind === k);
      return items.length ? `<h2 class="section-title" style="margin:22px 0 10px">${KIND_LABEL[k]} (${items.length})</h2><div class="bgrid">${items.map(buildCard).join("")}</div>` : "";
    }).join("");
    const empty = !hasFilter
      ? `<p class="muted">Pick a mod, arcane, Helminth ability, mode, or Forma count to list matching builds.</p>`
      : (shownList.length ? "" : `<p class="muted" data-no-results>No Quick Builds match that filter.</p>`);
    const body = `<p class="lead">${list.length} Quick Builds that fit the rules. Filter by mod, arcane, Helminth, mode, and Forma. Each card is marked Not yet team-reviewed or Team-reviewed.</p>
      ${bar}
      ${empty}${groups}
`;
    if (opts && opts.keepBar && root.dataset.ready) {
      const gridHost = root.querySelector("[data-qb-body]");
      if (gridHost) {
        gridHost.innerHTML = empty + groups;
        UI.syncFilterMeta(root, matched.length, list.length, f);
        return;
      }
    }
    root.innerHTML = body.replace(empty + groups, `<div data-qb-body>${empty}${groups}</div>`);
    if (!root.dataset.bound) {
      UI.bindFilterBar(root, "quick-builds", (nf, src) => {
        UI.writeHash("find-by-mod");
        renderQuickBuilds({ keepBar: src === "input" });
      });
      root.dataset.bound = "1";
    }
    root.dataset.ready = "1";
  }

  /* ---------- events ---------- */
  function placeMod(key, name) {
    const e = entry(key); if (!e) return;
    const markedName = S.notOwned[key] ? e.mod : "";
    e.mod = name; e.rank = null;
    if (S.notOwned[key]) { delete S.notOwned[key]; delete S.altPick[key]; }
    // Seating a marked mod by hand from the full list is the user
    // saying they have it after all: reverse the mark in full (M-02).
    if (markedName && markedName === name) delete S.notOwnedNames[name];
    save();
  }
  function onClick(ev) {
    const t = ev.target;
    const slot = t.closest("[data-slot]");
    if (slot && slot.closest("#mods-root")) {
      S.selected = slot.dataset.slot; S.search = ""; S.arcaneNote = "";
      if ((S.selected[0] === "a" || S.selected[0] === "h") && S.panel === "polarity") S.panel = "mods";
      // Tapping a filled slot opens its sheet: a mod slot, a seated
      // arcane, or a seated shard. Tapping an empty slot keeps the
      // pick-from-the-list flow in the panel.
      const se = entry(S.selected);
      let filled = !!(se && se.mod);
      if (!filled && S.selected[0] === "a") filled = !!S.cfg.arcanes[Number(S.selected.slice(1))];
      if (!filled && S.selected[0] === "h") { const sh = (S.cfg.shards || [])[Number(S.selected.slice(1))]; filled = !!(sh && sh.color); }
      S.sheet = filled ? S.selected : null;
      S.swapNote = "";
      renderModScreen(); return;
    }
    const pt = t.closest("[data-ptab]"); if (pt) { S.panel = pt.dataset.ptab; renderModScreen(); return; }
    const pm = t.closest("[data-mod]"); if (pm) { placeMod(S.selected, pm.dataset.mod); S.loadedBuild = S.loadedBuild && { ...S.loadedBuild, title: S.loadedBuild.title.replace(/ \(edited\)$/, "") + " (edited)" }; renderModScreen(); return; }
    const pa = t.closest("[data-arcane]"); if (pa) {
      const i = Number(S.selected.slice(1));
      const key = S.selected;
      const name = pa.dataset.arcane;
      if (S.cfg.arcanes.includes(name) && S.cfg.arcanes[i] !== name) {
        S.arcaneNote = "That arcane is already in the other slot";
      } else {
        // Seating a marked arcane by hand from the full list is the
        // user saying they have it after all: reverse the mark (M-02).
        const markedName = S.arcaneNotOwned[key] ? S.cfg.arcanes[i] : "";
        S.cfg.arcanes[i] = name;
        S.cfg.arcaneRanks[i] = 5;
        S.arcaneNote = "";
        if (S.arcaneNotOwned[key]) delete S.arcaneNotOwned[key];
        if (markedName && markedName === name) delete S.notOwnedNames[name];
        save();
      }
      renderModScreen(); return;
    }
    const sc = t.closest("[data-shard-color]");
    if (sc && S.selected[0] === "h") {
      const i = Number(S.selected.slice(1)); const sh = S.cfg.shards[i];
      const next = sc.dataset.shardColor;
      if (sh.color !== next) { sh.color = next; sh.bonus = ""; }
      save(); shardManualFix(S.selected); renderModScreen(); return;
    }
    const sb = t.closest("[data-shard-bonus]");
    if (sb && S.selected[0] === "h") { S.cfg.shards[Number(S.selected.slice(1))].bonus = sb.dataset.shardBonus; save(); shardManualFix(S.selected); renderModScreen(); return; }
    const pf = t.closest("[data-polfilter]"); if (pf) { S.polFilter = pf.dataset.polfilter; renderModScreen(); return; }
    const sp = t.closest("[data-setpol]"); if (sp) { const e = entry(S.selected); if (e) { e.pol = sp.dataset.setpol; save(); } renderModScreen(); return; }
    const lb = t.closest("[data-loadbuild]"); if (lb) { S.sheet = null; loadBuild(lb.dataset.loadbuild); S.panel = "mods"; renderModScreen(); return; }
    const es = t.closest("[data-edit-slot]");
    if (es) { S.sheet = null; activateSlot(es.dataset.editSlot); renderModScreen(); return; }
    const ob = t.closest("[data-openbuild]");
    if (ob) {
      S.sheet = null;
      loadBuild(ob.dataset.openbuild);
      S.panel = "mods";
      renderModScreen();
      const tab = (location.hash || "").replace(/^#/, "").split(/[/?]/)[0];
      if (tab !== "builder" && tab !== "editor") location.hash = "#editor";
      else {
        const ed = $("mods-root");
        if (ed) ed.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      return;
    }
    const act = t.closest("[data-act]");
    if (act && act.closest("#mods-root")) {
      const a = act.dataset.act; const e = entry(S.selected);
      if (a === "sheet-x") { S.sheet = null; renderModScreen(); return; }
      if (a === "sheet-close") { if (t === act) { S.sheet = null; renderModScreen(); } return; }
      if (a === "setup-save") {
        const inp = $("ms-setup-name");
        const name = inp ? inp.value.trim() : "";
        if (!name) { if (inp) inp.focus(); return; }
        const list = namedSetups();
        const existing = list.findIndex((s) => s.name.toLowerCase() === name.toLowerCase());
        const entry2 = { name, loadout: snapshotLoadout(), savedAt: Date.now() };
        if (existing >= 0) list[existing] = entry2; else list.push(entry2);
        storeSetups(list);
        renderModScreen();
        return;
      }
      if (a === "setup-load") {
        const s = namedSetups()[Number(act.dataset.setup)];
        if (s && s.loadout) {
          S.loadout = EMPTY_LOADOUT();
          for (const kind of SLOT_KINDS) {
            const piece = s.loadout[kind];
            if (piece && piece.cfg) applySavedCfg(piece.cfg, piece.build);
          }
          S.sheet = null;
          save();
        }
        renderModScreen();
        return;
      }
      if (a === "setup-del") {
        const list = namedSetups();
        list.splice(Number(act.dataset.setup), 1);
        storeSetups(list);
        renderModScreen();
        return;
      }
      if (a === "apply" || a === "reset" || a === "clear") snapshotUndo(a);
      if (a === "undo") doUndo();
      if (a === "apply") applyPlan();
      if (a === "reset") resetForma();
      if (a === "notown" && e && e.mod) {
        if (S.notOwned[S.selected]) {
          // Reversing a mark deletes the registry entry outright, so
          // the mod is eligible on every path again (M-02).
          delete S.notOwned[S.selected]; delete S.altPick[S.selected]; delete S.notOwnedNames[e.mod];
        }
        else { S.notOwned[S.selected] = true; S.notOwnedNames[e.mod] = true; }
        save();
      }
      if (a === "notown" && S.selected[0] === "a") toggleArcaneNotOwned(S.selected);
      if (a === "notown" && S.selected[0] === "h") toggleShardNotOwned(S.selected);
      if (a === "aswap-best" && S.arcaneOffers[S.selected] && S.arcaneOffers[S.selected].length) {
        if (swapInArcane(S.selected, S.arcaneOffers[S.selected][0].name)) S.sheet = null;
        else S.swapNote = "That swap no longer fits this build, so the offer below has been refreshed.";
      }
      if (a === "aswap-pick") { const c = ((S.arcaneOffers || {})[S.selected] || []).find((x) => x.name === act.dataset.aswap); if (c) { if (swapInArcane(S.selected, c.name)) S.sheet = null; else S.swapNote = "That swap no longer fits this build, so the offer below has been refreshed."; } }
      if (a === "hswap-best" && S.shardOffers[S.selected] && S.shardOffers[S.selected].length) {
        const c = S.shardOffers[S.selected][0];
        if (swapInShard(S.selected, shardKeyOf(c))) S.sheet = null;
        else S.swapNote = "That swap no longer fits this build, so the offer below has been refreshed.";
      }
      if (a === "hswap-pick" && act.dataset.hswap) { if (swapInShard(S.selected, act.dataset.hswap)) S.sheet = null; else S.swapNote = "That swap no longer fits this build, so the offer below has been refreshed."; }
      if (a === "swap-best" && S.swapOffers && S.swapOffers[S.selected] && S.swapOffers[S.selected].length) {
        // swapIn revalidates against the build as it stands now (M-05);
        // on a refusal the sheet stays open on the refreshed offer.
        if (swapIn(S.selected, S.swapOffers[S.selected][0].name)) S.sheet = null;
        else S.swapNote = "That swap no longer fits this build, so the offer below has been refreshed.";
      }
      if (a === "swap-pick") { const c = ((S.swapOffers || {})[S.selected] || []).find((x) => x.name === act.dataset.swap); if (c) { if (swapIn(S.selected, c.name)) S.sheet = null; else S.swapNote = "That swap no longer fits this build, so the offer below has been refreshed."; } }
      if (a === "goto-builds") { S.panel = "builds"; setTimeout(() => { const el = document.querySelector("#mods-root .ars-side"); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" }); }, 0); }
      if (a === "item-notown" && S.cfg.kind !== "warframe") { S.itemNotOwned[S.cfg.kind] = S.cfg.item; S.itemNotOwnedNames[S.cfg.item] = true; save(); }
      if (a === "item-swap-best" && S.itemOffers && S.itemOffers.length) itemSwapIn(S.itemOffers[0].name);
      if (a === "item-swap-pick" && act.dataset.item) itemSwapIn(act.dataset.item);
      if (a === "alt-restore" && S.preVariant) {
        S.cfg = S.preVariant.cfg;
        S.notOwned = S.preVariant.notOwned || {};
        S.altPick = S.preVariant.altPick || {};
        S.loadedBuild = S.preVariant.build ? (S.builds.quickBuilds || []).find((b) => b.id === S.preVariant.build) || null : null;
        S.preVariant = null;
        S.selected = "s0";
        stashCurrent();
        save();
      }
      if (a === "clear") { S.cfg.slots.forEach((s) => (s.mod = "")); S.cfg.exilus.mod = ""; if (S.cfg.top) S.cfg.top.mod = ""; S.cfg.arcanes = S.cfg.arcanes.map(() => ""); S.cfg.arcaneRanks = S.cfg.arcanes.map(() => 5); if (S.cfg.shards) S.cfg.shards = S.cfg.kind === "warframe" && window.WFUI ? window.WFUI.emptyShards() : []; S.loadedBuild = null; S.notOwned = {}; S.altPick = {}; S.preVariant = null; S.arcaneNotOwned = {}; S.shardNotOwned = {}; save(); }
      if (a === "clear") S.sheet = null;
      /* Candidate #12 (owner-approved): start over from a truly empty
         loadout — every slot cleared, the current item reopened with
         no mods, no Forma, and no loaded build. */
      if (a === "start-empty") { const kind = S.cfg.kind; const name = S.cfg.item; S.loadout = EMPTY_LOADOUT(); S.sheet = null; setItem(kind, name, false); }
      if (a === "clear-shard" && S.selected[0] === "h") { S.cfg.shards[Number(S.selected.slice(1))] = { color: "", tau: false, bonus: "" }; delete S.shardNotOwned[S.selected]; save(); }
      if (a === "remove") { if (e) { e.mod = ""; delete S.notOwned[S.selected]; delete S.altPick[S.selected]; } else if (S.selected[0] === "a") { const ai = Number(S.selected.slice(1)); S.cfg.arcanes[ai] = ""; S.cfg.arcaneRanks[ai] = 5; delete S.arcaneNotOwned[S.selected]; } else if (S.selected[0] === "h") { S.cfg.shards[Number(S.selected.slice(1))] = { color: "", tau: false, bonus: "" }; delete S.shardNotOwned[S.selected]; } save(); }
      if (a === "remove") S.sheet = null;
      if ((a === "rank-" || a === "rank+") && e && e.mod) { const m = S.mods[e.mod]; const cur = e.rank == null ? m.r : e.rank; e.rank = Math.max(0, Math.min(m.r, cur + (a === "rank+" ? 1 : -1))); save(); }
      if ((a === "rank-" || a === "rank+") && S.selected[0] === "a" && S.cfg.arcanes[Number(S.selected.slice(1))]) { const ai = Number(S.selected.slice(1)); S.cfg.arcaneRanks[ai] = Math.max(0, Math.min(5, arcaneRank(ai) + (a === "rank+" ? 1 : -1))); save(); }
      renderModScreen();
    }
  }
  function onInput(ev) {
    const t = ev.target;
    if (!t.closest || !t.closest("#mods-root")) return;
    if (t.dataset.input === "search") {
      S.search = t.value; const pos = t.selectionStart; renderModScreen();
      const n = document.querySelector('#mods-root [data-input="search"]'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { /* */ } }
      return;
    }
  }
  function onChange(ev) {
    const t = ev.target;
    if (!t.closest || !t.closest("#mods-root")) return;
    if (t.id === "ms-kind" || t.id === "ms-item") S.sheet = null;
    if (t.dataset.input === "showall") { S.showAll = t.checked; renderModScreen(); return; }
    if (t.hasAttribute("data-shard-tau") && S.selected[0] === "h") { S.cfg.shards[Number(S.selected.slice(1))].tau = t.checked; save(); shardManualFix(S.selected); renderModScreen(); return; }
    if (t.id === "ms-kind") { activateSlot(t.value); renderModScreen(); return; }
    if (t.id === "ms-item") { if (setItem(S.cfg.kind, t.value, true)) { renderModScreen(); } else { t.classList.add("bad"); } return; }
    if (t.id === "ms-rank") {
      const cap = isOver() ? E.rankForForma(E.formaUsed(S.cfg, S.innate).total, maxRankOf()) : (S.item.rk || 30);
      S.cfg.rank = Math.max(0, Math.min(cap, Number(t.value) || 0));
      save(); renderModScreen(); return;
    }
    if (t.id === "ms-reactor") { S.cfg.reactor = t.checked; save(); renderModScreen(); return; }
  }
  function onDragStart(ev) { const p = ev.target.closest && ev.target.closest("[data-mod]"); if (p) ev.dataTransfer.setData("text/plain", p.dataset.mod); }
  function onDragOver(ev) { const s = ev.target.closest && ev.target.closest("#mods-root [data-slot]"); if (s && s.dataset.slot[0] !== "a" && s.dataset.slot[0] !== "h") ev.preventDefault(); }
  function onDrop(ev) {
    const s = ev.target.closest && ev.target.closest("#mods-root [data-slot]"); if (!s) return;
    ev.preventDefault(); const name = ev.dataTransfer.getData("text/plain");
    if (S.mods[name]) { S.selected = s.dataset.slot; placeMod(s.dataset.slot, name); renderModScreen(); }
  }

  async function init(buildsData) {
    S.builds = buildsData;
    try { await load(); } catch (e) {

      const root = $("mods-root"); if (root) root.innerHTML = `<p class="error">${esc(e.message)}</p>`; return;
    }
    // A few published builds carry kind "frame" where every consumer
    // (the item index, the loadout assembler, this screen's build
    // lists) keys the same kind "warframe"; align them once here so
    // those builds load on every path into the editor.
    (S.builds.quickBuilds || []).forEach((b) => { if (b && b.kind === "frame") b.kind = "warframe"; });
    // Canonicalize build mod/arcane names to the game-data casing (the builds
    // file predates the casing pass and this screen's lookups are exact-match).
    const canon = {};
    (S.game.mods || []).forEach((m) => { canon[m.n.toLowerCase()] = m.n; });
    (S.game.arcanes || []).forEach((a) => { canon[a.n.toLowerCase()] = a.n; });
    const fixName = (v) => (typeof v === "string" && canon[v.toLowerCase()] && canon[v.toLowerCase()] !== v) ? canon[v.toLowerCase()] : v;
    const walkB = (o) => {
      if (!o || typeof o !== "object") return;
      if (Array.isArray(o)) { o.forEach(walkB); return; }
      for (const k of Object.keys(o)) {
        if ((k === "mods" || k === "arcanes") && Array.isArray(o[k])) o[k].forEach((v, i) => { if (typeof v === "string") o[k][i] = fixName(v); });
        else if (k === "top" || k === "exilus" || k === "mod") o[k] = fixName(o[k]);
        else walkB(o[k]);
      }
    };
    walkB(S.builds);
    S.ready = true;
    if (!restore()) { setItem("warframe", "Baruuk", false); const first = (S.builds.quickBuilds || []).find((b) => b.kind === "warframe"); if (first) loadBuild(first.id); }
    maybeDeepLinkBoot();
    window.addEventListener("hashchange", maybeDeepLinkBoot);
    document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && S.sheet) { S.sheet = null; renderModScreen(); } });
    document.addEventListener("click", onClick);
    document.addEventListener("input", onInput);
    document.addEventListener("change", onChange);
    document.addEventListener("dragstart", onDragStart);
    document.addEventListener("dragover", onDragOver);
    document.addEventListener("drop", onDrop);
    render();
  }
  function render(opts) {
    maybeDeepLinkBoot();
    renderModScreen();
    if (opts && opts.rebuild) {
      const root = $("quick-builds-root");
      if (root) delete root.dataset.ready;
    }
    renderQuickBuilds(opts);
  }
  window.WFMods = { init, render, loadBuild, loadLoadout, activateSlot, buildCard, state: S };
})();
