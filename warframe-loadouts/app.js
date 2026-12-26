/* Warframe Loadouts v2. Builds come from builds.json, mod data from data/game.json.
   Calm front door: home search + Warframes / Activities / Events categories.
   Frame pages carry each frame's Forma ladder, from 0 Forma up to its God
   build, with the Budget build anchoring the low steps. The arsenal editor
   opens from a build, preloaded with it. */

const PENDING = "Not yet team-reviewed";

const state = {
  data: null,
  events: null,
  view: "home",
  activityId: null,
  subId: null,
  frameSlug: null,
  frameStatus: "",
  frameStep: {},
  weaponSlug: null,
  weaponStep: {},
  homeQ: ""
};

const $ = (id) => document.getElementById(id);
const UI = () => window.WFUI;

function slugify(text) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function frameRecord(slug) {
  return (state.data?.frames || []).find((f) => slugify(f.name) === slug) || null;
}

function buildById(id) {
  return (state.data?.quickBuilds || []).find((b) => b.id === id) || null;
}

function dash(value) {
  const text = (value ?? "").toString().trim();
  return text ? text : "";
}

function emptyLabel(value) {
  const text = dash(value);
  return text
    ? escapeHtml(text)
    : `<span class="empty">Pending</span>`;
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function findActivity(id) {
  return (state.data?.activities || []).find((item) => item.id === id);
}

function findBuild(activity, subId) {
  if (!activity) return null;
  if (subId && activity.subActivities) {
    const sub = activity.subActivities.find((item) => item.id === subId);
    return sub ? {
      title: sub.name,
      parent: activity.name,
      build: sub.build,
      flags: sub.flags || [],
      summary: sub.summary || "",
      sub,
      activity
    } : null;
  }
  return { title: activity.name, parent: null, build: activity.build, flags: activity.flags, summary: activity.summary, activity };
}

function isHeldLoadout(build) {
  return !!(build && build.held);
}

function isFilledLoadout(build) {
  return !!(build && !isHeldLoadout(build) && build.warframe && dash(build.warframe.name));
}

function noResults(text) {
  return `<p class="muted" data-no-results>${escapeHtml(text)}</p>`;
}

function tagSourceLabel(reason) {
  if (reason === "exact") return "Tagged for this mode";
  if (reason === "also") return "Also fits";
  if (reason === "related") return "Related mode";
  return "";
}

function statusPill(build) {
  const st = UI().statusLabel ? UI().statusLabel(build) : "Not yet team-reviewed";
  const cls = st === "Team-reviewed" ? "pill status-team-reviewed" : "pill pending";
  return `<span class="${cls}">${escapeHtml(st)}</span>`;
}

function kitGroupIntro(ctx, groups) {
  const place = (ctx && (ctx.name || ctx.mode)) || "this mode";
  const n = groups.exact.length + groups.also.length + groups.related.length;
  const plural = n === 1 ? "" : "s";
  if (groups.exact.length && (groups.also.length || groups.related.length)) {
    return `${n} riven-free Quick Build${plural} fit ${place}. Exact tags come first, then builds marked Also fits.`;
  }
  if (groups.exact.length) return `${n} riven-free Quick Build${plural} tagged for ${place}.`;
  if (groups.also.length) {
    const fromSteel = groups.also.every((k) => /Steel Path/i.test(((k.frame || k.head || {}).activity || "")));
    const someSteel = groups.also.some((k) => /Steel Path/i.test(((k.frame || k.head || {}).activity || "")));
    let msg = `No Quick Build is tagged specifically for ${place} in its original write-up. These ${groups.also.length} still fit this mode, and are marked Also fits.`;
    if (fromSteel) msg += " They come from Steel Path write-ups.";
    else if (someSteel) msg += " Some come from Steel Path write-ups.";
    return msg;
  }
  if (groups.related.length) return `No Quick Build is tagged specifically for ${place} yet. These are related options from a nearby mode.`;
  return "";
}

function renderModeNote(note) {
  if (!note) return "";
  return `<p class="kit-note">${escapeHtml(note.text)} Source: <a href="${escapeHtml(note.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(note.title)} on the Warframe Wiki</a>.</p>`;
}

function setExpanded(btn, open) {
  if (!btn) return;
  btn.setAttribute("aria-expanded", open ? "true" : "false");
  const id = btn.getAttribute("aria-controls");
  const body = id ? document.getElementById(id) : null;
  if (body) {
    if (open) body.removeAttribute("hidden");
    else body.setAttribute("hidden", "");
  }
  const label = btn.querySelector(".loadout-state");
  if (label) label.textContent = open ? "Collapse" : "Expand";
}

function toggleExpanded(btn) {
  setExpanded(btn, btn.getAttribute("aria-expanded") !== "true");
}

function setLoadoutsExpanded(root, open) {
  if (!root) return;
  root.querySelectorAll("[data-loadout-toggle], [data-section-toggle]").forEach((btn) => setExpanded(btn, open));
}

function nextLoadoutId(prefix) {
  state._loadoutSeq = (state._loadoutSeq || 0) + 1;
  return prefix + "-" + state._loadoutSeq;
}

function renderModLines(build) {
  if (!build) return "";
  const mods = (build.mods || []).filter(Boolean);
  const planByKey = {};
  (((build.forma || {}).plan) || []).forEach((p) => { if (p && p.key) planByKey[p.key] = p; });
  const rankSuffix = (p) => {
    if (!p || p.rank == null || !p.mod) return "";
    const recs = window.WFMods && window.WFMods.state && window.WFMods.state.mods;
    const rec = recs && recs[p.mod];
    if (!rec || p.rank >= rec.r) return "";
    return ` (rank ${p.rank} of ${rec.r})`;
  };
  const slotPlans = Object.keys(planByKey).filter((k) => /^s\d+$/.test(k)).sort().map((k) => planByKey[k]).filter((p) => p.mod);
  const top = build.top ? `<li>Aura / stance: ${escapeHtml(build.top)}${rankSuffix(planByKey.top)}</li>` : "";
  const exilus = build.exilus ? `<li>Exilus: ${escapeHtml(build.exilus)}${rankSuffix(planByKey.exilus)}</li>` : "";
  const helm = build.helminth ? `<li>Helminth: ${escapeHtml(build.helminth)}</li>` : "";
  const list = mods.length
    ? `<ul class="modlist">${top}${exilus}${helm}${mods.map((m, i) => { let p = slotPlans[i]; if (!p || p.mod !== m) p = slotPlans.find((q) => q.mod === m) || null; return `<li>${i + 1}. ${escapeHtml(m)}${rankSuffix(p)}</li>`; }).join("")}</ul>`
    : `<p class="muted">No mods listed on this Quick Build.</p>`;
  const arcanes = (build.arcanes || []).filter(Boolean);
  const arc = arcanes.length
    ? `<p class="kit-shards">Arcanes: ${escapeHtml(arcanes.join(", "))}</p>`
    : `<p class="muted">Arcanes: no build for this slot lists any.</p>`;
  const shards = (build.shards && build.shards.length)
    ? `<p class="kit-shards">Shards: ${escapeHtml(build.shards.map((s) => UI().formatShard(s)).filter(Boolean).join("; "))}</p>`
    : (build.kind === "warframe" ? `<p class="muted">Shards: not specified</p>` : "");
  const forma = build.forma && build.forma.total != null ? `${build.forma.total} Forma` : "Forma not listed";
  const source = UI().formatSource ? UI().formatSource(build.source) : "";
  return `<p class="muted">${escapeHtml(build.title)} · ${escapeHtml(forma)}${build.activity ? " · " + escapeHtml(build.activity) : ""}</p>
    ${source ? `<p class="muted small">Source: ${escapeHtml(source)}</p>` : ""}
    <p class="muted" style="margin-top:8px">Mods</p>${list}
    ${arc}${shards}
    ${(UI().formatBestRiven && build.bestRiven) ? `<p class="muted small">${escapeHtml(UI().formatBestRiven(build.bestRiven))}</p>` : ""}
    <p class="kit-actions"><button type="button" class="act" data-openbuild="${escapeHtml(build.id)}">Open in Build Your Own</button>
       <button type="button" class="act" data-guide-build="${escapeHtml(build.id)}">How to use this build</button></p>`;
}

function renderSlot(label, slot, kind) {
  const build = slot && slot.build;
  if (!build) {
    return `<article class="loadout-slot is-empty" data-slot="${escapeHtml(kind || label)}">
      <h4>${escapeHtml(label)}</h4>
      <p class="muted">No build for this slot yet</p>
    </article>`;
  }
  const fill = slot.origin === "mode-fit"
    ? `<p class="muted small">Filled from a fitting Quick Build, not from the same write-up.</p>`
    : "";
  return `<article class="loadout-slot" data-slot="${escapeHtml(kind || label)}" data-id="${escapeHtml(build.id)}" data-origin="${escapeHtml(slot.origin || "writeup")}">
    <h4>${escapeHtml(label)}: ${escapeHtml(build.item)}</h4>
    ${fill}
    ${renderModLines(build)}
  </article>`;
}

function renderSection(title, body, { expanded, key } = {}) {
  const id = nextLoadoutId("sec");
  const btnId = id + "-btn";
  const open = expanded !== false;
  return `<section class="loadout-section" data-section="${escapeHtml(key || title)}">
    <h4 class="section-toggle-wrap">
      <button type="button" class="section-toggle" id="${btnId}" data-section-toggle aria-expanded="${open ? "true" : "false"}" aria-controls="${id}">${escapeHtml(title)}</button>
    </h4>
    <div id="${id}" class="section-body"${open ? "" : " hidden"}>${body}</div>
  </section>`;
}

function renderFocusSlot(fixed) {
  const f = fixed && fixed.focus;
  if (!f) return "";
  const nodes = (f.nodes || []).map((n) => `<li>${escapeHtml(n.name)}: ${escapeHtml(n.effect)}</li>`).join("");
  return `<article class="loadout-slot" data-slot="focus">
    <h4>Focus school: ${escapeHtml(f.school)}</h4>
    <p class="muted">The school every loadout runs. The nodes it leans on:</p>
    <ul class="modlist">${nodes}</ul>
  </article>`;
}

function renderOperatorSlot(fixed) {
  const o = fixed && fixed.operator;
  if (!o) return "";
  return `<article class="loadout-slot" data-slot="operator">
    <h4>Operator</h4>
    <p class="muted">Amp: ${escapeHtml((o.ampParts || []).join(", "))} (${escapeHtml(o.ampConfig || "")} amp)</p>
    <p class="kit-shards">Amp arcanes: ${escapeHtml((o.ampArcanes || []).join(", "))}</p>
    <p class="kit-shards">Operator arcanes: ${escapeHtml((o.operatorArcanes || []).join(", "))}</p>
  </article>`;
}

function renderLoadoutCard(kit, { expanded, ctx } = {}) {
  const head = kit.frame || kit.head;
  const src = tagSourceLabel(kit.reason);
  const bodyId = nextLoadoutId("loadout");
  const btnId = bodyId + "-btn";
  const open = expanded !== false;
  const title = head ? `${head.item} loadout` : "Loadout";
  const summaryParts = [];
  if (kit.primary) summaryParts.push("Primary: " + kit.primary.item);
  if (kit.secondary) summaryParts.push("Secondary: " + kit.secondary.item);
  if (kit.melee) summaryParts.push("Melee: " + kit.melee.item);
  if (kit.exalted) summaryParts.push("Exalted: " + kit.exalted.item);
  if (kit.exalted2) summaryParts.push("Exalted: " + kit.exalted2.item);
  if (kit.companion) summaryParts.push("Companion: " + kit.companion.item);
  if (kit.companionWeapon) summaryParts.push("Companion weapon: " + kit.companionWeapon.item);
  const weapons = renderSlot("Primary", kit.primarySlot || { build: kit.primary }, "primary")
    + renderSlot("Secondary", kit.secondarySlot || { build: kit.secondary }, "secondary")
    + renderSlot("Melee", kit.meleeSlot || { build: kit.melee }, "melee")
    + (kit.exaltedSlot ? renderSlot("Exalted", kit.exaltedSlot, "exalted") : "")
    + (kit.exalted2Slot ? renderSlot("Exalted", kit.exalted2Slot, "exalted") : "");
  const companions = renderSlot("Companion", kit.companionSlot || { build: null }, "companion")
    + renderSlot("Companion weapon", kit.companionWeaponSlot || { build: null }, "companion-weapon");
  const vehicles = (kit.vehicleSlots || []).map((v) => renderSlot(v.name, v, v.name)).join("");
  const vehicleSection = vehicles
    ? renderSection("Vehicles", `<div class="kit-grid">${vehicles}</div>`, { expanded: open, key: "vehicles" })
    : "";
  const focusSection = kit.fixed
    ? renderSection("Focus school", `<div class="kit-grid">${renderFocusSlot(kit.fixed)}</div>`, { expanded: open, key: "focus" })
    : "";
  const operatorSection = kit.fixed
    ? renderSection("Operator", `<div class="kit-grid">${renderOperatorSlot(kit.fixed)}</div>`, { expanded: open, key: "operator" })
    : "";
  return `<article class="loadout-card" data-loadout data-kit="${escapeHtml(kit.reason || "")}" data-head="${escapeHtml((head && head.id) || "")}">
    <div class="loadout-card-head">
      <button type="button" class="loadout-toggle" id="${btnId}" data-loadout-toggle aria-expanded="${open ? "true" : "false"}" aria-controls="${bodyId}">
        <span class="loadout-title">${escapeHtml(title)}</span>
        <span class="loadout-state">${open ? "Collapse" : "Expand"}</span>
      </button>
      ${src ? `<span class="tag-source">${escapeHtml(src)}</span>` : ""}
      ${head ? statusPill(head) : `<span class="pill pending">Not yet team-reviewed</span>`}
      ${head ? `<button type="button" class="act" data-openloadout="${escapeHtml(head.id)}" data-activity="${escapeHtml((ctx && (ctx.id || ctx.activityId)) || (state.activityId || "") )}">Open in Build Your Own</button>` : ""}
    </div>
    ${summaryParts.length ? `<p class="muted loadout-summary">${escapeHtml(summaryParts.join(" · "))}</p>` : ""}
    <div id="${bodyId}" class="loadout-body"${open ? "" : " hidden"}>
      ${renderSection("Warframe", renderSlot("Warframe", { build: kit.frame, origin: "writeup" }, "warframe"), { expanded: true, key: "warframe" })}
      ${renderSection("Weapons", `<div class="kit-grid">${weapons}</div>`, { expanded: true, key: "weapons" })}
      ${renderSection("Companion", `<div class="kit-grid">${companions}</div>`, { expanded: true, key: "companion" })}
      ${vehicleSection}
      ${focusSection}
      ${operatorSection}
    </div>
  </article>`;
}

function renderSuggestedKit(activity, weeklyItem, opts) {
  opts = opts || {};
  const builds = state.data.quickBuilds || [];
  let list = builds;
  if (opts.frameName) {
    const q = opts.frameName.toLowerCase().trim();
    const frameHits = builds.filter((b) => b.kind === "warframe" && !b.ladder && b.item.toLowerCase().includes(q));
    if (frameHits.length) {
      list = builds.filter((b) => frameHits.some((f) => f === b || UI().shareWriteup(b, f)));
      if (!list.length) list = frameHits;
    } else {
      const missing = `<p class="kit-intro" data-kit-missing-frame>There is no riven-free Quick Build in the library for ${escapeHtml(opts.frameName)} yet. Nothing is hidden — the app only shows loadouts that are already on file.</p>`;
      if (!activity) return `<section class="suggested-kit" data-kit="none">${missing}</section>`;
      return missing + renderSuggestedKit(activity, weeklyItem, { sub: opts.sub });
    }
  }
  const listed = UI().listFittingKits(list, activity, weeklyItem, opts.sub);
  const ctx = listed.ctx;
  const alsoReviewed = opts.skipAlsoReviewed ? "" : renderAlsoFitLoadouts(activity, weeklyItem, opts.sub);
  const allControls = `<div class="loadout-all-bar">
    <button type="button" class="act loadout-all" data-expand-all>Expand all</button>
    <button type="button" class="act loadout-all" data-collapse-all>Collapse all</button>
  </div>`;
  if (listed.reason === "noncombat" || (ctx && ctx.kind === "noncombat")) {
    return alsoReviewed || `<section class="suggested-kit" data-kit="noncombat"><p class="kit-intro">${escapeHtml(UI().emptyModeReason(ctx))}</p></section>`;
  }
  if ((ctx && ctx.emptyKind) || !listed.kits.length) {
    if (alsoReviewed) {
      const cite = UI().emptyModeCite && UI().emptyModeCite(ctx);
      const citeHtml = cite ? ` Source: <a href="${escapeHtml(cite.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(cite.title)} on the Warframe Wiki</a>.` : "";
      const intro = UI().emptyModeReason(ctx);
      return `${alsoReviewed}<section class="suggested-kit" data-kit="${escapeHtml(listed.reason || "none")}">
        <p class="kit-intro">${escapeHtml(intro)}${citeHtml}</p>
      </section>`;
    }
    const cite = UI().emptyModeCite && UI().emptyModeCite(ctx);
    const citeHtml = cite ? ` Source: <a href="${escapeHtml(cite.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(cite.title)} on the Warframe Wiki</a>.` : "";
    const empty = UI().emptyLoadout ? renderLoadoutCard(UI().emptyLoadout(ctx), { expanded: true, ctx }) : "";
    return `<section class="suggested-kit" data-kit="${escapeHtml(listed.reason || "none")}">${allControls}
      <p class="kit-intro">${escapeHtml(UI().emptyModeReason(ctx))}${citeHtml}</p>
      ${empty}
    </section>`;
  }
  const note = UI().modeNote(ctx);
  const groups = listed.groups;
  const cards = [];
  let index = 0;
  const addGroup = (title, kits) => {
    if (!kits.length) return;
    cards.push(`<h4 class="kit-group-title">${escapeHtml(title)}</h4>`);
    kits.forEach((kit) => {
      cards.push(renderLoadoutCard(kit, { expanded: index === 0, ctx }));
      index += 1;
    });
  };
  addGroup("Tagged for this mode", groups.exact);
  addGroup("Also fits", groups.also);
  addGroup("Related mode", groups.related);
  return `${alsoReviewed}<section class="suggested-kit" data-kit="${escapeHtml(listed.reason)}" data-count="${listed.kits.length}">
    <div class="kit-head"><h3>Best builds the app has</h3></div>
    ${allControls}
    <p class="kit-intro">${escapeHtml(kitGroupIntro(ctx, groups))}</p>
    ${renderModeNote(note)}
    ${cards.join("")}
  </section>`;
}

function modsArray(value) {
  if (Array.isArray(value)) return value.filter((m) => String(m || "").trim());
  const text = String(value || "").trim();
  return text ? text.split(/\s*\n\s*/).filter(Boolean) : [];
}

function formaText(piece) {
  if (!piece) return "";
  if (piece.forma && typeof piece.forma === "object" && piece.forma.total != null) {
    const umbra = piece.forma.umbra ? ` (${piece.forma.umbra} Umbra)` : "";
    return piece.forma.total + " Forma" + umbra;
  }
  return dash(piece.forma);
}

function renderPlainMods(mods) {
  if (Array.isArray(mods)) {
    if (!mods.some((m) => String(m || "").trim())) return `<p class="muted">No mods listed for this slot.</p>`;
    return `<ul class="modlist">${mods.map((m, i) => `<li>${i + 1}. ${escapeHtml(String(m || "").trim() || "Empty")}</li>`).join("")}</ul>`;
  }
  const list = modsArray(mods);
  if (!list.length) return `<p class="muted">No mods listed for this slot.</p>`;
  return `<ul class="modlist">${list.map((m, i) => `<li>${i + 1}. ${escapeHtml(m)}</li>`).join("")}</ul>`;
}

function renderShardLines(shards) {
  const list = (shards || []).filter((s) => s && (typeof s === "object" ? s.color : String(s).trim()));
  if (!list.length) return "";
  const lines = list.map((s) => {
    if (typeof s === "string") return escapeHtml(s);
    const text = UI().formatShard ? UI().formatShard(s) : [s.tau ? "Tauforged" : "", s.color, s.bonus].filter(Boolean).join(" ");
    return escapeHtml(text);
  }).filter(Boolean);
  if (!lines.length) return "";
  return `<p class="muted" style="margin-top:10px">Archon Shards</p><ul class="modlist">${lines.map((l) => `<li>${l}</li>`).join("")}</ul>`;
}

function renderActivityPiece(label, piece, kind) {
  if (!piece || (!dash(piece.name) && !modsArray(piece.mods).length)) {
    return `<article class="loadout-slot is-empty" data-slot="${escapeHtml(kind || label)}">
      <h4>${escapeHtml(label)}</h4>
      <p class="muted">No build for this slot yet</p>
    </article>`;
  }
  const name = dash(piece.name) || label;
  const kv = [];
  const add = (k, v) => { if (dash(v)) kv.push(`<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`); };
  if (piece.aura) add("Aura", piece.aura);
  if (piece.stance) add("Stance", piece.stance);
  if (piece.posture) add("Posture", piece.posture);
  if (piece.weapon) add("Weapon", piece.weapon);
  if (piece.exilus) add("Exilus", piece.exilus);
  const arcanes = Array.isArray(piece.arcanes) ? piece.arcanes.filter(Boolean) : (piece.arcane ? [piece.arcane] : []);
  if (arcanes.length) add("Arcanes", arcanes.join(", "));
  if (piece.helminth) add("Helminth", piece.helminth);
  if (piece.incarnon) add("Incarnon", piece.incarnon);
  if (formaText(piece)) add("Forma", formaText(piece));
  if (dash(piece.capacity)) add("Capacity", piece.capacity);
  const dl = kv.length ? `<dl class="kv">${kv.join("")}</dl>` : "";
  const note = dash(piece.rivenNote || piece.notes) ? `<p class="muted small">${escapeHtml(piece.rivenNote || piece.notes)}</p>` : "";
  const best = (UI().formatBestRiven && piece.bestRiven) ? `<p class="muted small">${escapeHtml(UI().formatBestRiven(piece.bestRiven))}</p>` : "";
  return `<article class="loadout-slot" data-slot="${escapeHtml(kind || label)}">
    <h4>${escapeHtml(label)}: ${escapeHtml(name)}</h4>
    ${dl}
    <p class="muted" style="margin-top:10px">Mods</p>
    ${renderPlainMods(piece.mods)}
    ${renderShardLines(piece.shards)}
    ${note}
    ${best}
  </article>`;
}

function renderOperatorSection(op) {
  if (!op) return "";
  const tek = op.tektolyst || {};
  const kv = [];
  const add = (k, v) => { if (dash(v)) kv.push(`<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`); };
  add("Focus", op.school);
  add("Nodes", op.nodes);
  add("Amp", op.amp);
  add("Magus", op.magus);
  add("Amp arcanes", op.ampArcanes);
  if (tek.artifact) add("Tektolyst artifact", tek.artifact);
  if (tek.arcane) add("Tektolyst arcane", tek.arcane);
  if (tek.alternate) add("Alternate arcane", tek.alternate);
  const modsBlock = modsArray(tek.mods).length
    ? `<p class="muted" style="margin-top:10px">Tektolyst mods</p>${renderPlainMods(tek.mods)}`
    : "";
  return `<article class="loadout-slot" data-slot="operator">
    <h4>Operator</h4>
    ${kv.length ? `<dl class="kv">${kv.join("")}</dl>` : ""}
    ${modsBlock}
  </article>`;
}

function renderFilledLoadout(title, found, opts) {
  opts = opts || {};
  const b = found.build || {};
  const wf = b.warframe || {};
  const flags = (found.flags || []).map((flag) => `<span class="flag">${escapeHtml(flag)}</span>`).join("");
  const crumbs = found.parent ? `<p class="muted">${escapeHtml(found.parent)} / ${escapeHtml(found.title)}</p>` : "";
  const alsoFitsFrom = opts.alsoFitsFrom || "";
  const sourceTag = alsoFitsFrom ? `<span class="tag-source">Also fits</span>` : "";
  const alsoNote = alsoFitsFrom
    ? `<p class="muted">This is the Team-reviewed loadout for ${escapeHtml(alsoFitsFrom)}. It also fits this mode.</p>`
    : "";
  const why = (b.why && b.why.length)
    ? `<ul class="reco-list">${b.why.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>`
    : "";
  const guideBtn = alsoFitsFrom
    ? `<button type="button" class="act" data-guide-activity="${escapeHtml(found.activity?.id || "")}">How to use this build</button>`
    : `<button type="button" class="act" data-guide-activity="${escapeHtml(found.activity?.id || found.sub?.id || title)}">How to use this build</button>`;
  const vehicles = b.vehicles || {};
  const open = opts.expanded !== false;
  const vehiclePieces = [
    ["Archwing", vehicles.archwing, "archwing"],
    ["Arch-gun", vehicles.archgun, "archgun"],
    ["Arch-melee", vehicles.archmelee, "archmelee"],
    ["Necramech", vehicles.necramech, "necramech"],
    ["K-Drive", vehicles.kdrive, "kdrive"]
  ].filter((row) => row[1] && dash(row[1].name));
  const vehicleSection = vehiclePieces.length
    ? renderSection("Vehicles", `<div class="kit-grid">${vehiclePieces.map((row) => renderActivityPiece(row[0], row[1], row[2])).join("")}</div>`, { expanded: open, key: "vehicles" })
    : "";
  const companionWeapon = {
    name: (b.companion && b.companion.weapon) || "",
    mods: (b.companion && (b.companion.weaponMods || [])) || [],
    posture: (b.companion && b.companion.posture) || "",
    forma: (b.companion && b.companion.weaponForma) || "",
    capacity: (b.companion && b.companion.weaponCapacity) || "",
    bestRiven: (b.companion && b.companion.weaponBestRiven) || null,
    notes: (b.companion && b.companion.weaponNotes) || "",
    arcanes: (b.companion && b.companion.weaponArcanes) || [],
    arcane: (b.companion && b.companion.weaponArcane) || ""
  };
  const notesBody = `<article class="loadout-slot span" data-slot="notes">
    ${dash(b.role) ? `<p>${escapeHtml(b.role)}</p>` : ""}
    ${dash(b.extra) ? `<p class="muted">${escapeHtml(b.extra)}</p>` : ""}
    ${dash(b.confidence) ? `<p class="muted">Confidence: ${escapeHtml(b.confidence)}</p>` : ""}
    ${dash(b.test) ? `<p class="muted">Try it: ${escapeHtml(b.test)}</p>` : ""}
    ${why}
  </article>`;
  const formaBadge = dash(wf.forma)
    ? `<div class="forma-line"><span class="forma-badge">${escapeHtml((dash(wf.name) ? wf.name + ": " : "") + wf.forma + (dash(wf.capacity) ? " · " + wf.capacity : ""))}</span></div>`
    : "";
  return `<article class="build loadout-card loadout-root" data-loadout data-filled-loadout data-activity-loadout="${escapeHtml((found.activity && found.activity.id) || "")}">
    <div class="build-head loadout-card-head">
      ${crumbs}
      <span class="group-tag">${escapeHtml(found.activity?.group || found.parent || "Build")}</span>
      <h2>${escapeHtml(title)}</h2>
      <p>${escapeHtml((alsoFitsFrom ? "" : (found.summary || "")) || b.role || "")}</p>
      <div class="flags">${alsoFitsFrom ? "" : flags}</div>
      ${sourceTag}
      ${statusPill(b)}
      ${formaBadge}
      ${alsoNote}
      ${guideBtn}
    </div>
    <div class="loadout-all-bar">
      <button type="button" class="act loadout-all" data-expand-all>Expand all</button>
      <button type="button" class="act loadout-all" data-collapse-all>Collapse all</button>
    </div>
    <div class="loadout-body">
      ${renderSection("Warframe", renderActivityPiece("Warframe", wf, "warframe"), { expanded: true, key: "warframe" })}
      ${renderSection("Weapons", `<div class="kit-grid">${renderActivityPiece("Primary", b.primary, "primary")}${b.swapPrimary && dash(b.swapPrimary.name) ? renderActivityPiece("Primary (swap)", b.swapPrimary, "primary-swap") : ""}${renderActivityPiece("Secondary", b.secondary, "secondary")}${renderActivityPiece("Melee", b.melee, "melee")}</div>`, { expanded: true, key: "weapons" })}
      ${renderSection("Companion", `<div class="kit-grid">${renderActivityPiece("Companion", b.companion, "companion")}${renderActivityPiece("Companion weapon", companionWeapon, "companion-weapon")}</div>`, { expanded: true, key: "companion" })}
      ${vehicleSection}
      ${renderSection("Operator", renderOperatorSection(b.operator), { expanded: open, key: "operator" })}
      ${b.parazon && (dash(b.parazon.name) || (Array.isArray(b.parazon.mods) && b.parazon.mods.some((m) => dash(m))) || dash(b.parazon.notes))
        ? renderSection("Parazon", renderActivityPiece("Parazon", b.parazon, "parazon"), { expanded: open, key: "parazon" })
        : ""}
      ${renderSection("Notes", notesBody, { expanded: open, key: "notes" })}
    </div>
  </article>`;
}

function renderAlsoFitLoadouts(activity, weeklyItem, sub) {
  if (!UI().listTeamReviewedFits) return "";
  const ctx = UI().contextFor ? UI().contextFor(activity, weeklyItem, sub) : null;
  const fits = UI().listTeamReviewedFits(state.data.activities || [], ctx);
  if (!fits.length) return "";
  const cards = fits.map((entry, index) => {
    const found = {
      title: (entry.build.warframe && entry.build.warframe.name)
        ? entry.build.warframe.name + " · " + entry.name
        : entry.name,
      parent: null,
      build: entry.build,
      flags: entry.activity.flags || [],
      summary: entry.build.role || "",
      activity: entry.activity,
      sub: entry.sub
    };
    return renderFilledLoadout(found.title, found, { alsoFitsFrom: entry.name, expanded: index === 0 });
  }).join("");
  return `<section class="suggested-kit loadout-root" data-kit="also-reviewed" data-count="${fits.length}">
    <div class="kit-head"><h3>Team-reviewed loadouts that also fit</h3></div>
    <p class="kit-intro">${fits.length === 1 ? "A Team-reviewed loadout from another mode also fits here." : "These Team-reviewed loadouts from other modes also fit here."}</p>
    ${cards}
  </section>`;
}

function renderBuildCard(title, found) {
  const b = found.build || {};
  const filled = isFilledLoadout(b);
  const suggested = !filled ? renderSuggestedKit(found.sub || found.activity, found.weeklyItem, { sub: found.sub || found.activity }) : "";
  if (filled) return renderFilledLoadout(title, found, { expanded: true });
  const pendingNote = "This card does not have a team-reviewed loadout yet. The riven-free Quick Builds that fit this mode are shown below.";
  const flags = (found.flags || []).map((flag) => `<span class="flag">${escapeHtml(flag)}</span>`).join("");
  const crumbs = found.parent ? `<p class="muted">${escapeHtml(found.parent)} / ${escapeHtml(found.title)}</p>` : "";
  const guideBtn = `<button type="button" class="act" data-guide-activity="${escapeHtml(found.activity?.id || found.sub?.id || title)}">How to use this build</button>`;
  return `<article class="build">
    <div class="build-head">
      ${crumbs}
      <span class="group-tag">${escapeHtml(found.activity?.group || found.parent || "Build")}</span>
      <h2>${escapeHtml(title)}</h2>
      <p>${escapeHtml(found.summary || b.role || "")}</p>
      <div class="flags">${flags}</div>
      <div class="pending-banner">${pendingNote}</div>
      ${guideBtn}
    </div>
    ${suggested}
  </article>`;
}

function renderDetail(activity, found) {
  const subs = (!state.subId && activity.subActivities && activity.subActivities.length)
    ? `<h3 class="section-title" style="margin:22px 0 10px">Sub-cards</h3>
       <div class="subgrid">${activity.subActivities.map((sub) => `
         <button class="card" type="button" data-open="${activity.id}" data-sub="${sub.id}">
           <span class="group-tag">${escapeHtml(activity.name)}</span>
           <h3>${escapeHtml(sub.name)}</h3>
           <p>${escapeHtml(sub.build?.role || (isFilledLoadout(sub.build) ? PENDING : "Open this card for the Quick Builds that fit."))}</p>
           <div class="pending-banner">${escapeHtml(isFilledLoadout(sub.build) ? (sub.build?.pendingMessage || PENDING) : "No team-reviewed loadout on this sub-card yet.")}</div>
         </button>`).join("")}</div>`
    : "";

  return `<button class="back" type="button" data-back>${state.subId ? "Back to " + escapeHtml(activity.name) : "Back to activities"}</button>
    ${renderBuildCard(found.title, found)}
    ${subs}`;
}

function allRoundFound() {
  const all = state.data.allRound;
  return { title: "Best All-Round", flags: [], summary: all.summary, build: all.build, activity: findActivity("steel-path") || { group: "Steel Path", name: "Steel Path", id: "steel-path" } };
}

function activityCard(item) {
  const flags = (item.flags || []).map((flag) => `<span class="flag">${escapeHtml(flag)}</span>`).join("");
  const count = item.subActivities ? `<span class="muted">${item.subActivities.length} sub-cards</span>` : "";
  const pill = isFilledLoadout(item.build) ? statusPill(item.build) : "";
  return `<a class="card" href="#activities/${item.id}">
    <span class="group-tag">${escapeHtml(item.group)}</span>
    <h3>${escapeHtml(item.name)}</h3>
    <p>${escapeHtml(item.summary || "")}</p>
    ${pill}
    ${count}
    <div class="flags">${flags}</div>
  </a>`;
}


/* ---------- routing ---------- */

const VIEW_PANEL = {
  home: "panel-home",
  warframes: "panel-warframes",
  frame: "panel-frame",
  weapons: "panel-weapons",
  weapon: "panel-weapon",
  activities: "panel-activities",
  events: "panel-events",
  "all-round": "panel-all-round",
  weekly: "panel-weekly",
  editor: "panel-editor"
};
const VIEW_NAV = { home: "home", warframes: "warframes", frame: "warframes", weapons: "weapons", weapon: "weapons", activities: "activities", events: "events" };

function readRoute() {
  const h = UI().parseHash();
  state.view = h.tab;
  state.activityId = h.activityId;
  state.subId = h.subId;
  state.frameSlug = h.frameSlug;
  state.weaponSlug = h.weaponSlug;
  if (h.tab === "warframes") state.frameStatus = h.filters.status || "";
}

function go(hash) {
  if (location.hash === hash) { readRoute(); render(); window.scrollTo(0, 0); }
  else location.hash = hash;
}

/* ---------- home ---------- */

function homeMatches(q) {
  const needle = q.trim().toLowerCase();
  if (!needle) return null;
  const frames = (state.data.frames || [])
    .filter((f) => f.name.toLowerCase().includes(needle))
    .slice(0, 8);
  const activities = (state.data.activities || [])
    .filter((a) => [a.name, a.summary, a.group].join(" ").toLowerCase().includes(needle))
    .slice(0, 8);
  const events = ((state.events && state.events.events) || [])
    .filter((e) => [e.name, e.summary, e.kind, e.group].join(" ").toLowerCase().includes(needle))
    .slice(0, 8);
  const builds = (state.data.quickBuilds || [])
    .filter((b) => !b.ladder && [b.title, b.item, b.activity].join(" ").toLowerCase().includes(needle))
    .slice(0, 8);
  return { frames, activities, events, builds };
}

function renderHomeResults() {
  const box = $("home-results");
  if (!box) return;
  const found = homeMatches(state.homeQ || "");
  if (!found) { box.innerHTML = ""; return; }
  const total = found.frames.length + found.activities.length + found.events.length + found.builds.length;
  if (!total) {
    box.innerHTML = `<p class="muted home-none">Nothing in the library matches that yet. Try a Warframe name, an activity like Netracells, or an event like Plague Star.</p>`;
    return;
  }
  const group = (title, items) => items.length
    ? `<h3 class="search-group">${escapeHtml(title)}</h3><ul class="search-list">${items.join("")}</ul>`
    : "";
  const frameItems = found.frames.map((f) =>
    `<li><a class="search-hit" href="#warframe/${slugify(f.name)}"><span>${escapeHtml(f.name)}</span>${statusPill({ status: f.status })}</a></li>`);
  const actItems = found.activities.map((a) =>
    `<li><a class="search-hit" href="#activities/${escapeHtml(a.id)}"><span>${escapeHtml(a.name)}</span><span class="muted small">${escapeHtml(a.group || "")}</span></a></li>`);
  const eventItems = found.events.map((e) =>
    `<li><button type="button" class="search-hit as-btn" data-event-q="${escapeHtml(e.name)}"><span>${escapeHtml(e.name)}</span><span class="muted small">Event</span></button></li>`);
  const buildItems = found.builds.map((b) => {
    const rec = (state.data.frames || []).find((f) => f.name === b.item);
    if (b.kind === "warframe" && rec) {
      return `<li><a class="search-hit" href="#warframe/${slugify(rec.name)}"><span>${escapeHtml(b.title)}</span><span class="muted small">${escapeHtml(b.activity || "")}</span></a></li>`;
    }
    return `<li><button type="button" class="search-hit as-btn" data-openbuild="${escapeHtml(b.id)}"><span>${escapeHtml(b.title)}</span><span class="muted small">Open in Build Your Own</span></button></li>`;
  });
  box.innerHTML = `<div class="search-results">${group("Warframes", frameItems)}${group("Activities", actItems)}${group("Events", eventItems)}${group("Builds", buildItems)}</div>`;
}

/* ---------- warframes library ---------- */

function renderWarframes() {
  const root = $("warframes-root");
  if (!root) return;
  const frames = [...(state.data.frames || [])].sort((a, b) => a.name.localeCompare(b.name));
  const statuses = ["", "Team-reviewed", "Not yet team-reviewed"];
  const chips = `<div class="chips refine-row" aria-label="Refine by review status">${statuses.map((s) =>
    `<button type="button" class="chip" data-frame-status="${escapeHtml(s)}" aria-pressed="${state.frameStatus === s ? "true" : "false"}">${s || "All"}</button>`).join("")}</div>`;
  const shown = frames.filter((f) => !state.frameStatus || f.status === state.frameStatus);
  let lastLetter = "";
  const rows = shown.map((f) => {
    const letter = f.name.charAt(0).toUpperCase();
    const head = letter !== lastLetter ? `<h3 class="frame-letter">${escapeHtml(letter)}</h3>` : "";
    lastLetter = letter;
    return `${head}<a class="frame-row" href="#warframe/${slugify(f.name)}">
      <span class="frame-name">${escapeHtml(f.name)}</span>
      <span class="frame-tiers muted">God · Budget</span>
      ${statusPill({ status: f.status })}
    </a>`;
  }).join("");
  root.innerHTML = `<p class="lead">Every Warframe, A to Z. Open one for its Forma ladder, from 0 Forma up to its God build.</p>
    ${chips}
    <div class="frame-list">${rows || noResults("No Warframes carry that review status yet.")}</div>
    `;
}

/* ---------- one frame's page ---------- */

/* Entire-loadout presentation: a frames record may carry a loadout
   pairing (primary / secondary / melee item names, plus the exalted
   weapon for frames that have one, and the companion and its weapon).
   The loadout card for the selected ladder step pairs the frame build
   with each part's own ladder build at the matching Forma step; at the
   frame's God step every part is shown at its God build. The vehicle
   section shows the shared vehicle set every loadout carries, and the
   focus school and operator sections show the shared operator record
   (fixed sections, not Forma ladders) from data.fixedLoadout. */
function loadoutKitForStep(rec, frameBuild, isTop) {
  if (!rec.loadout || !frameBuild) return null;
  const pickFrom = (item, recFn) => {
    if (!item) return null;
    const found = recFn(slugify(item));
    const steps = found ? found.ladder : [];
    if (!steps.length) return null;
    if (isTop) return steps[steps.length - 1];
    const want = frameBuild.forma ? frameBuild.forma.total : 0;
    let chosen = steps[0];
    for (const s of steps) { if (s.forma && s.forma.total <= want) chosen = s; }
    return chosen;
  };
  const pickStep = (item) => pickFrom(item, weaponRecord);
  const pickCompanion = (item) => pickFrom(item, companionRecord);
  const primary = pickStep(rec.loadout.primary);
  const secondary = pickStep(rec.loadout.secondary);
  const melee = pickStep(rec.loadout.melee);
  const exalted = pickStep(rec.loadout.exalted);
  const exalted2 = pickStep(rec.loadout.exalted2);
  const companion = pickCompanion(rec.loadout.companion);
  const companionWeapon = pickCompanion(rec.loadout.companionWeapon);
  // The vehicle set is the shared set every roster loadout carries
  // (one build per kind in the library), shown at every step as-is:
  // vehicle builds are single shared builds, not Forma ladders.
  const vehicleSlots = [["Archwing", "archwing"], ["Archgun", "archgun"], ["Archmelee", "archmelee"], ["Necramech", "necramech"], ["K-Drive", "kdrive"], ["Parazon", "parazon"]]
    .map(([name, kind]) => ({ name, build: vehicleBuild(kind), origin: "writeup" }));
  // A pairing always renders its loadout section: a slot whose weapon
  // has no ladder in the library shows as an empty slot, never a
  // missing section.
  return {
    frame: frameBuild,
    head: frameBuild,
    primary,
    secondary,
    melee,
    exalted,
    exalted2,
    primarySlot: { build: primary, origin: "writeup" },
    secondarySlot: { build: secondary, origin: "writeup" },
    meleeSlot: { build: melee, origin: "writeup" },
    exaltedSlot: rec.loadout.exalted ? { build: exalted, origin: "writeup" } : null,
    exalted2Slot: rec.loadout.exalted2 ? { build: exalted2, origin: "writeup" } : null,
    companion,
    companionWeapon,
    companionSlot: { build: companion, origin: "writeup" },
    companionWeaponSlot: { build: companionWeapon, origin: "writeup" },
    vehicleSlots,
    fixed: (typeof state !== "undefined" && state.data && state.data.fixedLoadout) || null,
    reason: ""
  };
}

function renderFramePage() {
  const root = $("frame-root");
  if (!root) return;
  const rec = frameRecord(state.frameSlug);
  if (!rec) {
    root.innerHTML = `<p><a class="back" href="#warframes">Back to Warframes</a></p><p class="error">That Warframe was not found.</p>`;
    return;
  }
  if (!window.WFMods || !window.WFMods.buildCard || !(window.WFMods.state && window.WFMods.state.ready)) {
    root.innerHTML = `<p><a class="back" href="#warframes">Back to Warframes</a></p><p class="muted">Loading build data…</p>`;
    return;
  }
  const god = buildById(rec.god);
  const best = buildById(rec.best);
  const card = window.WFMods.buildCard;
  const ladderIds = (rec.ladder && rec.ladder.length) ? rec.ladder : [rec.best, rec.god].filter(Boolean);
  const topStep = ladderIds.length - 1;
  let sel = state.frameStep[slugify(rec.name)];
  if (sel == null || sel > topStep) sel = topStep;
  const selId = ladderIds[sel];
  const selBuild = buildById(selId);
  const stepLabel = sel === topStep ? "God build"
    : (selId === rec.best ? `${sel} Forma · Budget build` : `${sel} Forma build`);
  const chips = ladderIds.map((id, k) => {
    const label = k === topStep ? "God" : (id === rec.best ? `${k} · Budget` : String(k));
    return `<button type="button" class="chip" data-ladder-step="${k}" aria-pressed="${k === sel ? "true" : "false"}">${label}</button>`;
  }).join("");
  const shownIds = new Set(ladderIds);
  const all = state.data.quickBuilds || [];
  const wfExtras = all.filter((b) => !shownIds.has(b.id) && b.kind === "warframe" && b.item === rec.name);
  const family = [god, best, ...wfExtras].filter(Boolean);
  const base = rec.name.replace(/ Prime$/, "");
  const weaponExtras = all.filter((b) => {
    if (shownIds.has(b.id) || b.kind === "warframe") return false;
    if (!family.some((h) => UI().shareWriteup(b, h))) return false;
    const tag = /\(([^)]+) loadout\)/.exec(b.title || "");
    if (tag && tag[1] !== rec.name && tag[1] !== base) return false;
    return true;
  });
  const extras = [...wfExtras, ...weaponExtras];
  const kit = loadoutKitForStep(rec, selBuild, sel === topStep);
  const kitParts = ["primary", "secondary", "melee"];
  if (rec.loadout && rec.loadout.exalted) kitParts.push("exalted weapon");
  if (rec.loadout && rec.loadout.companion) kitParts.push("companion and its weapon");
  const loadoutHtml = kit
    ? `<section class="frame-loadout">
      <h3 class="section-title">Entire loadout</h3>
      <p class="lead">The whole kit for this step, not the Warframe alone: its ${kitParts.join(", ")}, each shown at the matching Forma step from its own ladder. At the God step every part is at its God build. The vehicle set, focus school, and operator below are the shared set every loadout carries.</p>
      ${renderLoadoutCard(kit, { expanded: true, ctx: null })}
    </section>`
    : "";
  const extrasHtml = extras.length
    ? `<section class="frame-extras"><h3 class="section-title">More in the library for ${escapeHtml(rec.name)}</h3>
       <div class="bgrid">${extras.map((b) => card(b)).join("")}</div></section>`
    : "";
  root.innerHTML = `<p><a class="back" href="#warframes">Back to Warframes</a></p>
    <div class="frame-head">
      <h2>${escapeHtml(rec.name)}</h2>
      ${statusPill({ status: rec.status })}
    </div>
    <p class="lead">Riven-free builds for ${escapeHtml(rec.name)} at every Forma step, from 0 Forma up to the God build. The Budget build anchors the low steps. Open any step in Build Your Own to edit it in the arsenal.</p>
    <section class="frame-tier">
      <h3 class="section-title">Forma ladder</h3>
      <div class="chips ladder-bar" role="group" aria-label="Forma steps for ${escapeHtml(rec.name)}">${chips}</div>
      <h4 class="ladder-step-title">${escapeHtml(stepLabel)}</h4>
      ${selBuild ? card(selBuild) : ""}
    </section>
    ${loadoutHtml}
    ${extrasHtml}`;
}

