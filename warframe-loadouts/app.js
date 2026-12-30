/* Warframe Loadouts v2. Builds come from builds.json, mod data from data/game.json.
   Calm front door: home search + Warframes / Activities / Events categories.
   Frame pages carry each frame's Forma ladder, from 0 Forma up to its God
   build, with the Budget build anchoring the low steps. The arsenal editor
   opens from a build, preloaded with it. */

const PENDING = "Not yet team-reviewed";

const state = {
  data: null,
  playguides: null,
  events: null,
  view: "home",
  activityId: null,
  eventId: null,
  subId: null,
  frameSlug: null,
  frameStatus: "",
  frameStep: {},
  frameStepSlug: null,
  loadoutSlug: null,
  loadoutStepSlug: null,
  weaponSlug: null,
  artifactSlug: null,
  weaponStep: {},
  weaponStepSlug: null,
  companionSlug: null,
  companionStep: {},
  companionStepSlug: null,
  homeQ: "",
  searchExpanded: {},
  learnSlug: null,
  listQ: { warframes: "", weapons: "", companions: "", activities: "", loadouts: "", hubloadouts: "" },
  wpClass: "",
  wpHasBuilds: false,
  buildStatus: "",
  issueFilters: { q: "", type: "", status: "" },
  searchIndex: null,
  farmingSlug: null,
  mechanicsSlug: null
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

/* A loadout's badge is the review state of the whole kit, not of the
   frame build alone: "Team-reviewed" only when every part shown at
   this step is Team-reviewed, "Partly reviewed" when some parts are
   and some are not, and the head build's own pill when none are. */
function loadoutStatusPill(kit, head) {
  if (!kit || !head) return head ? statusPill(head) : `<span class="pill pending">Not yet team-reviewed</span>`;
  const label = UI().statusLabel ? UI().statusLabel : null;
  if (!label) return statusPill(head);
  const parts = [kit.frame, kit.primary, kit.secondary, kit.melee, kit.exalted, kit.exalted2, kit.companion, kit.companionWeapon, kit.companion2, kit.companionWeapon2]
    .concat((kit.vehicleSlots || []).map((v) => v && v.build));
  const seen = parts.filter(Boolean);
  if (!seen.length) return statusPill(head);
  /* A loadout is reviewed as one kit, and its review state is the
     head build's state — the same state the frame page prints for
     this build. The old count re-derived the state from the shared
     library builds the kit happens to display; those ladders sit in
     a separate review queue, so every reviewed loadout read
     "1 of N" no matter what its own state was. Count the loadout's
     own unit: when the head build is reviewed, every part shown
     stands reviewed with it; when it is not, the parts count on
     their own stamps, so a kit carrying an independently reviewed
     part still reads Partly. */
  const headReviewed = label(head) === "Team-reviewed";
  const reviewed = seen.filter((p) => headReviewed || label(p) === "Team-reviewed").length;
  if (reviewed === seen.length) return statusPill(head);
  if (reviewed > 0) return `<span class="pill pending">Partly reviewed · ${reviewed} of ${seen.length} parts</span>`;
  return statusPill(head);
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

/* Collapsed loadout cards keep their body HTML in this registry
   instead of the DOM: a page of collapsed cards used to carry every
   kit grid, mod list and slot of every card as hidden elements. The
   body is built once, as a string, and only enters the DOM the first
   time the card is opened. Cleared on every route change. */
const deferredBodies = new Map();

function hydrateDeferred(body) {
  if (!body || !body.hasAttribute("data-deferred-body")) return;
  body.innerHTML = deferredBodies.get(body.id) || "";
  body.removeAttribute("data-deferred-body");
  if (window.WFImages) window.WFImages.bind(body);
  if (window.WFWave2) {
    if (window.WFWave2.enhanceBuildDom) window.WFWave2.enhanceBuildDom(body);
    if (window.WFWave2.linkifyNames) window.WFWave2.linkifyNames(body);
  }
}

function setExpanded(btn, open) {
  if (!btn) return;
  btn.setAttribute("aria-expanded", open ? "true" : "false");
  const id = btn.getAttribute("aria-controls");
  const body = id ? document.getElementById(id) : null;
  if (body) {
    if (open) { hydrateDeferred(body); body.removeAttribute("hidden"); }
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
  /* Loadout toggles first: opening one hydrates its deferred body,
     which can bring section toggles into the DOM that the second
     pass then sets as well. */
  root.querySelectorAll("[data-loadout-toggle]").forEach((btn) => setExpanded(btn, open));
  root.querySelectorAll("[data-section-toggle]").forEach((btn) => setExpanded(btn, open));
}

function nextLoadoutId(prefix) {
  state._loadoutSeq = (state._loadoutSeq || 0) + 1;
  return prefix + "-" + state._loadoutSeq;
}

/* A build is its frame's God step when the frame record's ladder
   ends at it (the same top step the frame page labels God). */
function isGodBuild(build) {
  if (!build || (build.kind !== "warframe" && build.kind !== "frame")) return false;
  return (state.data?.frames || []).some((f) => f && (f.god === build.id || ((f.ladder || []).length && f.ladder[f.ladder.length - 1] === build.id)));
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
  const shardObjs = (build.shards || []).filter((s) => s && typeof s === "object" && s.color && s.bonus);
  const shards = shardObjs.length
    ? `<p class="kit-shards">Shards: ${escapeHtml((UI().shardSetLines ? UI().shardSetLines(shardObjs).map((l) => l.text) : shardObjs.map((s) => UI().formatShard(s))).filter(Boolean).join("; "))}</p>`
    : (build.kind === "warframe" || build.kind === "frame"
      ? (isGodBuild(build) ? `<p class="muted">Shards: Archon Shards not set yet</p>` : `<p class="muted">Shards: not specified</p>`)
      : "");
  /* Extra candidate C83 (owner-approved): the same one-line
     "Why these shards" the build cards print, here on the loadout
     surfaces too — what the set adds up to, from the shard totals,
     with the longer read behind the learn more link. */
  const shardTotals = shardObjs.length && UI().shardTotals ? UI().shardTotals(shardObjs) : [];
  const shardWhy = shardTotals.length
    ? `<p class="muted small shard-why">Why these shards: together they add ${shardTotals.map((t) => escapeHtml(t.text)).join("; ")}. <a href="#learn/deep">Learn more</a></p>`
    : "";
  const forma = build.forma && build.forma.total != null ? `${build.forma.total} Forma` : "Forma not listed";
  const source = UI().formatSource ? UI().formatSource(build.source) : "";
  return `<p class="muted">${escapeHtml(build.title)} · ${escapeHtml(forma)}${build.activity ? " · " + escapeHtml(build.activity) : ""}</p>
    ${source ? `<p class="muted small">Source: ${escapeHtml(source)}</p>` : ""}
    <p class="muted" style="margin-top:8px">Mods</p>${list}
    ${arc}${shards}${shardWhy}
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
  if (kit.companion2) summaryParts.push("Companion: " + kit.companion2.item);
  if (kit.companionWeapon2) summaryParts.push("Companion weapon: " + kit.companionWeapon2.item);
  const weapons = renderSlot("Primary", kit.primarySlot || { build: kit.primary }, "primary")
    + renderSlot("Secondary", kit.secondarySlot || { build: kit.secondary }, "secondary")
    + renderSlot("Melee", kit.meleeSlot || { build: kit.melee }, "melee")
    + (kit.exaltedSlot ? renderSlot("Exalted", kit.exaltedSlot, "exalted") : "")
    + (kit.exalted2Slot ? renderSlot("Exalted", kit.exalted2Slot, "exalted") : "");
  const companions = renderSlot("Companion", kit.companionSlot || { build: null }, "companion")
    + renderSlot("Companion weapon", kit.companionWeaponSlot || { build: null }, "companion-weapon")
    + (kit.companion2Slot ? renderSlot("Companion", kit.companion2Slot, "companion")
      + renderSlot("Companion weapon", kit.companionWeapon2Slot || { build: null }, "companion-weapon") : "");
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
      ${head ? loadoutStatusPill(kit, head) : `<span class="pill pending">Not yet team-reviewed</span>`}
      ${head ? `<button type="button" class="act" data-openloadout="${escapeHtml(head.id)}" data-activity="${escapeHtml((ctx && (ctx.id || ctx.activityId)) || (state.activityId || "") )}">Open in Build Your Own</button>` : ""}
    </div>
    ${summaryParts.length ? `<p class="muted loadout-summary">${escapeHtml(summaryParts.join(" · "))}</p>` : ""}
    ${loadoutBodyHtml(bodyId, open, kit, weapons, companions, vehicleSection, focusSection, operatorSection)}
  </article>`;
}

/* The card body: rendered inline when the card starts open; when it
   starts collapsed, the same HTML waits in deferredBodies and the
   body div stays empty until the first open (see hydrateDeferred). */
function loadoutBodyHtml(bodyId, open, kit, weapons, companions, vehicleSection, focusSection, operatorSection) {
  const inner = `
      ${renderSection("Warframe", renderSlot("Warframe", { build: kit.frame, origin: "writeup" }, "warframe"), { expanded: true, key: "warframe" })}
      ${renderSection("Weapons", `<div class="kit-grid">${weapons}</div>`, { expanded: true, key: "weapons" })}
      ${renderSection("Companion", `<div class="kit-grid">${companions}</div>`, { expanded: true, key: "companion" })}
      ${vehicleSection}
      ${focusSection}
      ${operatorSection}
    `;
  if (open) return `<div id="${bodyId}" class="loadout-body">${inner}</div>`;
  deferredBodies.set(bodyId, inner);
  return `<div id="${bodyId}" class="loadout-body" data-deferred-body hidden></div>`;
}

function renderSuggestedKit(activity, weeklyItem, opts) {
  opts = opts || {};
  const kitLimit = opts.limit == null ? 0 : opts.limit;
  const kitKey = opts.kitKey || "";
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
  const collapsed = !!opts.collapsed;
  const addGroup = (title, kits) => {
    if (!kits.length) return;
    cards.push(`<h4 class="kit-group-title">${escapeHtml(title)}</h4>`);
    kits.forEach((kit) => {
      cards.push(renderLoadoutCard(kit, { expanded: collapsed ? false : index === 0, ctx }));
      index += 1;
    });
  };
  const take = (arr, n) => (n > 0 ? arr.slice(0, n) : arr);
  let remain = kitLimit;
  const exactShown = kitLimit ? take(groups.exact, remain) : groups.exact;
  remain = kitLimit ? Math.max(0, remain - exactShown.length) : 0;
  const alsoShown = kitLimit ? take(groups.also, remain) : groups.also;
  remain = kitLimit ? Math.max(0, remain - alsoShown.length) : 0;
  const relatedShown = kitLimit ? take(groups.related, remain) : groups.related;
  addGroup("Tagged for this mode", exactShown);
  addGroup("Also fits", alsoShown);
  addGroup("Related mode", relatedShown);
  const hidden = kitLimit ? Math.max(0, listed.kits.length - kitLimit) : 0;
  const more = hidden
    ? `<p class="kit-actions"><button type="button" class="act" data-see-all-kits="${escapeHtml(kitKey)}">See all (${listed.kits.length})</button></p>`
    : "";
  return `${alsoReviewed}<section class="suggested-kit" data-kit="${escapeHtml(listed.reason)}" data-count="${listed.kits.length}" data-kit-key="${escapeHtml(kitKey)}">
    <div class="kit-head"><h3>Best builds the app has</h3></div>
    ${allControls}
    <p class="kit-intro">${escapeHtml(kitGroupIntro(ctx, groups))}</p>
    ${renderModeNote(note)}
    ${cards.join("")}
    ${more}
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

/* Extra candidate G77 (owner-approved): a ladder step that spends an
   Umbral Forma carries a small Umbral badge on its step chip, and the
   open step says in plain words why the Umbral Forma is spent — one
   short line by default, the fuller reason behind Learn more. */
function umbraCount(build) {
  return build && build.forma && build.forma.umbra ? build.forma.umbra : 0;
}

function umbraBadge(build) {
  const n = umbraCount(build);
  return n ? ` <span class="umbra-badge">${n > 1 ? n + " " : ""}Umbral</span>` : "";
}

function umbraNote(build) {
  const n = umbraCount(build);
  if (!n) return "";
  const mods = [...new Set(((build.forma && build.forma.steps) || []).filter((s) => s && s.pol === "U" && s.mod).map((s) => s.mod))];
  const list = mods.length > 1 ? mods.slice(0, -1).join(", ") + " and " + mods[mods.length - 1] : (mods[0] || "");
  const where = list ? ` Here it goes on the ${mods.length > 1 ? "slots" : "slot"} holding ${escapeHtml(list)}.` : "";
  return `<div class="umbra-note"><p class="muted small">This step spends ${n === 1 ? "an Umbral Forma" : n + " Umbral Forma"}.</p><details class="learn-more"><summary>Learn more</summary><p>Umbral Forma gives a slot the Umbral polarity, the one Umbral mods match. A mod in a matching slot costs half, so this is how the build fits its Umbral mods at full rank. A normal Forma cannot make an Umbral slot.${where} Umbral Forma is hard to get, so a step spends one only when the same mods at the same ranks cannot fit any other way.</p></details></div>`;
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
  const objs = list.filter((s) => typeof s === "object" && s.bonus);
  const strs = list.filter((s) => typeof s === "string");
  /* Object shards go through the resolver as one combined line per
     shard type (UI.shardSetLines), the same lines the build cards
     print, instead of one raw entry per shard. */
  const lines = [
    ...(UI().shardSetLines && objs.length ? UI().shardSetLines(objs).map((l) => escapeHtml(l.text)) : objs.map((s) => escapeHtml(UI().formatShard ? UI().formatShard(s) : [s.tau ? "Tauforged" : "", s.color, s.bonus].filter(Boolean).join(" ")))),
    ...strs.map((s) => escapeHtml(s))
  ].filter(Boolean);
  if (!lines.length) return "";
  /* Extra candidate C83 (owner-approved): the build cards' one-line
     "Why these shards" belongs on the activity and event loadout
     pieces too — the same totals line, from the object shards here. */
  const totalsObjs = objs.filter((s) => s && s.color && s.bonus);
  const totals = totalsObjs.length && UI().shardTotals ? UI().shardTotals(totalsObjs) : [];
  const why = totals.length
    ? `<p class="muted small shard-why">Why these shards: together they add ${totals.map((t) => escapeHtml(t.text)).join("; ")}. <a href="#learn/deep">Learn more</a></p>`
    : "";
  return `<p class="muted" style="margin-top:10px">Archon Shards</p><ul class="modlist">${lines.map((l) => `<li>${l}</li>`).join("")}</ul>${why}`;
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
  if (tek.artifact) {
    const art = artifactRecordByName(tek.artifact);
    if (art) kv.push(`<dt>Tektolyst artifact</dt><dd><a href="#artifact/${escapeHtml(art.slug)}">${escapeHtml(art.name)}</a></dd>`);
    else add("Tektolyst artifact", tek.artifact);
  }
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
           ${isFilledLoadout(sub.build) && (UI().statusLabel ? UI().statusLabel(sub.build) : sub.build?.status) === "Team-reviewed"
             ? `<div>${statusPill(sub.build)}</div>`
             : `<div class="pending-banner">${escapeHtml(isFilledLoadout(sub.build) ? (sub.build?.pendingMessage || PENDING) : "No team-reviewed loadout on this sub-card yet.")}</div>`}
         </button>`).join("")}</div>`
    : "";

  return `<button class="back" type="button" data-back>${state.subId ? "Back to " + escapeHtml(activity.name) : "Back to activities"}</button>
    ${renderBuildCard(found.title, found)}
    ${subs}`;
}

function allRoundFound() {
  const all = state.data.allRound;
  return { title: "Best All-Round", flags: [], summary: all.summary, build: all.build, activity: { group: "Best All-Round", name: "Best All-Round", id: "all-round" } };
}

function activityCard(item) {
  const flags = (item.flags || []).map((flag) => `<span class="flag">${escapeHtml(flag)}</span>`).join("");
  const count = item.subActivities ? `<span class="muted">${item.subActivities.length} sub-cards</span>` : "";
  const pill = isFilledLoadout(item.build) ? statusPill(item.build) : "";
  /* Candidate #37 (owner-approved): every activity record carries
     its enemy level and faction, but the card never printed them.
     The group tag above already names the mission type. Enemy
     health and armor are not printed: no record carries them per
     activity — they scale with the exact node and level — so no
     number is guessed. */
  const meta = (item.level || item.faction)
    ? `<p class="card-meta">${item.level ? `Enemy level ${escapeHtml(item.level)}` : ""}${item.level && item.faction ? " · " : ""}${item.faction ? escapeHtml(item.faction) : ""}</p>`
    : "";
  /* Candidate #38 (owner-approved): one "best use" line per card,
     taken from the loadout's own role line on the record — one
     line only, nothing added around it. */
  const bestUse = (isFilledLoadout(item.build) && item.build && item.build.role)
    ? `<p class="card-meta card-best">Best use: ${escapeHtml(item.build.role)}</p>`
    : "";
  return `<article class="card">
    <a class="card-link" href="#activities/${item.id}">
      <span class="group-tag">${escapeHtml(item.group)}</span>
      <h3>${escapeHtml(item.name)}</h3>
      <p>${escapeHtml(item.summary || "")}</p>
      ${meta}
      ${bestUse}
      ${count}
      <div class="flags">${flags}</div>
    </a>
    ${pinButton({ id: "activity:" + item.id, title: item.name, href: "#activities/" + item.id, kind: "activity" })}
    <div class="rec-row">
      <a class="act rec-loadout" href="#activities/${item.id}">Recommended loadout</a>
      ${pill}
    </div>
  </article>`;
}


/* ---------- routing ---------- */

const VIEW_PANEL = {
  home: "panel-home",
  notfound: "panel-notfound",
  search: "panel-search",
  builds: "panel-builds",
  loadouts: "panel-loadouts",
  loadout: "panel-loadout",
  vehicles: "panel-vehicles",
  learn: "panel-learn",
  warframes: "panel-warframes",
  frame: "panel-frame",
  weapons: "panel-weapons",
  weapon: "panel-weapon",
  artifact: "panel-artifact",
  companions: "panel-companions",
  companion: "panel-companion",
  activities: "panel-activities",
  events: "panel-events",
  "all-round": "panel-all-round",
  weekly: "panel-weekly",
  editor: "panel-editor",
  "find-by-mod": "panel-find",
  saved: "panel-saved",
  issues: "panel-issues",
  farming: "panel-farming",
  relics: "panel-relics",
  mechanics: "panel-mechanics",
  live: "panel-live",
  codex: "panel-codex"
};
const VIEW_NAV = {
  home: "home", search: "home", notfound: "home",
  builds: "builds", loadouts: "builds", loadout: "builds", vehicles: "builds",
  warframes: "builds", frame: "builds",
  weapons: "builds", weapon: "builds", artifact: "builds", companions: "builds", companion: "builds",
  activities: "activities", events: "events", weekly: "weekly", "find-by-mod": "find-by-mod",
  saved: "saved", issues: "issues", "all-round": "home", editor: "home",
  farming: "farming", relics: "relics", mechanics: "mechanics", learn: "learn", live: "live", codex: "codex"
};

function readRoute() {
  const h = UI().parseHash();
  /* Deferred loadout bodies belong to the page being left; the new
     page's cards register their own during its render. */
  deferredBodies.clear();
  state.view = h.tab;
  state.activityId = h.activityId;
  state.eventId = h.eventId;
  state.subId = h.subId;
  state.frameSlug = h.frameSlug;
  state.frameStepSlug = h.frameStep;
  state.loadoutSlug = h.loadoutSlug;
  state.loadoutStepSlug = h.loadoutStep;
  state.weaponSlug = h.weaponSlug;
  state.weaponStepSlug = h.weaponStep;
  state.artifactSlug = h.artifactSlug;
  state.companionSlug = h.companionSlug;
  state.companionStepSlug = h.companionStep;
  state.learnSlug = h.learnSlug;
  state.farmingSlug = h.farmingSlug;
  state.relicSlug = h.relicSlug;
  state.mechanicsSlug = h.mechanicsSlug;
  state.codexSlug = h.codexSlug;
  if (h.tab === "warframes") state.frameStatus = h.filters.status || "";
  if (h.tab === "weapons") {
    /* The weapons list filters ride the hash (?class=, ?builds=1) so a
       filtered list can be linked and so a detail page's Back link can
       return to the exact list the visitor came from. */
    const cls = h.filters.class || "";
    if (cls === "" || cls === "Exalted" || cls === "Artifacts" || WP_CLASSES.some(([k]) => k === cls)) state.wpClass = cls;
    if (h.filters.builds != null) state.wpHasBuilds = h.filters.builds === "1";
    state.wpReturn = "#weapons" + weaponsQuery();
  }
  if (h.tab === "find-by-mod") {
    UI().setFilters("quick-builds", h.filters || {});
    UI().setFilters("find-by-mod", h.filters || {});
  }
}

function go(hash) {
  if (location.hash === hash) { readRoute(); render(); window.scrollTo(0, 0); }
  else location.hash = hash;
}

/* The weapons list's current filter as a hash query string, so detail
   pages can link back to the exact filtered list. */
function weaponsQuery() {
  const parts = [];
  if (state.wpClass) parts.push("class=" + encodeURIComponent(state.wpClass));
  if (state.wpHasBuilds) parts.push("builds=1");
  return parts.length ? "?" + parts.join("&") : "";
}

/* ---------- home ---------- */

/* Candidate #52 (owner-approved): search must still find everything
   even though the heavy data files now load on demand. The index is
   built from whatever is loaded and is only cached once every wave2
   dataset is in; the first search also starts those loads, and when
   they land the cached index is dropped and the open results refresh,
   so nothing stays unfindable. Candidate C134 extends the same rule
   to the events and issues lists: the first search starts those loads
   too, and the index is not cached for good until they have landed. */
const SEARCH_SETS = ["farming", "mechanics", "relics", "drops", "enemies", "nodes", "quests", "artifacts"];
let searchSetsKicked = false;
function searchSetsComplete() {
  const wave2Ok = !window.WFWave2 || !window.WFWave2.isLoaded || SEARCH_SETS.every((n) => window.WFWave2.isLoaded(n));
  const eventsOk = !!state.eventsLoaded;
  const issuesOk = !window.WFUI || !window.WFUI.issuesLoaded || window.WFUI.issuesLoaded();
  return wave2Ok && eventsOk && issuesOk;
}
function kickSearchSets() {
  if (searchSetsKicked) return;
  searchSetsKicked = true;
  const refresh = () => {
    state.searchIndex = null;
    if (state.homeQ && (state.view === "home" || state.view === "search")) renderHomeResults();
  };
  if (window.WFWave2 && window.WFWave2.ensure) window.WFWave2.ensure(...SEARCH_SETS).then(refresh);
  ensureEvents().then(refresh);
  if (window.WFUI && window.WFUI.ensureIssues) window.WFUI.ensureIssues().then(refresh);
}
function ensureSearchIndex() {
  if (!window.WFSearch || !state.data) return state.searchIndex;
  kickSearchSets();
  if (state.searchIndex) return state.searchIndex;
  const built = window.WFSearch.buildIndex(state.data, state.events, UI().getIssues ? UI().getIssues() : { items: [] }, {
    farming: window.WFWave2 && window.WFWave2.state ? window.WFWave2.state.farming : null,
    mechanics: window.WFWave2 && window.WFWave2.state ? window.WFWave2.state.mechanics : null,
    relics: window.WFWave2 && window.WFWave2.state ? window.WFWave2.state.relics : null,
    drops: window.WFWave2 && window.WFWave2.state ? window.WFWave2.state.drops : null,
    enemies: window.WFWave2 && window.WFWave2.state ? window.WFWave2.state.enemies : null,
    nodes: window.WFWave2 && window.WFWave2.state ? window.WFWave2.state.nodes : null,
    quests: window.WFWave2 && window.WFWave2.state ? window.WFWave2.state.quests : null,
    artifacts: window.WFWave2 && window.WFWave2.state ? window.WFWave2.state.artifacts : null
  });
  if (searchSetsComplete()) state.searchIndex = built;
  return built;
}

function searchHits(q) {
  const index = ensureSearchIndex();
  if (!index || !window.WFSearch) return [];
  return window.WFSearch.search(index, q, 36);
}

function searchHitsFull(q) {
  const index = ensureSearchIndex();
  if (!index || !window.WFSearch) return [];
  return window.WFSearch.search(index, q, 2000);
}

/* Search results render two ways from the same hits (improvement
   candidates #6 and #7): the header dropdown stays a short list, and
   the Search page is the full view — every group with its total, the
   first rows shown, and a Show all button per group that opens the
   rest in place. Every hit carries role="option" with an id, so the
   input can point at the arrow-key active hit through
   aria-activedescendant; the id prefix differs per container so the
   two never collide. */
function renderSearchHtml(q, pageMode) {
  const results = pageMode ? searchHitsFull(q) : searchHits(q);
  if (!String(q || "").trim()) return "";
  if (!results.length) return `<p class="muted home-none">Nothing matches that yet. Try a Warframe, weapon, companion, mod, activity, or This Week.</p>`;
  const groups = window.WFSearch.groupResults(results);
  const prefix = pageMode ? "sp" : "sd";
  let n = 0;
  const hitRow = (item) => {
    const id = `${prefix}-hit-${n++}`;
    const thumb = window.WFImages ? window.WFImages.html(item.title.replace(/ · .*$/, ""), "wf-thumb wf-thumb-sm") : "";
    if (item.group === "Mods" || item.group === "Arcanes") {
      const kind = item.group === "Arcanes" ? "arcane" : "mod";
      return `<li><button type="button" class="search-hit as-btn" id="${id}" role="option" aria-selected="false" data-mod-detail="${escapeHtml(item.title)}" data-mod-kind="${kind}">${thumb}<span>${escapeHtml(item.title)}</span><span class="muted small">${escapeHtml(item.subtitle || "")} · tap for stats and Where to Farm</span></button></li>`;
    }
    return `<li><a class="search-hit" id="${id}" role="option" aria-selected="false" href="${escapeHtml(item.href)}">${thumb}<span>${escapeHtml(item.title)}</span><span class="muted small">${escapeHtml(item.subtitle || "")}</span></a></li>`;
  };
  if (!pageMode) {
    return `<div class="search-results">${groups.map((g) => `<h3 class="search-group">${escapeHtml(g.group)}</h3><ul class="search-list">${g.items.map(hitRow).join("")}</ul>`).join("")}</div>`;
  }
  return `<div class="search-results">${groups.map((g) => {
    const open = !!state.searchExpanded[g.group];
    const shown = open ? g.items : g.items.slice(0, 8);
    const more = g.items.length > shown.length
      ? `<p class="search-more-row"><button type="button" class="act" data-search-showall="${escapeHtml(g.group)}">Show all ${g.items.length} in ${escapeHtml(g.group)}</button></p>`
      : "";
    return `<h3 class="search-group">${escapeHtml(g.group)} · ${g.items.length} result${g.items.length === 1 ? "" : "s"}</h3><ul class="search-list">${shown.map(hitRow).join("")}</ul>${more}`;
  }).join("")}</div>`;
}

let searchActiveIndex = -1;

function dropHits() {
  return [...document.querySelectorAll("#global-search-drop .search-hit")];
}

function setSearchActive(i, hits) {
  hits = hits || dropHits();
  searchActiveIndex = i < 0 || !hits.length ? -1 : Math.min(i, hits.length - 1);
  hits.forEach((el, j) => {
    const on = j === searchActiveIndex;
    el.classList.toggle("active", on);
    el.setAttribute("aria-selected", on ? "true" : "false");
    if (on && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
  });
  const input = $("global-search-input");
  if (input) {
    if (searchActiveIndex >= 0 && hits[searchActiveIndex]) input.setAttribute("aria-activedescendant", hits[searchActiveIndex].id);
    else input.removeAttribute("aria-activedescendant");
  }
}

function resetSearchActive() {
  searchActiveIndex = -1;
  const input = $("global-search-input");
  if (input) input.removeAttribute("aria-activedescendant");
}

function renderHomeResults() {
  const drop = $("global-search-drop");
  const page = $("search-page-results");
  const dropHtml = renderSearchHtml(state.homeQ || "", false);
  if (drop) {
    drop.innerHTML = dropHtml ? dropHtml + `<p class="search-all-row"><a href="#search">See all results</a></p>` : "";
    drop.classList.toggle("hidden", !dropHtml);
  }
  if (page) {
    page.innerHTML = String(state.homeQ || "").trim()
      ? renderSearchHtml(state.homeQ || "", true)
      : `<p class="muted">Type a name, alias, mod, or activity.</p>`;
  }
  /* Screen readers hear only this from search (C119): the result
     count, kept in a hidden live region in the header and updated
     here, the one place both search views re-render through. */
  const countStatus = $("search-count-status");
  if (countStatus) {
    const q = String(state.homeQ || "").trim();
    if (!q) countStatus.textContent = "";
    else {
      const total = searchHitsFull(state.homeQ || "").length;
      countStatus.textContent = total === 0 ? "No results" : `${total} result${total === 1 ? "" : "s"}`;
    }
  }
  resetSearchActive();
  if (window.WFImages) window.WFImages.bind(document);
}

function hideSearchDrop() {
  const drop = $("global-search-drop");
  if (drop) drop.classList.add("hidden");
}

function jumpTopSearch() {
  const hits = searchHits(state.homeQ || "");
  if (hits[0]) {
    hideSearchDrop();
    go(hits[0].href);
  }
}

const SAVED_KEY = "wf-loadouts-saved-v1";
const RECENT_KEY = "wf-loadouts-recent-v1";

function readStore(key) {
  try { return JSON.parse(localStorage.getItem(key) || "[]"); } catch (e) { return []; }
}
function writeStore(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode */ }
}
function savedList() { return readStore(SAVED_KEY); }
function recentList() { return readStore(RECENT_KEY); }
function isSaved(id) { return savedList().some((x) => x.id === id); }
function toggleSaved(item) {
  const list = savedList();
  const next = list.some((x) => x.id === item.id) ? list.filter((x) => x.id !== item.id) : [item, ...list].slice(0, 80);
  writeStore(SAVED_KEY, next);
}
function trackRecent(item) {
  if (!item || !item.id) return;
  const next = [item, ...recentList().filter((x) => x.id !== item.id)].slice(0, 24);
  writeStore(RECENT_KEY, next);
}
function pinButton(item) {
  const on = isSaved(item.id);
  return `<button type="button" class="act pin-btn" data-pin="${escapeHtml(item.id)}" data-pin-title="${escapeHtml(item.title)}" data-pin-href="${escapeHtml(item.href)}" data-pin-kind="${escapeHtml(item.kind)}" aria-pressed="${on ? "true" : "false"}">${on ? "Saved" : "Save"}</button>`;
}

/* Candidate #19 (owner-approved): a Share button on build pages.
   The app is hash-routed, so the address in the browser already
   names the exact build and step on screen; the button hands that
   exact link to the phone's share sheet, or copies it on desktop. */
function shareButton(title) {
  return `<button type="button" class="act share-btn" data-share data-share-title="${escapeHtml(title || "")}">Share</button>`;
}

function listTools(kind, placeholder) {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((ch) =>
    `<button type="button" class="az-btn" data-az="${ch}" data-az-list="${kind}">${ch}</button>`).join("");
  return `<div class="list-tools">
    <input class="search" data-list-filter="${kind}" type="search" placeholder="${escapeHtml(placeholder)}" aria-label="${escapeHtml(placeholder)}" value="${escapeHtml(state.listQ[kind] || "")}" autocomplete="off">
    <div class="az-bar" aria-label="Jump A to Z">${letters}</div>
  </div>`;
}

function matchesList(name, q) {
  if (!q) return true;
  const n = window.WFSearch ? window.WFSearch.norm(name) : String(name).toLowerCase();
  const needle = window.WFSearch ? window.WFSearch.norm(q) : String(q).toLowerCase();
  return n.includes(needle) || n.replace(/\s+/g, "").includes(needle.replace(/\s+/g, ""));
}

function sharedStatus(items) {
  const set = new Set((items || []).map((x) => x.status || PENDING));
  return set.size <= 1;
}

function stepSlugFromBuild(build, index, top, bestId) {
  if (index === top) return "god";
  if ((bestId && build && build.id === bestId) || /budget/i.test((build && build.title) || "")) return "budget";
  const n = build && build.forma ? build.forma.total : index;
  return n + "-forma";
}

/* Two steps on one ladder can share a Forma count (a step rebuilt at
   its true minimum can tie the step before it), and the plain slug
   carries only the count, so tied steps used to share one link and
   the later step could never be opened as the selected card. Slugs
   are therefore made unique per ladder: the first step with a given
   slug keeps it, so every long-standing link still opens the step it
   always opened, and each later tied step appends the tail of its own
   entry id (roster-octavia-forma-2b -> "2-forma-2b"), falling back to
   its ladder position when the tail does not separate it. A step can
   also be addressed by its full entry id. */
function ladderStepSlugs(ladder, resolve, bestId) {
  const top = ladder.length - 1;
  const used = new Set();
  return ladder.map((entry, i) => {
    const build = typeof entry === "string" ? (resolve ? resolve(entry) : null) : entry;
    const base = stepSlugFromBuild(build, i, top, bestId);
    if (!used.has(base)) { used.add(base); return base; }
    const tail = String((build && build.id) || "").split("-").pop() || "";
    let candidate = tail && tail !== base ? base + "-" + tail : "";
    if (!candidate || used.has(candidate)) candidate = base + "-" + (i + 1);
    let n = i + 1;
    while (used.has(candidate)) { n += 1; candidate = base + "-" + n; }
    used.add(candidate);
    return candidate;
  });
}

function resolveStepIndex(slug, ladder, builds, bestId) {
  if (!slug) return ladder.length - 1;
  const want = String(slug).toLowerCase();
  const resolve = typeof builds === "function" ? builds : null;
  for (let i = 0; i < ladder.length; i++) {
    const build = typeof ladder[i] === "string" ? (resolve ? resolve(ladder[i]) : null) : ladder[i];
    if (build && build.id && String(build.id).toLowerCase() === want) return i;
  }
  const at = ladderStepSlugs(ladder, resolve, bestId).indexOf(want);
  if (at >= 0) return at;
  if (want === "0-forma" || want === "0") return 0;
  return ladder.length - 1;
}

function ladderHref(kind, slug, step) {
  return "#" + kind + "/" + slug + (step ? "/" + step : "");
}

/* True when a step slug from the URL names a step of this ladder (by
   step slug or by full entry id). resolveStepIndex falls back to the
   top step on a miss, which hides dead links; the page renderers use
   this to show a not-found message instead. */
function stepSlugKnown(slug, ladder, resolve, bestId) {
  if (!slug) return true;
  const want = String(slug).toLowerCase();
  const resolveFn = typeof resolve === "function" ? resolve : null;
  for (const entry of ladder) {
    const build = typeof entry === "string" ? (resolveFn ? resolveFn(entry) : null) : entry;
    if (build && build.id && String(build.id).toLowerCase() === want) return true;
  }
  if (ladderStepSlugs(ladder, resolve, bestId).includes(want)) return true;
  return want === "0-forma" || want === "0";
}

/* ---------- named variant families ---------- */

/* A named variant family is a set of quick builds for one item that
   are not steps of the item's standard ladder but form a ladder of
   their own under a variant name the title carries between the item
   name and the step words: "Atlas Prime Rocky God Build" is the God
   step of Atlas Prime's Rocky family. Parenthetical title tags are
   descriptors (an activity, a Helminth note), not variant names, and
   a lone build is not a family. A frame's variant families get a chip
   in the page's step row, between Budget and God; selecting the chip
   opens the family at its God step, with the family's own step chips
   under the row. */
function variantNameOf(build, itemName) {
  const t = String((build && build.title) || "");
  if (!t.startsWith(itemName)) return "";
  let rest = t.slice(itemName.length).trim();
  rest = rest.replace(/\s*\([^)]*\)\s*$/, "").trim();
  rest = rest.replace(/\s+(?:\d+\s+Forma|Budget|God)\s+Build$/, "").trim();
  return rest.startsWith("(") ? "" : rest;
}

function frameVariantFamilies(rec) {
  const std = new Set([...(rec.ladder || []), rec.god, rec.best].filter(Boolean));
  const groups = new Map();
  for (const b of state.data.quickBuilds || []) {
    if (!b || b.ladder == null) continue;
    if (b.kind !== "frame" && b.kind !== "warframe") continue;
    if (b.item !== rec.name || std.has(b.id)) continue;
    const name = variantNameOf(b, rec.name);
    if (!name) continue;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(b);
  }
  return [...groups.entries()]
    .map(([name, steps]) => ({ name, steps: steps.slice().sort((a, b) => a.ladder - b.ladder) }))
    .filter((fam) => fam.steps.length > 1)
    .sort((a, b) => a.name.localeCompare(b.name));
}

function variantBestId(fam) {
  const b = fam.steps.find((s) => /budget/i.test(s.title || ""));
  return b ? b.id : null;
}

function variantStepSlugs(fam) {
  const key = slugify(fam.name);
  return ladderStepSlugs(fam.steps.map((s) => s.id), buildById, variantBestId(fam))
    .map((s) => key + "-" + s);
}

function variantStepLabel(fam, at) {
  const b = fam.steps[at];
  if (at === fam.steps.length - 1) return fam.name + " · God build";
  if (b.id === variantBestId(fam)) return fam.name + " · " + (b.forma ? b.forma.total : at) + " Forma · Budget build";
  const d = stepDiff(b, fam.steps);
  return fam.name + " · " + (b.forma ? b.forma.total : at) + " Forma build" + (d ? " · " + d : "");
}

function variantChipLabel(fam, at) {
  const b = fam.steps[at];
  if (at === fam.steps.length - 1) return "God";
  if (b.id === variantBestId(fam)) return "Budget";
  return (b.forma ? b.forma.total : at) + " Forma";
}

/* Candidate #8 (owner-approved): when two steps on one ladder share a
   Forma count, their chips and titles read the same ("3 Forma"
   twice), so a tied step carries one short difference — the variant
   name or the title's own note when the title carries one, else the
   subsumed ability, else the first mod or arcane the tied steps do
   not all share. Returns "" when nothing separates the tied steps. */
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

/* Append the difference to every chip label that appears more than
   once in its row, so tied steps can be told apart at a glance. */
function disambiguateLabels(builds, labels) {
  const counts = {};
  labels.forEach((l) => { counts[l] = (counts[l] || 0) + 1; });
  return labels.map((l, i) => {
    if (counts[l] < 2) return l;
    const d = stepDiff(builds[i], builds);
    return d ? l + " · " + d : l;
  });
}

/* Resolve a step slug against a variant family: the bare variant slug
   opens the family's God step, "<variant>-<step>" opens that step,
   and a full entry id opens its step. Returns -1 when the slug does
   not belong to the family. */
function resolveVariantStep(fam, slug) {
  if (!slug) return -1;
  const want = String(slug).toLowerCase();
  for (let i = 0; i < fam.steps.length; i++) {
    if (String(fam.steps[i].id).toLowerCase() === want) return i;
  }
  if (want === slugify(fam.name)) return fam.steps.length - 1;
  return variantStepSlugs(fam).indexOf(want);
}

function activeVariant(rec, slug) {
  for (const fam of frameVariantFamilies(rec)) {
    const at = resolveVariantStep(fam, slug);
    if (at >= 0) return { fam, at };
  }
  return null;
}

/* The step row for a frame page or loadout page: the standard ladder
   chips with each variant family's chip set just before the God chip,
   so the row reads 0 Forma / Budget / <Variant> / God. */
function stepRowChips(rec, slug, ladderIds, sel, active, hrefFor) {
  const stepSlugs = ladderStepSlugs(ladderIds, buildById, rec.best);
  const topStep = ladderIds.length - 1;
  const ladderBuilds = ladderIds.map((id) => buildById(id));
  const labels = disambiguateLabels(ladderBuilds, ladderIds.map((id, k) => {
    const b = ladderBuilds[k];
    return k === topStep ? "God" : (id === rec.best ? "Budget" : ((b && b.forma ? b.forma.total : k) + " Forma"));
  }));
  const chips = ladderIds.map((id, k) => {
    return `<a class="chip" href="${hrefFor(stepSlugs[k])}" data-ladder-step="${k}" aria-pressed="${!active && k === sel ? "true" : "false"}">${labels[k]}${umbraBadge(ladderBuilds[k])}</a>`;
  });
  const famChips = frameVariantFamilies(rec).map((fam) => {
    const on = active && active.fam.name === fam.name;
    return `<a class="chip" href="${hrefFor(slugify(fam.name))}" data-variant="${escapeHtml(slugify(fam.name))}" aria-pressed="${on ? "true" : "false"}">${escapeHtml(fam.name)}</a>`;
  });
  return [...chips.slice(0, -1), ...famChips, ...chips.slice(-1)].join("");
}

function variantChips(fam, at, hrefFor) {
  const slugs = variantStepSlugs(fam);
  const labels = disambiguateLabels(fam.steps, fam.steps.map((s, k) => variantChipLabel(fam, k)));
  return fam.steps.map((s, k) =>
    `<a class="chip" href="${hrefFor(slugs[k])}" data-variant-step="${k}" aria-pressed="${k === at ? "true" : "false"}">${labels[k]}${umbraBadge(s)}</a>`
  ).join("");
}

/* ---------- builds: hub, loadouts, vehicles ---------- */

/* One Builds tab. The hub, the Loadouts page, and the Vehicle page are
   new; the Warframe, Weapon, and Companion libraries keep their
   long-standing routes (#warframes, #weapons, #companions) and read as
   pages under Builds through this strip, which sits on top of each of
   them. Loadouts come first: Loadouts is the entire kit and lives at
   #builds/loadouts/<frame>, while a Warframe page is the frame's own
   build alone, so the Loadouts page is the index of those full kits. */
const BUILDS_SUBNAV = [
  ["loadouts", "Loadouts", "#builds/loadouts"],
  ["warframes", "Warframes", "#warframes"],
  ["weapons", "Weapons", "#weapons"],
  ["companions", "Companions", "#companions"],
  ["vehicles", "Vehicles", "#builds/vehicles"]
];
function buildsSubnav(active) {
  return `<nav class="builds-subnav" aria-label="Builds sections">${BUILDS_SUBNAV.map(([key, label, href]) =>
    `<a href="${href}"${key === active ? ` class="on" aria-current="page"` : ""}>${label}</a>`).join("")}</nav>`;
}

function loadoutPartName(v) { return typeof v === "string" ? v : (v && v.item) || ""; }

function loadoutPartsLine(rec) {
  const lo = rec.loadout || {};
  return ["primary", "secondary", "melee", "exalted", "exalted2", "companion", "companion2"]
    .map((k) => loadoutPartName(lo[k])).filter(Boolean).join(", ");
}

function renderBuildsHub() {
  const root = $("builds-root");
  if (!root) return;
  const frames = state.data.frames || [];
  /* Every loadout lives on the hub itself, not just behind the Loadouts
     page: all frames in one sorted, letter-headed list, the same rows
     the Loadouts page indexes. No frame is pulled out on top; each sits
     in its alphabetical place. */
  const sorted = [...frames].sort((a, b) => a.name.localeCompare(b.name));
  /* The hub carries the same filter box and A-Z jump bar as the
     Loadouts page, under its own list kind so the two pages keep
     separate filter text. Matching mirrors the Loadouts page: frame
     name plus its loadout parts line. */
  const q = state.listQ.hubloadouts || "";
  /* Review-status filter, on the status field the frame records
     already carry — the same chips the Warframes page uses. */
  const statusChips = `<div class="chips refine-row" aria-label="Refine by review status">${["", "Team-reviewed", "Not yet team-reviewed"].map((s) =>
    `<button type="button" class="chip" data-build-status="${escapeHtml(s)}" aria-pressed="${state.buildStatus === s ? "true" : "false"}">${s || "All"}</button>`).join("")}</div>`;
  const shown = sorted.filter((f) => {
    if (state.buildStatus && f.status !== state.buildStatus) return false;
    if (!q) return true;
    const text = f.name + " " + loadoutPartsLine(f);
    const n = window.WFSearch ? window.WFSearch.norm(text) : text.toLowerCase();
    const needle = window.WFSearch ? window.WFSearch.norm(q) : q.toLowerCase();
    return n.includes(needle);
  });
  let lastLetter = "";
  const allRows = shown.map((f) => {
    const letter = f.name.charAt(0).toUpperCase();
    const head = letter !== lastLetter ? `<h3 class="frame-letter" id="hub-letter-${escapeHtml(letter)}">${escapeHtml(letter)}</h3>` : "";
    lastLetter = letter;
    return `${head}<a class="frame-row" href="#warframe/${slugify(f.name)}">
      ${window.WFImages ? window.WFImages.html(f.name) : ""}
      <span class="frame-name">${escapeHtml(f.name)}</span>
      <span class="frame-tiers muted">${escapeHtml(loadoutPartsLine(f))}</span>
      ${statusPill({ status: f.status })}
    </a>`;
  }).join("");
  root.innerHTML = `${buildsSubnav("loadouts")}
    <h1 class="section-title">Builds</h1>
    <p class="lead">One home for every build. Loadouts come first, because a loadout is the entire setup, not just a frame, and each kind of build gets its own page underneath.</p>
    <article class="week-card">
      <h3>How to read a build</h3>
      <p>Every build comes in steps, cheapest first. <b>0 Forma</b> fits a fresh item, with no Forma spent. <b>Budget</b> is the strong version for very little Forma. <b>God</b> is the finished build, every slot filled at full rank. Forma is what you spend to add a polarity to one slot, so a build can fit more mods. <a href="#learn/modding">More on mods, polarities, and Forma</a></p>
    </article>
    <h3 class="section-title">Loadouts, the entire loadout</h3>
    <p style="margin-top:12px"><a class="chip" href="#all-round">Best All-Round loadout</a></p>
    ${listTools("hubloadouts", "Filter loadouts by frame or part")}
    ${statusChips}
    <div class="frame-list">${allRows || noResults("No loadouts match that filter.")}</div>`;
  if (window.WFImages) window.WFImages.bind(root);
}

function renderLoadouts() {
  const root = $("loadouts-root");
  if (!root) return;
  const frames = [...(state.data.frames || [])].sort((a, b) => a.name.localeCompare(b.name));
  const q = state.listQ.loadouts || "";
  const shown = frames.filter((f) => {
    if (!q) return true;
    const text = f.name + " " + loadoutPartsLine(f);
    const n = window.WFSearch ? window.WFSearch.norm(text) : text.toLowerCase();
    const needle = window.WFSearch ? window.WFSearch.norm(q) : q.toLowerCase();
    return n.includes(needle);
  });
  let lastLetter = "";
  const rows = shown.map((f) => {
    const letter = f.name.charAt(0).toUpperCase();
    const head = letter !== lastLetter ? `<h3 class="frame-letter" id="lo-letter-${escapeHtml(letter)}">${escapeHtml(letter)}</h3>` : "";
    lastLetter = letter;
    /* The list badge is the loadout's own review state, computed the
       same way the loadout page computes it: the kit at the page's
       default (top) step through loadoutStatusPill, not the frame
       build's status alone. A frame with no kit on file falls back
       to the frame record's status, as the page does. */
    const ladderIds = (f.ladder && f.ladder.length) ? f.ladder : [f.best, f.god].filter(Boolean);
    const headBuild = ladderIds.length ? buildById(ladderIds[ladderIds.length - 1]) : null;
    const kit = headBuild ? loadoutKitForStep(f, headBuild, true) : null;
    const pill = kit && headBuild ? loadoutStatusPill(kit, headBuild) : statusPill({ status: f.status });
    return `${head}<a class="frame-row" href="#builds/loadouts/${slugify(f.name)}">
      ${window.WFImages ? window.WFImages.html(f.name) : ""}
      <span class="frame-name">${escapeHtml(f.name)}</span>
      <span class="frame-tiers muted">${escapeHtml(loadoutPartsLine(f))}</span>
      ${pill}
    </a>`;
  }).join("");
  root.innerHTML = `${buildsSubnav("loadouts")}
    <h1 class="section-title">Loadouts</h1>
    <p class="lead">A loadout is the entire setup: the Warframe, its primary, secondary, and melee, the exalted weapon where the frame has one, the companion and its weapon, plus the shared vehicle set, focus school, and operator every loadout carries. Open one to see the whole kit at every Forma step, from 0 Forma up to God.</p>
    <div class="frame-list">
      <a class="frame-row" href="#all-round">
        <span class="frame-name">Best All-Round</span>
        <span class="frame-tiers muted">The Uriel loadout, one kit for everything</span>
      </a>
    </div>
    ${listTools("loadouts", "Filter loadouts by frame or part")}
    <div class="frame-list">${rows || noResults("No loadouts match that filter.")}</div>
    <p class="muted" style="margin-top:14px">Loadouts built for one activity live on that activity's card under <a href="#activities">Activities</a>.</p>`;
  if (window.WFImages) window.WFImages.bind(root);
}

/* One frame's entire loadout, under Loadouts: the whole kit at the
   selected Forma step — the frame build, its primary, secondary, and
   melee, the exalted weapon where the frame has one, the companion
   and its weapon, plus the shared vehicle set, focus school, and
   operator. This is the loadout block that used to head the Warframe
   page, moved to its own home: Loadouts is everything, the Warframe
   page is the frame's build alone. The step chips mirror the frame
   ladder, so every part is shown at the matching step from its own
   ladder; at the God step every part is at its God build. */
/* How to play guides (playguides.json, keyed by frame slug): every
   guide is a must-know list for playing that build or loadout — the
   play order and upkeep first, then its strengths and its weaknesses.
   A frame with no guide on file renders no section at all. */
function playGuideFor(slug, which) {
  const entry = (state.playguides || {})[slug];
  const g = entry && entry[which];
  if (!g) return null;
  const has = (list) => Array.isArray(list) && list.length;
  return (has(g.play) || has(g.pros) || has(g.cons)) ? g : null;
}

function playGuideHtml(g) {
  if (!g) return "";
  const list = (items, tag) => (Array.isArray(items) && items.length)
    ? `<${tag}>${items.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</${tag}>`
    : "";
  const play = list(g.play, "ol");
  const pros = list(g.pros, "ul");
  const cons = list(g.cons, "ul");
  return `<section class="frame-tier play-guide">
      <h3 class="section-title">How to play</h3>
      ${play ? `<div class="play-lines">${play}</div>` : ""}
      <div class="pros-cons">
        ${pros ? `<div class="pros"><h4>Strengths</h4>${pros}</div>` : ""}
        ${cons ? `<div class="cons"><h4>Weaknesses</h4>${cons}</div>` : ""}
      </div>
    </section>`;
}

function renderLoadoutPage() {
  const root = $("loadout-root");
  if (!root) return;
  const rec = frameRecord(state.loadoutSlug);
  if (!rec) {
    root.innerHTML = `<p><a class="back" href="#builds/loadouts">Back to Loadouts</a></p><h1 class="section-title">Not found</h1><p class="error">That loadout was not found.</p>`;
    return;
  }
  if (!window.WFMods || !window.WFMods.buildCard || !(window.WFMods.state && window.WFMods.state.ready)) {
    root.innerHTML = `<p><a class="back" href="#builds/loadouts">Back to Loadouts</a></p><p class="muted" role="status">Loading build data…</p>`;
    return;
  }
  const ladderIds = (rec.ladder && rec.ladder.length) ? rec.ladder : [rec.best, rec.god].filter(Boolean);
  const topStep = ladderIds.length - 1;
  const slug = slugify(rec.name);
  const hrefFor = (step) => "#builds/loadouts/" + slug + "/" + step;
  const active = activeVariant(rec, state.loadoutStepSlug);
  if (state.loadoutStepSlug && !active && !stepSlugKnown(state.loadoutStepSlug, ladderIds, buildById, rec.best)) {
    root.innerHTML = `<p><a class="back" href="#builds/loadouts">Back to Loadouts</a></p><h1 class="section-title">Not found</h1><p class="error">That step was not found.</p><p>Open the <a href="#builds/loadouts/${slugify(rec.name)}">${escapeHtml(rec.name)} loadout</a> and pick a step from the step row.</p>`;
    return;
  }
  let selBuild, stepSlug, stepLabel, kit, variantBar = "";
  if (active) {
    const { fam, at } = active;
    selBuild = fam.steps[at];
    stepSlug = variantStepSlugs(fam)[at];
    stepLabel = variantStepLabel(fam, at);
    kit = variantKitForStep(rec, fam, selBuild, at === fam.steps.length - 1);
    variantBar = `<div class="chips ladder-bar variant-bar" role="group" aria-label="${escapeHtml(fam.name)} steps for ${escapeHtml(rec.name)}">${variantChips(fam, at, hrefFor)}</div>`;
    trackRecent({ id: "loadout:" + slug + ":" + slugify(fam.name), title: rec.name + " " + fam.name + " loadout", href: hrefFor(stepSlug), kind: "loadout" });
  } else {
    const sel = resolveStepIndex(state.loadoutStepSlug, ladderIds, buildById, rec.best);
    selBuild = buildById(ladderIds[sel]);
    stepSlug = ladderStepSlugs(ladderIds, buildById, rec.best)[sel];
    const loDiff = (sel !== topStep && ladderIds[sel] !== rec.best) ? stepDiff(selBuild, ladderIds.map((id) => buildById(id))) : "";
    stepLabel = sel === topStep ? "God build"
      : (ladderIds[sel] === rec.best ? `${selBuild && selBuild.forma ? selBuild.forma.total : sel} Forma · Budget build` : `${selBuild && selBuild.forma ? selBuild.forma.total : sel} Forma build` + (loDiff ? " · " + loDiff : ""));
    kit = loadoutKitForStep(rec, selBuild, sel === topStep);
    trackRecent({ id: "loadout:" + slug, title: rec.name + " loadout", href: hrefFor(stepSlug), kind: "loadout" });
  }
  const chips = stepRowChips(rec, slug, ladderIds, active ? -1 : ladderIds.indexOf(selBuild.id), active, hrefFor);
  const kitParts = ["primary", "secondary", "melee"];
  if (rec.loadout && rec.loadout.exalted) kitParts.push("exalted weapon");
  if (rec.loadout && rec.loadout.companion2) kitParts.push("both companions and their weapons");
  else if (rec.loadout && rec.loadout.companion) kitParts.push("companion and its weapon");
  const kitHtml = kit
    ? `<p class="lead">The whole kit for this step, not the Warframe alone: its ${kitParts.join(", ")}, each shown at the matching Forma step from its own ladder. At the God step every part is at its God build. The vehicle set, focus school, and operator below are the shared set every loadout carries.</p>
      ${renderLoadoutCard(kit, { expanded: true, ctx: null })}`
    : `<p class="muted">No loadout pairing is on file for ${escapeHtml(rec.name)} yet.</p>`;
  root.innerHTML = `${buildsSubnav("loadouts")}
    <p><a class="back" href="#builds/loadouts">Back to Loadouts</a></p>
    <div class="frame-head">
      ${window.WFImages ? window.WFImages.html(rec.name, "wf-thumb wf-thumb-lg") : ""}
      <h1>${escapeHtml(rec.name)} loadout</h1>
      ${kit ? loadoutStatusPill(kit, selBuild) : statusPill({ status: rec.status })}
      ${pinButton({ id: "loadout:" + slug, title: rec.name + " loadout", href: "#builds/loadouts/" + slug, kind: "loadout" })}
      ${shareButton(rec.name + " loadout")}
    </div>
    <p>Just the frame? The <a href="${ladderHref("warframe", slug, stepSlug)}">${escapeHtml(rec.name)} Warframe build</a> carries the frame alone.</p>
    <section class="frame-tier">
      <h3 class="section-title">Forma step</h3>
      <div class="chips ladder-bar" role="group" aria-label="Forma steps for ${escapeHtml(rec.name)}">${chips}</div>
      <h4 class="ladder-step-title">${escapeHtml(stepLabel)}</h4>
      ${variantBar}
      ${selBuild ? umbraNote(selBuild) : ""}
    </section>
    ${kitHtml}
    ${active ? "" : playGuideHtml(playGuideFor(slug, "loadout"))}`;
  if (window.WFImages) window.WFImages.bind(root);
}

function renderVehicles() {
  const root = $("vehicles-root");
  if (!root) return;
  const slots = [["Archwing", "archwing"], ["Archgun", "archgun"], ["Archmelee", "archmelee"], ["Necramech", "necramech"], ["K-Drive", "kdrive"], ["Parazon", "parazon"]];
  if (!window.WFMods || !window.WFMods.buildCard || !(window.WFMods.state && window.WFMods.state.ready)) {
    root.innerHTML = `${buildsSubnav("vehicles")}<h1 class="section-title">Vehicle builds</h1><p class="muted" role="status">Loading build data…</p>`;
    return;
  }
  const card = window.WFMods.buildCard;
  const sections = slots.map(([label, kind]) => {
    const b = vehicleBuild(kind);
    return `<section class="frame-tier"><h3 class="section-title">${label}</h3>${b ? card(b) : `<p class="muted">No ${label} build in the library yet.</p>`}</section>`;
  }).join("");
  root.innerHTML = `${buildsSubnav("vehicles")}
    <h1 class="section-title">Vehicle builds</h1>
    <p class="lead">The shared vehicle set every loadout in this app carries: one build each for the Archwing, its Archgun and Archmelee, the Necramech, the K-Drive, and the Parazon. Vehicle builds are single shared builds, not Forma ladders. The full Archgun and Archmelee ladders, Mausolon and Centaur included, live under <a href="#weapons">Weapon builds</a>.</p>
    ${sections}`;
  if (window.WFWave2) window.WFWave2.enhanceBuildDom(root);
  if (window.WFImages) window.WFImages.bind(root);
}

/* ---------- understanding the game ---------- */

/* A learning path of separate pages under one tab, in the order the
   game teaches them. Verdict first on every page; the numbers come
   from the game's published mechanics data. The deeper playbook
   entries stay under Mechanics and are linked where a page ends. */
const LEARN_PAGES = [
  {
    slug: "start", phase: "Start here", title: "Start Here — How a Build Works",
    sub: "Base stats, mods, capacity, and why every build in this app is a ladder",
    body: `
      <div class="learn-verdict"><span class="learn-vlabel">The short version</span>
        <p>A build is mods fitted into a capacity budget. The base item sets the starting numbers; mods multiply them; Forma is how you fit stronger mods into the same budget. That is the whole game. Everything else on this path is detail.</p></div>
      <p>Every Warframe, weapon, companion, and vehicle starts with base stats: damage, health, armor, ability numbers. Mods change those numbers, and each mod costs capacity. An item's capacity equals its rank, and an Orokin Reactor or Catalyst doubles it. A rank 30 frame with a Reactor has 60 capacity to spend, before its aura adds more.</p>
      <p>Because capacity is limited, builds are tradeoffs. That is why every build in this app is a <strong>ladder</strong>: a 0 Forma step that works with nothing spent, middle steps as you add Forma, a Budget step, and a God step that spends what it takes to be the strongest version of the idea. You never have to guess which mods matter most. The ladder order is the priority order.</p>
      <p>From here the path goes in the order the game teaches you the hard way: what your damage types do, what status effects add on top, how armor fights back, how modding and Forma really work, and finally the math underneath all of it.</p>`
  },
  {
    slug: "damage", phase: "The systems", title: "Damage — Match the Element to the Faction",
    sub: "Vulnerable means ×1.5 damage taken, resistant means ×0.5 — the chart that decides your elements",
    body: `
      <div class="learn-verdict"><span class="learn-vlabel">The short version</span>
        <p>Since Damage 3.0, vulnerabilities belong to factions, not to health or armor types. A damage type a faction is vulnerable to deals <strong>×1.5</strong>; one it resists deals <strong>×0.5</strong>. Picking the right element is the single cheapest damage increase in the game. It costs no capacity at all.</p></div>
      <p>Every hit carries one or more damage types, and the target's faction decides the modifier. The full chart lives in one place now: the <a href="#learn/status">status index</a> lists every type with its proc and the factions it is strong and weak against, so the two charts can never drift apart.</p>
      <p>Damage numbers tell you what happened: white is a normal hit, yellow a base crit, orange a bigger crit, red a super crit, blue is damage landing on shields, and purple is ability damage. Physical damage (Impact, Puncture, Slash) can only be raised on a weapon that already has that type. A physical mod multiplies that type's share of base damage, while elemental mods always apply at their full stated value off total base damage.</p>`
  },
  {
    slug: "status", phase: "The systems", title: "Status Effects — What Procs Actually Do",
    sub: "Bleeds that ignore armor, Viral's damage multiplier, Corrosive's armor strip, stack by stack",
    body: `
      <div class="learn-verdict"><span class="learn-vlabel">The short version</span>
        <p>A weapon always deals all of its damage types on every hit. Status chance only rolls the extra effect, the proc, and which type procs is weighted by each type's share of the total damage. Above 100% status chance, a single hit can apply more than one proc.</p></div>
      <h3>One index for every damage type</h3>
      <p>Every damage type in one table: what its proc does, and the factions it hits hardest and softest. This is the only copy of this chart on the site — the Damage page points here too.</p>
      <table class="extable">
        <tr><th>Type</th><th>Proc</th><th>What it does</th><th>Strong against (×1.5)</th><th>Weak against (×0.5)</th></tr>
        <tr><td>Impact</td><td>Stagger</td><td>Staggers the target, knocking it off balance.</td><td>Grineer, Kuva Grineer, Scaldra</td><td>—</td></tr>
        <tr><td>Puncture</td><td>Weakened</td><td>Weakens the damage the target deals.</td><td>Corpus, Orokin</td><td>—</td></tr>
        <tr><td>Slash</td><td>Bleed</td><td>35% of base damage per second for 6s, dealt as Cinematic damage that <strong>bypasses armor</strong>. Unlimited stacks.</td><td>Infested, Narmer</td><td>—</td></tr>
        <tr><td>Heat</td><td>Ignite</td><td>50% of base damage per second for 6s, panics the target, and strips up to 50% of its armor over 2s. Unlimited stacks.</td><td>Infested</td><td>Kuva Grineer</td></tr>
        <tr><td>Cold</td><td>Freeze</td><td>Slows movement and attack speed, and each stack raises the crit damage the target takes. The 10th stack freezes it solid for 3s.</td><td>Sentient</td><td>Techrot</td></tr>
        <tr><td>Electricity</td><td>Tesla Chain</td><td>50% of base damage per second for 6s to enemies within 3m, and stuns the target for 3s.</td><td>Corpus Amalgam, The Murmur</td><td>—</td></tr>
        <tr><td>Toxin</td><td>Poison</td><td>50% of base damage per second for 6s, and it <strong>bypasses shields</strong>. Unlimited stacks.</td><td>Narmer</td><td>—</td></tr>
        <tr><td>Blast</td><td>Detonate</td><td>Detonates after 1.5s for 30% of base damage; at 10 stacks or on death, all stacks burst together for 300% of base damage per proc to enemies within 5m.</td><td>Infested Deimos</td><td>Corpus Amalgam</td></tr>
        <tr><td>Corrosive</td><td>Corrosion</td><td>−26% current armor for 8s; each extra stack adds −6%, up to −80% at 10 stacks.</td><td>Grineer, Kuva Grineer, Scaldra</td><td>Sentient</td></tr>
        <tr><td>Gas</td><td>Gas Cloud</td><td>50% of base damage per second for 6s in a 3m cloud that grows with stacks and lingers after the target dies. Stacks to 10.</td><td>Infested Deimos, Techrot</td><td>Scaldra</td></tr>
        <tr><td>Magnetic</td><td>Disrupt</td><td>+100% damage to shields and Overguard, stops shield regen; up to +325% at 10 stacks. When the shield breaks, it discharges as an Electricity proc.</td><td>Corpus, Corpus Amalgam, Techrot</td><td>Narmer</td></tr>
        <tr><td>Radiation</td><td>Confusion</td><td>The target attacks its nearest ally and is attacked in return, for 12s.</td><td>Sentient, The Murmur</td><td>Orokin</td></tr>
        <tr><td>Viral</td><td>Virus</td><td>+100% damage to health for 6s; +25% per extra stack, up to +325% at 10 stacks.</td><td>Orokin</td><td>Infested Deimos, The Murmur</td></tr>
      </table>
      <p>Two elements combine into a new one, and the combination follows your mod slot order, top-left to bottom-right, which is why the order mods sit in a build is part of the build. Heat + Cold makes Blast, Electricity + Toxin makes Corrosive, Cold + Toxin makes Viral, Cold + Electricity makes Magnetic, Heat + Electricity makes Radiation, Heat + Toxin makes Gas. Any amount of Overguard on a target makes it immune to status effects entirely.</p>
      <h3>Heat Inheritance — the first Heat proc sets the price</h3>
      <p>Heat breaks the rule the rest of the table follows. A Bleed or a Poison ticks on its own, separate from every other stack of its kind. Heat procs do not stay separate: every Heat proc on an enemy, from any weapon or ability, merges into <strong>one</strong> combined burn that ticks once per second. Each new Heat proc adds its own damage per second to that burn and refreshes the timer on all of it, back to a full 6 seconds, so a burn you keep feeding never has to end.</p>
      <p>The merged burn also keeps two bonuses from the <strong>first</strong> Heat proc that started it: that source's Heat damage bonus (a mod like Hellfire or Heated Charge) and its faction damage bonus (a Bane mod). Every Heat proc added afterward is worked out with the first source's two bonuses in place of its own, and that holds for every tick until the burn runs out or is cleansed. Players call this <strong>Heat Inheritance</strong>. It applies only to the burn's damage over time; the hit that lands each proc is unchanged.</p>
      <p>The wiki's worked example shows how much the order matters. A Panthera carrying +90% Heat and a +55% faction mod opens the burn at 228 damage per second. An unmodded Silva &amp; Aegis Prime then adds a proc worth 159 per second on its own numbers. Instead it inherits the Panthera's bonuses and adds 468, for a combined 696 per second. Run the same two weapons the other way around and the total is 237 per second. Same gear, same enemy: the first hit decided it.</p>
      <p>Two limits keep it honest. Base damage bonuses and status damage bonuses are <strong>not</strong> inherited; each new proc still uses its own source's base damage and status damage. And inherited faction damage counts once on each later proc, not twice the way a weapon's own faction mod normally counts double on Heat ticks. The trap runs the other way, too: if the first Heat on an enemy comes from a source with no Heat or faction bonus, an ability like Fire Blast spreading Heat across a room, every weapon proc after it is stuck with that empty pair until the burn ends. So open with the strongest Heat setup you have. A sentinel weapon built for Heat and faction damage, Tazicor or Helstrum, is a common way to start the burn before your main weapon feeds it.</p>`
  },
  {
    slug: "armor", phase: "The systems", title: "Armor — And the Three Ways Around It",
    sub: "Armor only guards health, never shields — strip it, bypass it, or ignore it",
    body: `
      <div class="learn-verdict"><span class="learn-vlabel">The short version</span>
        <p>Armor reduces damage dealt to health. It does nothing for shields. Its reduction climbs with the armor value and tops out at 90% once armor reaches 2,700. Against armored enemies you have three answers: <strong>strip</strong> the armor away, <strong>bypass</strong> it with damage types that ignore it, or bring so much damage that what gets through is enough.</p></div>
      <h3>Strip it</h3>
      <p>Corrosive procs remove 26% of current armor on the first stack and up to 80% at ten stacks. Heat procs strip up to 50% over two seconds. Auras like Corrosive Projection reduce enemy armor before any of that, and abilities like Terrify strip further. Reductions apply to the armor value first; damage is calculated against whatever armor remains. The <a href="#mechanics/armor">Armor Scaling &amp; Stripping playbook</a> under Mechanics works the numbers end to end.</p>
      <h3>Bypass it</h3>
      <p>Slash procs deal their bleed as Cinematic damage, which ignores armor completely. This is why Slash stays strong at levels where direct damage falls off. True damage ignores armor and shields both. Finisher damage ignores armor reduction. Toxin takes the other door: it bypasses shields and lands on health directly.</p>
      <h3>Outscale it</h3>
      <p>Armor's reduction is a fraction, never a wall. A percentage of your damage always lands. Viral's multiplier applies to the health damage that does land, which is why Viral plus Slash is the classic pairing: Viral multiplies, Slash ignores the armor, and the bleed ticks at full value.</p>`
  },
  {
    slug: "modding", phase: "The systems", title: "Modding, Polarities, and Forma",
    sub: "Capacity is a budget, a matching polarity halves a mod's cost, and Forma is how you earn more room",
    body: `
      <div class="learn-verdict"><span class="learn-vlabel">The short version</span>
        <p>Capacity is the budget. A mod placed in a slot with a matching polarity costs half. Forma is how you add or change a slot's polarity, and every Forma count on a build in this app is the real count that build needs, no more.</p></div>
      <p>Each mod has a drain and a polarity. Put it in a slot of the same polarity and the drain halves, rounded up. Put it in a slot of a different polarity and it costs 25% more, rounded to the nearest whole number. Aura mods on Warframes and stance mods on melee work the other way: they <em>add</em> capacity, doubled when their polarity matches the slot, and cut to 80%, rounded down, when it does not.</p>
      <p><strong>Forma</strong> adds a polarity of your choice to a slot, or changes the one there, and resets the item to rank 0, so you re-level it once and the capacity comes back with the new polarity in place. <strong>Umbral Forma</strong> does the same job for the Umbral polarity that Umbral mods carry. It is scarce, so a well-built ladder spends one only when the same mods at the same ranks cannot fit any other way. Watch the Atlas Prime ladder: its God step fits at 76 of 78 on two regular Forma, so no Umbral Forma is spent at all.</p>
      <p><strong>Overleveling.</strong> A few weapons — the Kuva, Tenet and Coda families and the Paracesis — do not stop at rank 30. Each Forma on one of them also raises its maximum rank by 2, up to rank 40 at 5 Forma, and capacity follows the rank: with a Catalyst installed, a rank 34 weapon has 68 capacity. That is why their ladder cards print a rank next to the capacity, and why a step can spend Forma "on any remaining slot, to raise rank" — the Forma is buying levels, not another polarity. Nothing else overlevels: Warframes, companions and ordinary weapons cap at rank 30 no matter how much Forma they carry.</p>
      <p>Reading a ladder: the step names are the cost. "0 Forma" fits a fresh item with a Reactor or Catalyst. "Budget" is the strongest version at low Forma. "God" is the finished build, every slot filled at full rank, whatever Forma that honestly takes.</p>`
  },
  {
    slug: "deep", phase: "Deep mechanics", title: "Deep Mechanics — The Math Under the Numbers",
    sub: "Quantization, crit tiers, average-shot math, and how enemy damage scales with level",
    body: `
      <div class="learn-verdict"><span class="learn-vlabel">The short version</span>
        <p>Damage is rounded to the nearest 1/32 of the attack's base damage before anything else touches it, crit chance above 100% guarantees stronger crit tiers, and enemy damage grows with a power curve. Three facts that quietly decide which builds actually work at high level.</p></div>
      <h3>Quantization</h3>
      <p>Each damage type's value is expressed as a proportion of modded base damage and rounded to the nearest multiple of 1/32 before faction and damage mods multiply the result. Worked example: a weapon dealing 30 Impact / 30 Puncture / 40 Slash (100 total, scale 3.125) quantizes to 31.25 / 31.25 / 40.625; against an Infested target vulnerable to Slash, the total comes to 123.4375 and displays as 123.</p>
      <h3>Crit tiers</h3>
      <p>Average shot damage is <span class="learn-formula">Total Damage × (1 + Crit Chance × (Crit Multiplier − 1))</span>. At 250% crit chance, every hit crits at least twice over: the orange crit is the normal shot and the red crit is the shot above it. This is why crit chance past 100% is never wasted.</p>
      <h3>Enemy scaling</h3>
      <p>Enemy damage scales as <span class="learn-formula">1 + 0.015 × (Current Level − Base Level)^1.55</span>, a curve, not a line. It is the reason survivability that works on the star chart fails deep into Steel Path, and why builds are judged by what they do when enemies are far above the level you started at.</p>
      <h3>One more formula worth knowing</h3>
      <p>Modded stats follow <span class="learn-formula">Base × (1 + Stat Bonuses)</span>. Bonuses add together first, then multiply the base once. Two +50% mods are ×2.0, not ×2.25. Almost every "why is my number lower than I expected" question in this game ends at that sentence.</p>
      <p>The <a href="#mechanics">Mechanics playbooks</a> take these further: shield gating, Overguard at level cap, and the synergies that still work.</p>`
  }
];

function renderLearn() {
  const root = $("learn-root");
  if (!root) return;
  const idx = LEARN_PAGES.findIndex((p) => p.slug === state.learnSlug);
  if (idx < 0 && state.learnSlug) {
    root.innerHTML = `<p><a class="back" href="#learn">Back to Understanding the Game</a></p><h1 class="section-title">Not found</h1><p class="error">That page was not found.</p><p>The learning path starts at <a href="#learn/start">Start Here</a>.</p>`;
    return;
  }
  if (idx < 0) {
    let lastPhase = "";
    const rows = LEARN_PAGES.map((p, i) => {
      const phase = p.phase !== lastPhase ? `<p class="learn-phase">${escapeHtml(p.phase)}</p>` : "";
      lastPhase = p.phase;
      return `${phase}<a class="frame-row" href="#learn/${p.slug}">
        <span class="learn-num" aria-hidden="true">${i + 1}</span>
        <span class="frame-name">${escapeHtml(p.title)}</span>
        <span class="frame-tiers muted">${escapeHtml(p.sub)}</span>
      </a>`;
    }).join("");
    root.innerHTML = `<h1 class="section-title">Understanding the Game</h1>
      <p class="lead">Everything deep about how Warframe works, in one place, in the order it makes sense to learn it. Start at the top; each page ends where the next one begins.</p>
      <div class="frame-list">${rows}</div>`;
    return;
  }
  const page = LEARN_PAGES[idx];
  const prev = idx > 0 ? LEARN_PAGES[idx - 1] : null;
  const next = idx < LEARN_PAGES.length - 1 ? LEARN_PAGES[idx + 1] : null;
  root.innerHTML = `<p><a class="back" href="#learn">Back to Understanding the Game</a></p>
    <article class="learn-article">
      <h1 class="section-title">${escapeHtml(page.title)}</h1>
      ${page.body}
    </article>
    <div class="nextprev">
      ${prev ? `<a href="#learn/${prev.slug}"><small>Back</small><span>‹ ${escapeHtml(prev.title.split(" — ")[0])}</span></a>` : `<span></span>`}
      ${next ? `<a href="#learn/${next.slug}"><small>Next on the path</small><span>${escapeHtml(next.title.split(" — ")[0])} ›</span></a>` : `<a href="#builds"><small>Put it to work</small><span>Open the Builds hub ›</span></a>`}
    </div>`;
}

/* ---------- warframes library ---------- */

function renderWarframes() {
  const root = $("warframes-root");
  if (!root) return;
  const frames = [...(state.data.frames || [])].sort((a, b) => a.name.localeCompare(b.name));
  const statuses = ["", "Team-reviewed", "Not yet team-reviewed"];
  const chips = `<div class="chips refine-row" aria-label="Refine by review status">${statuses.map((s) =>
    `<button type="button" class="chip" data-frame-status="${escapeHtml(s)}" aria-pressed="${state.frameStatus === s ? "true" : "false"}">${s || "All"}</button>`).join("")}</div>`;
  const shown = frames.filter((f) => (!state.frameStatus || f.status === state.frameStatus) && matchesList(f.name, state.listQ.warframes));
  const hideStatus = sharedStatus(frames);
  let lastLetter = "";
  const rows = shown.map((f) => {
    const letter = f.name.charAt(0).toUpperCase();
    const head = letter !== lastLetter ? `<h3 class="frame-letter" id="wf-letter-${escapeHtml(letter)}">${escapeHtml(letter)}</h3>` : "";
    lastLetter = letter;
    return `${head}<a class="frame-row" href="#warframe/${slugify(f.name)}">
      ${window.WFImages ? window.WFImages.html(f.name) : ""}
      <span class="frame-name">${escapeHtml(f.name)}</span>
      <span class="frame-tiers muted">God · Budget</span>
      ${statusPill({ status: f.status })}
    </a>`;
  }).join("");
  root.innerHTML = `${buildsSubnav("warframes")}<h1 class="section-title">Warframes</h1><p class="lead">Every Warframe, A to Z. Open one for its Forma ladder, from 0 Forma up to its God build.</p>
    ${listTools("warframes", "Filter Warframes")}
    ${hideStatus ? "" : chips}
    <div class="frame-list">${rows || noResults("No Warframes match that filter.")}</div>
    `;
}

/* ---------- one frame's page ---------- */

/* Entire-loadout presentation, used by the loadout view under
   Loadouts (#builds/loadouts/<frame>): a frames record may carry a
   loadout pairing (primary / secondary / melee item names, plus the
   exalted weapon for frames that have one, and the companion and its
   weapon). The loadout card for the selected ladder step pairs the
   frame build with each part's own ladder build at the matching Forma
   step; at the frame's God step every part is shown at its God build.
   The vehicle section shows the shared vehicle set every loadout
   carries, and the focus school and operator sections show the shared
   operator record (fixed sections, not Forma ladders) from
   data.fixedLoadout. */
function loadoutKitForStep(rec, frameBuild, isTop) {
  if (!rec.loadout || !frameBuild) return null;
  const pickFrom = (item, recFn) => {
    if (!item) return null;
    const found = recFn(slugify(item));
    /* Kits are built from the item's own ladder, as the loadout
       page itself says. Standalone builds that share the item
       (write-up and featured builds, ladder step null) are not
       ladder steps and never pose as one in a kit. */
    const steps = found ? found.ladder.filter((s) => s && s.ladder != null) : [];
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
  const companion2 = rec.loadout.companion2 ? pickCompanion(rec.loadout.companion2) : null;
  const companionWeapon2 = rec.loadout.companionWeapon2 ? pickCompanion(rec.loadout.companionWeapon2) : null;
  // The vehicle set is the shared set every roster loadout carries
  // (one build per kind in the library), shown at every step as-is:
  // vehicle builds are single shared builds, not Forma ladders.
  const vehicleSlots = [["Archwing", "archwing"], ["Archgun", "archgun"], ["Archmelee", "archmelee"], ["Necramech", "necramech"], ["K-Drive", "kdrive"], ["Parazon", "parazon"]]
    .map(([name, kind]) => ({ name, build: vehicleBuild(kind), origin: "writeup" }));
  // A pairing always renders its loadout section: a slot whose weapon
  // has no ladder in the library shows as an empty slot, never a
  // missing section.
  const kit = {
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
  /* A loadout can carry a second companion pairing beside the regular
     slot: Brysko's Hound Laika rides with him and does not take the
     regular companion slot, so his loadout carries her and her weapon
     alongside the regular pair. When the pairing names a second
     companion, the kit carries it too, rendered after the regular pair. */
  if (rec.loadout.companion2) {
    kit.companion2 = companion2;
    kit.companionWeapon2 = companionWeapon2;
    kit.companion2Slot = { build: companion2, origin: "writeup" };
    kit.companionWeapon2Slot = { build: companionWeapon2, origin: "writeup" };
  }
  return kit;
}

/* The weapon steps a variant family carries for one item, in ladder
   order: the builds whose titles carry the same variant name for that
   item ("Landslide Fists Prime Rocky God Build"). */
function variantWeaponSteps(famName, item) {
  if (!item) return [];
  return (state.data.quickBuilds || [])
    .filter((b) => b && b.item === item && b.kind !== "frame" && b.kind !== "warframe" && variantNameOf(b, item) === famName)
    .sort((a, b) => ((a.ladder == null ? 99 : a.ladder) - (b.ladder == null ? 99 : b.ladder))
      || ((a.forma ? a.forma.total : 0) - (b.forma ? b.forma.total : 0)));
}

/* A variant family's loadout kit: the standard kit assembly for the
   variant's frame build, with the family's own weapon builds swapped
   into their slots where the family carries them, picked at the
   matching step the same way the standard kit picks (the highest
   step at or under the frame build's Forma count, the family's God
   build at the family's God step). Slots the family does not carry
   keep the standard pick. */
function variantKitForStep(rec, fam, frameBuild, isTop) {
  const kit = loadoutKitForStep(rec, frameBuild, isTop);
  if (!kit) return kit;
  const want = frameBuild.forma ? frameBuild.forma.total : 0;
  const pick = (item) => {
    const steps = variantWeaponSteps(fam.name, item);
    if (!steps.length) return null;
    if (isTop) return steps[steps.length - 1];
    let chosen = null;
    for (const s of steps) { if (s.forma && s.forma.total <= want) chosen = s; }
    return chosen;
  };
  for (const slot of ["primary", "secondary", "melee", "exalted", "exalted2"]) {
    const item = rec.loadout ? loadoutPartName(rec.loadout[slot]) : "";
    if (!item) continue;
    const b = pick(item);
    if (b) {
      kit[slot] = b;
      kit[slot + "Slot"] = { build: b, origin: "writeup" };
    }
  }
  return kit;
}

/* Items the app carries data for but has no Forma ladder for yet still
   get a real page: stats, abilities, and the full where-to-farm record.
   Returns false only when the app has no data for the slug at all. */
function renderItemFallback(root, slug, kind, backHref, backLabel) {
  const W2 = window.WFWave2;
  if (!W2 || !W2.state || !W2.state.drops || !W2.itemBySlug || !W2.itemInfoHtml) return false;
  /* The fallback only stands in for an item of this route's own kind:
     a slug with no weapon record must not resolve a Warframe (or any
     other kind) just because the drops data carries it. itemBySlug's
     kind gate decides from the item's own record. */
  const item = W2.itemBySlug(slug, kind);
  if (!item) return false;
  const name = item.name;
  const info = W2.itemInfoHtml(name);
  const hasStats = info.includes("Base stats");
  root.innerHTML = `<p><a class="back" href="${backHref}">Back to ${backLabel}</a></p>
    <div class="frame-head">
      ${window.WFImages ? window.WFImages.html(name, "wf-thumb wf-thumb-lg") : ""}
      <h1>${escapeHtml(name)}</h1>
      <button type="button" class="farm-pill" data-farm-item="${escapeHtml(name)}" data-farm-kind="${escapeHtml(kind)}">Where to Farm</button>
      ${pinButton({ id: kind + ":" + slugify(name), title: name, href: "#" + kind + "/" + slugify(name), kind })}
      ${shareButton(name)}
    </div>
    <p class="lead">No Forma ladder for ${escapeHtml(name)} yet. ${hasStats ? "Its stats and where to farm it are below." : "Base stats are not in the library for it yet; where to farm it is below."}</p>
    ${info}`;
  if (window.WFImages) window.WFImages.bind(root);
  return true;
}

/* A frame with its own summoned Shadow (Sevagoth, Sevagoth Prime)
   carries a full ladder of its own: link it from the frame's page,
   both to the Shadow's ladder and to its entire loadout. */
function shadowLinkHtml(rec) {
  const shadow = ((state.data && state.data.frames) || []).find((f) => f && f.name === rec.name + "'s Shadow");
  if (!shadow) return "";
  const sSlug = slugify(shadow.name);
  return `<p><a href="#warframe/${sSlug}">${escapeHtml(shadow.name)}</a> — the Shadow this frame summons has its own Forma ladder, and its <a href="#builds/loadouts/${sSlug}">entire loadout</a> lives under Loadouts.</p>`;
}

function renderFramePage() {
  const root = $("frame-root");
  if (!root) return;
  const rec = frameRecord(state.frameSlug);
  if (!rec) {
    if (renderItemFallback(root, state.frameSlug, "warframe", "#warframes", "Warframes")) return;
    root.innerHTML = `<p><a class="back" href="#warframes">Back to Warframes</a></p><h1 class="section-title">Not found</h1><p class="error">That Warframe was not found.</p>`;
    return;
  }
  if (!window.WFMods || !window.WFMods.buildCard || !(window.WFMods.state && window.WFMods.state.ready)) {
    root.innerHTML = `<p><a class="back" href="#warframes">Back to Warframes</a></p><p class="muted" role="status">Loading build data…</p>`;
    return;
  }
  const god = buildById(rec.god);
  const best = buildById(rec.best);
  const card = window.WFMods.buildCard;
  const ladderIds = (rec.ladder && rec.ladder.length) ? rec.ladder : [rec.best, rec.god].filter(Boolean);
  const topStep = ladderIds.length - 1;
  const slug = slugify(rec.name);
  const hrefFor = (step) => ladderHref("warframe", slug, step);
  const active = activeVariant(rec, state.frameStepSlug);
  if (state.frameStepSlug && !active && !stepSlugKnown(state.frameStepSlug, ladderIds, buildById, rec.best)) {
    root.innerHTML = `<p><a class="back" href="#warframes">Back to Warframes</a></p><h1 class="section-title">Not found</h1><p class="error">That step was not found.</p><p>Open the <a href="#warframe/${slug}">${escapeHtml(rec.name)} ladder</a> and pick a step from the step row.</p>`;
    return;
  }
  let sel = resolveStepIndex(state.frameStepSlug, ladderIds, buildById, rec.best);
  let selBuild, stepLabel, variantBar = "";
  if (active) {
    const { fam, at } = active;
    selBuild = fam.steps[at];
    stepLabel = variantStepLabel(fam, at);
    variantBar = `<div class="chips ladder-bar variant-bar" role="group" aria-label="${escapeHtml(fam.name)} steps for ${escapeHtml(rec.name)}">${variantChips(fam, at, hrefFor)}</div>`;
    trackRecent({ id: "warframe:" + slug + ":" + slugify(fam.name), title: rec.name + " " + fam.name, href: hrefFor(variantStepSlugs(fam)[at]), kind: "warframe" });
  } else {
    state.frameStep[slug] = sel;
    selBuild = buildById(ladderIds[sel]);
    const frDiff = (sel !== topStep && ladderIds[sel] !== rec.best) ? stepDiff(selBuild, ladderIds.map((id) => buildById(id))) : "";
    stepLabel = sel === topStep ? "God build"
      : (ladderIds[sel] === rec.best ? `${selBuild && selBuild.forma ? selBuild.forma.total : sel} Forma · Budget build` : `${selBuild && selBuild.forma ? selBuild.forma.total : sel} Forma build` + (frDiff ? " · " + frDiff : ""));
    trackRecent({ id: "warframe:" + slug, title: rec.name, href: hrefFor(ladderStepSlugs(ladderIds, buildById, rec.best)[sel]), kind: "warframe" });
  }
  const chips = stepRowChips(rec, slug, ladderIds, sel, active, hrefFor);
  /* The selected build is the whole page (owner's rule, 2026-12-28):
     no other build renders here as a card — no "More in the library"
     grid of sibling steps, variant steps, or same-writeup weapon
     ladders. Steps are reached through the step chips above, variant
     families through their chip in the step row, and everything else
     through search and the list pages. */
  root.innerHTML = `<p><a class="back" href="#warframes">Back to Warframes</a></p>
    <div class="frame-head">
      ${window.WFImages ? window.WFImages.html(rec.name, "wf-thumb wf-thumb-lg") : ""}
      <h1>${escapeHtml(rec.name)}</h1>
      ${statusPill({ status: rec.status })}
      <button type="button" class="farm-pill" data-farm-item="${escapeHtml(rec.name)}" data-farm-kind="warframe">Where to Farm</button>
      ${pinButton({ id: "warframe:" + slug, title: rec.name, href: "#warframe/" + slug, kind: "warframe" })}
      ${shareButton(rec.name)}
      <a class="act" href="#builds/loadouts/${slug}${active ? "/" + variantStepSlugs(active.fam)[active.at] : ""}">Entire loadout for ${escapeHtml(rec.name)}</a>
    </div>
    <p class="lead">Riven-free builds for ${escapeHtml(rec.name)} at every Forma step, from 0 Forma up to the God build. The Budget build anchors the low steps. Open any step in Build Your Own to edit it in the arsenal.</p>
    ${shadowLinkHtml(rec)}
    <section class="frame-tier">
      <h3 class="section-title">Forma ladder</h3>
      <div class="chips ladder-bar" role="group" aria-label="Forma steps for ${escapeHtml(rec.name)}">${chips}</div>
      <h4 class="ladder-step-title">${escapeHtml(stepLabel)}</h4>
      ${variantBar}
      ${selBuild ? umbraNote(selBuild) : ""}
      ${selBuild ? card(selBuild) : ""}
    </section>
    ${!active && sel === topStep ? playGuideHtml(playGuideFor(slug, "build")) : ""}
    <div id="frame-upgrade"></div>
    ${(window.WFWave2 && window.WFWave2.abilitiesHtml) ? window.WFWave2.abilitiesHtml(rec.name) : ""}`;
  if (window.WFWave2) {
    if (active) {
      const { fam, at } = active;
      window.WFWave2.mountUpgrade($("frame-upgrade"), fam.steps, at, (b) => {
        if (b.id === fam.steps[fam.steps.length - 1].id) return "God";
        if (b.id === variantBestId(fam)) return "Budget";
        return (b.forma ? b.forma.total : 0) + " Forma";
      });
    } else {
      const ladderBuilds = ladderIds.map((id) => buildById(id)).filter(Boolean);
      window.WFWave2.mountUpgrade($("frame-upgrade"), ladderBuilds, sel, (b) => {
        if (b.id === rec.god) return "God";
        if (b.id === rec.best) return "Budget";
        return (b.forma ? b.forma.total : 0) + " Forma";
      });
    }
    window.WFWave2.enhanceBuildDom(root);
  }
  if (window.WFImages) window.WFImages.bind(root);
}

/* ---------- weapons library ---------- */

/* A weapon record is one weapon's Forma ladder: the quick builds that
   carry a ladder step number, plus any same-family step entries (older
   ladders mark only their 0 Forma step). Standalone single builds with
   no ladder step number are folded into their weapon's record below, so
   a weapon with a build in the library never claims it has none. */
function weaponRecords() {
  const all = state.data?.quickBuilds || [];
  const fams = new Map();
  for (const b of all) {
    if (b.kind === "warframe" || b.kind === "frame" || b.kind === "companion" || b.kind === "companionWeapon" || b.ladder == null) continue;
    const prefix = b.id.replace(/-(forma-\d+|budget|god)$/, "");
    if (!fams.has(prefix)) fams.set(prefix, []);
    fams.get(prefix).push(b);
  }
  const recs = new Map();
  for (const [prefix, steps] of fams) {
    const item = steps[0].item;
    const sibs = all.filter((b) => b.kind !== "warframe" && b.kind !== "frame" && b.item === item
      && b.id.startsWith(prefix) && !steps.includes(b));
    const ladder = [...steps, ...sibs].sort((a, b) => a.forma.total - b.forma.total);
    if (!recs.has(item)) recs.set(item, { name: item, kind: ladder[0].kind, ladder });
  }
  const out = [...recs.values()].map((r) => ({
    ...r,
    status: r.ladder.every((b) => b.status === "Team-reviewed") ? "Team-reviewed" : PENDING
  }));
  /* Companion weapons carry their ladders on the companion records, so
     the family pass above skips them; fold those ladders in here so a
     companion weapon with builds shows them on its weapon page too. */
  const compFams = new Map();
  for (const b of all) {
    if (b.kind !== "companionWeapon" || b.ladder == null) continue;
    if (!compFams.has(b.item)) compFams.set(b.item, []);
    compFams.get(b.item).push(b);
  }
  for (const [item, steps] of compFams) {
    if (recs.has(item)) continue;
    const ladder = steps.slice().sort((a, b) => a.forma.total - b.forma.total);
    out.push({
      name: item, kind: "companionWeapon", ladder,
      status: ladder.every((b) => b.status === "Team-reviewed") ? "Team-reviewed" : PENDING
    });
  }
  /* Standalone single builds (no ladder step number) belong on their
     weapon's page too: fold each into its item's ladder when the item
     has one, and give a ladder-less single a one-build record of its
     own, so its page shows the build instead of "No ladder yet". */
  const WEAPON_KINDS = new Set(["primary", "secondary", "melee", "archgun", "archmelee"]);
  const byItem = new Map(out.map((r) => [r.name, r]));
  for (const b of all) {
    if (b.ladder != null || !WEAPON_KINDS.has(b.kind)) continue;
    const rec = byItem.get(b.item);
    if (rec) {
      if (!rec.ladder.includes(b)) rec.ladder.push(b);
    } else {
      const nr = { name: b.item, kind: b.kind, ladder: [b], status: PENDING };
      byItem.set(b.item, nr);
      out.push(nr);
    }
  }
  for (const r of out) {
    /* The record's God step is the top of the item's own ladder: the
       last of its ladder steps in the same Forma order search and the
       loadout kits use. Standalone builds folded in above carry no
       ladder step; they sort by Forma among the other steps but never
       past the God step. Before this pin, the plain Forma sort let a
       high-Forma standalone sit above the God step and wear its label
       on the weapon page — the Laetum defect (a 6-Forma standalone
       over the 4-Forma God Build), with Rubico Prime in the same
       state. Ladder Forma ascends with the ladder number on every
       family in the data, so the top ladder step and the highest-Forma
       ladder step are the same build. */
    const steps = r.ladder.filter((b) => b.ladder != null).sort((a, b) => a.forma.total - b.forma.total);
    const godStep = steps.length ? steps[steps.length - 1] : null;
    const rest = r.ladder.filter((b) => b !== godStep).sort((a, b) => a.forma.total - b.forma.total);
    r.ladder = godStep ? [...rest, godStep] : rest;
    r.status = r.ladder.every((b) => b.status === "Team-reviewed") ? "Team-reviewed" : PENDING;
  }
  /* The full game catalog (builds.json weaponCatalog, from the game's
     own weapon data) fills the rest of the library: every weapon in the
     game is listed, and one without a ladder yet opens a page carrying
     its base stats and where to farm instead of a build ladder. */
  const have = new Set(out.map((r) => r.name));
  for (const w of (state.data && state.data.weaponCatalog) || []) {
    if (!w || !w.n || have.has(w.n)) continue;
    have.add(w.n);
    out.push({ name: w.n, kind: w.k, wclass: w.c, ladder: [], catalog: true, status: null });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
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

function exaltedWeaponNames() {
  const names = new Set();
  for (const f of (state.data && state.data.frames) || []) {
    const lo = f.loadout || {};
    for (const key of ["exalted", "exalted2"]) {
      const e = lo[key];
      const name = typeof e === "string" ? e : (e && e.item);
      if (name) names.add(name);
    }
  }
  return names;
}

/* Weapon classes in chip order. A class chips only when the weapon
   records actually carry it, so a class with no laddered weapons on
   the page stays out of the row until one appears. */
const WP_CLASSES = [["primary", "Primary"], ["secondary", "Secondary"], ["melee", "Melee"], ["archgun", "Archgun"], ["archmelee", "Archmelee"], ["companionWeapon", "Companion Weapons"]];

/* Tektolyst Artifacts live in data/artifacts.json (loaded by wave2 with
   the drops data): one Focus School weapon per school. They are not
   Forma ladders, so they sit beside the weapon library under their own
   filter chip rather than inside weaponRecords(). */
function artifactRecords() {
  const data = window.WFWave2 && window.WFWave2.state ? window.WFWave2.state.artifacts : null;
  return ((data && data.items) || []).slice().sort((a, b) => a.name.localeCompare(b.name));
}

function artifactRecord(slug) {
  return artifactRecords().find((a) => a.slug === slug) || null;
}

function artifactRecordByName(name) {
  const want = String(name || "").trim().toLowerCase();
  if (!want) return null;
  return artifactRecords().find((a) => a.name.toLowerCase() === want) || null;
}

function renderWeapons() {
  const root = $("weapons-root");
  if (!root) return;
  /* Keep the return target current: chips changed on this list (no
     hash change) still decide where a detail page's Back link goes. */
  state.wpReturn = "#weapons" + weaponsQuery();
  const exalted = exaltedWeaponNames();
  for (const w of (state.data && state.data.weaponCatalog) || []) {
    if (w && w.c === "Exalted Weapon" && w.n) exalted.add(w.n);
  }
  const all = weaponRecords();
  const present = new Set(all.map((r) => r.kind));
  const chipDefs = [["", `All · ${all.length}`], ...WP_CLASSES.filter(([k]) => present.has(k)), ["Exalted", "Exalted"], ["Artifacts", "Artifacts"]];
  const exChips = `<div class="chips refine-row" aria-label="Refine by weapon class">${chipDefs.map(([s, label]) =>
    `<button type="button" class="chip" data-wp-class="${escapeHtml(s)}" aria-pressed="${state.wpClass === s ? "true" : "false"}">${label}</button>`).join("")}<button type="button" class="chip" data-wp-has-builds aria-pressed="${state.wpHasBuilds ? "true" : "false"}">Has builds</button></div>`;
  let rows = "";
  let lead = "Every weapon in the game, A to Z. Open one for its Forma ladder, from 0 Forma up to its God build. A weapon without a ladder yet opens with its base stats and where to farm it.";
  if (state.wpClass === "Artifacts") {
    lead = "These are the five Tektolyst Artifacts: Operator weapons, one tied to each Focus school, summoned by the Operator and wielded by the Warframe. Each is bought from Marie Leroux after The Old Peace. Open one for its Tauron Strike, the Focus nodes it unlocks, and where to farm it.";
    const arts = artifactRecords().filter((a) => matchesList(a.name, state.listQ.weapons));
    let lastLetter = "";
    rows = arts.map((a) => {
      const letter = a.name.charAt(0).toUpperCase();
      const head = letter !== lastLetter ? `<h3 class="frame-letter" id="wp-letter-${escapeHtml(letter)}">${escapeHtml(letter)}</h3>` : "";
      lastLetter = letter;
      return `${head}<a class="frame-row" href="#artifact/${escapeHtml(a.slug)}">
      ${window.WFImages ? window.WFImages.html(a.name) : ""}
      <span class="frame-name">${escapeHtml(a.name)}</span>
      <span class="frame-tiers muted">Tektolyst Artifact · ${escapeHtml(a.school)} · ${escapeHtml(a.type)}</span>
    </a>`;
    }).join("");
    root.innerHTML = `${buildsSubnav("weapons")}<h1 class="section-title">Weapons</h1><p class="lead">${lead}</p>
    ${listTools("weapons", "Filter weapons")}
    ${exChips}
    <p class="muted small">Showing ${arts.length} of ${artifactRecords().length} artifacts</p>
    <div class="frame-list">${rows || noResults("No artifacts match that filter.")}</div>`;
    return;
  }
  const recs = all.filter((r) => (!state.wpClass || (state.wpClass === "Exalted" ? exalted.has(r.name) : r.kind === state.wpClass)) && (!state.wpHasBuilds || (r.ladder && r.ladder.length)) && matchesList(r.name, state.listQ.weapons));
  const wpFiltering = !!(state.wpClass || state.wpHasBuilds || String(state.listQ.weapons || "").trim());
  const hideStatus = sharedStatus(weaponRecords());
  let lastLetter = "";
  rows = recs.map((r) => {
    const letter = r.name.charAt(0).toUpperCase();
    const head = letter !== lastLetter ? `<h3 class="frame-letter" id="wp-letter-${escapeHtml(letter)}">${escapeHtml(letter)}</h3>` : "";
    lastLetter = letter;
    const kindLabel = r.kind === "primary" ? "Primary" : r.kind === "secondary" ? "Secondary" : r.kind === "archgun" ? "Archgun" : r.kind === "archmelee" ? "Archmelee" : r.kind === "companionWeapon" ? "Companion Weapon" : "Melee";
    return `${head}<a class="frame-row" href="#weapon/${slugify(r.name)}">
      ${window.WFImages ? window.WFImages.html(r.name) : ""}
      <span class="frame-name">${escapeHtml(r.name)}</span>
      <span class="frame-tiers muted">${r.ladder && r.ladder.length ? (r.ladder.length === 1 ? `${kindLabel} · 1 build` : `${kindLabel} · God · Budget`) : `${kindLabel} · No ladder yet`}</span>
      ${hideStatus || !r.ladder || !r.ladder.length ? "" : statusPill({ status: r.status })}
    </a>`;
  }).join("");
  root.innerHTML = `${buildsSubnav("weapons")}<h1 class="section-title">Weapons</h1><p class="lead">${lead}</p>
    ${listTools("weapons", "Filter weapons")}
    ${exChips}
    ${wpFiltering ? `<p class="muted small">Showing ${recs.length} of ${all.length} weapons</p>` : ""}
    <div class="frame-list">${rows || noResults("No weapons match that filter.")}</div>`;
}

/* ---------- one Tektolyst Artifact's page ---------- */

function renderArtifactPage() {
  const root = $("artifact-root");
  if (!root) return;
  const rec = artifactRecord(state.artifactSlug);
  if (!rec) {
    root.innerHTML = `<p><a class="back" href="#weapons?class=Artifacts">Back to Artifacts</a></p><h1 class="section-title">Not found</h1><p class="error">That artifact was not found.</p>`;
    return;
  }
  trackRecent({ id: "artifact:" + rec.slug, title: rec.name, href: "#artifact/" + rec.slug, kind: "artifact" });
  const rankList = (ranks) => `<ul class="modlist">${(ranks || []).map((t, i) => `<li>Rank ${i}: ${escapeHtml(t)}</li>`).join("")}</ul>`;
  const cost = (rec.cost || []).map((c) => `${c.amount} ${escapeHtml(c.item)}`).join(", ");
  const src = (rec.sources || []).length
    ? `<ul class="modlist">${rec.sources.map((s) => `<li><b>${escapeHtml(s.place)}</b> — ${escapeHtml(s.detail || s.kind || "")}</li>`).join("")}</ul>`
    : "";
  const backHref = state.wpReturn || "#weapons?class=Artifacts";
  const backLabel = !state.wpReturn || state.wpClass === "Artifacts" ? "Back to Artifacts" : "Back to Weapons";
  root.innerHTML = `<p><a class="back" href="${escapeHtml(backHref)}">${backLabel}</a></p>
    <div class="frame-head">
      ${window.WFImages ? window.WFImages.html(rec.name, "wf-thumb wf-thumb-lg") : ""}
      <h1>${escapeHtml(rec.name)}</h1>
      <button type="button" class="farm-pill" data-farm-item="${escapeHtml(rec.name)}" data-farm-kind="item">Where to Farm</button>
      ${pinButton({ id: "artifact:" + rec.slug, title: rec.name, href: "#artifact/" + rec.slug, kind: "artifact" })}
      ${shareButton(rec.name)}
    </div>
    <p class="lead">${escapeHtml(rec.intro)} A Tektolyst Artifact is a Focus School weapon summoned by the Operator and wielded by the Warframe, with ${escapeHtml(rec.slots)} for Tektolyst mods and arcanes. Buying it unlocks the ${escapeHtml(rec.school)} Tauron Strike and four more Focus nodes in that school.</p>
    <p><em>${escapeHtml(rec.flavor)}</em></p>
    <section class="frame-tier">
      <h3 class="section-title">${escapeHtml(rec.strike.name)}</h3>
      <p class="muted">The ${escapeHtml(rec.school)} Tauron Strike, cast in-mission once charged. Effect by node rank:</p>
      ${rankList(rec.strike.ranks)}
    </section>
    <section class="frame-tier">
      <h3 class="section-title">Focus nodes it unlocks</h3>
      ${(rec.nodes || []).map((n) => `<h4>${escapeHtml(n.name)}</h4>${rankList(n.ranks)}`).join("")}
    </section>
    ${rec.build ? `<section class="frame-tier">
      <h3 class="section-title">God build</h3>
      <p>${statusPill({ status: rec.build.status })}</p>
      <p class="muted">Five Antique Mods at max rank and one Tektolyst Arcane. Antique Mods carry no drain and the artifact's slots have no polarities, so the build is the five mods themselves, chosen for how their school bonuses stack.</p>
      <ul class="modlist">${(rec.build.mods || []).map((m) => `<li><b>${escapeHtml(m.name)}</b> (${escapeHtml(m.school)}) — ${escapeHtml(m.effect)}</li>`).join("")}</ul>
      <p><b>Arcane: ${escapeHtml(rec.build.arcane.name)}</b> — ${escapeHtml(rec.build.arcane.effect)}</p>
    </section>
    ${playGuideHtml(rec.build)}` : ""}
    <section class="frame-tier">
      <h3 class="section-title">Where to Farm</h3>
      <p class="muted">Fastest path: ${escapeHtml(rec.fastest)}. Cost: ${cost}.</p>
      ${src}
      <p><a class="act" href="${escapeHtml(rec.href)}" target="_blank" rel="noopener">Open the wiki page</a></p>
    </section>`;
  if (window.WFImages) window.WFImages.bind(root);
}

/* ---------- one weapon's page ---------- */

/* A catalog weapon has no Forma ladder in the library yet. Its page
   carries the same head as a ladder page, a plain statement that builds
   for it are not in the library yet, and the item body (type line,
   description, base stats, and the full where-to-farm record) that the
   item fallback pages use. No build is invented for it. */
function renderCatalogWeaponPage(root, rec) {
  const slug = slugify(rec.name);
  trackRecent({ id: "weapon:" + slug, title: rec.name, href: "#weapon/" + slug, kind: "weapon" });
  const W2 = window.WFWave2;
  const info = W2 && W2.itemInfoHtml ? W2.itemInfoHtml(rec.name) : "";
  const hasStats = info.includes("Base stats");
  root.innerHTML = `<p><a class="back" href="${escapeHtml(state.wpReturn || "#weapons")}">Back to Weapons</a></p>
    <div class="frame-head">
      ${window.WFImages ? window.WFImages.html(rec.name, "wf-thumb wf-thumb-lg") : ""}
      <h1>${escapeHtml(rec.name)}</h1>
      <button type="button" class="farm-pill" data-farm-item="${escapeHtml(rec.name)}" data-farm-kind="weapon">Where to Farm</button>
      ${pinButton({ id: "weapon:" + slug, title: rec.name, href: "#weapon/" + slug, kind: "weapon" })}
      ${shareButton(rec.name)}
    </div>
    <p class="lead">${escapeHtml(rec.name)} does not have its own Forma ladder in the library yet, so there are no builds for it here yet. ${hasStats ? "Its base stats and where to farm it are below." : "Base stats are not in the library for it yet; where to farm it is below."}</p>
    ${info}`;
  if (window.WFImages) window.WFImages.bind(root);
}

function renderWeaponPage() {
  const root = $("weapon-root");
  if (!root) return;
  const rec = weaponRecord(state.weaponSlug);
  if (!rec) {
    if (renderItemFallback(root, state.weaponSlug, "weapon", "#weapons", "Weapons")) return;
    root.innerHTML = `<p><a class="back" href="${escapeHtml(state.wpReturn || "#weapons")}">Back to Weapons</a></p><h1 class="section-title">Not found</h1><p class="error">That weapon was not found.</p>`;
    return;
  }
  if (!rec.ladder || !rec.ladder.length) { renderCatalogWeaponPage(root, rec); return; }
  if (!window.WFMods || !window.WFMods.buildCard || !(window.WFMods.state && window.WFMods.state.ready)) {
    root.innerHTML = `<p><a class="back" href="${escapeHtml(state.wpReturn || "#weapons")}">Back to Weapons</a></p><p class="muted" role="status">Loading build data…</p>`;
    return;
  }
  const card = window.WFMods.buildCard;
  const wnote = (((window.WFMods.state || {}).wstats || {})[rec.name] || {}).note || "";
  const ladder = rec.ladder;
  const topStep = ladder.length - 1;
  const slug = slugify(rec.name);
  if (state.weaponStepSlug && !stepSlugKnown(state.weaponStepSlug, ladder, null, null)) {
    root.innerHTML = `<p><a class="back" href="${escapeHtml(state.wpReturn || "#weapons")}">Back to Weapons</a></p><h1 class="section-title">Not found</h1><p class="error">That step was not found.</p><p>Open the <a href="#weapon/${slugify(rec.name)}">${escapeHtml(rec.name)} ladder</a> and pick a step from the step row.</p>`;
    return;
  }
  let sel = resolveStepIndex(state.weaponStepSlug, ladder, null, null);
  const stepSlugs = ladderStepSlugs(ladder, null, null);
  state.weaponStep[slug] = sel;
  const selBuild = ladder[sel];
  const isBudget = (b) => /Budget/.test(b.title || "");
  const single = ladder.length === 1;
  const wDiff = (!single && sel !== topStep && !isBudget(selBuild)) ? stepDiff(selBuild, ladder) : "";
  const stepLabel = single ? (selBuild.title || `${selBuild.forma.total} Forma build`)
    : sel === topStep ? "God build"
    : (isBudget(selBuild) ? `${selBuild.forma.total} Forma · Budget build` : `${selBuild.forma.total} Forma build` + (wDiff ? " · " + wDiff : ""));
  const chipLabels = disambiguateLabels(ladder, ladder.map((b, k) => single ? (b.forma.total + " Forma") : k === topStep ? "God" : (isBudget(b) ? "Budget" : (b.forma.total + " Forma"))));
  const chips = ladder.map((b, k) => {
    const step = stepSlugs[k];
    return `<a class="chip" href="${ladderHref("weapon", slug, step)}" data-weapon-step="${k}" aria-pressed="${k === sel ? "true" : "false"}">${chipLabels[k]}${umbraBadge(b)}</a>`;
  }).join("");
  trackRecent({ id: "weapon:" + slug, title: rec.name, href: ladderHref("weapon", slug, stepSlugs[sel]), kind: "weapon" });
  root.innerHTML = `<p><a class="back" href="${escapeHtml(state.wpReturn || "#weapons")}">Back to Weapons</a></p>
    <div class="frame-head">
      ${window.WFImages ? window.WFImages.html(rec.name, "wf-thumb wf-thumb-lg") : ""}
      <h1>${escapeHtml(rec.name)}</h1>
      ${statusPill({ status: rec.status })}
      <button type="button" class="farm-pill" data-farm-item="${escapeHtml(rec.name)}" data-farm-kind="weapon">Where to Farm</button>
      ${pinButton({ id: "weapon:" + slug, title: rec.name, href: "#weapon/" + slug, kind: "weapon" })}
      ${shareButton(rec.name)}
    </div>
    <p class="lead">${single ? `One riven-free build for ${escapeHtml(rec.name)} is in the library — a standalone build, not a full Forma ladder yet. Open it in Build Your Own to edit it in the arsenal.` : `Riven-free builds for ${escapeHtml(rec.name)} at every Forma step, from 0 Forma up to the God build. The Budget build anchors the low steps. Open any step in Build Your Own to edit it in the arsenal.`}</p>
    ${wnote ? `<p>${escapeHtml(wnote)}</p>` : ""}
    <section class="frame-tier">
      <h3 class="section-title">${single ? "Build" : "Forma ladder"}</h3>
      <div class="chips ladder-bar" role="group" aria-label="Forma steps for ${escapeHtml(rec.name)}">${chips}</div>
      <h4 class="ladder-step-title">${escapeHtml(stepLabel)}</h4>
      ${selBuild ? umbraNote(selBuild) : ""}
      ${selBuild ? card(selBuild) : ""}
    </section>
    ${sel === topStep && selBuild && selBuild.guide ? playGuideHtml(selBuild.guide) : ""}
    <div id="weapon-upgrade"></div>`;
  if (window.WFWave2) {
    window.WFWave2.mountUpgrade($("weapon-upgrade"), ladder, sel, (b) => single ? (b.forma.total + " Forma") : /Budget/.test(b.title || "") ? "Budget" : ((b === ladder[ladder.length - 1]) ? "God" : (b.forma.total + " Forma")));
    window.WFWave2.enhanceBuildDom(root);
  }
  if (window.WFImages) window.WFImages.bind(root);
}

const ACTIVITY_COMPANIONS = [
  { name: "Nautilus Prime", note: "Best All-Round and Steel Path activity cards use Nautilus Prime. This companion does not have its own Forma ladder in the library yet." },
  { name: "Diriga", note: "Elite Sanctuary Onslaught uses Diriga. This companion does not have its own Forma ladder in the library yet." },
  { name: "Vasca Kavat", note: "The Guilty activity card uses Vasca Kavat. This companion does not have its own Forma ladder in the library yet." }
];

function companionCatalog() {
  const ladders = companionRecords().map((r) => ({
    name: r.name,
    kind: r.kind,
    ladder: r.ladder,
    status: r.ladder.every((b) => b.status === "Team-reviewed") ? "Team-reviewed" : PENDING,
    reference: false
  }));
  const extra = ACTIVITY_COMPANIONS.filter((c) => !ladders.some((r) => r.name === c.name)).map((c) => ({
    name: c.name, kind: "companion", ladder: [], status: PENDING, reference: true, note: c.note
  }));
  return [...ladders, ...extra].sort((a, b) => a.name.localeCompare(b.name));
}

function companionCatalogRecord(slug) {
  return companionCatalog().find((r) => slugify(r.name) === slug) || companionRecord(slug);
}

function renderCompanions() {
  const root = $("companions-root");
  if (!root) return;
  const recs = companionCatalog().filter((r) => matchesList(r.name, state.listQ.companions));
  let lastLetter = "";
  const rows = recs.map((r) => {
    const letter = r.name.charAt(0).toUpperCase();
    const head = letter !== lastLetter ? `<h3 class="frame-letter" id="cp-letter-${escapeHtml(letter)}">${escapeHtml(letter)}</h3>` : "";
    lastLetter = letter;
    const kindLabel = r.reference ? "Activity companion" : (r.kind === "companionWeapon" ? "Companion weapon" : "Companion");
    return `${head}<a class="frame-row" href="#companion/${slugify(r.name)}">
      ${window.WFImages ? window.WFImages.html(r.name) : ""}
      <span class="frame-name">${escapeHtml(r.name)}</span>
      <span class="frame-tiers muted">${kindLabel}${r.ladder.length ? " · God · Budget" : ""}</span>
    </a>`;
  }).join("");
  root.innerHTML = `${buildsSubnav("companions")}<h1 class="section-title">Companions</h1><p class="lead">Companion ladders for Panzer Vulpaphyla, Venari, Venari Prime, and their claws, plus the activity companions Nautilus Prime, Diriga, and Vasca Kavat.</p>
    ${listTools("companions", "Filter companions")}
    <div class="frame-list">${rows || noResults("No companions match that filter.")}</div>`;
}

function renderCompanionPage() {
  const root = $("companion-root");
  if (!root) return;
  const rec = companionCatalogRecord(state.companionSlug);
  if (!rec) {
    if (renderItemFallback(root, state.companionSlug, "companion", "#companions", "Companions")) return;
    root.innerHTML = `<p><a class="back" href="#companions">Back to Companions</a></p><h1 class="section-title">Not found</h1><p class="error">That companion was not found.</p>`;
    return;
  }
  const slug = slugify(rec.name);
  trackRecent({ id: "companion:" + slug, title: rec.name, href: "#companion/" + slug, kind: "companion" });
  if (!rec.ladder || !rec.ladder.length) {
    const note = (ACTIVITY_COMPANIONS.find((c) => c.name === rec.name) || {}).note || "This companion appears on activity cards.";
    const links = [];
    (state.data.activities || []).forEach((a) => {
      const hit = (build) => build && build.companion && build.companion.name === rec.name;
      if (hit(a.build)) links.push(`<a class="search-hit" href="#activities/${escapeHtml(a.id)}"><span>${escapeHtml(a.name)}</span></a>`);
      (a.subActivities || []).forEach((s) => {
        if (hit(s.build)) links.push(`<a class="search-hit" href="#activities/${escapeHtml(a.id)}/${escapeHtml(s.id)}"><span>${escapeHtml(a.name)} · ${escapeHtml(s.name)}</span></a>`);
      });
    });
    if (state.data.allRound && state.data.allRound.build && state.data.allRound.build.companion && state.data.allRound.build.companion.name === rec.name) {
      links.push(`<a class="search-hit" href="#all-round"><span>Best All-Round</span></a>`);
    }
    root.innerHTML = `<p><a class="back" href="#companions">Back to Companions</a></p>
      <div class="frame-head">${window.WFImages ? window.WFImages.html(rec.name, "wf-thumb wf-thumb-lg") : ""}<h1>${escapeHtml(rec.name)}</h1><button type="button" class="farm-pill" data-farm-item="${escapeHtml(rec.name)}" data-farm-kind="companion">Where to Farm</button>${pinButton({ id: "companion:" + slug, title: rec.name, href: "#companion/" + slug, kind: "companion" })}
      ${shareButton(rec.name)}</div>
      <p class="lead">${escapeHtml(note)}</p>
      <div class="search-list">${links.join("") || "<p class='muted'>No activity card currently lists this companion.</p>"}</div>`;
    return;
  }
  if (!window.WFMods || !window.WFMods.buildCard || !(window.WFMods.state && window.WFMods.state.ready)) {
    root.innerHTML = `<p><a class="back" href="#companions">Back to Companions</a></p><p class="muted" role="status">Loading build data…</p>`;
    return;
  }
  const card = window.WFMods.buildCard;
  const ladder = rec.ladder;
  const topStep = ladder.length - 1;
  if (state.companionStepSlug && !stepSlugKnown(state.companionStepSlug, ladder, null, null)) {
    root.innerHTML = `<p><a class="back" href="#companions">Back to Companions</a></p><h1 class="section-title">Not found</h1><p class="error">That step was not found.</p><p>Open the <a href="#companion/${slugify(rec.name)}">${escapeHtml(rec.name)} ladder</a> and pick a step from the step row.</p>`;
    return;
  }
  let sel = resolveStepIndex(state.companionStepSlug, ladder, null, null);
  const stepSlugs = ladderStepSlugs(ladder, null, null);
  const selBuild = ladder[sel];
  const isBudget = (b) => /Budget/.test(b.title || "");
  const cDiff = (sel !== topStep && !isBudget(selBuild)) ? stepDiff(selBuild, ladder) : "";
  const stepLabel = sel === topStep ? "God build"
    : (isBudget(selBuild) ? `${selBuild.forma.total} Forma · Budget build` : `${selBuild.forma.total} Forma build` + (cDiff ? " · " + cDiff : ""));
  const chipLabels = disambiguateLabels(ladder, ladder.map((b, k) => k === topStep ? "God" : (isBudget(b) ? "Budget" : (b.forma.total + " Forma"))));
  const chips = ladder.map((b, k) => {
    const step = stepSlugs[k];
    return `<a class="chip" href="${ladderHref("companion", slug, step)}" aria-pressed="${k === sel ? "true" : "false"}">${chipLabels[k]}${umbraBadge(b)}</a>`;
  }).join("");
  root.innerHTML = `<p><a class="back" href="#companions">Back to Companions</a></p>
    <div class="frame-head">
      ${window.WFImages ? window.WFImages.html(rec.name, "wf-thumb wf-thumb-lg") : ""}
      <h1>${escapeHtml(rec.name)}</h1>
      ${statusPill({ status: rec.status || PENDING })}
      <button type="button" class="farm-pill" data-farm-item="${escapeHtml(rec.name)}" data-farm-kind="companion">Where to Farm</button>
      ${pinButton({ id: "companion:" + slug, title: rec.name, href: "#companion/" + slug, kind: "companion" })}
      ${shareButton(rec.name)}
    </div>
    <p class="lead">Riven-free builds for ${escapeHtml(rec.name)} at every Forma step, from 0 Forma up to the God build. Companion bodies and claws stay on this ladder page. Build Your Own still covers Warframes and weapons.</p>
    <section class="frame-tier">
      <h3 class="section-title">Forma ladder</h3>
      <div class="chips ladder-bar" role="group" aria-label="Forma steps for ${escapeHtml(rec.name)}">${chips}</div>
      <h4 class="ladder-step-title">${escapeHtml(stepLabel)}</h4>
      ${selBuild ? umbraNote(selBuild) : ""}
      ${selBuild ? card(selBuild) : ""}
    </section>
    <div id="companion-upgrade"></div>`;
  if (window.WFWave2) {
    window.WFWave2.mountUpgrade($("companion-upgrade"), ladder, sel, (b) => /Budget/.test(b.title || "") ? "Budget" : ((b === ladder[ladder.length - 1]) ? "God" : (b.forma.total + " Forma")));
    window.WFWave2.enhanceBuildDom(root);
  }
  if (window.WFImages) window.WFImages.bind(root);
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
      detail.innerHTML = `<button class="back" type="button" data-back>Back to activities</button><h1 class="section-title">Not found</h1><p class="error">That activity was not found.</p>`;
      return;
    }
    detail.innerHTML = renderDetail(activity, found);
    trackRecent({ id: "activity:" + activity.id + (state.subId ? "/" + state.subId : ""), title: found.title, href: "#activities/" + activity.id + (state.subId ? "/" + state.subId : ""), kind: "activity" });
    return;
  }

  browse.classList.remove("hidden");
  detail.classList.add("hidden");
  if (!groupsHost) return;
  const tools = $("activity-tools");
  if (tools) tools.innerHTML = listTools("activities", "Filter activities");
  const all = (state.data.activities || []).filter((a) => matchesList(a.name + " " + (a.group || ""), state.listQ.activities));
  const groupNames = [...(state.data.groups || [])];
  all.forEach((a) => { if (a.group && !groupNames.includes(a.group)) groupNames.push(a.group); });
  groupsHost.innerHTML = groupNames.map((g) => {
    const items = all.filter((a) => a.group === g);
    if (!items.length) return "";
    const letter = g.charAt(0).toUpperCase();
    return `<h3 class="section-title act-group-title" id="ac-letter-${escapeHtml(letter)}">${escapeHtml(g)}</h3><div class="grid">${items.map(activityCard).join("")}</div>`;
  }).join("") || noResults("No activities match that filter.");
}

/* ---------- all-round and weekly ---------- */

function renderAllRound() {
  const root = $("all-round-root");
  if (!root) return;
  root.innerHTML = renderBuildCard("Best All-Round", allRoundFound());
}

function weeklyBuildLine(act, sub) {
  const b = sub ? sub.build : act && act.build;
  if (!act || !isFilledLoadout(b)) return "";
  return `<p class="live-build">Build for this: <strong>${escapeHtml(b.warframe.name)}</strong> · ${escapeHtml(sub ? sub.name : act.name)} build</p>`;
}

function renderWeekly() {
  const root = $("weekly-root");
  if (!root) return;
  const weekly = state.data.weekly;
  const cards = (weekly.items || []).map((item) => {
    const act = item.activityId ? findActivity(item.activityId) : null;
    const body = `<span class="group-tag">This week</span><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.detail)}</p>${item.linkHref ? `<p><a class="act" href="${escapeHtml(item.linkHref)}">${escapeHtml(item.linkText || "Open")}</a></p>` : ""}${weeklyBuildLine(act)}`;
    const expanded = !!(state.weekExpand && state.weekExpand[item.title]);
    const kit = renderSuggestedKit(act, item, expanded ? { collapsed: true, kitKey: item.title } : { limit: 3, collapsed: true, kitKey: item.title });
    const open = item.activityId
      ? `<p class="kit-actions"><button type="button" class="act" data-open="${escapeHtml(item.activityId)}">Open activity card</button></p>`
      : "";
    return `<article class="week-card" data-week="${escapeHtml(item.title)}">${body}${kit}${open}</article>`;
  }).join("");
  const clemQuest = ((window.WFWave2 && window.WFWave2.state && window.WFWave2.state.quests && window.WFWave2.state.quests.quests) || []).find((q) => /Few Words/i.test(q.name || ""));
  const nwAct = findActivity("nightwave");
  const clemParent = findActivity("star-chart-modes");
  const clemSub = clemParent && (clemParent.subActivities || []).find((s) => s.id === "rescue");
  const standingCards = `
    <article class="week-card" data-week="Nightwave">
      <span class="group-tag">Every week</span><h3>Nightwave</h3>
      <p>Nightwave is the weekly challenge track run by Nora Night. Daily and weekly Acts (plus elite weekly Acts) earn Nightwave Standing for the current season's reward track, and each rank also pays season Creds.</p>
      <p>Spend Creds in the Cred Offerings store: Nitain Extract, Vauban's component blueprints, aura mods, weapon skins, and Catalysts and Reactors rotate through it. The season and its offerings change over time; check the Nightwave screen in your Orbiter (or the radio by Navigation) for this week's Acts and store.</p>
      ${weeklyBuildLine(nwAct)}
      ${nwAct ? `<p class="kit-actions"><button type="button" class="act" data-open="nightwave">Open activity card</button></p>` : ""}
    </article>
    <article class="week-card" data-week="Clem">
      <span class="group-tag">Every week</span><h3>Clem</h3>
      <p>${clemQuest ? escapeHtml(clemQuest.description) : "Darvo needs your help again. Save one of his best contractors from Grineer execution."}</p>
      <p>Clem is Darvo's Grineer ally (quest: ${clemQuest ? escapeHtml(clemQuest.name) : "A Man of Few Words"}). After you finish his quest once, Darvo offers a weekly mission at any Relay to rescue Clem again. Finishing it pays a Clem Clone Blueprint, which builds a Clem specter for your gear wheel.</p>
      ${weeklyBuildLine(clemParent, clemSub)}
      ${clemSub ? `<p class="kit-actions"><button type="button" class="act" data-open="star-chart-modes" data-sub="rescue">Open activity card</button></p>` : ""}
    </article>`;
  /* Candidate #39 (owner-approved): the lead carries a live weekly
     countdown (the span ticks from the same reset math as the Live
     page), and the standing cards below now cover every weekly
     reset: Incursions (daily, and the card says so), Kahl, and
     Maroo join Nightwave and Clem. */
  const wkNow = new Date();
  const wkDay = wkNow.getUTCDay();
  const wkAdd = wkDay === 1 ? 7 : ((8 - wkDay) % 7);
  const wkReset = Date.UTC(wkNow.getUTCFullYear(), wkNow.getUTCMonth(), wkNow.getUTCDate() + wkAdd, 0, 0, 0, 0);
  const wkMs = Math.max(0, wkReset - wkNow.getTime());
  const wkTotal = Math.floor(wkMs / 1000);
  const wkD = Math.floor(wkTotal / 86400), wkH = Math.floor((wkTotal % 86400) / 3600), wkM = Math.floor((wkTotal % 3600) / 60), wkS = wkTotal % 60;
  const wkCount = wkD ? `${wkD}d ${wkH}h ${wkM}m ${wkS}s` : wkH ? `${wkH}h ${wkM}m ${wkS}s` : `${wkM}m ${wkS}s`;
  const extraCards = `
    <article class="week-card" data-week="Steel Path Incursions">
      <span class="group-tag">Every day</span><h3>Steel Path Incursions</h3>
      <p>Six Steel Path missions a day pay bonus Steel Essence on top of the normal clear. The set changes at the daily reset, 00:00 UTC, and Teshin's Steel Path Honors store is where the Essence goes.</p>
      ${weeklyBuildLine(findActivity("steel-path"))}
    </article>
    <article class="week-card" data-week="Kahl">
      <span class="group-tag">Every week</span><h3>Kahl — Break Narmer</h3>
      <p>One mission a week playing as Kahl, from Kahl's Garrison, after the Veilbreaker quest. It pays Stock, and Chipper at the garrison trades Stock for Archon mods, Styanax's parts, and an Archon Shard when it rotates in.</p>
    </article>
    <article class="week-card" data-week="Maroo">
      <span class="group-tag">Every week</span><h3>Maroo — Ayatan Treasure Hunt</h3>
      <p>One timed hunt a week from Maroo at Maroo's Bazaar on Mars. Reach the treasure room before the timer ends and the hunt pays an Ayatan sculpture.</p>
    </article>`;
  root.innerHTML = `
    <p class="lead">${escapeHtml(weekly.label)}. Resets ${escapeHtml(weekly.resets)}. ${escapeHtml(weekly.note)} Next weekly reset in <span data-reset="weekly">${wkCount}</span>.</p>
    <div class="week-grid">${cards}${standingCards}${extraCards}</div>`;
}

function renderSaved() {
  const root = $("saved-root");
  if (!root) return;
  const saved = savedList();
  const recent = recentList();
  const row = (item) => `<a class="search-hit" href="${escapeHtml(item.href)}"><span>${escapeHtml(item.title)}</span><span class="muted small">${escapeHtml(item.kind || "")}</span></a>`;
  root.innerHTML = `<h1 class="section-title">Saved</h1>
    <p class="lead">Pinned builds stay in this browser. Recently viewed pages are listed under them.</p>
    <h3 class="section-title">Pinned</h3>
    <div class="search-list">${saved.length ? saved.map(row).join("") : "<p class='muted'>Nothing pinned yet. Use Save on a Warframe, weapon, companion, or activity.</p>"}</div>
    <h3 class="section-title" style="margin-top:22px">Recently viewed</h3>
    <div class="search-list">${recent.length ? recent.map(row).join("") : "<p class='muted'>Open a ladder or activity and it will show up here.</p>"}</div>`;
}

function renderIssuesPage() {
  const root = $("issues-root");
  if (!root || !UI().renderIssues) return;
  /* Candidate C134: the issues list loads with this page, not at
     boot; a loading line shows until it lands, then the page renders
     again with the list in. A failed load settles on the empty list,
     as it always has. */
  if (UI().ensureIssues && UI().issuesLoaded && !UI().issuesLoaded()) {
    UI().ensureIssues().then(() => { if (state.view === "issues") renderIssuesPage(); });
    root.innerHTML = `<p class="muted" role="status">Loading page data…</p>`;
    return;
  }
  const weapons = weaponRecords().map((r) => r.name);
  const companions = companionCatalog().map((r) => r.name);
  root.innerHTML = UI().renderIssues({
    filters: state.issueFilters,
    frames: state.data.frames || [],
    weapons,
    companions
  });
}

/* Candidate C134 (owner-approved, part of the #52 speed work): the
   events list loads on demand, the first time the Events page opens
   or the first search runs, following the same pattern as the wave2
   sets. It fetches at most once; when it lands, the Events page
   re-renders if it is open and the cached search index is dropped so
   events become findable. A failed load settles on state.events =
   null, the same state the old boot load produced on failure, which
   the Events page already shows as its load-error line. */
function ensureEvents() {
  if (state.eventsLoaded) return Promise.resolve();
  if (state.eventsPromise) return state.eventsPromise;
  state.eventsPromise = fetch(window.__dataUrl("data/events.json"), { cache: "force-cache" })
    .then((er) => (er.ok ? er.json() : null))
    .then((next) => {
      state.events = next;
      if (next && window.WFEvents) window.WFEvents.setData(next);
    })
    .catch(() => { state.events = null; })
    .then(() => {
      state.eventsLoaded = true;
      state.searchIndex = null;
      if (state.view === "events") render();
      else if (state.homeQ && (state.view === "home" || state.view === "search")) renderHomeResults();
    });
  return state.eventsPromise;
}

/* Candidate C134: the live feed load starts on the first page that
   shows live data, not at boot. WFLive.load() refreshes the mounted
   sections itself when the data lands, so nothing else waits on it. */
let liveKicked = false;
function ensureLive() {
  if (liveKicked || !window.WFLive) return;
  liveKicked = true;
  window.WFLive.load();
}

/* Candidate C134: the editor's data files (the game data and the stat
   blocks, about 2 MB together) load on the first page that needs
   them — a build detail page or the editor itself — instead of at
   every boot. The detail pages already show their "Loading build
   data…" line until the data lands, and the re-render on arrival is
   the same one the boot load used to trigger; the footer item count
   and the mod rank notes fill in on that re-render, as they always
   have. */
const MODS_VIEWS = ["frame", "weapon", "companion", "loadout", "vehicles", "editor", "find-by-mod"];
let modsPromise = null;
function ensureMods() {
  if (!window.WFMods || !state.data) return Promise.resolve();
  if (!modsPromise) {
    modsPromise = Promise.resolve(window.WFMods.init(state.data)).then(() => render());
  }
  return modsPromise;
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
  /* Candidate C134: the editor data may still be loading (it no
     longer loads at boot); the build opens once it lands. */
  ensureMods().then(() => {
    if (kit && window.WFMods.loadLoadout) window.WFMods.loadLoadout(kit);
    else if (window.WFMods.loadBuild) window.WFMods.loadBuild(frameId);
    const head = (location.hash || "").replace(/^#/, "").split(/[/?]/)[0];
    if (head !== "editor" && head !== "builder") {
      location.hash = "#editor";
    } else {
      const ed = $("mods-root");
      if (ed) ed.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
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

/* Per-route document title: the route name, plus the item name on
   item pages, instead of every route sharing the one static title. */
const ROUTE_TITLES = {
  home: "Warframe Loadouts", search: "Search", builds: "Builds", loadouts: "Loadouts", vehicles: "Vehicle Builds",
  learn: "Understanding the Game", warframes: "Warframes", weapons: "Weapons", companions: "Companions",
  activities: "Activities", events: "Events", "all-round": "Best All-Round", weekly: "This Week",
  editor: "Build Your Own", "find-by-mod": "Find by Mod", saved: "Saved", issues: "Known Issues",
  farming: "Farming", relics: "Relics", mechanics: "Mechanics", live: "Live", codex: "Codex", notfound: "Not Found"
};
function routeTitle() {
  const withItem = (name) => name ? name + " · Warframe Loadouts" : "Warframe Loadouts";
  switch (state.view) {
    case "frame": return withItem((frameRecord(state.frameSlug) || {}).name);
    case "weapon": return withItem((weaponRecord(state.weaponSlug) || {}).name);
    case "companion": return withItem((companionRecord(state.companionSlug) || {}).name);
    case "artifact": return withItem((artifactRecord(state.artifactSlug) || {}).name);
    case "loadout": { const f = frameRecord(state.loadoutSlug); return f ? f.name + " loadout · Warframe Loadouts" : "Loadout · Warframe Loadouts"; }
    case "learn": { const p = LEARN_PAGES.find((x) => x.slug === state.learnSlug); return p ? p.title + " · Warframe Loadouts" : "Understanding the Game · Warframe Loadouts"; }
    case "activities": { const a = state.activityId ? findActivity(state.activityId) : null; return a ? withItem(a.name) : "Activities · Warframe Loadouts"; }
    case "events": { const ev = state.eventId && state.events ? (state.events.events || []).find((x) => x.id === state.eventId) : null; return ev ? withItem(ev.name) : "Events · Warframe Loadouts"; }
    default: { const t = ROUTE_TITLES[state.view]; return !t || state.view === "home" ? "Warframe Loadouts" : t + " · Warframe Loadouts"; }
  }
}

function render() {
  if (state.data) {
    $("patch-pill").textContent = "Patch " + (state.data.meta.patch || "");
    $("footer-disclaimer").textContent = state.data.meta.disclaimer;
    /* Candidate #47 (owner-approved): a Recently updated line in
       the footer, from the data file's own updated stamp and the
       true build count. */
    const fu = $("footer-updated");
    if (fu) {
      const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const parts = String(state.data.meta.updated || "").split("-");
      const stamp = parts.length === 3 ? `${months[Number(parts[1]) - 1] || ""} ${Number(parts[2])}, ${parts[0]}` : (state.data.meta.updated || "");
      const count = (state.data.quickBuilds || []).length;
      fu.textContent = `Recently updated ${stamp} · ${count.toLocaleString("en-US")} builds`;
    }
    /* Candidate #62 (owner-approved): the footer's second line —
       total build and item counts from the data itself, and the
       current hotfix the data is updated for, from the builds file's
       own patch stamp. The item count is the item records the site
       carries (frames, weapons, companions, and the rest), counted
       from the same records the editor loads; it fills in when that
       data lands and is recomputed on every render, never typed. */
    const fc = $("footer-counts");
    if (fc) {
      const patch = state.data.meta.patch || "";
      const itemCount = (window.WFMods && window.WFMods.state && window.WFMods.state.items) ? Object.keys(window.WFMods.state.items).length : 0;
      const count = (state.data.quickBuilds || []).length;
      fc.textContent = itemCount
        ? `${count.toLocaleString("en-US")} builds · ${itemCount.toLocaleString("en-US")} items${patch ? ` · Updated for ${patch}` : ""}`
        : `${count.toLocaleString("en-US")} builds${patch ? ` · Updated for ${patch}` : ""}`;
    }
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
  document.querySelectorAll(".nav-group").forEach((g) => {
    g.classList.toggle("on", !!g.querySelector("a.on"));
  });
  /* Candidate #52 (owner-approved): each page loads only the data it
     needs, the first time it is opened, and shows a loading line while
     it lands. Gated views wait for their sets; the Weekly page's one
     wave2 read (the Clem quest) is graceful without it, so it loads
     in the background and re-renders when it arrives. */
  const WAVE2_NEEDS = {
    farming: ["farming", "drops", "stats"],
    relics: ["relics", "drops"],
    mechanics: ["mechanics"],
    codex: ["enemies", "nodes", "quests", "artifacts", "syndicates", "vendors"],
    frame: ["drops", "stats"],
    weapon: ["drops", "stats"],
    companion: ["drops", "stats"],
    loadout: ["drops", "stats"],
    artifact: ["artifacts", "drops", "stats"]
  };
  const WAVE2_ROOTS = { farming: "farming-root", relics: "relics-root", mechanics: "mechanics-root", codex: "codex-root", frame: "frame-root", weapon: "weapon-root", companion: "companion-root", loadout: "loadout-root", artifact: "artifact-root" };
  if (window.WFWave2 && window.WFWave2.ensure && state.data) {
    if (state.view === "weekly" && !window.WFWave2.isLoaded("quests")) {
      window.WFWave2.ensure("quests").then(() => { if (state.view === "weekly") render(); });
    }
    const needs = WAVE2_NEEDS[state.view];
    if (needs && needs.some((n) => !window.WFWave2.isLoaded(n))) {
      window.WFWave2.ensure(...needs).then(() => render());
      const rootEl = $(WAVE2_ROOTS[state.view]);
      if (rootEl) rootEl.innerHTML = `<p class="muted" role="status">Loading page data…</p>`;
      return;
    }
    if ((state.view === "frame" || state.view === "weapon" || state.view === "companion" || state.view === "loadout") && !state.playguides && !state.playguidesLoading) {
      state.playguidesLoading = true;
      fetch(window.__dataUrl("playguides.json"), { cache: "force-cache" }).then((pr) => pr.ok ? pr.json() : null).then((pg) => {
        state.playguides = pg;
        state.playguidesLoading = false;
        if (state.view === "frame" || state.view === "weapon" || state.view === "companion" || state.view === "loadout") render();
      }).catch(() => { state.playguidesLoading = false; });
    }
  }
  /* Candidate C134: a build detail page or the editor starts the
     editor data load on first open; those pages show their loading
     line until it lands. */
  if (state.data && MODS_VIEWS.includes(state.view)) ensureMods();
  document.querySelectorAll("[data-bottom]").forEach((a) => {
    const key = a.dataset.bottom;
    const on = key === "home" ? (state.view === "home" || state.view === "search")
      : key === "search" ? state.view === "search"
      : key === "weekly" ? state.view === "weekly"
      : key === "saved" ? state.view === "saved"
      : false;
    a.classList.toggle("on", on);
  });
  document.title = routeTitle();
  if (!state.data) return;
  if (window.WFLive && window.WFLive.setActivities) window.WFLive.setActivities(state.data.activities);
  if (window.WFLive && (state.view === "home" || state.view === "weekly" || state.view === "live")) ensureLive();
  if (window.WFLive) window.WFLive.mount(["home-live", "weekly-live"], state.data.weekly);
  /* Candidate C134: the Events page waits for its own list the same
     way the wave2 pages wait for theirs — a loading line, then the
     page renders when the list lands (ensureEvents re-renders). */
  if (state.view === "events" && !state.eventsLoaded) {
    ensureEvents();
    const evRoot = $("events-root");
    if (evRoot) evRoot.innerHTML = `<p class="muted" role="status">Loading page data…</p>`;
    return;
  }
  if (state.view === "home" || state.view === "search") renderHomeResults();
  else if (state.view === "builds") renderBuildsHub();
  else if (state.view === "loadouts") renderLoadouts();
  else if (state.view === "loadout") renderLoadoutPage();
  else if (state.view === "vehicles") renderVehicles();
  else if (state.view === "learn") renderLearn();
  else if (state.view === "warframes") renderWarframes();
  else if (state.view === "frame") renderFramePage();
  else if (state.view === "weapons") renderWeapons();
  else if (state.view === "weapon") renderWeaponPage();
  else if (state.view === "artifact") renderArtifactPage();
  else if (state.view === "companions") renderCompanions();
  else if (state.view === "companion") renderCompanionPage();
  else if (state.view === "activities") renderActivities();
  else if (state.view === "events") renderEvents();
  else if (state.view === "all-round") renderAllRound();
  else if (state.view === "weekly") renderWeekly();
  else if (state.view === "saved") renderSaved();
  else if (state.view === "issues") renderIssuesPage();
  else if (state.view === "farming" && window.WFWave2) window.WFWave2.renderFarming({ jump: state.farmingSlug, q: state.farmingSlug ? "" : undefined });
  else if (state.view === "relics" && window.WFWave2) window.WFWave2.renderRelics({ jump: state.relicSlug, q: state.relicSlug ? "" : undefined });
  else if (state.view === "mechanics" && window.WFWave2) window.WFWave2.renderMechanics({ jump: state.mechanicsSlug });
  else if (state.view === "codex" && window.WFWave2) window.WFWave2.renderCodex({ jump: state.codexSlug });
  else if (state.view === "live" && window.WFLive) window.WFLive.renderLivePage();
  else if (state.view === "find-by-mod" && window.WFMods) window.WFMods.render({ rebuild: true });
  else if (state.view === "editor" && window.WFMods) window.WFMods.render();
  if (window.WFWave2) {
    window.WFWave2.enhanceBuildDom(document.getElementById("main"));
  }
  if (window.WFImages) window.WFImages.bind(document);
  /* Candidate #25 (owner-approved): on a ladder page the document
     title names the exact step on screen, not just the item, so
     screen readers announce the right page and every step is its
     own entry in the browser history list. The step title is read
     back from the rendered page, so it always matches what is
     shown, tied-step differences included. */
  if (state.view === "frame" || state.view === "weapon" || state.view === "companion" || state.view === "loadout") {
    const stepEl = document.querySelector(".ladder-step-title");
    const stepText = stepEl ? stepEl.textContent.trim() : "";
    if (stepText) {
      const base = routeTitle().replace(/ · Warframe Loadouts$/, "");
      document.title = base + " · " + stepText + " · Warframe Loadouts";
    }
  }
}

async function init() {
  try {
    if (window.WFUI) await window.WFUI.load();
    if (window.WFImages) await window.WFImages.load();
    /* Candidate #52 (owner-approved): the wave2 data files no longer
       load at boot. Each page pulls the sets it needs on first open
       (see the gate in render()); search and the drawers load what
       they need the same way. */
    const res = await fetch(window.__dataUrl("builds.json"), { cache: "force-cache" });
    if (!res.ok) throw new Error("the server answered " + res.status);
    state.data = await res.json();
  } catch (err) {
    $("boot-error").classList.remove("hidden");
    $("boot-error").textContent = "Could not load the build data. Check your connection and reload the page. (" + err.message + ")";
    return;
  }
  /* Candidate C134 (owner-approved, part of the #52 speed work): the
     events list no longer loads at boot. The Events page pulls it the
     first time it opens and the first search starts the load too (see
     ensureEvents()); state.events stays null until then, which the
     page title lookup already treats as "no list yet". */
  /* Play guides load on the first build page that needs them (see
     render()); state.playguides stays null until then, which the
     guide lookup already treats as "no guide on file". */
  UI().bindModals();
  if (window.WFWave2) window.WFWave2.bind();
  if (window.WFLive) {
    window.WFLive.bind();
    /* Candidate C134 (owner-approved, part of the #52 speed work): the
       live feed no longer loads at boot. The first page that shows
       live data (Home, This Week, Live Timers) starts the load through
       ensureLive() in render(); the sections show their saved-snapshot
       fallback until it lands, then refresh themselves. */
  }
  readRoute();
  const evFilters = $("events-filters");
  if (evFilters) {
    UI().bindFilterBar(evFilters, "events", (f, src) => {
      UI().writeHash("events", state.eventId);
      if (state.view === "events") renderEvents({ rebuild: src !== "input" });
    });
  }
  const searchForm = $("global-search-form");
  const searchInput = $("global-search-input");
  if (searchForm && searchInput) {
    searchForm.addEventListener("submit", (event) => {
      event.preventDefault();
      state.homeQ = searchInput.value;
      jumpTopSearch();
    });
    searchInput.addEventListener("input", () => {
      if (state.homeQ !== searchInput.value) state.searchExpanded = {};
      state.homeQ = searchInput.value;
      renderHomeResults();
    });
    searchInput.addEventListener("focus", () => {
      if (state.homeQ) renderHomeResults();
    });
    searchInput.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const hits = dropHits();
        if (!hits.length) return;
        event.preventDefault();
        setSearchActive(searchActiveIndex + (event.key === "ArrowDown" ? 1 : -1), hits);
      } else if (event.key === "Enter") {
        const hits = dropHits();
        if (searchActiveIndex >= 0 && hits[searchActiveIndex]) {
          event.preventDefault();
          const el = hits[searchActiveIndex];
          hideSearchDrop();
          el.click();
        }
      } else if (event.key === "Escape") {
        hideSearchDrop();
        setSearchActive(-1, dropHits());
      }
    });
    /* Search shortcut (G80): on a keyboard, "/" or Ctrl+K jumps
       straight into the search box, and the box shows that hint.
       The shortcut steps aside while the reader is typing in
       another field or has a dialog open, so it never steals a
       keystroke meant for something else. */
    document.addEventListener("keydown", (event) => {
      if (event.altKey) return;
      const target = event.target;
      const typing = !!(target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable));
      const dialogOpen = !!document.querySelector("[role=\"dialog\"]:not([hidden])");
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "k") {
        if (dialogOpen) return;
        event.preventDefault();
        searchInput.focus();
        searchInput.select();
      } else if (event.key === "/" && !typing && !event.ctrlKey && !event.metaKey) {
        if (dialogOpen) return;
        event.preventDefault();
        searchInput.focus();
        searchInput.select();
      }
    });
  }
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".global-search")) {
      const drop = $("global-search-drop");
      if (drop) drop.classList.add("hidden");
    }
  });
  /* Nav dropdowns (candidate #1, the owner's own form): a tap on a
     group button opens its menu and closes the others; a tap anywhere
     else, a tap on a menu link, or Escape closes them. On a PC the
     menus also open on hover, through the stylesheet alone. */
  const closeNavMenus = () => {
    document.querySelectorAll(".nav-group.open").forEach((g) => {
      g.classList.remove("open");
      const btn = g.querySelector(".nav-group-btn");
      if (btn) btn.setAttribute("aria-expanded", "false");
    });
  };
  document.addEventListener("click", (event) => {
    const btn = event.target.closest(".nav-group-btn");
    if (btn) {
      const group = btn.closest(".nav-group");
      const wasOpen = group.classList.contains("open");
      closeNavMenus();
      if (!wasOpen) {
        group.classList.add("open");
        btn.setAttribute("aria-expanded", "true");
      }
      return;
    }
    if (!event.target.closest(".nav-menu")) closeNavMenus();
    else closeNavMenus();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeNavMenus();
  });
  document.body.addEventListener("click", (event) => {
    const showAll = event.target.closest("[data-search-showall]");
    if (showAll) {
      state.searchExpanded[showAll.dataset.searchShowall] = true;
      renderHomeResults();
      return;
    }
    if (event.target.closest("[data-open-help]")) {
      UI().openModal("app-modal", UI().renderHelp(), "help-title");
      return;
    }
    if (event.target.closest("[data-open-issues]")) {
      go("#issues");
      return;
    }
    const pin = event.target.closest("[data-pin]");
    if (pin) {
      event.preventDefault();
      event.stopPropagation();
      toggleSaved({ id: pin.dataset.pin, title: pin.dataset.pinTitle, href: pin.dataset.pinHref, kind: pin.dataset.pinKind });
      render();
      return;
    }
    const share = event.target.closest("[data-share]");
    if (share) {
      event.preventDefault();
      const url = location.href;
      const shareTitle = share.dataset.shareTitle || document.title;
      if (navigator.share) {
        navigator.share({ title: shareTitle, url }).catch(() => {});
      } else if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(() => {
          share.textContent = "Link copied";
          setTimeout(() => { share.textContent = "Share"; }, 2000);
        }, () => { window.prompt("Copy this link:", url); });
      } else {
        window.prompt("Copy this link:", url);
      }
      return;
    }
    const seeAll = event.target.closest("[data-see-all-kits]");
    if (seeAll) {
      state.weekExpand = state.weekExpand || {};
      state.weekExpand[seeAll.dataset.seeAllKits] = true;
      renderWeekly();
      return;
    }
    const issueType = event.target.closest("[data-issue-type]");
    if (issueType) {
      state.issueFilters.type = issueType.dataset.issueType || "";
      renderIssuesPage();
      return;
    }
    const issueStatus = event.target.closest("[data-issue-status]");
    if (issueStatus) {
      state.issueFilters.status = issueStatus.dataset.issueStatus || "";
      renderIssuesPage();
      return;
    }
    const az = event.target.closest("[data-az]");
    if (az) {
      const prefix = { warframes: "wf-letter-", weapons: "wp-letter-", companions: "cp-letter-", activities: "ac-letter-", farming: "fm-letter-", loadouts: "lo-letter-", hubloadouts: "hub-letter-" }[az.dataset.azList];
      const target = prefix ? document.getElementById(prefix + az.dataset.az) : null;
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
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
    const bs = event.target.closest("[data-build-status]");
    if (bs) {
      state.buildStatus = bs.dataset.buildStatus || "";
      renderBuildsHub();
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
    const wx = event.target.closest("[data-wp-class]");
    if (wx) {
      state.wpClass = wx.dataset.wpClass || "";
      renderWeapons();
      return;
    }
    const whb = event.target.closest("[data-wp-has-builds]");
    if (whb) {
      state.wpHasBuilds = !state.wpHasBuilds;
      if (state.wpClass === "Artifacts") state.wpClass = "";
      renderWeapons();
      return;
    }
    const ls = event.target.closest("[data-ladder-step]");
    if (ls && state.frameSlug && ls.tagName === "BUTTON") {
      state.frameStep[state.frameSlug] = parseInt(ls.dataset.ladderStep, 10) || 0;
      renderFramePage();
      return;
    }
    const ws = event.target.closest("[data-weapon-step]");
    if (ws && state.weaponSlug && ws.tagName === "BUTTON") {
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
  document.body.addEventListener("input", (event) => {
    const list = event.target.closest("[data-list-filter]");
    if (list) {
      state.listQ[list.dataset.listFilter] = list.value;
      const pos = list.selectionStart;
      render();
      const again = document.querySelector(`[data-list-filter="${list.dataset.listFilter}"]`);
      if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (e) { /* */ } }
      return;
    }
    if (event.target.matches("[data-issue-q]")) {
      state.issueFilters.q = event.target.value;
      const pos = event.target.selectionStart;
      renderIssuesPage();
      const again = $("issues-search");
      if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (e) { /* */ } }
    }
  });
  window.addEventListener("hashchange", () => {
    hideSearchDrop();
    readRoute();
    render();
    $("main").focus({ preventScroll: true });
    window.scrollTo(0, 0);
    if (state.view === "search") {
      const input = $("global-search-input");
      if (input) input.focus();
    }
  });
  render();
  /* Candidate C134: the editor data load that used to start here, on
     every boot, now starts on the first page that needs it (see
     ensureMods()). */
}

init();
