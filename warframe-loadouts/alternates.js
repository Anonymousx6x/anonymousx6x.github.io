/* Warframe Loadouts: mod alternatives engine (phase 6).
   Given a config and a slot whose mod the user does not own, rank substitute
   mods from the same data the editor uses (data/game.json, max rank, standard
   variants only: Flawed beginner variants are never proposed), then retune the
   whole config through WFEngine (optimize, evaluate, formaUsed, validate) so a
   variant is a complete legal build, never just a swapped list.
   Ranking, first key first:
     tier 1  same polarity and same main stat
     tier 2  same main stat, any polarity
     tier 3  same polarity and a shared secondary stat
     tier 4  same polarity
     tier 5  a shared secondary stat
     tier 6  same mod class (same compat type in the data)
   Inside a tier: strongest main stat first, then smallest max-rank drain
   difference from the mod being replaced. Slot class is a hard filter, not a
   tier: an Aura slot only ever gets Auras, a stance slot only stances, the
   Exilus slot only Exilus mods, and a normal slot never gets an Aura or a
   stance. Mods already in the build, and mods the data marks incompatible
   with a mod in the build, are never proposed. */
(function (root) {
  "use strict";

  function statLines(mod) {
    if (!mod || !mod.d) return [];
    const out = [];
    String(mod.d).split("\n").forEach((line) => {
      const m = line.trim().match(/^([+-]?[\d.]+)\s*(%|x|seconds|second|s)?\s+(.+)$/);
      if (m) out.push({ value: parseFloat(m[1]), unit: m[2] || "", stat: m[3].trim() });
    });
    return out;
  }
  function primaryOf(mod) {
    const lines = statLines(mod);
    return lines.length ? lines[0] : { value: 0, unit: "", stat: "" };
  }
  function familyOf(mod) {
    return statLines(mod).map((l) => l.stat);
  }
  // Max-rank cost figure: drain for normal mods, bonus magnitude for auras and stances.
  function maxDrain(mod) {
    if (!mod) return 0;
    return mod.b < 0 ? -mod.b + mod.r : mod.b + mod.r;
  }
  function isStance(mod) { return (mod.ct || []).some((t) => /_STANCE$/.test(t)); }
  // Companion postures are the bonus mods named "... Posture" in the
  // Claws class; the melee stances that share that class (Malicious
  // Raptor, Vermillion Storm, ...) are not postures and never fit a
  // companion's top slot.
  function isPosture(mod) { return !!mod && mod.b < 0 && / Posture$/.test(mod.n || ""); }
  function slotLegal(mod, key, kind) {
    if (!mod) return false;
    if (key === "top") return kind === "warframe" ? mod.t === "Aura" : kind === "companionWeapon" ? isPosture(mod) : isStance(mod);
    if (mod.t === "Aura" || isStance(mod)) return false;
    if (mod.b < 0) return false; // bonus mods (auras, stances, postures) never sit in a normal or Exilus slot
    if (key === "exilus") return !!mod.x;
    return true;
  }
  function inUseNames(cfg) {
    const names = [];
    if (cfg.top && cfg.top.mod) names.push(cfg.top.mod);
    if (cfg.exilus && cfg.exilus.mod) names.push(cfg.exilus.mod);
    (cfg.slots || []).forEach((s) => { if (s && s.mod) names.push(s.mod); });
    return names;
  }
  function entryOf(cfg, key) {
    if (key === "top") return cfg.top;
    if (key === "exilus") return cfg.exilus;
    return (cfg.slots || [])[Number(key.slice(1))];
  }

  function rankAlternatives(E, game, item, cfg, key, modsByName, limit) {
    const e = entryOf(cfg, key);
    if (!e || !e.mod || !modsByName[e.mod]) return [];
    const target = modsByName[e.mod];
    const tPrimary = primaryOf(target);
    const tFamily = familyOf(target);
    let pool = item && E && E.modPool ? E.modPool(item, game.mods) : game.mods.slice();
    if (key === "top" && cfg.kind === "warframe") {
      // Auras live in the pool already; make sure of it even for odd items.
      const seen = new Set(pool.map((m) => m.n));
      game.mods.forEach((m) => { if (m.t === "Aura" && !seen.has(m.n)) pool.push(m); });
    }
    const used = inUseNames(cfg);
    const usedSet = new Set(used);
    const out = [];
    pool.forEach((c) => {
      if (c.n === target.n) return;
      if (/^Flawed /.test(c.n)) return;
      if (/conclave/i.test(c.d || "")) return; // Conclave-only mods the data flags as such are not build substitutes
      if (usedSet.has(c.n)) return;
      if (!slotLegal(c, key, cfg.kind)) return;
      const clash = (c.i || []).some((n) => usedSet.has(n)) ||
        used.some((n) => ((modsByName[n] || {}).i || []).includes(c.n));
      if (clash) return;
      const cPrimary = primaryOf(c);
      const cFamily = familyOf(c);
      const samePol = c.p === target.p;
      const sharesPrimary = !!tPrimary.stat && cPrimary.stat === tPrimary.stat;
      const sharesAny = tFamily.some((s) => cFamily.includes(s));
      let tier = 0, reason = "";
      if (samePol && sharesPrimary) { tier = 1; reason = "Same polarity, same main stat"; }
      else if (sharesPrimary) { tier = 2; reason = "Same main stat"; }
      else if (samePol && sharesAny) { tier = 3; reason = "Same polarity, shares a stat"; }
      else if (samePol) { tier = 4; reason = "Same polarity"; }
      else if (sharesAny) { tier = 5; reason = "Shares a stat"; }
      else if (c.t === target.t) { tier = 6; reason = "Same mod class"; }
      if (!tier) return;
      out.push({
        name: c.n, pol: c.p, tier, reason,
        stat: cPrimary.stat, value: cPrimary.value, unit: cPrimary.unit,
        drain: maxDrain(c), drainDelta: maxDrain(c) - maxDrain(target),
        desc: String(c.d || "").replace(/\n/g, " ")
      });
    });
    out.sort((a, b) => a.tier - b.tier || b.value - a.value || Math.abs(a.drainDelta) - Math.abs(b.drainDelta) || a.name.localeCompare(b.name));
    return out.slice(0, limit || 6);
  }

  function variantCfg(cfg, picks) {
    const copy = JSON.parse(JSON.stringify(cfg));
    Object.keys(picks || {}).forEach((key) => {
      const e = entryOf(copy, key);
      if (e && picks[key]) { e.mod = picks[key]; e.rank = null; }
    });
    return copy;
  }

  // Retune a config through the engine: fewest-Forma polarity plan, then the
  // final numbers on that plan. Mirrors the editor's own applyPlan behaviour.
  function retune(E, cfg, innate, modsByName, opts) {
    opts = opts || {};
    const opt = E.optimize(cfg, innate, modsByName, opts);
    const before = E.evaluate(cfg, modsByName, { maxRank: opts.maxRank, formaCount: E.formaUsed(cfg, innate).total });
    if (!opt.fits) {
      return { fits: false, opt, cfg, ev: before, used: E.formaUsed(cfg, innate), problems: E.validate(cfg, null, modsByName) };
    }
    const tuned = JSON.parse(JSON.stringify(cfg));
    const entry = (key) => key === "top" ? tuned.top : key === "exilus" ? tuned.exilus : tuned.slots[Number(key.slice(1))];
    opt.plan.forEach((p) => { const en = entry(p.key); if (en) en.pol = p.pol; });
    if ((tuned.kind === "melee" || tuned.kind === "companionWeapon") && tuned.top && opt.stancePol != null) tuned.top.pol = opt.stancePol;
    let spare = opt.spareForma || 0;
    const keys = (E.hasExilusSlot && !E.hasExilusSlot(tuned.kind) ? [] : ["exilus"]).concat((tuned.slots || []).map((_, i) => "s" + i));
    for (const key of keys) {
      if (!spare) break;
      const en = entry(key);
      if (!en || en.pol) continue;
      en.pol = (en.mod && modsByName[en.mod] && modsByName[en.mod].p) || "V";
      spare--;
    }
    tuned.extraForma = spare || 0;
    const used = E.formaUsed(tuned, innate);
    const ev = E.evaluate(tuned, modsByName, { maxRank: opts.maxRank, formaCount: used.total });
    return { fits: true, opt, cfg: tuned, ev, used, problems: E.validate(tuned, null, modsByName) };
  }

  const api = { statLines, primaryOf, familyOf, maxDrain, slotLegal, inUseNames, entryOf, rankAlternatives, variantCfg, retune };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.WFAlts = api;
})(typeof window !== "undefined" ? window : globalThis);