/* ---------- weapons library ---------- */

/* A weapon record is one weapon's Forma ladder: the quick builds that
   carry a ladder step number, plus any same-family step entries (older
   ladders mark only their 0 Forma step). Single weapon builds that are
   part of a frame loadout are not ladders and stay on their frame pages. */
function weaponRecords() {
  const all = state.data?.quickBuilds || [];
  const fams = new Map();
  for (const b of all) {
    if (b.kind === "warframe" || b.kind === "companion" || b.kind === "companionWeapon" || b.ladder == null) continue;
    const prefix = b.id.replace(/-(forma-\d+|budget|god)$/, "");
    if (!fams.has(prefix)) fams.set(prefix, []);
    fams.get(prefix).push(b);
  }
  const recs = new Map();
  for (const [prefix, steps] of fams) {
    const item = steps[0].item;
    const sibs = all.filter((b) => b.kind !== "warframe" && b.item === item
      && b.id.startsWith(prefix) && !steps.includes(b));
    const ladder = [...steps, ...sibs].sort((a, b) => a.forma.total - b.forma.total);
    if (!recs.has(item)) recs.set(item, { name: item, kind: ladder[0].kind, ladder });
  }
  return [...recs.values()].map((r) => ({
    ...r,
    status: r.ladder.every((b) => b.status === "Team-reviewed") ? "Team-reviewed" : PENDING
  })).sort((a, b) => a.name.localeCompare(b.name));
}

