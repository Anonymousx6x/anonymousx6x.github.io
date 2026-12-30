/* Warframe Loadouts v2: mod capacity and Forma engine.
   Rules verified against wiki.warframe.com on 2026-12-01 (see V2-NOTES.md):
   - Matching polarity halves drain, rounded up (Mod page, Mod Capacity section; Polarity page).
   - Mismatched polarity adds a quarter of the drain, rounded to the nearest integer (half up).
     Per the wiki Mods table (2-5 +1, 6-9 +2, 10-13 +3, 14-16 +4), a 9-drain mod costs 11, not 12.
     Confirmed by player examples of a 9-drain mismatch costing 11, and by the Polarity page's
     own pre-2026-09-30 wording ("rounded to the closest integer"). The current Polarity line
     "25%, rounded up" was introduced in a 2026-09-30 page merge and is a shorthand error, not a
     ceil rule. Official mods guide only says "rounded up" for the 50% match discount.
   - Aura and stance bonus: matching doubles it; mismatched gives 80% rounded down (Aura page); no polarity gives it as listed.
   - Universal (Omni / Aura Forma) slot matches every polarity except Umbra; an Umbra mod there is neutral (Omni Forma page).
   - Umbra polarity comes only from Umbra Forma, on Warframes, Secondary weapons (since Update 45) and melee, and not straight onto aura or exilus (Umbra Forma page; Update 45 notes).
   - Capacity is the item rank, doubled by an Orokin Reactor or Catalyst (Orokin Reactor page). Max frame capacity 78 (60 + Steel Charge 9 x 2).
   - Kuva, Tenet, Coda and Paracesis: each Forma adds 2 ranks, up to 40 at 5 Forma. Capacity with a Catalyst is
     2 x min(40, 30 + 2 x Forma). Those Forma count in the total (Mastery Rank and Weapons wiki, Overleveling).
*/
(function (root) {
  "use strict";
  const POL = {
    V: { name: "Madurai", glyph: "V" }, D: { name: "Vazarin", glyph: "D" }, "-": { name: "Naramon", glyph: "\u2013" },
    "=": { name: "Zenurik", glyph: "=" }, R: { name: "Unairu", glyph: "R" }, Y: { name: "Penjaga", glyph: "Y" },
    U: { name: "Umbra", glyph: "U" }, "*": { name: "Universal", glyph: "\u2726" }, "": { name: "None", glyph: "" }
  };
  const FORMA_POLS = ["V", "D", "-", "=", "R", "Y", "U"];

  // Which kinds have a real Exilus slot in game. Companions and their
  // weapons do not: their configs still carry an (always empty) exilus
  // entry so saved configs keep one shape, but the optimizer locks it
  // at its innate polarity, so no Forma is ever planned onto it.
  function hasExilusSlot(kind) {
    return kind === "warframe" || kind === "primary" || kind === "secondary" || kind === "melee";
  }
  // Kinds whose "top" slot is a stance-style bonus slot handled outside
  // the normal polarity pool: melee stances, and companion claws
  // postures (the only companionWeapon items that carry a top slot).
  function hasStanceTop(cfg) {
    return !!cfg && !!cfg.top && (cfg.kind === "melee" || cfg.kind === "companionWeapon");
  }

  function relation(modPol, slotPol) {
    if (!slotPol || slotPol === "?" || !modPol) return "none";
    if (slotPol === "*") return modPol === "U" ? "none" : "match";
    return slotPol === modPol ? "match" : "mismatch";
  }
  function roundHalfUp(x) { return Math.floor(x + 0.5); }
  function drainAt(mod, rank) {
    const r = rank == null ? mod.r : Math.max(0, Math.min(rank, mod.r));
    return mod.b + r;
  }
  function slotCost(drain, rel) {
    if (rel === "match") return Math.ceil(drain / 2);
    if (rel === "mismatch") return drain + roundHalfUp(drain / 4);
    return drain;
  }
  function bonusValue(bonus, rel) {
    if (rel === "match") return bonus * 2;
    if (rel === "mismatch") return Math.floor(bonus * 0.8);
    return bonus;
  }
  function isBonusMod(mod) { return mod && mod.b < 0; }

  // A config: { kind, item, rank, reactor, top: {mod, rank, pol}, exilus: {mod, rank, pol}, slots: [8 x {mod, rank, pol}], arcanes: [] }
  // "top" is the aura slot on a Warframe and the stance slot on melee. Primary and secondary have no top slot.
  function slotValue(entry, modsByName, isTop) {
    if (!entry || !entry.mod) return { value: 0, rel: "none", drain: 0 };
    const mod = modsByName[entry.mod];
    if (!mod) return { value: 0, rel: "none", drain: 0, missing: true };
    const raw = drainAt(mod, entry.rank);
    if (isTop && isBonusMod(mod)) {
      const rel = relation(mod.p, entry.pol);
      const r = entry.rank == null ? mod.r : Math.max(0, Math.min(entry.rank, mod.r));
      const bonus = bonusValue(-mod.b + r, rel); // aura/stance: |base| + rank, e.g. Steel Charge 4 + 5 = 9
      return { value: bonus, rel, drain: -bonus, raw };
    }
    const rel = relation(mod.p, entry.pol);
    const cost = slotCost(Math.max(raw, 0), rel);
    return { value: -cost, rel, drain: cost, raw };
  }

  function overlevelMaxRank(itemOrCfg) {
    if (!itemOrCfg) return 30;
    if (itemOrCfg.rk > 30) return itemOrCfg.rk;
    if (itemOrCfg.maxRank > 30) return itemOrCfg.maxRank;
    return 30;
  }
  function isOverlevel(itemOrCfg, opts) {
    const max = (opts && opts.maxRank) || overlevelMaxRank(itemOrCfg);
    return max > 30;
  }
  // Each Forma raises max rank by 2, capped at 40 (5 Forma). Wiki: Mastery Rank, Weapons (Overleveling).
  function rankForForma(formaCount, maxRank) {
    const cap = maxRank || 40;
    return Math.min(cap, 30 + 2 * Math.max(0, formaCount || 0));
  }
  function baseCapacity(cfg, opts) {
    opts = opts || {};
    const maxRank = opts.maxRank || cfg.maxRank || 30;
    let rank = cfg.rank || 30;
    if (maxRank > 30) {
      const f = opts.formaCount != null ? opts.formaCount : cfg.formaCount;
      if (f != null) rank = Math.min(rank, rankForForma(f, maxRank));
    }
    return Math.max(0, rank) * (cfg.reactor ? 2 : 1);
  }

  function evaluate(cfg, modsByName, opts) {
    const base = baseCapacity(cfg, opts);
    const top = cfg.top ? slotValue(cfg.top, modsByName, true) : { value: 0, drain: 0, rel: "none" };
    const ex = cfg.exilus ? slotValue(cfg.exilus, modsByName, false) : { value: 0, drain: 0, rel: "none" };
    const slots = (cfg.slots || []).map((s) => slotValue(s, modsByName, false));
    const bonus = top.value > 0 ? top.value : 0;
    const used = ex.drain + slots.reduce((a, s) => a + s.drain, 0) + (top.value < 0 ? -top.value : 0);
    const capacity = base + bonus;
    return { base, bonus, capacity, used, remaining: capacity - used, top, exilus: ex, slots };
  }

  // Forma counting for a user config, treating innate polarities as a pool you can swap after the first Forma.
  function formaUsed(cfg, innate) {
    const pools = {}; const finals = {};
    const add = (o, p) => { if (p) o[p] = (o[p] || 0) + 1; };
    const swappable = [innate.top && cfg.kind === "warframe" ? innate.top : null, innate.exilus, ...(innate.slots || [])];
    swappable.forEach((p) => add(pools, p));
    const cur = [cfg.kind === "warframe" && cfg.top ? cfg.top.pol : null, cfg.exilus ? cfg.exilus.pol : null, ...(cfg.slots || []).map((s) => s.pol)];
    cur.forEach((p) => add(finals, p));
    let regular = 0, umbra = 0, omni = 0;
    Object.keys(finals).forEach((p) => {
      const extra = Math.max(0, finals[p] - (pools[p] || 0));
      if (p === "U") umbra += extra; else if (p === "*") omni += extra; else regular += extra;
    });
    let stance = 0;
    if (hasStanceTop(cfg) && cfg.top.pol !== innate.top) {
      if (cfg.top.pol === "*") stance += 1; else regular += 1;
    }
    const extra = cfg.extraForma || 0;
    return { regular: regular + extra, umbra, omni, stance, extraForma: extra, total: regular + umbra + omni + stance + extra };
  }

  // Minimum Forma so the build fits. Mods can be moved between the 8 normal slots, and polarities can be swapped
  // between aura, exilus and normal slots once the item has been polarized at least once (Arsenal page, Swap Polarity).
  function optimize(cfg, innate, modsByName, opts) {
    opts = opts || {};
    const allowUmbra = cfg.kind === "warframe" || cfg.kind === "melee" || cfg.kind === "secondary"; // Update 45: Umbra Forma now allowed on Secondary weapons
    const maxRank = opts.maxRank || cfg.maxRank || 30;
    const over = maxRank > 30;
    const capAt = (formaCount) => {
      if (over) return rankForForma(formaCount, maxRank) * (cfg.reactor ? 2 : 1);
      return (cfg.rank || 30) * (cfg.reactor ? 2 : 1);
    };
    const positions = [];
    if (cfg.kind === "warframe") positions.push({ key: "top", entry: cfg.top, isTop: true, innate: innate.top || "" });
    positions.push({ key: "exilus", entry: cfg.exilus, isTop: false, innate: innate.exilus || "", isEx: true, locked: !hasExilusSlot(cfg.kind) });
    // One position per slot the item has (8 on weapons and frames, 10
    // on companions). A config that lists fewer slots than the item
    // carries is padded from the innate list: the missing slots are
    // empty and unpolarized, exactly as the editor materializes them.
    const slotCount = Math.max((cfg.slots || []).length, (innate.slots || []).length);
    for (let i = 0; i < slotCount; i++) positions.push({ key: "s" + i, entry: (cfg.slots || [])[i], isTop: false, innate: (innate.slots || [])[i] || "" });

    const innateCount = {};
    positions.forEach((p) => { const k = p.innate || "_"; innateCount[k] = (innateCount[k] || 0) + 1; });
    const innateTypes = Object.keys(innateCount).map((k) => (k === "_" ? "" : k));

    // Stance slot for melee: separate, cannot be swapped.
    let stancePlan = null, stanceValue = 0;
    if (hasStanceTop(cfg) && cfg.top.mod && modsByName[cfg.top.mod]) {
      const keep = slotValue({ ...cfg.top, pol: innate.top || "" }, modsByName, true).value;
      const mod = modsByName[cfg.top.mod];
      const matched = slotValue({ ...cfg.top, pol: mod.p }, modsByName, true).value;
      const exalted = opts.exalted;
      stancePlan = { keep, matched, pol: mod.p, innate: innate.top || "", exalted };
      stanceValue = keep;
    }

    function choicesFor(pos) {
      if (pos.locked) return [pos.innate || ""];
      const set = new Set(innateTypes);
      const mod = pos.entry && pos.entry.mod ? modsByName[pos.entry.mod] : null;
      if (mod && mod.p) set.add(mod.p);
      const out = [];
      set.forEach((p) => {
        if (p === "U" && (!allowUmbra || pos.isTop || pos.isEx) && innateCount["U"] == null) return;
        out.push(p);
      });
      return out;
    }
    function valueAt(pos, pol) {
      if (!pos.entry || !pos.entry.mod) return 0;
      return slotValue({ ...pos.entry, pol }, modsByName, pos.isTop).value;
    }

    // DP over positions; state = counts per final polarity
    const types = Array.from(new Set([...innateTypes, ...FORMA_POLS, "*"]));
    const idx = {}; types.forEach((t, i) => (idx[t] = i));
    let states = new Map();
    states.set(types.map(() => 0).join(","), [{ v: 0, path: [] }]);
    positions.forEach((pos) => {
      const next = new Map();
      const choices = choicesFor(pos);
      states.forEach((bucket, key) => {
        const counts = key.split(",").map(Number);
        bucket.forEach((st) => {
          choices.forEach((p) => {
            const c = counts.slice(); c[idx[p]] += 1;
            const k = c.join(",");
            const v = st.v + valueAt(pos, p);
            const path = st.path.concat(p);
            rememberPath(next, k, v, path);
          });
        });
      });
      states = next;
    });
    let best = null;
    // Umbral Forma is a last resort. Prefer the fitting layout with
    // the fewest Umbral Forma, even when that layout spends more
    // regular Forma. Only after the Umbral count ties, prefer the
    // lower total Forma, then a matched aura, then the higher
    // remaining capacity.
    function auraIsMatched(path) {
      const i = positions.findIndex((pos) => pos.isTop);
      if (i < 0) return true;
      const modName = positions[i].entry && positions[i].entry.mod;
      const mod = modName && modsByName[modName];
      if (!mod) return true;
      const pol = path[i] || "";
      return pol === "*" || pol === mod.p;
    }
    function isBetter(cand, cur) {
      if (!cur) return true;
      if (cand.umbra !== cur.umbra) return cand.umbra < cur.umbra;
      if (cand.total !== cur.total) return cand.total < cur.total;
      const candAura = auraIsMatched(cand.path), curAura = auraIsMatched(cur.path);
      if (candAura !== curAura) return candAura;
      return cand.remaining > cur.remaining;
    }
    // Keep the best matched-aura path and the best unmatched path for
    // each polarity count. A matched path can cost capacity, so the
    // unmatched path must stay available when the matched one does
    // not fit at the lower Forma count.
    function rememberPath(map, key, v, path) {
      const matched = auraIsMatched(path);
      let bucket = map.get(key);
      if (!bucket) { bucket = []; map.set(key, bucket); }
      const i = bucket.findIndex((st) => auraIsMatched(st.path) === matched);
      if (i < 0) bucket.push({ v, path });
      else if (v > bucket[i].v) bucket[i] = { v, path };
    }
    states.forEach((bucket, key) => {
      bucket.forEach((st) => {
      const counts = key.split(",").map(Number);
      let regular = 0, umbra = 0, ok = true;
      types.forEach((t, i) => {
        const have = innateCount[t === "" ? "_" : t] || 0;
        const extra = counts[i] - have;
        if (t === "") { if (extra > 0) ok = false; return; }
        if (extra > 0) { if (t === "U") umbra += extra; else if (t === "*") ok = false; else regular += extra; }
      });
      if (!ok) return;
      const total = regular + umbra;
      // With zero Forma, nothing can be swapped: aura and exilus keep their innate polarity.
      if (total === 0) {
        const fixedOk = positions.every((pos, i) => !(pos.isTop || pos.isEx) || st.path[i] === pos.innate);
        if (!fixedOk) return;
      }
      for (const stanceForma of stancePlan && !stancePlan.exalted && stancePlan.matched > stancePlan.keep ? [0, 1] : [0]) {
        const sv = stancePlan ? (stanceForma ? stancePlan.matched : stancePlan.keep) : 0;
        const polarityTotal = total + stanceForma;
        const maxK = over ? Math.max(polarityTotal, 5) : polarityTotal;
        for (let k = polarityTotal; k <= maxK; k++) {
          const base = capAt(k);
          const remaining = base + st.v + sv;
          if (remaining < 0) continue;
          const cand = {
            total: k, regular: regular + stanceForma + (k - polarityTotal), umbra, stanceForma,
            spareForma: k - polarityTotal, remaining, path: st.path, base, stanceBonus: sv
          };
          if (isBetter(cand, best)) best = cand;
        }
      }
      });
    });
    // Zero-Forma check. The DP above keeps one path per polarity-count state, so it can drop the 0 Forma layout when a
    // layout that needs a swap (swaps need a Forma first) scores higher. Second pass of the same DP with aura and exilus
    // held at their innate polarity and the normal slots limited to the innate polarities, so mods can be moved between
    // the normal slots but nothing is polarized or swapped.
    {
      let z = new Map();
      z.set(types.map(() => 0).join(","), [{ v: 0, path: [] }]);
      positions.forEach((pos) => {
        const next = new Map();
        const choices = pos.isTop || pos.isEx ? [pos.innate || ""] : innateTypes;
        z.forEach((bucket, key) => {
          const counts = key.split(",").map(Number);
          bucket.forEach((st) => {
            choices.forEach((p) => {
              const c = counts.slice(); c[idx[p]] += 1;
              const k = c.join(",");
              const v = st.v + valueAt(pos, p);
              rememberPath(next, k, v, st.path.concat(p));
            });
          });
        });
        z = next;
      });
      const sv0 = stancePlan ? stancePlan.keep : 0;
      const base0 = capAt(0);
      z.forEach((bucket, key) => {
        const counts = key.split(",").map(Number);
        if (!types.every((t, i) => counts[i] === (innateCount[t === "" ? "_" : t] || 0))) return;
        bucket.forEach((st) => {
          const rem0 = base0 + st.v + sv0;
          if (rem0 >= 0) {
            const zero = { total: 0, regular: 0, umbra: 0, stanceForma: 0, spareForma: 0, remaining: rem0, path: st.path, base: base0, stanceBonus: sv0 };
            if (!best || best.total > 0 || isBetter(zero, best)) best = zero;
          }
        });
      });
    }
    if (!best) {
      // Even every slot matched does not fit: report best possible
      return { fits: false, reason: "Does not fit even with every slot matched. Drop or swap a mod." };
    }
    // Describe the plan
    const used = {}; const steps = [];
    const plan = positions.map((pos, i) => {
      const p = best.path[i];
      const k = p || "_";
      used[k] = (used[k] || 0) + 1;
      const innateLeft = (innateCount[k] || 0) - used[k] >= 0;
      const isForma = p !== "" && !innateLeft;
      const mod = pos.entry && pos.entry.mod;
      if (isForma) steps.push({ key: pos.key, mod: mod || "(empty slot)", pol: p, umbra: p === "U" });
      return { key: pos.key, mod: mod || "", pol: p, forma: isForma, rel: mod && modsByName[mod] ? relation(modsByName[mod].p, p) : "none" };
    });
    if (best.stanceForma) steps.push({ key: "top", mod: cfg.top.mod, pol: stancePlan.pol, stance: true });
    if (best.spareForma) {
      steps.push({
        key: "spare", mod: "(any remaining slot)", pol: "", spare: true, count: best.spareForma,
        note: "Needed to raise rank. Kuva, Tenet and Coda weapons gain 2 ranks per Forma, up to 40 at 5 Forma."
      });
    }
    const stanceBonus = best.stanceBonus > 0 ? best.stanceBonus : 0;
    return {
      fits: true, total: best.total, regular: best.regular, umbra: best.umbra, stanceForma: best.stanceForma,
      spareForma: best.spareForma || 0,
      remaining: best.remaining, capacity: best.base + stanceBonus, rank: over ? rankForForma(best.total, maxRank) : (cfg.rank || 30), plan, steps,
      stancePol: best.stanceForma ? stancePlan.pol : (stancePlan ? stancePlan.innate : null)
    };
  }

  // Innate polarities of an item, in the shape the editor uses: frames
  // carry an aura polarity, melee and companion claws a stance/posture
  // polarity, companions carry 10 slots, Necramechs carry 12, and
  // everything else carries 8. Necramechs have no aura and no exilus.
  function knownPol(p) { return !p || p === "?" ? "" : p; }
  function innateOf(item) {
    if (!item) return { top: "", exilus: "", slots: [] };
    const n = item.k === "companion" ? 10 : item.k === "necramech" ? 12 : 8;
    const sl = (item.pl || []).slice(0, n); while (sl.length < n) sl.push("");
    return { top: knownPol(item.k === "warframe" ? item.a || "" : (item.k === "melee" || item.k === "companionWeapon") ? item.st || "" : ""), exilus: knownPol(item.ex || ""), slots: sl.map(knownPol) };
  }

  // The config a published Quick Build record describes, built the one
  // way every surface must build it: mods are seated at the slots the
  // record's own Forma plan names (a plan entry carries its slot key
  // and its mod, so a plan that leaves a slot empty keeps that slot
  // empty), the plan's polarities and per-mod ranks are applied as
  // stored, and any mod the plan does not seat fills the remaining
  // empty slots in list order. Build cards and the editor both start
  // from this config, so the capacity they print for a step is the
  // same number because it is the same computation.
  function recordConfig(build, item) {
    if (!build || !item) return null;
    const innate = innateOf(item);
    const plan = (build.forma && build.forma.plan) || [];
    const slotCount = Math.max(innate.slots.length, (build.mods || []).length);
    const slots = [];
    for (let i = 0; i < slotCount; i++) slots.push({ mod: "", pol: innate.slots[i] || "" });
    const hasTop = item.k === "warframe" || item.k === "melee" || (item.k === "companionWeapon" && item.st != null);
    const top = hasTop ? { mod: "", pol: innate.top } : null;
    const exilus = { mod: "", pol: innate.exilus };
    const entryFor = (key) => key === "top" ? top : key === "exilus" ? exilus : /^s\d+$/.test(key || "") ? slots[Number(key.slice(1))] : null;
    const seated = {};
    plan.forEach((p) => {
      if (!p) return;
      const e = entryFor(p.key || p.slot);
      if (!e) return;
      if (p.mod) { e.mod = p.mod; seated[p.mod] = (seated[p.mod] || 0) + 1; }
      if (p.pol != null) e.pol = p.pol;
      if (p.rank != null) e.rank = p.rank;
    });
    if (top && build.top && !top.mod) top.mod = build.top;
    if (build.exilus && !exilus.mod) exilus.mod = build.exilus;
    (build.mods || []).forEach((m) => {
      if (!m) return;
      if (seated[m]) { seated[m] -= 1; return; }
      const e = slots.find((s) => !s.mod);
      if (e) e.mod = m;
    });
    const cfg = {
      kind: item.k, item: item.n, rank: item.rk || 30, reactor: true,
      top, exilus, slots, arcanes: (build.arcanes || []).slice()
    };
    return { cfg, innate };
  }

  // Capacity of a published record, computed from recordConfig: the
  // single number build cards and the editor both print for a step.
  // The stored forma.capacity / claimed fields are never read here;
  // where they disagree with this computation the record is wrong,
  // not the surfaces. For overlevel items the rank follows the
  // record's stored Forma total, as the editor's rank sync does with
  // the Forma count its loaded plan implies.
  function recordCapacity(build, item, modsByName) {
    const rc = recordConfig(build, item);
    if (!rc) return null;
    const maxRank = overlevelMaxRank(item);
    const formaCount = build.forma && build.forma.total != null ? build.forma.total : formaUsed(rc.cfg, rc.innate).total;
    const ev = evaluate(rc.cfg, modsByName, { maxRank, formaCount });
    const rank = Math.round(ev.base / (rc.cfg.reactor ? 2 : 1));
    return { ...ev, rank, cfg: rc.cfg, innate: rc.innate };
  }

  // Validation of a loadout against wiki rules
  function validate(cfg, item, modsByName) {
    const problems = [];
    const names = [];
    const check = (entry, where) => {
      if (!entry || !entry.mod) return;
      const m = modsByName[entry.mod];
      if (!m) { problems.push(`${entry.mod}: not found in wiki mod data`); return; }
      names.push(m.n);
      if (where === "exilus" && !m.x) problems.push(`${m.n} is not an Exilus mod, so it cannot go in the Exilus slot`);
      if (where === "top" && cfg.kind === "warframe" && m.t !== "Aura") problems.push(`${m.n} is not an Aura mod`);
      if (where === "top" && cfg.kind === "melee" && !(m.ct || []).some((t) => /_STANCE$/.test(t) || t === "BAYONET")) problems.push(`${m.n} is not a stance`);
      if (where === "top" && cfg.kind === "companionWeapon" && !(isBonusMod(m) && / Posture$/.test(m.n))) problems.push(`${m.n} is not a posture, so it cannot go in the Posture slot`);
      if (where === "top" && cfg.kind === "melee" && item && m.ct && m.ct.includes("BAYONET") && !m.ct.some((t) => /_STANCE$/.test(t)) && !(item.ct || []).includes("BAYONET_STANCE")) problems.push(`${m.n} does not fit ${item.n}'s weapon class`);
      else if (where === "top" && cfg.kind === "melee" && item && item.ct && m.ct && !m.ct.some((t) => item.ct.includes(t) || item.ct.includes(t + "_STANCE"))) problems.push(`${m.n} does not fit ${item.n}'s weapon class`);
      if (where === "slot" && (m.t === "Aura" || isBonusMod(m))) problems.push(`${m.n} cannot go in a normal slot`);
      if (item && m.it && item.ct && m.it.some((t) => item.ct.includes(t))) problems.push(`${m.n} cannot be equipped on ${item.n}`);
    };
    check(cfg.top, "top"); check(cfg.exilus, "exilus"); (cfg.slots || []).forEach((s) => check(s, "slot"));
    names.forEach((a, i) => {
      if (names.indexOf(a) !== i) problems.push(`${a} is equipped twice`);
      const ma = modsByName[a];
      names.slice(i + 1).forEach((b) => {
        const mb = modsByName[b];
        if ((ma.i || []).includes(b) || (mb.i || []).includes(a)) problems.push(`${a} and ${b} cannot be equipped together`);
      });
    });
    return Array.from(new Set(problems));
  }

  function modPool(item, mods) {
    if (!item) return [];
    const k = item.k;
    const famNames = new Set([item.n, item.f, item.n.replace(/ Prime$| Umbra$| Vandal$| Wraith$/, "")].filter(Boolean));
    const allowed = new Set();
    if (k === "warframe") { allowed.add("Warframe"); allowed.add("Aura"); }
    if (k === "necramech") allowed.add("Necramech");
    if (k === "primary") {
      allowed.add("Primary");
      if (item.c === "Shotgun") allowed.add("Shotgun");
      else { allowed.add("Rifle"); if (item.c === "Rifle") allowed.add("Assault Rifle"); if (item.c === "Sniper Rifle") allowed.add("Sniper"); if (item.c === "Bow" || item.c === "Crossbow") allowed.add("Bow"); if (item.c === "Exalted Weapon") { allowed.add("Bow"); } }
    }
    if (k === "secondary") { allowed.add("Pistol"); if (item.c === "Tome") allowed.add("Tome"); }
    if (k === "melee") { allowed.add("Melee"); if (item.c === "Glaive") allowed.add("Thrown Melee"); }
    if (k === "companion") {
      // Companion bodies: the shared companion pool, then the class
      // pool the data models. Robotic companions (Sentinels, MOAs,
      // Hounds) take the robotic pool plus their own precept class;
      // beasts take the beast pool plus their breed class. Species
      // precepts arrive through famNames: the item's own name and
      // family are mod classes in the data ("Diriga", "Panzer
      // Vulpaphyla", "Sahasa Kubrow", ...).
      allowed.add("Companion"); allowed.add("COMPANION");
      const nm = item.n || "";
      const base = nm.replace(/ Prime$| Prisma$/, "");
      const sentinel = item.c === "Sentinel" || /^(Carrier|Dethcube|Djinn|Diriga|Helios|Nautilus|Oxylus|Shade|Taxon|Wyrm)\b/.test(base);
      // A Hound whose own name is not a model name (Laika, Brysko's
      // built-in Hound) declares the class on its item record instead.
      const moa = /Moa$/.test(nm), hound = /Hound$/.test(nm) || item.c === "Hound";
      if (sentinel || moa || hound) {
        // The mod data spells this class "Robotic" (Vacuum, Manifold
        // Bond, ...); the reference's compat name is "ROBOTIC". Allow
        // both spellings or the whole class falls out of the pool.
        allowed.add("ROBOTIC"); allowed.add("Robotic");
        if (sentinel) allowed.add("Sentinel");
        if (moa) allowed.add("Moa");
        if (hound) allowed.add("Hound");
      } else {
        // Same spelling split as the robotic pool: the mod data
        // spells this class "Beast" (Fetch, ...).
        allowed.add("BEAST"); allowed.add("Beast");
        if (/Kubrow/.test(nm)) allowed.add("Kubrow");
        if (/Kavat/.test(nm)) allowed.add("Kavat");
        if (/Vulpaphyla/.test(nm)) allowed.add("VULPAPHYLA");
        if (/Predasite/.test(nm)) allowed.add("PREDASITE");
      }
    }
    if (k === "companionWeapon") {
      // Companion weapons: beast claws take the Claws pool (the
      // postures and the melee stances inside it are separated by
      // slot legality, not by the pool); robotic weapons take the
      // pool of the weapon class the data records for them,
      // mirroring the primary, secondary and melee branches above.
      // The "Unique" MOA weapons are melee weapons, so they take
      // the Melee pool.
      if (item.c === "Claws") {
        allowed.add("Claws");
        const host = item.f || item.n || "";
        if (/Venari|Vasca/.test(host)) { allowed.add("Kavat Claws"); allowed.add("Kavat"); }
      } else if (item.c === "Shotgun") { allowed.add("Primary"); allowed.add("Shotgun"); }
      else if (item.c === "Sniper Rifle") { allowed.add("Rifle"); allowed.add("Sniper"); }
      else if (item.c === "Pistol") { allowed.add("Pistol"); }
      else if (item.c === "Glaive") { allowed.add("Melee"); allowed.add("Thrown Melee"); }
      else if (item.c === "Unique") { allowed.add("Melee"); }
      else { allowed.add("Primary"); allowed.add("Rifle"); if (item.c === "Rifle") allowed.add("Assault Rifle"); }
    }
    const tags = item.ct || [];
    return mods.filter((m) => {
      const stance = (m.ct || []).some((t) => /_STANCE$/.test(t));
      if (stance) return k === "melee" && tags.some((t) => m.ct.includes(t));
      if (!(allowed.has(m.t) || famNames.has(m.t))) return false;
      if (m.ct && m.ct.length && tags.length && !m.ct.some((t) => tags.includes(t))) return false;
      if (m.it && tags.some((t) => m.it.includes(t))) return false;
      return true;
    });
  }

  const api = { POL, FORMA_POLS, relation, slotCost, bonusValue, drainAt, evaluate, formaUsed, optimize, validate, modPool, baseCapacity, isOverlevel, overlevelMaxRank, rankForForma, hasExilusSlot, hasStanceTop, innateOf, recordConfig, recordCapacity };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.WFEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
