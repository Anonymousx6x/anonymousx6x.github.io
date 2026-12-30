/* Shared search, filters, hash, shards, guides, and dialogs for Warframe Loadouts v2. */
(function (root) {
  "use strict";
  const TAB_IDS = ["home", "search", "builds", "loadouts", "loadout", "vehicles", "warframes", "frame", "weapons", "weapon", "artifact", "companions", "companion", "activities", "events", "all-round", "weekly", "editor", "find-by-mod", "saved", "issues", "farming", "relics", "mechanics", "learn", "live", "codex", "notfound"];
  const LEGACY_TABS = { "quick-builds": "find-by-mod", "builder": "editor", "mods": "editor", "this-week": "weekly" };
  const filtersByTab = {};
  let shardData = null;
  let guides = { builds: {} };
  let issues = { items: [] };
  const esc = (t) => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  async function get(url) {
    const res = await fetch(window.__dataUrl ? window.__dataUrl(url) : url, { cache: "force-cache" });
    if (!res.ok) throw new Error("Could not load " + url);
    return res.json();
  }

  async function load() {
    try { shardData = await get("data/shards.json"); } catch (e) { shardData = { colors: ["Crimson", "Amber", "Azure", "Violet", "Topaz", "Emerald"], bonuses: {} }; }
    try { guides = await get("data/guides.json"); } catch (e) { guides = { builds: {} }; }
  }

  /* Candidate C134 (owner-approved, part of the #52 speed work): the
     issues list loads on demand — the first time the Issues page opens
     or the first search runs — instead of at boot. Until it lands,
     getIssues() returns the same empty list a failed load has always
     produced, and a failed load settles on that same list. Shards and
     guides stay in load(): shard lines are drawn while build cards
     render and the guide dialogs read their text the moment they open,
     so both are needed up front. */
  let issuesPromise = null;
  let issuesDone = false;
  function ensureIssues() {
    if (!issuesPromise) {
      issuesPromise = get("data/issues.json")
        .then((next) => { issues = next || { items: [] }; })
        .catch(() => { issues = { items: [] }; })
        .then(() => { issuesDone = true; });
    }
    return issuesPromise;
  }
  function issuesLoaded() { return issuesDone; }

  function parseHash() {
    const raw = (location.hash || "").replace(/^#/, "");
    const qAt = raw.indexOf("?");
    const path = (qAt >= 0 ? raw.slice(0, qAt) : raw);
    const query = qAt >= 0 ? raw.slice(qAt + 1) : "";
    const parts = path.split("/").filter(Boolean);
    let tab = parts[0] || "home";
    let learnSlug = null;
    if (tab === "warframe") tab = "frame";
    if (LEGACY_TABS[tab]) tab = LEGACY_TABS[tab];
    /* Builds consolidation: everything build-shaped lives under the
       Builds tab. #builds is the hub; #builds/loadouts and
       #builds/vehicles are their own pages; one frame's entire
       loadout lives at #builds/loadouts/<frame> (Loadouts is the
       entire kit, the Warframe page is the frame's build alone);
       the Warframe, Weapon, and Companion libraries keep their
       long-standing routes and are reached from the hub, with
       #builds/<kind> accepted as an alias. */
    if (tab === "builds") {
      const sub = parts[1] || "";
      if (sub === "loadouts") tab = parts[2] ? "loadout" : "loadouts";
      else if (sub === "vehicles") tab = "vehicles";
      else if (sub === "warframes") tab = "warframes";
      else if (sub === "weapons") tab = "weapons";
      else if (sub === "companions") tab = "companions";
    }
    /* Understanding the Game: one tab, a learning path of pages at
       #learn/<page>. An unknown page slug falls back to the hub. */
    if (tab === "learn") learnSlug = parts[1] || null;
    /* An unknown top-level route shows the Not found panel instead of
       silently landing on Home, so a mistyped or dead link is visible. */
    if (!TAB_IDS.includes(tab)) tab = "notfound";
    const filters = {};
    new URLSearchParams(query).forEach((v, k) => { if (v) filters[k] = v; });
    filtersByTab[tab] = filters;
    return {
      tab,
      activityId: tab === "activities" ? (parts[1] || null) : null,
      eventId: tab === "events" ? (parts[1] || null) : null,
      subId: tab === "activities" ? (parts[2] || null) : null,
      frameSlug: tab === "frame" ? (parts[1] || null) : null,
      frameStep: tab === "frame" ? (parts[2] || null) : null,
      loadoutSlug: tab === "loadout" ? (parts[2] || null) : null,
      loadoutStep: tab === "loadout" ? (parts[3] || null) : null,
      weaponSlug: tab === "weapon" ? (parts[1] || null) : null,
      weaponStep: tab === "weapon" ? (parts[2] || null) : null,
      artifactSlug: tab === "artifact" ? (parts[1] || null) : null,
      companionSlug: tab === "companion" ? (parts[1] || null) : null,
      companionStep: tab === "companion" ? (parts[2] || null) : null,
      learnSlug: tab === "learn" ? learnSlug : null,
      farmingSlug: tab === "farming" ? (parts[1] || null) : null,
      relicSlug: tab === "relics" ? (parts[1] || null) : null,
      mechanicsSlug: tab === "mechanics" ? (parts[1] || null) : null,
      codexSlug: tab === "codex" ? (parts.slice(1).join("/") || null) : null,
      filters
    };
  }

  function writeHash(tab, activityId, subId) {
    if (LEGACY_TABS[tab]) tab = LEGACY_TABS[tab];
    let path;
    if (tab === "home") path = "home";
    else if (tab === "frame") path = "warframe/" + (activityId || "") + (subId ? "/" + subId : "");
    else if (tab === "weapon") path = "weapon/" + (activityId || "") + (subId ? "/" + subId : "");
    else if (tab === "companion") path = "companion/" + (activityId || "") + (subId ? "/" + subId : "");
    else {
      path = tab;
      if (tab === "activities" && activityId) {
        path += "/" + activityId;
        if (subId) path += "/" + subId;
      }
      if (tab === "events" && activityId) path += "/" + activityId;
    }
    const f = (tab === "find-by-mod" ? (filtersByTab["quick-builds"] || filtersByTab[tab]) : filtersByTab[tab]) || {};
    const qs = new URLSearchParams();
    Object.keys(f).sort().forEach((k) => { if (f[k]) qs.set(k, f[k]); });
    const q = qs.toString();
    const next = "#" + path + (q ? "?" + q : "");
    if (location.hash !== next) history.replaceState(null, "", next);
  }

  function getFilters(tab) { return Object.assign({}, filtersByTab[tab] || {}); }
  function setFilters(tab, next) { filtersByTab[tab] = next; }
  function setFilter(tab, key, value) {
    const f = getFilters(tab);
    if (value == null || value === "") delete f[key];
    else f[key] = String(value);
    filtersByTab[tab] = f;
    return f;
  }
  function clearFilters(tab) { filtersByTab[tab] = {}; return {}; }
  function hasFilters(tab) { return Object.keys(getFilters(tab)).length > 0; }

  const STATUS_PENDING = "Not yet team-reviewed";
  const STATUS_AGREED = "Team-reviewed";
  function statusLabel(b) {
    const s = String((b && b.status) || "").trim();
    if (/^team-reviewed$/i.test(s)) return STATUS_AGREED;
    return STATUS_PENDING;
  }
  function modeTags(activity) {
    const tags = new Set();
    String(activity || "").split(/\s*\/\s*/).forEach((p) => { if (p) tags.add(p.trim()); });
    return expandTags(tags);
  }
  function expandTags(tags) {
    const out = new Set(tags);
    const joined = [...out].join(" ");
    if (/Archon/i.test(joined)) out.add("Archon Hunt");
    if (/Circuit/i.test(joined)) out.add("Circuit");
    if (/Steel Path/i.test(joined)) out.add("Steel Path");
    if (/Lua|Conjunction Survival/i.test(joined)) out.add("Conjunction Survival");
    if (/Netracell/i.test(joined)) out.add("Netracells");
    if (/Deep Archimedea|Temporal Archimedea|Elite Archimedea|\bArchimedea\b/i.test(joined)) {
      out.add("Archimedea");
    }
    if (/The Descendia/i.test(joined)) out.add("Descendia");
    return out;
  }
  function exactTags(b) { return expandTags(modeTags(b && b.activity)); }
  function alsoTagSet(b) {
    const raw = new Set();
    ((b && b.alsoFits) || []).forEach((t) => { if (t) raw.add(t); });
    return expandTags(raw);
  }
  function allModeTags(b) {
    const tags = exactTags(b);
    alsoTagSet(b).forEach((t) => tags.add(t));
    return tags;
  }

  function hay(parts) { return parts.filter(Boolean).join(" ").toLowerCase(); }

  function matchBuild(b, f, itemsByKey) {
    f = Object.assign({}, f);
    if (f.weapon && !f.kind) f.kind = f.weapon;
    if (f.q) {
      const h = hay([b.title, b.item, b.activity, ...(b.alsoFits || []), b.helminth, b.exilus, b.top, b.claimed, ...(b.mods || []), ...(b.arcanes || [])]);
      if (!h.includes(f.q.toLowerCase())) return false;
    }
    if (f.cat === "frame" && b.kind !== "warframe") return false;
    if (f.cat === "weapon" && b.kind === "warframe") return false;
    if (f.kind && b.kind !== f.kind) return false;
    if (f.frame) {
      const want = f.frame.toLowerCase();
      const item = (b.item || "").toLowerCase();
      const title = (b.title || "").toLowerCase();
      const base = want.replace(/ prime$/, "");
      const isFrame = b.kind === "warframe" && (item === want || item === base || item.startsWith(base + " "));
      const mentioned = title.includes(want) || title.includes(base);
      if (!isFrame && !mentioned) return false;
    }
    if (f.type) {
      const it = itemsByKey && itemsByKey[b.kind + ":" + b.item];
      if (!it || it.c !== f.type) return false;
    }
    if (f.mode && !allModeTags(b).has(f.mode) && !(b.alsoFits || []).includes(f.mode)) return false;
    if (f.status && statusLabel(b) !== f.status) return false;
    if (f.formaMax && !(b.forma && b.forma.total <= Number(f.formaMax))) return false;
    if (f.formaMin && !(b.forma && b.forma.total >= Number(f.formaMin))) return false;
    if (f.helminth) {
      const h = (b.helminth || "").toLowerCase();
      if (!h || !h.includes(f.helminth.toLowerCase())) return false;
    }
    if (f.incarnon === "1" && !/incarnon/i.test((b.title || "") + " " + (b.item || ""))) return false;
    if (f.incarnon === "0" && /incarnon/i.test((b.title || "") + " " + (b.item || ""))) return false;
    if (f.arcane && !(b.arcanes || []).includes(f.arcane)) return false;
    if (f.mod) {
      const want = f.mod.toLowerCase();
      const bag = [b.top, b.exilus, ...(b.mods || [])].join(" ").toLowerCase();
      if (!bag.includes(want)) return false;
    }
    if (f.shard) {
      const shards = b.shards || [];
      if (!shards.some((s) => s.color === f.shard)) return false;
    }
    return true;
  }

  function matchActivity(item, f) {
    if (f.group && f.group !== "All" && item.group !== f.group) return false;
    if (f.q) {
      const h = hay([item.name, item.group, item.faction, item.summary, item.level, ...(item.flags || []), ...(item.subActivities || []).map((s) => s.name)]);
      if (!h.includes(f.q.toLowerCase())) return false;
    }
    if (f.mode) {
      const tags = modeTags(item.name + " / " + (item.group || ""));
      if (item.name.toLowerCase() !== f.mode.toLowerCase() && !tags.has(f.mode) && !(item.name || "").toLowerCase().includes(f.mode.toLowerCase())) return false;
    }
    return true;
  }

  function matchText(obj, q, keys) {
    if (!q) return true;
    const h = hay(keys.map((k) => obj && obj[k]));
    return h.includes(q.toLowerCase());
  }

  function select(name, value, options, label, extra) {
    const opts = [`<option value="">${esc(label || "Any")}</option>`]
      .concat(options.map((o) => {
        const v = typeof o === "string" ? o : o.value;
        const t = typeof o === "string" ? o : o.label;
        return `<option value="${esc(v)}"${value === v ? " selected" : ""}>${esc(t)}</option>`;
      }));
    return `<label class="filter-field">${esc(extra || label || name)}<select class="select" data-filter="${esc(name)}" aria-label="${esc(extra || label || name)}">${opts.join("")}</select></label>`;
  }

  function chip(name, value, current, label) {
    return `<button type="button" class="chip" data-filter-chip="${esc(name)}" data-value="${esc(value)}" aria-pressed="${current === value ? "true" : "false"}">${esc(label)}</button>`;
  }


  /* Keep filter chips/selects visible on wide viewports, including after a phone rotates to landscape.
     Newer Chromium hides the contents of a closed <details> even when CSS sets display:flex.
     ::details-content is not in Safari 15 or older Firefox, so the open attribute is the real fix. */
  const WIDE_FILTERS = "(min-width: 641px)";
  function isWideFilters() {
    return typeof matchMedia === "function" && matchMedia(WIDE_FILTERS).matches;
  }
  function applyWideFiltersOpen() {
    if (!isWideFilters()) return;
    document.querySelectorAll("details.filter-details").forEach((el) => { el.open = true; });
  }
  function ensureWideFiltersOpen() {
    applyWideFiltersOpen();
    if (ensureWideFiltersOpen.bound) return;
    ensureWideFiltersOpen.bound = true;
    if (typeof matchMedia !== "function") return;
    const mq = matchMedia(WIDE_FILTERS);
    if (mq.addEventListener) mq.addEventListener("change", applyWideFiltersOpen);
    else if (mq.addListener) mq.addListener(applyWideFiltersOpen);
    window.addEventListener("resize", applyWideFiltersOpen);
  }

  function filterBar(opts) {
    const f = opts.filters || {};
    const total = opts.total || 0;
    const shown = opts.shown || 0;
    const controls = opts.controls || "";
    return `<div class="filter-bar" role="search" aria-label="${esc(opts.label || "Search and filters")}">
      <div class="toolbar">
        <label class="hidden" for="${esc(opts.searchId)}">${esc(opts.placeholder || "Search")}</label>
        <input class="search" id="${esc(opts.searchId)}" type="search" placeholder="${esc(opts.placeholder || "Search")}" value="${esc(f.q || "")}" data-filter="q" autocomplete="off">
      </div>
      <details class="filter-details"${isWideFilters() ? " open" : ""}>
        <summary class="filter-summary">${hasAny(f) ? "Filters (applied)" : "Filters"}</summary>
        <div class="filter-controls">${controls}</div>
      </details>
      <div class="filter-meta">
        <span class="filter-count" aria-live="polite">Showing ${shown} of ${total}</span>
        <button type="button" class="act" data-clear-filters ${hasAny(f) ? "" : "disabled"}>Clear filters</button>
      </div>
    </div>`;
  }

  function hasAny(f) { return Object.keys(f || {}).some((k) => f[k]); }

  function bindFilterBar(root, tab, onChange) {
    if (!root) return;
    ensureWideFiltersOpen();
    const emit = (src) => onChange(getFilters(tab), src);
    root.addEventListener("input", (ev) => {
      const el = ev.target.closest("[data-filter]");
      if (!el || el.tagName === "SELECT") return;
      setFilter(tab, el.getAttribute("data-filter"), el.value);
      emit("input");
    });
    root.addEventListener("change", (ev) => {
      const el = ev.target.closest("[data-filter]");
      /* Text boxes are already handled by the input listener. Handling their blur-time change event too rebuilt the bar mid-click and swallowed the first tap on Clear filters. */
      if (!el || el.tagName !== "SELECT") return;
      const key = el.getAttribute("data-filter");
      let val = el.value;
      if (key === "forma") {
        const f = getFilters(tab);
        delete f.forma; delete f.formaMin; delete f.formaMax;
        if (val === "le2") f.formaMax = "2";
        else if (val === "3-4") { f.formaMin = "3"; f.formaMax = "4"; }
        else if (val === "ge5") f.formaMin = "5";
        setFilters(tab, f);
      } else {
        setFilter(tab, key, val);
      }
      emit("change");
    });
    root.addEventListener("click", (ev) => {
      const clear = ev.target.closest("[data-clear-filters]");
      if (clear) { clearFilters(tab); emit("clear"); return; }
      const chipEl = ev.target.closest("[data-filter-chip]");
      if (chipEl) {
        const key = chipEl.getAttribute("data-filter-chip");
        const val = chipEl.getAttribute("data-value");
        const cur = getFilters(tab)[key];
        setFilter(tab, key, cur === val ? "" : val);
        emit("chip");
      }
    });
  }

  function syncFilterMeta(root, shown, total, filters) {
    if (!root) return;
    const c = root.querySelector(".filter-count");
    if (c) c.textContent = "Showing " + shown + " of " + total;
    const b = root.querySelector("[data-clear-filters]");
    if (b) b.disabled = !hasAny(filters);
  }

  function formaValue(f) {
    if (f.formaMax === "2" && !f.formaMin) return "le2";
    if (f.formaMin === "3" && f.formaMax === "4") return "3-4";
    if (f.formaMin === "5" && !f.formaMax) return "ge5";
    return "";
  }

  /* ---------- shards ---------- */
  function bonusList(color) { return (shardData && shardData.bonuses && shardData.bonuses[color]) || []; }
  function shardIneligible(frameName, color, bonusId) {
    const base = String(frameName || "").replace(/ Prime$/, "");
    if (color === "Azure" && bonusId === "energy_max" && (base === "Hildryn" || base === "Lavos")) {
      return "The Archon Shard wiki marks Energy Max as not eligible on " + base + ".";
    }
    if (color === "Azure" && bonusId === "shield_capacity" && (base === "Inaros" || base === "Kullervo" || base === "Nidus")) {
      return "The Archon Shard wiki marks Shield Capacity as not eligible on " + base + ".";
    }
    return "";
  }
  function bonusById(color, id) { return bonusList(color).find((b) => b.id === id); }
  function shardBaseLabel(label) { return String(label || "").split(" (")[0].trim(); }
  /* Resolved lookup: a build can store a bonus under the color it was
     derived from rather than the shard's own color — a Violet shard
     (Crimson + Azure) stored with the Crimson id "melee_crit_damage",
     while the Violet table carries the same stat as
     "melee_crit_damage_violet". When the exact color+id pair is not
     in the table, find the id's home color, take its base stat label,
     and return this color's entry for that same stat. Returns null
     when no color carries the id, or this color has no entry for the
     stat: the caller reports the id instead of guessing a value. */
  function bonusByIdResolved(color, id) {
    const exact = bonusById(color, id);
    if (exact) return exact;
    if (!id) return null;
    let home = null;
    ((shardData && shardData.colors) || []).forEach((c) => { const b = bonusById(c, id); if (b) home = b; });
    if (!home) return null;
    const base = shardBaseLabel(home.label);
    return bonusList(color).find((b) => shardBaseLabel(b.label) === base) || null;
  }
  function emptyShards() { return [0, 1, 2, 3, 4].map(() => ({ color: "", tau: false, bonus: "" })); }
  function shardValue(b, tau) { return tau ? b.tau : b.regular; }
  function formatShard(s) {
    if (!s || !s.color) return "";
    const b = bonusByIdResolved(s.color, s.bonus);
    const tau = s.tau ? "Tauforged " : "";
    if (!b) return tau + s.color + (s.bonus ? ": " + s.bonus + " (not in the shard table)" : "");
    return tau + s.color + ": " + b.label + " " + shardValue(b, s.tau);
  }
  /* A whole set as one line per shard type: shards grouped by color,
     resolved bonus, and Tauforged-or-regular, each line carrying the
     combined total for the group and its count, e.g.
     "Tauforged Crimson: Ability Strength +75% (5)". A bonus the
     resolver genuinely lacks stays visible as its raw id, marked as
     not in the table, rather than being given an invented value. */
  function shardSetLines(shards) {
    const groups = new Map();
    (shards || []).forEach((s) => {
      if (!s || !s.color || !s.bonus) return;
      const b = bonusByIdResolved(s.color, s.bonus);
      const key = s.color + ":" + (b ? b.id : s.bonus) + ":" + (s.tau ? "tau" : "reg");
      const rec = groups.get(key) || { color: s.color, tau: !!s.tau, entry: b, rawId: s.bonus, count: 0 };
      rec.count += 1;
      groups.set(key, rec);
    });
    const lines = [];
    groups.forEach((rec) => {
      const head = (rec.tau ? "Tauforged " : "") + rec.color + ": ";
      if (!rec.entry) { lines.push({ color: rec.color, tau: rec.tau, text: head + rec.rawId + " (not in the shard table)" }); return; }
      const per = parseFloat(String(rec.tau ? rec.entry.tau : rec.entry.regular).replace(/[^\d.]/g, "")) || 0;
      const sum = per * rec.count;
      const pretty = Number.isInteger(sum) ? String(sum) : String(Math.round(sum * 10) / 10);
      const unit = rec.entry.stack === "percent" ? "%" : "";
      lines.push({ color: rec.color, tau: rec.tau, text: `${head}${shardBaseLabel(rec.entry.label)} +${pretty}${unit} (${rec.count})` });
    });
    return lines;
  }
  function shardTotals(shards) {
    const map = new Map();
    const list = shards || [];
    const colorCount = {};
    list.forEach((s) => { if (s && s.color) colorCount[s.color] = (colorCount[s.color] || 0) + 1; });
    list.forEach((s) => {
      if (!s || !s.color || !s.bonus) return;
      const b = bonusByIdResolved(s.color, s.bonus);
      if (!b) return;
      const key = s.color + ":" + s.bonus;
      const rec = map.get(key) || { color: s.color, bonus: b, count: 0, tau: 0, regular: 0 };
      rec.count += 1;
      if (s.tau) rec.tau += 1; else rec.regular += 1;
      map.set(key, rec);
    });
    const lines = [];
    map.forEach((rec) => {
      const nReg = parseFloat(String(rec.bonus.regular).replace(/[^\d.]/g, "")) || 0;
      const nTau = parseFloat(String(rec.bonus.tau).replace(/[^\d.]/g, "")) || 0;
      const sum = rec.regular * nReg + rec.tau * nTau;
      let extra = "";
      if (rec.bonus.id === "primary_electricity") {
        const extraShards = (colorCount.Crimson || 0) + (colorCount.Azure || 0) + (colorCount.Violet || 0);
        extra = ` (plus +10% per regular and +15% per Tauforged Crimson, Azure, or Violet shard equipped; you have ${extraShards})`;
      }
      const unit = rec.bonus.stack === "percent" ? "%" : "";
      const pretty = Number.isInteger(sum) ? String(sum) : String(Math.round(sum * 10) / 10);
      lines.push({ label: rec.bonus.label, text: `${rec.bonus.label}: +${pretty}${unit} from ${rec.count} ${rec.color} shard${rec.count > 1 ? "s" : ""}${extra}` });
    });
    return lines;
  }

  /* ---------- guides ---------- */
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function formatDate(iso) {
    const m = String(iso).match(/^(20\d{2})-(\d{2})-(\d{2})$/);
    if (!m) return iso;
    return MONTHS[Number(m[2]) - 1] + " " + Number(m[3]) + " " + m[1];
  }
  function looksLikePath(text) {
    const s = String(text || "");
    if (!s) return false;
    if (/wfbotd|\.md\b|digest-|\/workspace\/|(?:^|[\s(])(?:[\w.-]+\/)+[\w.-]+|[\\]/.test(s)) return true;
    return false;
  }
  function formatBestRiven(info) {
    if (!info) return "";
    if (typeof info === "string") return info;
    const pos = (info.positives || []).map((x) => String(x || "").trim()).filter(Boolean);
    if (!pos.length) return "";
    const posText = pos.length === 1 ? pos[0]
      : pos.length === 2 ? pos[0] + " and " + pos[1]
      : pos.slice(0, -1).join(", ") + ", and " + pos[pos.length - 1];
    const neg = info.negative ? ", with a harmless negative such as " + info.negative : "";
    const opt = info.community ? "optional, community-recommended" : "optional";
    return "Best riven roll to look for (" + opt + "): " + posText + neg + ". All rivens use the same value range since Hotfix 44.1.3.";
  }

  function formatSource(raw, label) {
    const text = String(raw || "").trim();
    const named = String(label || "").trim();
    const dates = [...(text || named).matchAll(/20\d{2}-\d{2}-\d{2}/g)].map((m) => formatDate(m[0]));
    const uniq = [...new Set(dates)];
    const from = text || named;
    if (!from) return "";
    let out = "";
    if (/acceltra/i.test(from) && uniq.length) out = "Acceltra study, " + uniq[0];
    else if (/caliban/i.test(from) && !/botd-20/i.test(from)) out = "Caliban Prime write-up";
    else if ((/botd/i.test(from) || /BOTD/.test(from)) && uniq.length) out = "Build of the Day, " + uniq.join(" and ");
    else if (/all BOTD/i.test(from)) out = "Build of the Day notes";
    else if (looksLikePath(from) || looksLikePath(named)) out = uniq.length ? "Build of the Day, " + uniq.join(" and ") : "Build of the Day notes";
    else if (named && !looksLikePath(named)) out = named;
    else out = from;
    if (looksLikePath(out)) out = uniq.length ? "Build of the Day, " + uniq.join(" and ") : "Build of the Day notes";
    return out;
  }
  function citationLinks(list) {
    return (list || []).map((c) => {
      const url = c.url || c;
      const title = c.title || c.url || "Wiki";
      if (!/^https?:\/\//i.test(String(url))) return "";
      return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(title)}</a>`;
    }).filter(Boolean);
  }
  function getGuide(id) { return (guides.builds || {})[id] || null; }
  function renderGuideBody(build, forma, kindLabel) {
    const g = build && build.id ? getGuide(build.id) : null;
    const sourced = g && g.kind === "sourced";
    const heading = sourced ? "How to use this build" : "General guide";
    const links = citationLinks(g && (g.citations || g.urls));
    const srcLabel = g ? formatSource(g.source, g.sourceLabel) : "";
    const src = srcLabel
      ? `<p class="muted small">Source: ${esc(srcLabel)}${links.length ? `. Game rules: ${links.join(", ")}` : ""}</p>`
      : (links.length
        ? `<p class="muted small">Game rules: ${links.join(", ")}</p>`
        : `<p class="muted small">No usage notes were found in the original source file, so this is a short general guide.</p>`);
    const steps = (forma && forma.steps && forma.steps.length)
      ? `<ol class="forma-steps">${forma.steps.map((s) => s.spare || s.slot === "spare"
        ? `<li>${esc(s.count || 1)} Forma on any remaining slot, to raise rank</li>`
        : `<li>${s.slot === "top" ? "Aura or stance" : s.slot === "exilus" ? "Exilus" : "Slot with " + esc(s.mod)}: ${esc(s.pol === "U" ? "Umbra" : s.pol === "V" ? "Madurai" : s.pol === "D" ? "Vazarin" : s.pol === "-" ? "Naramon" : s.pol || "")}</li>`).join("")}</ol>`
      : "<p>No Forma needed on the computed plan.</p>";
    const play = (g && g.playstyle) || (build ? `This is a ${esc(kindLabel || build.kind || "build")} setup for ${esc(build.item || build.title || "this item")}. Open the card for the full mod list.` : "This loadout is not filled in yet.");
    const combo = (g && g.combo) || "The source file does not give a cast order. Use the abilities as described on the wiki for this Warframe or weapon.";
    const mods = (g && g.mods) || "Follow the imported mod list on the card. Do not invent substitutes.";
    const swaps = (g && g.swaps) || "The source file does not list a substitute if a named mod is missing.";
    const modes = (g && g.modes) || "See the activity name on the card for the modes this write-up had in mind.";
    const st = build ? statusLabel(build) : STATUS_PENDING;
    const statusCls = st === STATUS_AGREED ? "pill status-team-reviewed" : "pill pending";
    const statusLine = `<p class="muted small"><span class="${statusCls}">${esc(st)}</span> Why this works: the notes below cover how to play it, the key mods, and what to swap if one is missing.</p>`;
    return `<h3 id="guide-title">${esc(heading)}</h3>
      ${build ? `<p class="muted">${esc(build.title || "")}</p>` : ""}
      ${src}
      ${statusLine}
      <h4>Playstyle</h4><p>${esc(play)}</p>
      <h4>Ability and combo use</h4><p>${esc(combo)}</p>
      <h4>Key mods</h4><p>${esc(mods)}</p>
      <h4>Forma steps, in order</h4>${steps}
      <h4>If you are missing a mod</h4><p>${esc(swaps)}</p>
      <h4>Mode tips</h4><p>${esc(modes)}</p>`;
  }


  function isHeldLoadout(b) { return !!(b && b.held); }
  function isFilledLoadout(b) {
    return !!(b && !isHeldLoadout(b) && b.warframe && String(b.warframe.name || "").trim());
  }
  function listTeamReviewedFits(activities, ctx) {
    const out = [];
    if (!ctx || ctx.kind === "noncombat") return out;
    const needles = [ctx.name, ctx.id, ctx.mode, ctx.subName].filter(Boolean).map((n) => String(n).toLowerCase());
    (activities || []).forEach((a) => {
      const entries = [{ activity: a, sub: null, build: a.build, name: a.name, id: a.id }];
      (a.subActivities || []).forEach((s) => entries.push({ activity: a, sub: s, build: s.build, name: s.name, id: s.id }));
      entries.forEach((entry) => {
        const b = entry.build;
        if (!b || isHeldLoadout(b) || statusLabel(b) !== STATUS_AGREED) return;
        if (!isFilledLoadout(b)) return;
        const self = (ctx.id && (ctx.id === entry.id || ctx.id === a.id) && !ctx.subName) ||
          (ctx.subName && ctx.subName === entry.name) ||
          (ctx.id && ctx.id === entry.id);
        // The source card already shows this loadout as its own team-reviewed kit.
        if (ctx.id === entry.id || (ctx.name && ctx.name === entry.name)) return;
        const tags = [entry.name, a.name].concat(b.alsoFits || []).map((t) => String(t || "").toLowerCase()).filter(Boolean);
        const hit = needles.some((n) => tags.includes(n));
        if (hit) out.push(entry);
      });
    });
    return out;
  }

  function renderActivityGuide(activity, found) {
    const name = (found && found.title) || (activity && activity.name) || "Activity";
    const summary = (found && found.summary) || (activity && activity.summary) || "";
    const flags = ((found && found.flags) || (activity && activity.flags) || []).join(", ");
    const b = found && found.build;
    const filled = isFilledLoadout(b);
    if (!filled) {
      return `<h3 id="guide-title">General guide</h3>
      <p class="muted">${esc(name)}</p>
      <p class="muted small">This activity card does not have a team-reviewed loadout yet. The notes below come from the activity card and are not a finished build guide.</p>
      <h4>Playstyle</h4><p>${esc(summary || "Open the activity card for the mode summary.")}</p>
      <h4>Ability and combo use</h4><p>No official loadout is filled in on this card yet, so there is no cast order to show. Use a Quick Build that fits this mode, or wait until a loadout is team-reviewed.</p>
      <h4>Key mods</h4><p>This card has no official mod list yet. Use a fitting Quick Build, or wait until a loadout is team-reviewed.</p>
      <h4>Forma steps, in order</h4><p>Official Forma totals appear once a loadout is team-reviewed.</p>
      <h4>If you are missing a mod</h4><p>There is no imported mod list on this card yet.</p>
      <h4>Mode tips</h4><p>${esc(flags ? "Flags: " + flags + ". " : "")}${esc(summary)}</p>`;
    }
    const wf = b.warframe || {};
    const line = (label, piece) => {
      if (!piece) return "";
      const bits = [];
      if (piece.name) bits.push(piece.name);
      if (piece.aura) bits.push("Aura: " + piece.aura);
      if (piece.stance) bits.push("Stance: " + piece.stance);
      if (piece.exilus) bits.push("Exilus: " + piece.exilus);
      const arcs = Array.isArray(piece.arcanes) ? piece.arcanes.filter(Boolean) : (piece.arcane ? [piece.arcane] : []);
      if (arcs.length) bits.push("Arcanes: " + arcs.join(", "));
      if (piece.helminth) bits.push("Helminth: " + piece.helminth);
      if (piece.incarnon) bits.push("Incarnon: " + piece.incarnon);
      const mods = Array.isArray(piece.mods) ? piece.mods.filter(Boolean) : [];
      if (mods.length) bits.push("Mods: " + mods.join(", "));
      if (piece.forma) bits.push(typeof piece.forma === "string" ? piece.forma : (piece.forma.total + " Forma"));
      if (piece.capacity) bits.push(piece.capacity);
      if (piece.rivenNote) bits.push(piece.rivenNote);
      if (piece.bestRiven) bits.push(formatBestRiven(piece.bestRiven));
      return bits.length ? `<p><strong>${esc(label)}.</strong> ${esc(bits.join(". "))}.</p>` : "";
    };
    const formaBlock = [];
    const addForma = (label, piece) => {
      if (!piece) return;
      const plan = piece.formaPlan || (piece.forma && typeof piece.forma === "object" ? piece.forma : null);
      const title = (piece.forma ? (typeof piece.forma === "string" ? piece.forma : plan && (plan.total + " Forma")) : "Forma not listed");
      const cap = piece.capacity ? ", " + piece.capacity : "";
      formaBlock.push(`<p><strong>${esc(label)}.</strong> ${esc(title)}${esc(cap)}.</p>`);
      const steps = (plan && plan.steps) || [];
      if (steps.length) {
        formaBlock.push("<ul>" + steps.map((s) => {
          if (s.spare) return `<li>${esc((s.note || "Extra Forma to raise rank") + (s.count ? " (" + s.count + ")" : ""))}</li>`;
          const parts = [s.key || s.slot, s.mod, s.pol ? ("polarity " + s.pol) : ""].filter(Boolean);
          return `<li>${esc(parts.join(" · "))}</li>`;
        }).join("") + "</ul>");
      }
    };
    addForma("Warframe", wf);
    addForma("Primary", b.primary);
    addForma("Secondary", b.secondary);
    addForma("Melee", b.melee);
    const missing = [];
    if (b.primary && b.primary.rivenNote) missing.push(b.primary.rivenNote);
    if (b.melee && b.melee.rivenNote) missing.push(b.melee.rivenNote);
    const why = (b.why && b.why.length) ? "<ul>" + b.why.map((w) => `<li>${esc(w)}</li>`).join("") + "</ul>" : `<p>${esc(b.role || summary)}</p>`;
    const tek = (b.operator && b.operator.tektolyst) || {};
    const op = b.operator || {};
    const opLine = [op.school, op.amp, op.magus, op.ampArcanes, tek.artifact && ("Tektolyst " + tek.artifact), (tek.mods || []).length && ("mods: " + tek.mods.join(", ")), tek.arcane && ("arcane " + tek.arcane)].filter(Boolean).join(". ");
    const ve = b.vehicles || {};
    const veh = [ve.archwing && ve.archwing.name, ve.archgun && ve.archgun.name, ve.archmelee && ve.archmelee.name].filter(Boolean).join(", ");
    const reviewLine = statusLabel(b) === STATUS_AGREED
      ? "This is a Team-reviewed loadout."
      : "This loadout is Not yet team-reviewed.";
    return `<h3 id="guide-title">How to use this build</h3>
      <p class="muted">${esc(name)}</p>
      <p class="muted small">${esc(reviewLine)}</p>
      <h4>Playstyle</h4>${why}
      ${b.test ? `<p>${esc(b.test)}</p>` : ""}
      <h4>Ability and combo use</h4><p>${esc(b.role || summary)}</p>
      ${opLine ? `<p>${esc(opLine)}.</p>` : ""}
      ${veh ? `<p>Vehicles: ${esc(veh)}.</p>` : ""}
      <h4>Key mods</h4>
      ${line("Warframe", wf)}
      ${line("Primary", b.primary)}
      ${line("Secondary", b.secondary)}
      ${line("Melee", b.melee)}
      ${b.companion && b.companion.name ? `<p><strong>Companion.</strong> ${esc([b.companion.name, b.companion.weapon, b.companion.posture, (b.companion.mods || []).join(", ")].filter(Boolean).join(". "))}.</p>` : ""}
      <h4>Forma steps, in order</h4>
      ${formaBlock.join("") || "<p>Forma totals are listed on the loadout card.</p>"}
      <p class="muted small">After the first Forma you can swap polarities between slots for free. The listed steps are the fewest-Forma plan that still fits.</p>
      <h4>If you are missing a mod</h4>
      ${missing.length ? missing.map((m) => `<p>${esc(m)}</p>`).join("") : "<p>Use a close substitute with the same polarity if you can, and check the capacity bar in Build Your Own.</p>"}
      <h4>Mode tips</h4><p>${esc(flags ? "Flags: " + flags + ". " : "")}${esc(summary)}</p>`;
  }

  function renderHelp() {
    /* Candidate #35 (owner-approved): the Help page rewritten as
       short, plain how-to steps a 12-year-old can follow, with the
       longer detail behind a "More" fold on each step. Every step
       describes the app as it works today. */
    const step = (title, short, more) => `<h4>${title}</h4><p>${short}</p>${more ? `<details class="learn-more"><summary>More</summary><p>${more}</p></details>` : ""}`;
    return `<h3 id="help-title">How to use this app</h3>
      <p>Short steps for the things people do most here. Open "More" under a step for the longer version.</p>
      ${step("1. Find a build",
        "Type a name in the search box at the top of the page. Or open Builds and pick a Warframe, weapon, or companion from the list.",
        "Most builds come as a ladder of steps. The 0 Forma step costs nothing to copy. The Budget step is the cheap strong one. The God step is the strongest version. The step you pick stays in the page link, so a link you share opens that exact step.")}
      ${step("2. Read a build",
        "The card lists the mods in order, top to bottom. Tap any mod or arcane to see what it does. Tap Where to Farm to see where it drops.",
        "The number at the top of the card is the Forma total: how many Forma the build needs in the game. The Capacity line shows how much room is left when the mods are in. A build marked Not yet team-reviewed has not finished its full check yet. A Team-reviewed build has.")}
      ${step("3. Build your own",
        "Tap Open in Build Your Own on any build. Then tap a slot, and tap a mod to put it in. To start blank instead, tap Start with an empty loadout.",
        "Warframes also have two arcane slots and five Archon Shard slots. Guns and melee have one weapon arcane slot, and the game asks for a weapon Arcane Adapter before you can use it. If Auto Forma, Remove all Forma, or Clear mods goes wrong, the Undo button puts things back. Your work saves in this browser only. Nothing is uploaded, and clearing the browser's site data starts you fresh.")}
      ${step("4. Forma, in plain words",
        "Forma lets a strong mod fit into less room. The app works out the fewest Forma a build needs and shows where each one goes.",
        "In the game, each Forma sends the item back to rank 0, so you level it up again. On Kuva, Tenet, Coda, and Paracesis weapons, each Forma also adds 2 ranks, up to rank 40 at 5 Forma. After an item has its first Forma, you can swap its polarities between slots for free. If a build does not fit, the warning at the top says how many Forma you need.")}
      ${step("5. Farm an item",
        "Tap Where to Farm on any item, mod, or arcane. The card shows the best place first. Open All sources to see every other place it drops.",
        "The Farming page and the Relics page cover whole shopping lists at once. Live Timers shows what is open right now, and This Week shows the weekly resets with countdowns.")}
      ${step("6. Save and share",
        "Tap the pin on a build to keep it on your Saved page. Tap the share button to copy a link that opens that exact build and step.",
        "Page links carry the page, the ladder step, and your filters, so bookmarks and shared links land where you left them.")}
      ${step("7. Something looks wrong",
        "Use the feedback form at the bottom of the page and say which page and item look wrong.",
        "Known Issues tracks bugs and odd behaviour in the game itself, separate from mistakes on this site.")}
      <h4>What changed</h4>
      <p>Recent updates to this site, newest first.</p>
      <ul>
        <li>The Codex now lists syndicates too, with their rank names and what they sell.</li>
        <li>Event reward lists have tick boxes, so you can mark what you have farmed. The ticks stay in your browser.</li>
        <li>Drop chances now also say about how many runs they take on average.</li>
        <li>Relic pages show the chance for one run and for a full squad of four.</li>
        <li>Build Your Own can keep several named setups, saved in your browser only.</li>
        <li>Archon Shard lines add same-stat shards together, and say what the whole set adds up to.</li>
        <li>The top menu groups its pages under Builds, Play, Live, Learn, and Issues. Hover or tap a group to open its pages.</li>
        <li>Times on timers and answers now show in your own local time, with the date.</li>
        <li>The footer shows how many builds and items the site carries, and the game version it is updated for.</li>
        <li>Heavy pages now load their data only when you open them, so the site starts faster.</li>
      </ul>`;
  }

  function hasIssues() {
    return !!(issues.items && issues.items.length);
  }
  const ISSUE_TYPES = [
    { id: "", label: "All" },
    { id: "bug", label: "In-Game Bugs" },
    { id: "exploit", label: "Unintended / Exploits" },
    { id: "interaction", label: "Broken Interactions" }
  ];
  const ISSUE_STATUS = [
    { id: "", label: "All" },
    { id: "live", label: "Live Now" },
    { id: "watch", label: "Watch" },
    { id: "patched", label: "Patched" }
  ];
  const ISSUE_AREAS = [
    { id: "warframes", label: "Warframes" },
    { id: "weapons", label: "Weapons" },
    { id: "companions", label: "Companions" },
    { id: "mods", label: "Mods & Arcanes" },
    { id: "missions", label: "Missions & Systems" }
  ];
  const ISSUE_TYPE_LABEL = { bug: "In-Game Bug", exploit: "Unintended / Exploit", interaction: "Broken Interaction" };
  const ISSUE_STATUS_LABEL = { live: "Live Now", watch: "Watch", patched: "Patched" };

  function issueHay(it) {
    return [it.title, it.summary, it.detail, it.impact_on_builds, it.patch, it.category, it.status, it.area, ...(it.affected || []), ...(it.symptoms || [])].join(" ").toLowerCase();
  }

  function issueHref(name, frames, weapons, companions) {
    const slug = String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if ((frames || []).some((f) => String(f.name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") === slug)) return "#warframe/" + slug;
    if ((weapons || []).some((w) => String(w || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") === slug)) return "#weapon/" + slug;
    if ((companions || []).some((c) => String(c || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") === slug)) return "#companion/" + slug;
    return "";
  }

  function renderIssues(opts) {
    opts = opts || {};
    const f = opts.filters || {};
    const q = String(f.q || "").trim().toLowerCase();
    const items = (issues.items || []).filter((it) => {
      if (f.type && it.category !== f.type) return false;
      if (f.status && it.status !== f.status) return false;
      if (q && !issueHay(it).includes(q)) return false;
      return true;
    });
    const typePills = ISSUE_TYPES.map((t) => `<button type="button" class="chip" data-issue-type="${esc(t.id)}" aria-pressed="${(f.type || "") === t.id ? "true" : "false"}">${esc(t.label)}</button>`).join("");
    const statusPills = ISSUE_STATUS.map((t) => `<button type="button" class="chip" data-issue-status="${esc(t.id)}" aria-pressed="${(f.status || "") === t.id ? "true" : "false"}">${esc(t.label)}</button>`).join("");
    const groups = ISSUE_AREAS.map((area) => {
      const rows = items.filter((it) => it.area === area.id);
      if (!rows.length) return "";
      const cards = rows.map((it) => {
        const affected = (it.affected || []).map((name) => {
          const href = issueHref(name, opts.frames, opts.weapons, opts.companions);
          return href ? `<a class="issue-affected" href="${esc(href)}">${esc(name)}</a>` : `<span class="issue-affected">${esc(name)}</span>`;
        }).join("");
        return `<article class="issue-card">
          <div class="issue-head">
            <h4>${esc(it.title)}</h4>
            <div class="issue-badges">
              <span class="pill issue-status issue-${esc(it.status)}">${esc(ISSUE_STATUS_LABEL[it.status] || it.status)}</span>
              <span class="pill">${esc(ISSUE_TYPE_LABEL[it.category] || it.category)}</span>
              <span class="pill">${esc(it.patch || "")}</span>
            </div>
          </div>
          <p class="issue-kicker">Affected</p>
          <div class="issue-affected-row">${affected || "<span class='muted'>Not listed</span>"}</div>
          <p class="issue-kicker">What Happens</p>
          <p>${esc(it.summary || it.detail || "")}</p>
          <p class="issue-kicker">Impact on Builds</p>
          <p>${esc(it.impact_on_builds || "")}</p>
          ${it.source ? `<p class="muted small">Source: <a href="${esc(it.source)}" target="_blank" rel="noopener noreferrer">${esc(it.source)}</a></p>` : ""}
        </article>`;
      }).join("");
      return `<section class="issue-group"><h3 class="section-title">${esc(area.label)} <span class="muted">(${rows.length})</span></h3><div class="issue-list">${cards}</div></section>`;
    }).join("");
    return `<h1 class="section-title" id="issues-title">${esc(issues.title || "Known Issues")}</h1>
      <p class="lead">${esc(issues.intro || "In-game Warframe bugs, unintended interactions, and exploits. This list tracks the game, not website glitches.")}</p>
      <p class="muted small">Patch ${esc(issues.patch || "")}. Updated ${esc(issues.updated || "")}. ${issues.source ? `Source: <a href="${esc(issues.source)}" target="_blank" rel="noopener noreferrer">${esc(issues.sourceTitle || "Known Issues")}</a>.` : ""}</p>
      <label class="hidden" for="issues-search">Search known issues</label>
      <input class="search" id="issues-search" data-issue-q type="search" placeholder="Search Warframe, weapon, mod, arcane, mission, or symptom" value="${esc(f.q || "")}" autocomplete="off">
      <div class="chips issue-pills" aria-label="Filter by type">${typePills}</div>
      <div class="chips issue-pills" aria-label="Filter by status">${statusPills}</div>
      ${groups || `<p class="muted" data-no-results>No known issues match that search.</p>`}`;
  }

  function getIssues() { return issues; }

  /* ---------- dialogs ---------- */
  function openModal(id, html, labelId) {
    const el = document.getElementById(id);
    if (!el) return;
    const body = el.querySelector(".modal-body");
    if (body && html) body.innerHTML = html;
    if (labelId) el.setAttribute("aria-labelledby", labelId);
    el.hidden = false;
    el.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");
    const focusables = () => [...el.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((n) => !n.disabled && n.offsetParent !== null);
    const prev = document.activeElement;
    el._prevFocus = prev;
    const closeBtn = el.querySelector("[data-close-modal]");
    (closeBtn || focusables()[0] || el).focus();
    function onKey(e) {
      if (e.key === "Escape") { e.preventDefault(); closeModal(id); return; }
      if (e.key !== "Tab") return;
      const list = focusables();
      if (!list.length) return;
      const first = list[0], last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    el._onKey = onKey;
    document.addEventListener("keydown", onKey);
  }
  function closeModal(id) {
    const el = document.getElementById(id);
    if (!el || el.hidden) return;
    el.hidden = true;
    el.setAttribute("aria-hidden", "true");
    document.body.classList.remove("modal-open");
    if (el._onKey) document.removeEventListener("keydown", el._onKey);
    const prev = el._prevFocus;
    if (prev && prev.focus) prev.focus();
  }
  function bindModals() {
    ensureWideFiltersOpen();
    document.addEventListener("click", (ev) => {
      const closer = ev.target.closest("[data-close-modal]");
      if (closer) { closeModal(closer.closest(".modal-overlay").id); return; }
      if (ev.target.classList && ev.target.classList.contains("modal-overlay")) closeModal(ev.target.id);
    });
  }


  function dateValue(b) {
    const m = String((b && (b.date || b.source)) || "").match(/20\d{2}-\d{2}-\d{2}/);
    return m ? m[0] : "";
  }
  function shareWriteup(a, b) {
    if (!a || !b) return false;
    // A writeup family keeps two kits that share a calendar date from mixing.
    if (a.writeup || b.writeup) return a.writeup === b.writeup;
    if (a.date && b.date && a.date === b.date) return true;
    const da = dateValue(a), db = dateValue(b);
    return !!(da && db && da === db);
  }
  const SPECIAL_EMPTY = {
    "railjack": "railjack",
    "eidolon-hunts": "eidolon",
    "void-cascade": "cascade",
    "the-guilty": "boss",
    "lephantis": "boss",
    "profit-taker": "boss",
    "exploiter-orb": "boss",
    "ropalolyst": "boss",
    "hunhullus": "boss",
    "bosses": "bosses-parent"
  };
  function capArchon(s) { return s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : null; }
  function contextFor(activity, weeklyItem, sub) {
    const name = (sub && sub.name) || (weeklyItem && weeklyItem.title) || (activity && activity.name) || "";
    const detail = [(weeklyItem && weeklyItem.detail) || "", (sub && sub.summary) || "", (activity && activity.summary) || ""].join(" ");
    const flags = (sub && sub.flags) || (activity && activity.flags) || [];
    const id = (sub && sub.id) || (activity && activity.id) || (weeklyItem && weeklyItem.activityId) || "";
    const blob = name + " " + detail + " " + id;
    const archonM = blob.match(/Archon\s+(Amar|Nira|Boreal)/i);
    let kind = "combat";
    if (!id && weeklyItem && !weeklyItem.activityId) kind = "noncombat";
    if (/prime resurgence|teshin|baro/i.test(name)) kind = "noncombat";
    let mode = null;
    const needles = [];
    if (/circuit/i.test(blob)) { mode = "Circuit"; needles.push("Circuit", "Steel Path Circuit"); }
    else if (id === "archon-nira-boss" || /^Archon Nira$/i.test(name)) { mode = "Archon Hunt"; needles.push("Archon Nira", "Archon Hunt"); }
    else if (id === "archon-boreal-boss" || /^Archon Boreal$/i.test(name)) { mode = "Archon Hunt"; needles.push("Archon Boreal", "Archon Hunt"); }
    else if (id === "archon-amar" || /^Archon Amar$/i.test(name)) { mode = "Archon Hunt"; needles.push("Archon Amar", "Archon Hunt"); }
    else if (/archon hunt/i.test(blob) || id === "archon-hunt") { mode = "Archon Hunt"; needles.push("Archon Hunt"); }
    else if (/netracell/i.test(blob)) { mode = "Netracells"; needles.push("Netracells"); }
    else if (/deep.?archimedea|temporal.?archimedea|elite.?archimedea/i.test(blob)) { mode = "Archimedea"; needles.push("Netracells", "Deep Archimedea", "Temporal Archimedea"); }
    else if (/sortie/i.test(blob)) { mode = "Sortie"; needles.push("Sortie"); }
    else if (/descendia/i.test(blob)) { mode = "Descendia"; needles.push("The Descendia"); }
    else if (/steel path/i.test(blob) || id === "steel-path") { mode = "Steel Path"; needles.push("Steel Path"); }
    else if (id) { mode = name || id; needles.push(name); }
    let archon = archonM ? capArchon(archonM[1]) : null;
    if (id === "archon-nira" || id === "archon-nira-boss") archon = "Nira";
    if (id === "archon-boreal" || id === "archon-boreal-boss") archon = "Boreal";
    if (id === "archon-amar") archon = "Amar";
    const emptyKind = (kind !== "noncombat" && SPECIAL_EMPTY[id]) ? SPECIAL_EMPTY[id] : null;
    if (emptyKind) kind = "special";
    return { name, id, detail, flags, kind, mode, archon, needles, emptyKind, subName: sub && sub.name };
  }
  function tagMatchesMode(tags, ctx) {
    if (!ctx || !tags) return false;
    const name = ctx.name || "";
    const mode = ctx.mode || "";
    if (ctx.archon && tags.has("Archon " + ctx.archon)) return true;
    if (mode && tags.has(mode)) return true;
    if (name && tags.has(name)) return true;
    if (mode === "Archimedea" && (tags.has("Deep Archimedea") || tags.has("Temporal Archimedea") || tags.has("Archimedea"))) return true;
    if (mode === "Descendia" && (tags.has("The Descendia") || tags.has("Descendia"))) return true;
    if (mode === "Circuit" && (tags.has("Circuit") || tags.has("Steel Path Circuit"))) return true;
    if (mode === "Steel Path" && tags.has("Steel Path")) return true;
    return false;
  }
  function fitReason(b, ctx) {
    if (!b || !ctx || ctx.kind === "noncombat" || ctx.emptyKind) return "none";
    const exact = exactTags(b);
    const also = alsoTagSet(b);
    if (ctx.archon && (exact.has("Archon " + ctx.archon) || new RegExp("Archon\\s+" + ctx.archon, "i").test(b.activity || ""))) return "exact";
    if (ctx.mode === "Archon Hunt" && ctx.archon) {
      if (also.has("Archon " + ctx.archon) || also.has("Archon Hunt")) return "also";
      if (exact.has("Archon Hunt") || /Archon/i.test(b.activity || "")) return "also";
      return "none";
    }
    if (tagMatchesMode(exact, ctx)) return "exact";
    if (tagMatchesMode(also, ctx)) return "also";
    return "none";
  }
  function scoreBuild(b, ctx) {
    if (!b) return -1;
    const reason = fitReason(b, ctx);
    let s = 0;
    if (reason === "exact") s += 100;
    else if (reason === "also") s += 60;
    else if (reason === "related") s += 40;
    if (b.kind === "warframe") s += 25;
    if (b.shards && b.shards.length) s += 8;
    const d = dateValue(b);
    if (d) s += Number(d.replace(/-/g, "")) / 1e6;
    return s;
  }
  function weaponCount(head, builds) {
    const pool = (builds || []).filter((b) => b === head || shareWriteup(b, head));
    return ["primary", "secondary", "melee"].filter((k) => pool.some((b) => b.kind === k)).length;
  }
  function kitReason(kit, ctx) {
    if (!kit || !kit.head || !ctx) return "none";
    return fitReason(kit.head, ctx);
  }
  function assembleKit(list, ctx) {
    const builds = list || [];
    if (!builds.length) return null;
    const ranked = builds.slice().sort((a, b) => {
      const sa = scoreBuild(a, ctx) + weaponCount(a, builds) * 6;
      const sb = scoreBuild(b, ctx) + weaponCount(b, builds) * 6;
      return sb - sa;
    });
    const frame = ranked.find((b) => b.kind === "warframe") || null;
    const head = frame || ranked[0];
    if (!head) return null;
    const pool = builds.filter((b) => b === head || shareWriteup(b, head));
    const pick = (kind) => {
      const opts = pool.filter((b) => b.kind === kind).sort((a, b) => scoreBuild(b, ctx) - scoreBuild(a, ctx));
      return opts[0] || null;
    };
    const kit = {
      frame,
      primary: pick("primary"),
      secondary: pick("secondary"),
      melee: pick("melee"),
      head,
      score: scoreBuild(head, ctx) + weaponCount(head, builds) * 6
    };
    const reason = kitReason(kit, ctx);
    kit.exact = reason === "exact";
    kit.related = reason === "related";
    kit.fallback = reason === "fallback";
    kit.reason = reason;
    return kit;
  }
  function vehicleSlotNames(ctx) {
    if (!ctx) return [];
    if (ctx.emptyKind === "railjack" || ctx.id === "railjack" || /railjack/i.test(ctx.name || "") || ctx.mode === "Railjack") {
      return ["Railjack", "Archwing", "Arch-gun", "Arch-melee"];
    }
    if (ctx.emptyKind === "eidolon" || ctx.id === "eidolon-hunts" || /eidolon/i.test(ctx.name || "")) {
      return ["Archwing", "K-Drive", "Amp", "Operator"];
    }
    return [];
  }
  function assembleLoadout(frame, builds, ctx) {
    const list = builds || [];
    const same = list.filter((b) => b === frame || shareWriteup(b, frame));
    const pickKind = (kind, pool) => {
      const opts = pool.filter((b) => b.kind === kind).sort((a, b) => scoreBuild(b, ctx) - scoreBuild(a, ctx));
      return opts[0] || null;
    };
    const used = new Set(same.map((b) => b.id));
    function slot(kind) {
      const fromWriteup = pickKind(kind, same);
      if (fromWriteup) return { build: fromWriteup, origin: "writeup" };
      const candidates = list.filter((b) => b.kind === kind && !used.has(b.id) && fitReason(b, ctx) && fitReason(b, ctx) !== "none");
      const order = { exact: 0, also: 1, related: 2 };
      candidates.sort((a, b) => {
        const d = (order[fitReason(a, ctx)] - order[fitReason(b, ctx)]);
        return d || (scoreBuild(b, ctx) - scoreBuild(a, ctx));
      });
      if (candidates[0]) {
        used.add(candidates[0].id);
        return { build: candidates[0], origin: "mode-fit" };
      }
      return { build: null, origin: null };
    }
    const primary = frame ? slot("primary") : { build: null, origin: null };
    const secondary = frame ? slot("secondary") : { build: null, origin: null };
    const melee = frame ? slot("melee") : { build: null, origin: null };
    return {
      frame: frame || null,
      head: frame || null,
      primary: primary.build,
      secondary: secondary.build,
      melee: melee.build,
      primarySlot: primary,
      secondarySlot: secondary,
      meleeSlot: melee,
      companionSlot: { build: null, origin: null },
      companionWeaponSlot: { build: null, origin: null },
      vehicleSlots: vehicleSlotNames(ctx).map((name) => ({ name, build: null, origin: null })),
      score: frame ? scoreBuild(frame, ctx) + weaponCount(frame, list) * 6 : 0
    };
  }
  function emptyLoadout(ctx) {
    return {
      frame: null,
      head: null,
      primary: null,
      secondary: null,
      melee: null,
      primarySlot: { build: null, origin: null },
      secondarySlot: { build: null, origin: null },
      meleeSlot: { build: null, origin: null },
      companionSlot: { build: null, origin: null },
      companionWeaponSlot: { build: null, origin: null },
      vehicleSlots: vehicleSlotNames(ctx).map((name) => ({ name, build: null, origin: null })),
      reason: (ctx && (ctx.emptyKind || ctx.kind)) || "none",
      exact: false,
      also: false,
      related: false,
      fallback: false,
      score: 0
    };
  }

  function listFittingKits(builds, activity, weeklyItem, sub) {
    const ctx = contextFor(activity, weeklyItem, sub);
    const empty = { ctx, kits: [], groups: { exact: [], also: [], related: [] } };
    if (ctx.kind === "noncombat") return Object.assign(empty, { reason: "noncombat" });
    if (ctx.emptyKind) return Object.assign(empty, { reason: ctx.emptyKind });
    const list = builds || [];
    const kits = [];
    list.filter((b) => b.kind === "warframe" && !b.ladder).forEach((frame) => {
      const reason = fitReason(frame, ctx);
      if (!reason || reason === "none") return;
      const kit = assembleLoadout(frame, list, ctx);
      if (!kit) return;
      kit.reason = reason;
      kit.exact = reason === "exact";
      kit.also = reason === "also";
      kit.related = reason === "related";
      kit.fallback = false;
      kit.score = scoreBuild(frame, ctx) + weaponCount(frame, list) * 6;
      kits.push(kit);
    });
    const order = { exact: 0, also: 1, related: 2 };
    kits.sort((a, b) => (order[a.reason] - order[b.reason]) || (b.score - a.score));
    return {
      ctx,
      kits,
      reason: kits.length ? kits[0].reason : "none",
      groups: {
        exact: kits.filter((k) => k.reason === "exact"),
        also: kits.filter((k) => k.reason === "also"),
        related: kits.filter((k) => k.reason === "related")
      }
    };
  }
  function pickBestKit(builds, activity, weeklyItem, sub) {
    const listed = listFittingKits(builds, activity, weeklyItem, sub);
    if (!listed.kits.length) return { ctx: listed.ctx, kit: null, reason: listed.reason, kits: [], groups: listed.groups };
    return { ctx: listed.ctx, kit: listed.kits[0], reason: listed.kits[0].reason, kits: listed.kits, groups: listed.groups };
  }
  function emptyModeReason(ctx) {
    if (!ctx) return "There are no riven-free Quick Builds in the app yet for this selection. Nothing is hidden — the library just does not have a matching loadout yet.";
    if (ctx.kind === "noncombat") {
      const title = ctx.name || "This item";
      return title + " is a vendor or event listing, not a combat mission, so the app does not offer a loadout for it.";
    }
    if (ctx.emptyKind === "railjack") return "There is no Railjack or Archwing Quick Build in the library yet. Ground loadouts do not cover the Plexus, Archwing, Arch-gun, or Arch-melee this mode uses.";
    if (ctx.emptyKind === "eidolon") return "Eidolon shields fall to Operator and Amp Void damage, then the limbs are broken with weapons. There is no Amp or Operator Quick Build in the library yet, so the app does not offer a full Eidolon loadout.";
    if (ctx.emptyKind === "cascade") return "Void Cascade Exolizers and Thrax spectral forms need Operator or Amp Void damage. There is no Amp or Operator Quick Build in the library yet, so the app does not offer a full Cascade loadout.";
    if (ctx.emptyKind === "boss" || ctx.emptyKind === "bosses-parent") return "Named bosses usually need their own loadout. There is no dedicated Quick Build for this fight in the library yet. Archon Nira and Archon Boreal have their own sub-cards when those builds exist.";
    return "There are no riven-free Quick Builds in the app yet for this selection. Nothing is hidden — the library just does not have a matching loadout yet.";
  }
  function emptyModeCite(ctx) {
    if (!ctx) return null;
    if (ctx.emptyKind === "railjack") return { url: "https://wiki.warframe.com/w/Empyrean", title: "Empyrean" };
    if (ctx.emptyKind === "eidolon") return { url: "https://wiki.warframe.com/w/Eidolon", title: "Eidolon" };
    if (ctx.emptyKind === "cascade") return { url: "https://wiki.warframe.com/w/Void_Cascade", title: "Void Cascade" };
    if (ctx.emptyKind === "boss" || ctx.emptyKind === "bosses-parent") return { url: "https://wiki.warframe.com/w/Bosses", title: "Bosses" };
    return null;
  }
  const MODE_NOTES = {
    Circuit: {
      text: "In The Circuit the game gives you a random set of Warframes and weapons in Teshin's Cave, and that list changes with each Duviri spiral. Companions and gear items stay behind. No single loadout fits everyone. The builds below are Circuit options the app has found. Use one if it appears in your offers, or adapt it to whatever you're given.",
      url: "https://wiki.warframe.com/w/The_Circuit",
      title: "The Circuit"
    },
    Archimedea: {
      text: "Deep and Temporal Archimedea lock one loadout for all three missions: you can't switch mid-run. Each week the game also lists a personal set of Warframes and weapons to study for extra research points. That list is different for each player, and it can include items you don't own. The builds below are options the app has found. Take one if it fits what you can bring, or adjust to the gear you're working with.",
      url: "https://wiki.warframe.com/w/Archimedea_(Mission)",
      title: "Archimedea"
    },
    Sortie: {
      text: "Sorties can add daily conditions, including limits such as assault rifle, shotgun, bow, sniper, secondary, or melee only. Those change every day, so no single weapon loadout always fits. The Warframes below can be used in a Sortie; adjust weapons to today's modifiers.",
      url: "https://wiki.warframe.com/w/Sortie",
      title: "Sortie"
    }
  };
  function modeNote(ctx) {
    if (!ctx) return null;
    if (ctx.mode === "Circuit") return MODE_NOTES.Circuit;
    if (ctx.mode === "Archimedea") return MODE_NOTES.Archimedea;
    if (ctx.mode === "Sortie") return MODE_NOTES.Sortie;
    return null;
  }

  const api = {
    TAB_IDS, load, parseHash, writeHash, getFilters, setFilters, setFilter, clearFilters, hasFilters,
    modeTags, matchBuild, matchActivity, matchText, select, chip, filterBar, bindFilterBar, syncFilterMeta, formaValue, hasAny,
    bonusList, bonusById, bonusByIdResolved, emptyShards, formatShard, shardTotals, shardSetLines, shardIneligible, formatSource, shardColors: () => (shardData && shardData.colors) || [],
    shardSource: () => (shardData && shardData.source) || "https://wiki.warframe.com/w/Archon_Shard",
    getGuide, renderGuideBody, renderActivityGuide, renderHelp, renderIssues, hasIssues, getIssues, ensureIssues, issuesLoaded, isHeldLoadout, isFilledLoadout,
    openModal, closeModal, bindModals, esc, ensureWideFiltersOpen, isWideFilters, contextFor, scoreBuild, assembleKit, assembleLoadout, emptyLoadout, vehicleSlotNames, pickBestKit, listFittingKits, listTeamReviewedFits, fitReason, exactTags, alsoTagSet, allModeTags, statusLabel, STATUS_PENDING, STATUS_AGREED, modeNote, emptyModeReason, emptyModeCite, dateValue, shareWriteup, formatSource, formatBestRiven, looksLikePath
  };
  root.WFUI = api;
})(typeof window !== "undefined" ? window : globalThis);