function weaponRecord(slug) {
  return weaponRecords().find((r) => slugify(r.name) === slug) || null;
}

/* Companion records mirror weapon records: one item's Forma ladder,
   grouped from the companion and companionWeapon quick builds. They
   are not weapons and never appear in the weapons library. */
function companionRecords() {
  const all = state.data?.quickBuilds || [];
  const byItem = new Map();
  for (const b of all) {
    if ((b.kind !== "companion" && b.kind !== "companionWeapon") || b.ladder == null) continue;
    if (!byItem.has(b.item)) byItem.set(b.item, []);
    byItem.get(b.item).push(b);
  }
  return [...byItem.entries()].map(([name, steps]) => ({
    name,
    kind: steps[0].kind,
    ladder: steps.sort((a, b) => a.forma.total - b.forma.total)
  }));
}

function companionRecord(slug) {
  return companionRecords().find((r) => slugify(r.name) === slug) || null;
}

/* The shared vehicle builds: one library build per vehicle kind,
   carried by every loadout. */
function vehicleBuild(kind) {
  const all = state.data?.quickBuilds || [];
  return all.find((b) => b.kind === kind) || null;
}

function renderWeapons() {
  const root = $("weapons-root");
  if (!root) return;
  const recs = weaponRecords();
  let lastLetter = "";
  const rows = recs.map((r) => {
    const letter = r.name.charAt(0).toUpperCase();
    const head = letter !== lastLetter ? `<h3 class="frame-letter">${escapeHtml(letter)}</h3>` : "";
    lastLetter = letter;
    const kindLabel = r.kind === "primary" ? "Primary" : r.kind === "secondary" ? "Secondary" : "Melee";
    return `${head}<a class="frame-row" href="#weapon/${slugify(r.name)}">
      <span class="frame-name">${escapeHtml(r.name)}</span>
      <span class="frame-tiers muted">${kindLabel} · God · Budget</span>
      ${statusPill({ status: r.status })}
    </a>`;
  }).join("");
  root.innerHTML = `<p class="lead">Every weapon with a full Forma ladder, A to Z. Open one for its ladder, from 0 Forma up to its God build.</p>
    <div class="frame-list">${rows || noResults("No weapon ladders yet.")}</div>`;
}

