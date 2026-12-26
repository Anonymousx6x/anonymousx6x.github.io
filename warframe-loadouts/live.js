/* Live "Now in game" panel. Reads data/live.json written by the GitHub Action. */
(function (root) {
  "use strict";

  const esc = (t) => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  let live = null;
  let loadError = "";
  let timer = null;

  function ago(iso) {
    if (!iso) return "";
    const ms = Date.now() - Date.parse(iso);
    if (!Number.isFinite(ms) || ms < 0) return "just now";
    const min = Math.round(ms / 60000);
    if (min < 1) return "just now";
    if (min === 1) return "1 min ago";
    if (min < 120) return min + " min ago";
    const hr = Math.round(min / 60);
    return hr + " hr ago";
  }

  function countdown(iso) {
    if (!iso) return "";
    const ms = Date.parse(iso) - Date.now();
    if (!Number.isFinite(ms)) return "";
    if (ms <= 0) return "ended";
    const total = Math.floor(ms / 1000);
    const d = Math.floor(total / 86400);
    const h = Math.floor((total % 86400) / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (d) return d + "d " + h + "h";
    if (h) return h + "h " + m + "m";
    if (m) return m + "m " + s + "s";
    return s + "s";
  }

  function stale(data) {
    if (!data || !data.fetchedAt) return true;
    return Date.now() - Date.parse(data.fetchedAt) > 6 * 60 * 60 * 1000;
  }

  async function load() {
    try {
      const res = await fetch("data/live.json", { cache: "no-store" });
      if (!res.ok) throw new Error("live.json " + res.status);
      live = await res.json();
      loadError = "";
    } catch (err) {
      live = null;
      loadError = err.message || "missing";
    }
    return live;
  }

  function tickNodes(rootEl) {
    if (!rootEl) return;
    rootEl.querySelectorAll("[data-countdown]").forEach((el) => {
      el.textContent = countdown(el.getAttribute("data-countdown"));
    });
    const stamp = rootEl.querySelector("[data-live-ago]");
    if (stamp && live) stamp.textContent = "Updated " + ago(live.fetchedAt);
  }

  function card(title, body, href, expiry) {
    const time = expiry ? `<span class="live-count" data-countdown="${esc(expiry)}">${esc(countdown(expiry))}</span>` : "";
    const inner = `<div class="live-card-head"><h3>${esc(title)}</h3>${time}</div>${body}`;
    return href
      ? `<a class="live-card" href="${esc(href)}">${inner}</a>`
      : `<article class="live-card">${inner}</article>`;
  }

  function fallback(weekly) {
    const note = weekly && weekly.note ? weekly.note : "Live world-state data is not available yet. Use the manual This Week notes below.";
    return `<section class="live-panel is-fallback">
      <div class="live-head"><h2>Now in game</h2><span class="muted small">Manual notes</span></div>
      <p class="muted">${esc(note)}</p>
    </section>`;
  }

  function render(weekly) {
    if (!live || stale(live)) return fallback(weekly);
    const sortie = live.sortie ? card(
      "Sortie · " + live.sortie.boss,
      `<p>${esc((live.sortie.missions || []).map((m) => m.mission + " · " + m.modifier).join(" · "))}</p>`,
      live.sortie.href,
      live.sortie.expiry
    ) : "";
    const archon = live.archonHunt ? card(
      live.archonHunt.archon,
      `<p>${esc((live.archonHunt.missions || []).map((m) => m.mission + " at " + m.node).join(" · "))}</p>`,
      live.archonHunt.href,
      live.archonHunt.expiry
    ) : "";
    const baro = live.baro ? card(
      "Baro Ki'Teer · " + live.baro.status,
      `<p>${esc(live.baro.relay)}${live.baro.inventory && live.baro.inventory.length ? " · " + live.baro.inventory.length + " items listed" : ""}</p>`,
      live.baro.href,
      live.baro.here ? live.baro.expiry : live.baro.activation
    ) : "";
    const vault = live.primeResurgence ? card(
      "Prime Resurgence",
      `<p>${esc((live.primeResurgence.featured || []).slice(0, 6).join(", ") || "Current vault rotation")}</p>`,
      live.primeResurgence.href,
      live.primeResurgence.expiry
    ) : "";
    const circuit = live.circuit ? card(
      "The Circuit",
      `<p>Normal: ${esc((live.circuit.normal || []).join(", "))}</p><p>Steel Path Incarnon: ${esc((live.circuit.steelPath || []).join(", "))}</p>`,
      live.circuit.href,
      live.circuit.expiry
    ) : "";
    const arch = (live.archimedea || []).map((a) => card(
      a.name,
      `<p>${esc((a.missions || []).map((m) => m.mission).join(" · "))}</p>`,
      a.href,
      a.expiry
    )).join("");
    const desc = live.descendia ? card(
      "The Descendia",
      `<p>${esc((live.descendia.floors || []).slice(0, 4).map((f) => "Floor " + f.floor + " " + f.type).join(" · "))}</p>`,
      live.descendia.href,
      live.descendia.expiry
    ) : "";
    const cycles = live.cycles ? `<div class="live-cycles">${["cetus", "vallis", "cambion", "duviri"].map((k) => {
      const c = live.cycles[k];
      if (!c) return "";
      return `<a class="live-cycle" href="${esc(c.href || "#weekly")}"><strong>${esc(c.place)}</strong><span>${esc(c.state)}</span><span class="live-count" data-countdown="${esc(c.expiry)}">${esc(countdown(c.expiry))}</span></a>`;
    }).join("")}</div>` : "";
    const fissureBits = (live.fissures || []).slice(0, 6).map((g) => `${g.tier}${g.steelPath ? " SP" : ""} (${g.missions.length})`).join(" · ");
    const stormBits = (live.voidStorms || []).map((g) => `${g.tier} (${g.missions.length})`).join(" · ");
    const fissures = card("Void Fissures", `<p>${esc(fissureBits || "None listed")}</p>`, "#weekly", ((live.fissures || [])[0] && live.fissures[0].missions[0] && live.fissures[0].missions[0].expiry) || null);
    const storms = card("Railjack Void Storms", `<p>${esc(stormBits || "None listed")}</p>`, "#activities/railjack", ((live.voidStorms || [])[0] && live.voidStorms[0].missions[0] && live.voidStorms[0].missions[0].expiry) || null);

    return `<section class="live-panel">
      <div class="live-head">
        <h2>Now in game</h2>
        <span class="muted small" data-live-ago>Updated ${esc(ago(live.fetchedAt))}</span>
      </div>
      <p class="muted small">Game build ${esc(live.version || live.buildLabel || "")}. Timers tick on this page. Open a card for matching builds.</p>
      ${cycles}
      <div class="live-grid">${sortie}${archon}${baro}${vault}${circuit}${arch}${desc}${fissures}${storms}</div>
    </section>`;
  }

  function mount(ids, weekly) {
    (ids || []).forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = render(weekly);
    });
    if (timer) clearInterval(timer);
    timer = setInterval(() => {
      (ids || []).forEach((id) => tickNodes(document.getElementById(id)));
    }, 1000);
  }

  root.WFLive = { load, render, mount, get data() { return live; }, get error() { return loadError; } };
})(typeof window !== "undefined" ? window : globalThis);
