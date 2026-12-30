/* Events tab for Warframe Loadouts v2. Data: data/events.json. Loadouts reuse the riven-free Quick Builds. */
(function (root) {
  "use strict";
  const esc = (t) => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const LOADOUT_LABELS = {
    library: "Quick Build loadout",
    dedicated: "Event loadout",
    forced: "Forced event weapons",
    vehicle: "Archwing only",
    none: "No combat loadout"
  };
  const MAX_KITS = 3;
  const EMPTY_TEXT = "No build for this slot yet";
  let data = null;
  let scrolledFor = null;

  function slug(text) { return String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }

  function setData(next) { data = next; }

  function hay(ev) {
    const forced = ev.loadout && ev.loadout.slots
      ? Object.values(ev.loadout.slots).map((s) => [s.item, s.note, s.locked].join(" ")).join(" ")
      : "";
    return [ev.name, ev.kind, ev.group, ev.summary, ev.what, (ev.how || []).join(" "), (ev.rewards || []).join(" "),
      (ev.tips || []).join(" "), ev.whenText, (ev.months || []).join(" "), forced,
      (ev.loadout && ev.loadout.fitModes || []).join(" "), LOADOUT_LABELS[ev.loadout && ev.loadout.kind] || ""].join(" ").toLowerCase();
  }

  function matches(ev, f) {
    if (f.q && !hay(ev).includes(f.q.toLowerCase())) return false;
    if (f.group && ev.group !== f.group) return false;
    if (f.kind && ev.kind !== f.kind) return false;
    if (f.month) {
      if (f.month === "none") { if ((ev.months || []).length) return false; }
      else if (!(ev.months || []).includes(f.month)) return false;
    }
    if (f.loadout && (ev.loadout && ev.loadout.kind) !== f.loadout) return false;
    return true;
  }

  function monthOptions() {
    return MONTHS.map((m) => ({ value: m, label: m })).concat([{ value: "none", label: "No set month" }]);
  }
  function kindOptions() {
    const out = [];
    (data.events || []).forEach((e) => { if (!out.includes(e.kind)) out.push(e.kind); });
    return out;
  }
  function loadoutOptions() {
    return Object.keys(LOADOUT_LABELS).map((k) => ({ value: k, label: LOADOUT_LABELS[k] }));
  }

  /* ---------- kits from the Quick Build library ---------- */
  function pickKits(ev, h) {
    const lo = ev.loadout || {};
    const builds = h.state.data.quickBuilds || [];
    const order = { exact: 0, also: 1, related: 2 };
    const byFrame = new Map();
    (lo.fitModes || []).forEach((mode, i) => {
      const listed = h.UI().listFittingKits(builds, { id: slug(mode), name: mode, summary: "", flags: [] }, null, null);
      listed.kits.forEach((kit) => {
        const key = kit.frame && kit.frame.id;
        if (!key) return;
        const rec = byFrame.get(key) || { kit, hits: [], best: 9, score: 0 };
        rec.hits.push(mode);
        rec.best = Math.min(rec.best, order[kit.reason] == null ? 9 : order[kit.reason]);
        rec.score = Math.max(rec.score, kit.score || 0);
        byFrame.set(key, rec);
      });
    });
    const ranked = [...byFrame.values()].sort((a, b) =>
      (b.hits.length - a.hits.length) || (a.best - b.best) || (b.score - a.score));
    const total = ranked.length;
    const picked = ranked.slice(0, MAX_KITS).map((rec) => {
      const kit = Object.assign({}, rec.kit);
      kit.vehicleSlots = (lo.vehicles || []).map((name) => ({ name, build: null, origin: null }));
      kit.eventModes = rec.hits;
      return kit;
    });
    return { kits: picked, total, ranked };
  }

  /* ---------- slot builders ---------- */
  function forcedSlot(label, kind, spec) {
    const mods = spec.mods ? `<p class="muted">${esc(spec.mods)}</p>` : "";
    return `<article class="loadout-slot is-forced" data-slot="${esc(kind)}" data-forced="${esc(spec.item)}">
      <h4>${esc(label)}: ${esc(spec.item)}</h4>
      <p class="muted small">Forced by the event</p>
      <p>${esc(spec.note || "")}</p>${mods}
    </article>`;
  }
  function lockedSlot(label, kind, text) {
    return `<article class="loadout-slot is-locked" data-slot="${esc(kind)}" data-locked="1">
      <h4>${esc(label)}</h4>
      <p class="muted">${esc(text)}</p>
    </article>`;
  }

  function shell(h, title, tag, status, summary, sections, open) {
    const bodyId = h.nextLoadoutId("loadout");
    return `<article class="loadout-card" data-loadout data-event-loadout>
      <div class="loadout-card-head">
        <button type="button" class="loadout-toggle" id="${bodyId}-btn" data-loadout-toggle aria-expanded="${open ? "true" : "false"}" aria-controls="${bodyId}">
          <span class="loadout-title">${esc(title)}</span>
          <span class="loadout-state">${open ? "Collapse" : "Expand"}</span>
        </button>
        ${tag ? `<span class="tag-source">${esc(tag)}</span>` : ""}
        ${status}
      </div>
      ${summary ? `<p class="muted loadout-summary">${esc(summary)}</p>` : ""}
      <div id="${bodyId}" class="loadout-body"${open ? "" : " hidden"}>${sections}</div>
    </article>`;
  }

  function vehicleHtml(h, names, open) {
    if (!names || !names.length) return "";
    const slots = names.map((name) => h.renderSlot(name, { build: null }, name)).join("");
    return h.renderSection("Vehicles", `<div class="kit-grid">${slots}</div>`, { expanded: open, key: "vehicles" });
  }

  function renderForced(ev, h) {
    const lo = ev.loadout;
    const s = lo.slots;
    const weapons = forcedSlot("Primary", "primary", s.primary) + forcedSlot("Secondary", "secondary", s.secondary) + forcedSlot("Melee", "melee", s.melee);
    const companions = lockedSlot("Companion", "companion", s.companion.locked) + lockedSlot("Companion weapon", "companion-weapon", s.companionWeapon.locked);
    const sections =
      h.renderSection("Warframe", forcedSlot("Warframe", "warframe", s.warframe), { expanded: true, key: "warframe" }) +
      h.renderSection("Weapons", `<div class="kit-grid">${weapons}</div>`, { expanded: true, key: "weapons" }) +
      h.renderSection("Companion", `<div class="kit-grid">${companions}</div>`, { expanded: true, key: "companion" }) +
      vehicleHtml(h, lo.vehicles, true);
    const summary = "Primary: " + s.primary.item + " · Secondary: " + s.secondary.item + " · Melee: " + s.melee.item;
    return `<p class="kit-intro">${esc(lo.intro || "")}</p>` + shell(h, ev.name + " forced loadout", "Forced by the event", h.statusPill({ status: ev.status }), summary, sections, true);
  }

  function renderVehicleOnly(ev, h) {
    const lo = ev.loadout;
    const note = lo.groundNote || "";
    const one = (label, kind) => lockedSlot(label, kind, note);
    const sections =
      h.renderSection("Warframe", one("Warframe", "warframe"), { expanded: true, key: "warframe" }) +
      h.renderSection("Weapons", `<div class="kit-grid">${one("Primary", "primary")}${one("Secondary", "secondary")}${one("Melee", "melee")}</div>`, { expanded: true, key: "weapons" }) +
      h.renderSection("Companion", `<div class="kit-grid">${one("Companion", "companion")}${one("Companion weapon", "companion-weapon")}</div>`, { expanded: true, key: "companion" }) +
      vehicleHtml(h, lo.vehicles, true);
    return shell(h, ev.name + " loadout", "Archwing mission", h.statusPill({ status: ev.status }), "Vehicles: " + (lo.vehicles || []).join(", "), sections, true);
  }

  function renderLibrary(ev, h) {
    const lo = ev.loadout;
    const picked = pickKits(ev, h);
    const modesText = (lo.fitModes || []).join(", ");
    if (!picked.kits.length) {
      const empty = h.UI().emptyLoadout({ id: slug(ev.id), name: ev.name, kind: "combat" });
      empty.vehicleSlots = (lo.vehicles || []).map((name) => ({ name, build: null, origin: null }));
      return `<p class="kit-intro">${esc(lo.why || "")}</p><p class="muted">No riven-free Quick Build lists ${esc(modesText)} yet.</p>` + h.renderLoadoutCard(empty, { expanded: true, ctx: { id: ev.id, name: ev.name } });
    }
    const shownText = picked.total > picked.kits.length
      ? `${picked.total} riven-free Quick Builds fit. Showing the ${picked.kits.length} that match the most modes (${modesText}), newest first when tied.`
      : `${picked.total} riven-free Quick Build${picked.total === 1 ? "" : "s"} fit (${modesText}).`;
    const cards = picked.kits.map((kit, i) => {
      const card = h.renderLoadoutCard(kit, { expanded: i === 0, ctx: { id: ev.id, name: ev.name } });
      const fit = kit.eventModes && kit.eventModes.length ? `<p class="muted small event-fit">Matches: ${esc(kit.eventModes.join(", "))}</p>` : "";
      return card + fit;
    }).join("");
    return `<section class="suggested-kit event-kits" data-kit="event" data-count="${picked.total}">
      <p class="kit-intro">${esc(lo.why || "")}</p>
      <p class="kit-intro">${esc(shownText)}</p>
      ${cards}
    </section>`;
  }

  function renderDedicated(ev, h) {
    const b = ev.build;
    if (!b || typeof root.renderFilledLoadout !== "function") return renderLibrary(ev, h);
    const lead = ev.id === "fomorian-sabotage" && b.vehicles && b.vehicles.archwing ? b.vehicles.archwing.name : b.warframe.name;
    const found = {
      title: lead + " · " + ev.name,
      build: b,
      flags: (ev.loadout && ev.loadout.fitModes) || [],
      summary: b.role || "",
      activity: { id: ev.id, name: ev.name, group: "Events" }
    };
    let html = root.renderFilledLoadout(ev.name + " loadout", found, { expanded: true });
    html = html.split('data-guide-activity="' + ev.id + '"').join('data-event-guide="' + ev.id + '"');
    const intro = ev.loadout && ev.loadout.why ? `<p class="kit-intro">${esc(ev.loadout.why)}</p>` : "";
    return intro + html;
  }

  function renderNone(ev) {
    return `<p class="kit-intro" data-no-loadout>${esc(ev.loadout.reason || "")}</p>`;
  }

  function loadoutHtml(ev, h) {
    const kind = ev.loadout && ev.loadout.kind;
    if (kind === "forced") return renderForced(ev, h);
    if (kind === "vehicle") return renderVehicleOnly(ev, h);
    if (kind === "dedicated") return renderDedicated(ev, h);
    if (kind === "library") return renderLibrary(ev, h);
    return renderNone(ev);
  }

  function list(items, cls) {
    return items && items.length ? `<ul class="${cls || "event-list-items"}">${items.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : "";
  }

  /* Candidate #90 (owner-approved, narrow form): tick boxes on an
     event's reward list, saved in the reader's own browser only —
     nothing leaves the device, no account, no export. The reward
     lines are prose, so each line gets one box; the saved state is
     keyed by the event and the line itself. */
  const REWARD_TICKS_KEY = "wf-event-reward-ticks";
  function rewardTicks() {
    try { return JSON.parse(window.localStorage.getItem(REWARD_TICKS_KEY) || "{}") || {}; } catch (e) { return {}; }
  }
  function rewardList(ev) {
    const items = ev.rewards || [];
    if (!items.length) return "";
    const saved = rewardTicks();
    return `<ul class="event-list-items reward-list">${items.map((t) => {
      const key = ev.id + "::" + t;
      const on = !!saved[key];
      return `<li><label class="reward-tick"><input type="checkbox" data-reward-tick="${esc(key)}"${on ? " checked" : ""}> <span${on ? ` class="tick-done"` : ""}>${esc(t)}</span></label></li>`;
    }).join("")}</ul>`;
  }

  function renderCard(ev, h, open) {
    const bodyId = "event-body-" + ev.id;
    const monthsText = (ev.months || []).length ? ev.months.join(", ") : "No set month";
    const how = `<p>${esc(ev.what)}</p>${list(ev.how)}`;
    const tips = ev.tips && ev.tips.length ? h.renderSection("Wiki tips", list(ev.tips), { expanded: true, key: "tips" }) : "";
    const sections =
      h.renderSection("When it runs", `<p>${esc(ev.whenText)}</p>`, { expanded: true, key: "when" }) +
      h.renderSection("What it is and how it works", how, { expanded: true, key: "how" }) +
      h.renderSection("Rewards worth farming", rewardList(ev), { expanded: true, key: "rewards" }) +
      tips +
      h.renderSection("Loadout", loadoutHtml(ev, h), { expanded: true, key: "loadout" });
    return `<article class="event-card" data-event="${esc(ev.id)}" data-event-kind="${esc(ev.kind)}" data-loadout-kind="${esc(ev.loadout && ev.loadout.kind)}">
      <div class="event-head">
        <span class="group-tag">${esc(ev.group)} · ${esc(ev.kind)}${ev.cycle ? ` · ${esc(ev.cycle)}` : ""}</span>
        <button type="button" class="loadout-toggle event-toggle" id="${bodyId}-btn" data-loadout-toggle aria-expanded="${open ? "true" : "false"}" aria-controls="${bodyId}">
          <span class="loadout-title">${esc(ev.name)}</span>
          <span class="loadout-state">${open ? "Collapse" : "Expand"}</span>
        </button>
        ${h.statusPill({ status: ev.status })}
        <!-- Candidate #117 (owner-approved): the event's own address, to share or bookmark. -->
        <a class="act sm" href="#events/${esc(ev.id)}">Link to this event</a>
      </div>
      <p class="event-summary">${esc(ev.summary)}</p>
      <p class="muted small event-months">Typical months: ${esc(monthsText)} · ${esc(LOADOUT_LABELS[ev.loadout && ev.loadout.kind] || "")}</p>
      <div id="${bodyId}" class="event-body"${open ? "" : " hidden"}>${sections}</div>
    </article>`;
  }

  function render(opts, h) {
    const rootEl = h.$("events-root");
    const wrap = h.$("events-filters");
    if (!rootEl) return;
    if (!data) {
      rootEl.innerHTML = `<p class="error">Could not load the events list. Serve this folder over http and reload.</p>`;
      return;
    }
    const f = h.UI().getFilters("events");
    const all = data.events || [];
    /* Candidate #117 (owner-approved): every event has its own
       address, #events/<id>, following the same pattern as the
       activity and item pages. An address naming an event opens the
       page straight on it: its card stays in the list even when the
       filters would hide it, it renders expanded, and the page
       scrolls to it (below). */
    const target = h.state && h.state.eventId ? all.find((ev) => ev.id === h.state.eventId) || null : null;
    const items = all.filter((ev) => matches(ev, f) || (target && ev.id === target.id));
    if (wrap && ((opts && opts.rebuild) || !wrap.dataset.ready)) {
      const chips = `<div class="chips" id="event-group-chips" aria-label="Filter by group">${["All"].concat(data.groups || []).map((g) => h.UI().chip("group", g === "All" ? "" : g, f.group || "", g)).join("")}</div>`;
      wrap.innerHTML = h.UI().filterBar({
        label: "Search events",
        searchId: "events-search",
        placeholder: "Search events",
        filters: f,
        shown: items.length,
        total: all.length,
        controls: chips
      });
      wrap.dataset.ready = "1";
    } else if (wrap) {
      h.UI().syncFilterMeta(wrap, items.length, all.length, f);
    }
    const open = items.length > 0 && items.length <= 2;
    const cards = items.map((ev) => renderCard(ev, h, open || (target && ev.id === target.id))).join("");
    const bar = items.length ? `<div class="loadout-all-bar">
        <button type="button" class="act loadout-all" data-expand-all>Expand all</button>
        <button type="button" class="act loadout-all" data-collapse-all>Collapse all</button>
      </div>` : "";
    rootEl.innerHTML = `<p class="lead">${esc(data.lead || "")}</p>
      <p class="muted event-note">${esc(data.oneOffNote || "")}</p>
      <p class="muted event-note">${esc(data.loadoutNote || "")}</p>
      <div class="event-list loadout-root">${bar}${cards || h.noResults("No events match that filter. Try Clear filters, or search a different name, reward, or weapon.")}</div>`;
    /* #117, continued: scroll to the named event's card, once per
       address, so re-renders from filter typing do not yank the page
       around. The scroll waits a frame because the route-change
       handler scrolls to the top right after rendering. */
    if (target) {
      if (scrolledFor !== target.id) {
        scrolledFor = target.id;
        const card = rootEl.querySelector(`[data-event="${target.id}"]`);
        if (card && card.scrollIntoView) {
          if (window.requestAnimationFrame) window.requestAnimationFrame(() => { if (card.isConnected) card.scrollIntoView({ block: "start" }); });
          else card.scrollIntoView({ block: "start" });
        }
      }
    } else {
      scrolledFor = null;
    }
  }

  /* The guide button inside a dedicated event loadout carries the event id,
     which is not an activity id: answer it here with the event's own build. */
  document.addEventListener("click", function (e) {
    const btn = e.target && e.target.closest ? e.target.closest("[data-event-guide]") : null;
    if (!btn || !data) return;
    const ev = (data.events || []).find((x) => x.id === btn.getAttribute("data-event-guide"));
    if (!ev || !ev.build) return;
    const ui = root.WFUI;
    if (!ui || typeof ui.renderActivityGuide !== "function" || typeof ui.openModal !== "function") return;
    const b = ev.build;
    const lead = ev.id === "fomorian-sabotage" && b.vehicles && b.vehicles.archwing ? b.vehicles.archwing.name : b.warframe.name;
    const act = { id: ev.id, name: ev.name, group: "Events", summary: ev.summary || "" };
    const found = { title: lead + " · " + ev.name, build: b, flags: (ev.loadout && ev.loadout.fitModes) || [], summary: b.role || "", activity: act };
    ui.openModal("app-modal", ui.renderActivityGuide(act, found), "guide-title");
  });

  document.addEventListener("change", (event) => {
    const box = event.target.closest ? event.target.closest("[data-reward-tick]") : null;
    if (!box) return;
    try {
      const saved = rewardTicks();
      if (box.checked) saved[box.getAttribute("data-reward-tick")] = 1;
      else delete saved[box.getAttribute("data-reward-tick")];
      window.localStorage.setItem(REWARD_TICKS_KEY, JSON.stringify(saved));
      const span = box.closest("label") ? box.closest("label").querySelector("span") : null;
      if (span) span.classList.toggle("tick-done", box.checked);
    } catch (e) { /* storage unavailable: the box still ticks for this view */ }
  });

  root.WFEvents = { setData, render, matches, pickKits, MAX_KITS, EMPTY_TEXT, LOADOUT_LABELS };
})(typeof window !== "undefined" ? window : globalThis);