/* ---------- one weapon's page ---------- */

function renderWeaponPage() {
  const root = $("weapon-root");
  if (!root) return;
  const rec = weaponRecord(state.weaponSlug);
  if (!rec) {
    root.innerHTML = `<p><a class="back" href="#weapons">Back to Weapons</a></p><p class="error">That weapon was not found.</p>`;
    return;
  }
  if (!window.WFMods || !window.WFMods.buildCard || !(window.WFMods.state && window.WFMods.state.ready)) {
    root.innerHTML = `<p><a class="back" href="#weapons">Back to Weapons</a></p><p class="muted">Loading build data…</p>`;
    return;
  }
  const card = window.WFMods.buildCard;
  const ladder = rec.ladder;
  const topStep = ladder.length - 1;
  let sel = state.weaponStep[slugify(rec.name)];
  if (sel == null || sel > topStep) sel = topStep;
  const selBuild = ladder[sel];
  const isBudget = (b) => /Budget/.test(b.title || "");
  const stepLabel = sel === topStep ? "God build"
    : (isBudget(selBuild) ? `${selBuild.forma.total} Forma · Budget build` : `${selBuild.forma.total} Forma build`);
  const chips = ladder.map((b, k) => {
    const label = k === topStep ? "God" : (isBudget(b) ? `${b.forma.total} · Budget` : String(b.forma.total));
    return `<button type="button" class="chip" data-weapon-step="${k}" aria-pressed="${k === sel ? "true" : "false"}">${label}</button>`;
  }).join("");
  root.innerHTML = `<p><a class="back" href="#weapons">Back to Weapons</a></p>
    <div class="frame-head">
      <h2>${escapeHtml(rec.name)}</h2>
      ${statusPill({ status: rec.status })}
    </div>
    <p class="lead">Riven-free builds for ${escapeHtml(rec.name)} at every Forma step, from 0 Forma up to the God build. The Budget build anchors the low steps. Open any step in Build Your Own to edit it in the arsenal.</p>
    <section class="frame-tier">
      <h3 class="section-title">Forma ladder</h3>
      <div class="chips ladder-bar" role="group" aria-label="Forma steps for ${escapeHtml(rec.name)}">${chips}</div>
      <h4 class="ladder-step-title">${escapeHtml(stepLabel)}</h4>
      ${selBuild ? card(selBuild) : ""}
    </section>`;
}

