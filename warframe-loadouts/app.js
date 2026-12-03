/* Warframe Loadouts v2. Builds come from builds.json, mod data from data/game.json. */

const PENDING = "Not yet team-reviewed";
const TAB_IDS = ["activities", "quick-builds", "all-round", "builder", "weekly", "events"];

const state = {
  data: null,
  tab: "activities",
  activityId: null,
  subId: null
};

const $ = (id) => document.getElementById(id);
const UI = () => window.WFUI;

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

function setHash() {
  UI().writeHash(state.tab, state.activityId, state.subId);
}

function readHash() {
  const h = UI().parseHash();
  state.tab = TAB_IDS.includes(h.tab) ? h.tab : "activities";
  state.activityId = h.activityId;
  state.subId = h.subId;
}

function showTab(tab, activityId, subId) {
  state.tab = tab;
  if (tab !== "activities") {
    state.activityId = null;
    state.subId = null;
  } else {
    if (activityId !== undefined) state.activityId = activityId;
    if (subId !== undefined) state.subId = subId;
  }
  setHash();
  render();
  $("main").focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function renderTabs() {
  document.querySelectorAll("[data-tab]").forEach((button) => {
    const selected = button.dataset.tab === state.tab;
    button.setAttribute("aria-selected", selected ? "true" : "false");
    button.tabIndex = selected ? 0 : -1;
  });
  document.querySelectorAll(".panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === "panel-" + state.tab);
  });
}

function activityModes() {
  const names = ["Steel Path", "Circuit", "Archon Hunt", "Netracells", "Disruption", "Survival", "Defense"];
  (state.data.activities || []).forEach((a) => { if (a.name && !names.includes(a.name)) names.push(a.name); });
  return names;
}

function renderActivityFilters(rebuild) {
  const wrap = $("activity-filters");
  if (!wrap) return;
  const f = UI().getFilters("activities");
  const all = state.data.activities || [];
  const items = all.filter((item) => UI().matchActivity(item, f));
  if (rebuild || !wrap.dataset.ready) {
    const groups = ["All", ...(state.data.groups || [])];
    const chips = `<div class="chips" id="group-chips" aria-label="Filter by group">${groups.map((g) => UI().chip("group", g === "All" ? "" : g, f.group || "", g)).join("")}</div>`;
    const mode = UI().select("mode", f.mode || "", activityModes(), "Any mode", "Game mode");
    wrap.innerHTML = UI().filterBar({
      label: "Search activities",
      searchId: "activity-search",
      placeholder: "Search activities",
      filters: f,
      shown: items.length,
      total: all.length,
      controls: chips + mode
    });
    wrap.dataset.ready = "1";
  } else {
    UI().syncFilterMeta(wrap, items.length, all.length, f);
  }
  return items;
}

function renderActivities(opts) {
  const list = $("activity-grid");
  const detail = $("activity-detail");
  const browse = $("activity-browse");
  if (!list) return;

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
  const items = renderActivityFilters(opts && opts.rebuild);
  list.innerHTML = items.length
    ? items.map(activityCard).join("")
    : `<p class="muted" data-no-results>No activities match that filter. Try Clear filters, or search a different name or group.</p>`;
}