/* ---------- activities ---------- */


function renderActivities() {
  const detail = $("activity-detail");
  const browse = $("activity-browse");
  const groupsHost = $("activity-groups");
  if (!detail || !browse) return;

  if (state.activityId) {
    const activity = findActivity(state.activityId);
    const found = findBuild(activity, state.subId);
    browse.classList.add("hidden");
    detail.classList.remove("hidden");
    if (!found) {
      detail.innerHTML = `<button class="back" type="button" data-back>Back to activities</button><p class="error">That activity was not found.</p>`;
      return;
    }
    detail.innerHTML = renderDetail(activity, found);
    return;
  }

  browse.classList.remove("hidden");
  detail.classList.add("hidden");
  if (!groupsHost) return;
  const all = state.data.activities || [];
  const groupNames = [...(state.data.groups || [])];
  all.forEach((a) => { if (a.group && !groupNames.includes(a.group)) groupNames.push(a.group); });
  groupsHost.innerHTML = groupNames.map((g) => {
    const items = all.filter((a) => a.group === g);
    if (!items.length) return "";
    return `<h3 class="section-title act-group-title">${escapeHtml(g)}</h3><div class="grid">${items.map(activityCard).join("")}</div>`;
  }).join("");
}

/* ---------- all-round and weekly ---------- */