function activityCard(item) {
  const flags = (item.flags || []).map((flag) => `<span class="flag">${escapeHtml(flag)}</span>`).join("");
  const count = item.subActivities ? `<span class="muted">${item.subActivities.length} sub-cards</span>` : "";
  const pill = isFilledLoadout(item.build) ? statusPill(item.build) : "";
  return `<button class="card" type="button" data-open="${item.id}">
    <span class="group-tag">${escapeHtml(item.group)}</span>
    <h3>${escapeHtml(item.name)}</h3>
    <p>${escapeHtml(item.summary || "")}</p>
    ${pill}
    ${count}
    <div class="flags">${flags}</div>
  </button>`;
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
  const top = build.top ? `<li>Aura / stance: ${escapeHtml(build.top)}</li>` : "";
  const exilus = build.exilus ? `<li>Exilus: ${escapeHtml(build.exilus)}</li>` : "";
  const helm = build.helminth ? `<li>Helminth: ${escapeHtml(build.helminth)}</li>` : "";
  const list = mods.length
    ? `<ul class="modlist">${top}${exilus}${helm}${mods.map((m, i) => `<li>${i + 1}. ${escapeHtml(m)}</li>`).join("")}</ul>`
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
  const weapons = renderSlot("Primary", kit.primarySlot || { build: kit.primary }, "primary")
    + renderSlot("Secondary", kit.secondarySlot || { build: kit.secondary }, "secondary")
    + renderSlot("Melee", kit.meleeSlot || { build: kit.melee }, "melee");
  const companions = renderSlot("Companion", kit.companionSlot || { build: null }, "companion")
    + renderSlot("Companion weapon", kit.companionWeaponSlot || { build: null }, "companion-weapon");
  const vehicles = (kit.vehicleSlots || []).map((v) => renderSlot(v.name, v, v.name)).join("");
  const vehicleSection = vehicles
    ? renderSection("Vehicles", `<div class="kit-grid">${vehicles}</div>`, { expanded: open, key: "vehicles" })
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
    </div>
  </article>`;
}

function renderSuggestedKit(activity, weeklyItem, opts) {
  opts = opts || {};
  const builds = state.data.quickBuilds || [];
  let list = builds;
  if (opts.frameName) {
    const q = opts.frameName.toLowerCase().trim();
    const frameHits = builds.filter((b) => b.kind === "warframe" && b.item.toLowerCase().includes(q));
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

function renderAllRound(opts) {
  const root = $("all-round-root");
  const wrap = $("all-round-filters");
  const found = allRoundFound();
  const f = UI().getFilters("all-round");
  const hay = [found.title, found.summary, found.build?.role, found.build?.warframe?.name, "Steel Path"].join(" ");
  const qOk = !f.q || hay.toLowerCase().includes(f.q.toLowerCase());
  const frameOk = !f.frame || hay.toLowerCase().includes(f.frame.toLowerCase());
  const modeOk = !f.mode || hay.toLowerCase().includes(f.mode.toLowerCase()) || f.mode === "Steel Path";
  const shown = (qOk && frameOk && modeOk) ? 1 : 0;
  if (wrap && (opts && opts.rebuild || !wrap.dataset.ready)) {
    wrap.innerHTML = UI().filterBar({
      label: "Search Best All-Round",
      searchId: "all-round-search",
      placeholder: "Search this card",
      filters: f,
      shown,
      total: 1,
      controls: UI().select("frame", f.frame || "", (state.data.quickBuilds || []).filter((b) => b.kind === "warframe").map((b) => b.item).filter((v, i, a) => a.indexOf(v) === i).sort(), "Any Warframe", "Warframe") +
        UI().select("mode", f.mode || "", activityModes(), "Any mode", "Game mode")
    });
    wrap.dataset.ready = "1";
  } else if (wrap) {
    UI().syncFilterMeta(wrap, shown, 1, f);
  }
  if (!shown) {
    root.innerHTML = noResults("No Best All-Round card matches that filter. Try Clear filters, or pick a different Warframe or mode.");
    return;
  }
  root.innerHTML = renderBuildCard("Best All-Round", found);
}

function renderWeekly(opts) {
  const root = $("weekly-root");
  const wrap = $("weekly-filters");
  const weekly = state.data.weekly;
  const f = UI().getFilters("weekly");
  const all = weekly.items || [];
  const items = all.filter((item) => {
    if (f.q) {
      const hay = [item.title, item.detail].join(" ").toLowerCase();
      if (!hay.includes(f.q.toLowerCase())) return false;
    }
    if (f.mode && !(item.title || "").toLowerCase().includes(f.mode.toLowerCase()) && !(item.detail || "").toLowerCase().includes(f.mode.toLowerCase())) return false;
    return true;
  });
  if (wrap && (opts && opts.rebuild || !wrap.dataset.ready)) {
    wrap.innerHTML = UI().filterBar({
      label: "Search this week",
      searchId: "weekly-search",
      placeholder: "Search this week",
      filters: f,
      shown: items.length,
      total: all.length,
      controls: UI().select("mode", f.mode || "", activityModes(), "Any mode", "Game mode")
    });
    wrap.dataset.ready = "1";
  } else if (wrap) {
    UI().syncFilterMeta(wrap, items.length, all.length, f);
  }
  const cards = items.map((item) => {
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
    <div class="week-grid">${cards || noResults("No weekly items match that filter. Try Clear filters, or search a different name.")}</div>`;
}

function renderEvents(opts) {
  if (!window.WFEvents) return;
  window.WFEvents.render(opts, {
    $, UI, state, noResults, statusPill, renderSection, renderSlot, renderLoadoutCard, nextLoadoutId
  });
}