function renderAllRound() {
  const root = $("all-round-root");
  if (!root) return;
  root.innerHTML = renderBuildCard("Best All-Round", allRoundFound());
}

function renderWeekly() {
  const root = $("weekly-root");
  if (!root) return;
  const weekly = state.data.weekly;
  const cards = (weekly.items || []).map((item) => {
    const act = item.activityId ? findActivity(item.activityId) : null;
    const body = `<span class="group-tag">This week</span><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.detail)}</p>`;
    const kit = renderSuggestedKit(act, item);
    const open = item.activityId
      ? `<p class="kit-actions"><button type="button" class="act" data-open="${escapeHtml(item.activityId)}">Open activity card</button></p>`
      : "";
    return `<article class="week-card" data-week="${escapeHtml(item.title)}">${body}${kit}${open}</article>`;
  }).join("");
  root.innerHTML = `
    <p class="lead">${escapeHtml(weekly.label)}. Resets ${escapeHtml(weekly.resets)}. ${escapeHtml(weekly.note)}</p>
    <div class="week-grid">${cards}</div>`;
}

function renderEvents(opts) {
  if (!window.WFEvents) return;
  window.WFEvents.render(opts, {
    $, UI, state, noResults, statusPill, renderSection, renderSlot, renderLoadoutCard, nextLoadoutId
  });
}

/* ---------- editor ---------- */

function openLoadoutInBuilder(frameId, activityId) {
  const frame = (state.data.quickBuilds || []).find((b) => b.id === frameId);
  if (!frame || !window.WFMods) return;
  const activity = findActivity(activityId) || null;
  let kit = null;
  if (window.WFUI && window.WFUI.assembleLoadout) {
    const ctx = window.WFUI.contextFor(activity, null, null);
    kit = window.WFUI.assembleLoadout(frame, state.data.quickBuilds, ctx);
  }
  if (kit && window.WFMods.loadLoadout) window.WFMods.loadLoadout(kit);
  else if (window.WFMods.loadBuild) window.WFMods.loadBuild(frameId);
  const head = (location.hash || "").replace(/^#/, "").split(/[/?]/)[0];
  if (head !== "editor" && head !== "builder") {
    location.hash = "#editor";
  } else {
    const ed = $("mods-root");
    if (ed) ed.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function openGuideForBuild(id) {
  const b = (state.data.quickBuilds || []).find((x) => x.id === id);
  if (!b) return;
  UI().openModal("app-modal", UI().renderGuideBody(b, b.forma, b.kind), "guide-title");
}

function openGuideForActivity(activityId) {
  if (state.view === "all-round" && !activityId) {
    UI().openModal("app-modal", UI().renderActivityGuide({ name: "Best All-Round", summary: state.data.allRound.summary, flags: [] }, allRoundFound()), "guide-title");
    return;
  }
  const activity = findActivity(activityId || state.activityId);
  const found = findBuild(activity, activityId ? null : state.subId);
  UI().openModal("app-modal", UI().renderActivityGuide(activity, found), "guide-title");
}

/* ---------- render dispatch ---------- */

function render() {
  const issuesBtn = document.querySelector("[data-open-issues]");
  if (issuesBtn) issuesBtn.classList.toggle("hidden", !(window.WFUI && window.WFUI.hasIssues && window.WFUI.hasIssues()));
  if (state.data) {
    $("patch-pill").textContent = "Patch " + (state.data.meta.patch || "");
    $("status-pill").textContent = state.data.meta.status || PENDING;
    $("footer-disclaimer").textContent = state.data.meta.disclaimer;
  }
  document.querySelectorAll(".panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === VIEW_PANEL[state.view]);
  });
  document.querySelectorAll("[data-nav]").forEach((a) => {
    const on = a.dataset.nav === VIEW_NAV[state.view];
    a.classList.toggle("on", on);
    if (on) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  if (!state.data) return;
  if (state.view === "home") renderHomeResults();
  else if (state.view === "warframes") renderWarframes();
  else if (state.view === "frame") renderFramePage();
  else if (state.view === "weapons") renderWeapons();
  else if (state.view === "weapon") renderWeaponPage();
  else if (state.view === "activities") renderActivities();
  else if (state.view === "events") renderEvents();
  else if (state.view === "all-round") renderAllRound();
  else if (state.view === "weekly") renderWeekly();
  else if (state.view === "editor" && window.WFMods) window.WFMods.render();
}

async function init() {
  try {
    if (window.WFUI) await window.WFUI.load();
    const res = await fetch("builds.json", { cache: "no-store" });
    if (!res.ok) throw new Error("Could not load builds.json (" + res.status + ")");
    state.data = await res.json();
  } catch (err) {
    $("boot-error").classList.remove("hidden");
    $("boot-error").textContent = "Could not load builds.json. Serve this folder over http (for example python3 -m http.server) instead of opening the file directly. " + err.message;
    return;
  }
  try {
    const er = await fetch("data/events.json", { cache: "no-store" });
    if (er.ok) {
      state.events = await er.json();
      if (window.WFEvents) window.WFEvents.setData(state.events);
    }
  } catch (err) { state.events = null; }
  UI().bindModals();
  readRoute();
  const evFilters = $("events-filters");
  if (evFilters) {
    UI().bindFilterBar(evFilters, "events", (f, src) => {
      UI().writeHash("events");
      if (state.view === "events") renderEvents({ rebuild: src !== "input" });
    });
  }
  const searchForm = $("home-search-form");
  const searchInput = $("home-search-input");
  if (searchForm && searchInput) {
    searchForm.addEventListener("submit", (event) => {
      event.preventDefault();
      state.homeQ = searchInput.value;
      renderHomeResults();
      const box = $("home-results");
      if (box) box.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    searchInput.addEventListener("input", () => {
      state.homeQ = searchInput.value;
      renderHomeResults();
    });
  }
  document.body.addEventListener("click", (event) => {
    if (event.target.closest("[data-open-help]")) {
      UI().openModal("app-modal", UI().renderHelp(), "help-title");
      return;
    }
    if (event.target.closest("[data-open-issues]")) {
      UI().openModal("app-modal", UI().renderIssues(), "issues-title");
      return;
    }
    const gb = event.target.closest("[data-guide-build]");
    if (gb) { openGuideForBuild(gb.dataset.guideBuild); return; }
    const ga = event.target.closest("[data-guide-activity]");
    if (ga) { openGuideForActivity(ga.dataset.guideActivity); return; }
    const openLoadout = event.target.closest("[data-openloadout]");
    if (openLoadout) {
      openLoadoutInBuilder(openLoadout.dataset.openloadout, openLoadout.dataset.activity);
      return;
    }
    const fs = event.target.closest("[data-frame-status]");
    if (fs) {
      state.frameStatus = fs.dataset.frameStatus || "";
      const next = "#warframes" + (state.frameStatus ? "?status=" + encodeURIComponent(state.frameStatus) : "");
      history.replaceState(null, "", next);
      renderWarframes();
      return;
    }
    const ls = event.target.closest("[data-ladder-step]");
    if (ls && state.frameSlug) {
      state.frameStep[state.frameSlug] = parseInt(ls.dataset.ladderStep, 10) || 0;
      renderFramePage();
      return;
    }
    const ws = event.target.closest("[data-weapon-step]");
    if (ws && state.weaponSlug) {
      state.weaponStep[state.weaponSlug] = parseInt(ws.dataset.weaponStep, 10) || 0;
      renderWeaponPage();
      return;
    }
    const eq = event.target.closest("[data-event-q]");
    if (eq) {
      UI().setFilters("events", { q: eq.dataset.eventQ });
      go("#events");
      return;
    }
    const expandAll = event.target.closest("[data-expand-all]");
    if (expandAll) {
      setLoadoutsExpanded(expandAll.closest(".suggested-kit, .loadout-root"), true);
      return;
    }
    const collapseAll = event.target.closest("[data-collapse-all]");
    if (collapseAll) {
      setLoadoutsExpanded(collapseAll.closest(".suggested-kit, .loadout-root"), false);
      return;
    }
    const toggle = event.target.closest("[data-loadout-toggle], [data-section-toggle]");
    if (toggle) {
      toggleExpanded(toggle);
      return;
    }
    const back = event.target.closest("[data-back]");
    if (back) {
      if (state.subId) go("#activities/" + state.activityId);
      else go("#activities");
      return;
    }
    const open = event.target.closest("[data-open]");
    if (open) {
      go("#activities/" + open.dataset.open + (open.dataset.sub ? "/" + open.dataset.sub : ""));
      return;
    }
  });
  document.body.addEventListener("keydown", (event) => {
    const btn = event.target.closest("[data-loadout-toggle], [data-section-toggle], .loadout-all");
    if (!btn) return;
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const root = btn.closest(".suggested-kit, .loadout-root") || document;
    const list = [...root.querySelectorAll("[data-loadout-toggle], [data-section-toggle], .loadout-all")];
    const index = list.indexOf(btn);
    if (index < 0) return;
    event.preventDefault();
    if (event.key === "Home") list[0].focus();
    else if (event.key === "End") list[list.length - 1].focus();
    else if (event.key === "ArrowDown") list[Math.min(list.length - 1, index + 1)].focus();
    else list[Math.max(0, index - 1)].focus();
  });
  window.addEventListener("hashchange", () => {
    readRoute();
    render();
    $("main").focus({ preventScroll: true });
    window.scrollTo(0, 0);
  });
  render();
  if (window.WFMods) {
    Promise.resolve(window.WFMods.init(state.data)).then(() => render());
  }
}

init();