function renderBuilder(opts) {
  const mission = $("builder-mission");
  const frame = $("builder-frame");
  if (mission && !mission.options.length) {
    mission.innerHTML = `<option value="">Select a mission type</option>` +
      state.data.activities.map((item) => `<option value="${item.id}">${escapeHtml(item.name)}</option>`).join("");
  }
  if (frame) {
    const placeholder = state.data.builder?.framePlaceholder || "Type any Warframe name";
    if (!frame.getAttribute("placeholder")) frame.setAttribute("placeholder", placeholder);
  }
  const wrap = $("builder-filters");
  const f = UI().getFilters("builder");
  const list = state.data.quickBuilds || [];
  const itemsByKey = window.WFMods && window.WFMods.state && window.WFMods.state.items || {};
  const matched = list.filter((b) => UI().matchBuild(b, f, itemsByKey));
  if (wrap && (opts && opts.rebuild || !wrap.dataset.ready)) {
    const frames = list.filter((b) => b.kind === "warframe").map((b) => b.item).filter((v, i, a) => a.indexOf(v) === i).sort();
    wrap.innerHTML = UI().filterBar({
      label: "Search recommendations",
      searchId: "builder-search",
      placeholder: "Search Quick Builds and recommendations",
      filters: f,
      shown: matched.length,
      total: list.length,
      controls: UI().select("frame", f.frame || "", frames, "Any Warframe", "Warframe") +
        UI().select("mode", f.mode || "", activityModes(), "Any mode", "Game mode") +
        UI().select("forma", UI().formaValue(f), [{ value: "le2", label: "2 or fewer" }, { value: "3-4", label: "3 to 4" }, { value: "ge5", label: "5 or more" }], "Any Forma count", "Forma")
    });
    wrap.dataset.ready = "1";
  } else if (wrap) {
    UI().syncFilterMeta(wrap, matched.length, list.length, f);
  }
  const box = $("builder-matches");
  if (box) {
    box.innerHTML = matched.length
      ? `<h2 class="section-title">Matching Quick Builds</h2>
         <ul class="reco-list">${matched.map((b) => `<li><button type="button" class="act" data-openbuild="${escapeHtml(b.id)}">${escapeHtml(b.title)}</button> <span class="muted">${escapeHtml(b.activity)} · ${b.forma.total} Forma</span> <button type="button" class="act" data-guide-build="${escapeHtml(b.id)}">How to use this build</button></li>`).join("")}</ul>`
      : (UI().hasAny(f) ? noResults("No Quick Builds match that filter. Try Clear filters, or pick a different Warframe, mode, or Forma count. The app only lists riven-free Quick Builds already in the library.") : "");
  }
  updateRecommendations();
}

function updateRecommendations() {
  const activity = findActivity($("builder-mission").value);
  const frame = ($("builder-frame").value || "").trim();
  const box = $("builder-reco");
  if (!box) return;
  const warnings = state.data.builder?.warnings || [];
  const warn = `<p class="muted" style="margin:16px 0 8px">Warning checks</p>
    <ul class="warn-list">${warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join("")}</ul>`;
  if (!activity && !frame) {
    box.innerHTML = `<p class="muted">Pick a mission type and a Warframe to see the best riven-free Quick Build the app has for that choice.</p>${warn}`;
    return;
  }
  const lines = [];
  if (activity) {
    lines.push(`Mission: ${activity.name}. ${(activity.flags || []).join(", ") || "No special flags listed."}`);
    if (activity.summary) lines.push(activity.summary);
  }
  if (frame) lines.push(`Frame pick: ${frame}.`);
  const kitOpts = frame ? { frameName: frame } : {};
  const kit = renderSuggestedKit(activity, null, kitOpts);
  box.innerHTML = `<ul class="reco-list">${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>
    ${kit}
    ${warn}`;
  maybeLoadSuggestedLoadout(activity, frame);
}

let lastSuggestedKey = "";
function suggestedListFor(activity, frameName) {
  const builds = state.data.quickBuilds || [];
  let list = builds;
  if (frameName) {
    const q = frameName.toLowerCase().trim();
    const frameHits = builds.filter((b) => b.kind === "warframe" && b.item.toLowerCase().includes(q));
    if (frameHits.length) {
      list = builds.filter((b) => frameHits.some((f) => f === b || UI().shareWriteup(b, f)));
      if (!list.length) list = frameHits;
    }
  }
  return UI().listFittingKits(list, activity, null, null);
}

function maybeLoadSuggestedLoadout(activity, frameName) {
  if (!window.WFMods || !window.WFMods.loadLoadout) return;
  if (!activity && !frameName) return;
  const listed = suggestedListFor(activity, frameName);
  const kit = listed.kits && listed.kits[0];
  if (!kit || !kit.frame) return;
  const key = [activity && activity.id, frameName || "", kit.frame.id, kit.primary && kit.primary.id, kit.secondary && kit.secondary.id, kit.melee && kit.melee.id].join("|");
  if (key === lastSuggestedKey) return;
  lastSuggestedKey = key;
  window.WFMods.loadLoadout(kit);
}

function render(opts) {
  const issuesBtn = document.querySelector("[data-open-issues]");
  if (issuesBtn) issuesBtn.classList.toggle("hidden", !(window.WFUI && window.WFUI.hasIssues && window.WFUI.hasIssues()));
  $("patch-pill").textContent = "Patch " + (state.data.meta.patch || "");
  $("status-pill").textContent = state.data.meta.status || PENDING;
  $("footer-disclaimer").textContent = state.data.meta.disclaimer;
  renderTabs();
  renderActivities(opts);
  renderAllRound(opts);
  renderWeekly(opts);
  renderEvents(opts);
  renderBuilder(opts);
  if (window.WFMods) window.WFMods.render(opts);
}

function onTabKey(event) {
  const tabs = [...document.querySelectorAll(".tab")];
  const index = tabs.indexOf(event.target);
  if (index < 0) return;
  let next = index;
  if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
  else if (event.key === "ArrowLeft") next = (index + 1 + tabs.length - 2) % tabs.length;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = tabs.length - 1;
  else return;
  event.preventDefault();
  tabs[next].focus();
  showTab(tabs[next].dataset.tab);
}


function openLoadoutInBuilder(frameId, activityId) {
  const frame = (state.data.quickBuilds || []).find((b) => b.id === frameId);
  if (!frame || !window.WFMods) return;
  const activity = findActivity(activityId) || findActivity(($("builder-mission") || {}).value) || null;
  let kit = null;
  if (window.WFUI && window.WFUI.assembleLoadout) {
    const ctx = window.WFUI.contextFor(activity, null, null);
    kit = window.WFUI.assembleLoadout(frame, state.data.quickBuilds, ctx);
  }
  if (kit && window.WFMods.loadLoadout) window.WFMods.loadLoadout(kit);
  else if (window.WFMods.loadBuild) window.WFMods.loadBuild(frameId);
  lastSuggestedKey = "";
  if ((location.hash || "").replace(/^#/, "").split(/[/?]/)[0] !== "builder") {
    showTab("builder");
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
  if (state.tab === "all-round" && !activityId) {
    UI().openModal("app-modal", UI().renderActivityGuide({ name: "Best All-Round", summary: state.data.allRound.summary, flags: [] }, allRoundFound()), "guide-title");
    return;
  }
  const activity = findActivity(activityId || state.activityId);
  const found = findBuild(activity, activityId ? null : state.subId);
  UI().openModal("app-modal", UI().renderActivityGuide(activity, found), "guide-title");
}

function bindFilter(id, tab, draw) {
  const el = $(id);
  if (!el) return;
  UI().bindFilterBar(el, tab, (f, src) => {
    UI().writeHash(tab, tab === "activities" ? state.activityId : null, tab === "activities" ? state.subId : null);
    const rebuild = src !== "input";
    if (tab === "activities") { state.tab = "activities"; draw({ rebuild }); }
    else draw({ rebuild });
  });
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
  readHash();
  bindFilter("activity-filters", "activities", renderActivities);
  bindFilter("all-round-filters", "all-round", renderAllRound);
  bindFilter("weekly-filters", "weekly", renderWeekly);
  bindFilter("events-filters", "events", renderEvents);
  bindFilter("builder-filters", "builder", renderBuilder);
  document.querySelector(".tabs").addEventListener("click", (event) => {
    const tab = event.target.closest("[data-tab]");
    if (tab) showTab(tab.dataset.tab);
  });
  document.querySelector(".tabs").addEventListener("keydown", onTabKey);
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
      if (state.subId) showTab("activities", state.activityId, null);
      else showTab("activities", null, null);
      return;
    }
    const open = event.target.closest("[data-open]");
    if (open) showTab("activities", open.dataset.open, open.dataset.sub || null);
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
  $("builder-mission").addEventListener("change", updateRecommendations);
  $("builder-frame").addEventListener("change", updateRecommendations);
  $("builder-frame").addEventListener("input", updateRecommendations);
  window.addEventListener("hashchange", () => {
    readHash();
    ["activity-filters", "all-round-filters", "weekly-filters", "events-filters", "builder-filters", "quick-builds-root"].forEach((id) => {
      const el = $(id); if (el) delete el.dataset.ready;
    });
    render({ rebuild: true });
  });
  render({ rebuild: true });
  if (window.WFMods) window.WFMods.init(state.data);
}

init();
