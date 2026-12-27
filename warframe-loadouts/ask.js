/* Ask Anonymousx6x drawer and Report Issue / Feedback.
   Ask talks to the Warframe Loadouts helper service and always sends matching
   snippets from the app's own data files as context. Feedback opens the
   visitor's email app, addressed to the site's feedback inbox. */
(function () {
  "use strict";
  const SERVICE = "https://warframe-ai-proxy.anonymousx6x.workers.dev";
  const esc = (t) => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const $ = (id) => document.getElementById(id);

  let overlay = null;
  let dataCache = {};

  function buildDrawer() {
    if (overlay) return overlay;
    overlay = document.createElement("div");
    overlay.className = "drawer-overlay";
    overlay.id = "ask-drawer";
    overlay.hidden = true;
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-hidden", "true");
    overlay.setAttribute("aria-labelledby", "ask-title");
    overlay.innerHTML = `
      <div class="drawer" role="document">
        <button type="button" class="modal-close act" data-close-ask aria-label="Close">Close</button>
        <div class="drawer-body">
          <h3 id="ask-title">Ask Anonymousx6x</h3>
          <p class="muted">Ask about builds, farming, mechanics, known issues, or what is live right now. Answers use this app's own data first.</p>
          <div class="ask-tabs" role="tablist" aria-label="Ask or report">
            <button type="button" class="act slim-act" data-ask-tab="ask" aria-selected="true">Ask a question</button>
            <button type="button" class="act slim-act" data-ask-tab="feedback" aria-selected="false">Report Issue / Feedback</button>
          </div>
          <div id="ask-pane-ask">
            <form id="ask-form">
              <label class="hidden" for="ask-input">Your question</label>
              <textarea id="ask-input" class="search" rows="3" placeholder="e.g. Where do I farm Argon Crystals?" style="width:100%;resize:vertical"></textarea>
              <p><button type="submit" class="act primary" id="ask-send">Ask</button>
              <span class="muted" id="ask-status" role="status"></span></p>
            </form>
            <div id="ask-thread" aria-live="polite"></div>
          </div>
          <div id="ask-pane-feedback" hidden>
            <form id="feedback-form">
              <label for="feedback-input">What is wrong, missing, or worth adding?</label>
              <textarea id="feedback-input" class="search" rows="5" placeholder="Describe the issue or idea. The page you are on is attached automatically." style="width:100%;resize:vertical"></textarea>
              <p class="muted">Sending opens your email app with your message and the current page filled in, addressed to this site's feedback inbox. If a screenshot helps, attach it to the email before you send it.</p>
              <p><button type="submit" class="act primary" id="feedback-send">Send feedback by email</button>
              <span class="muted" id="feedback-status" role="status"></span></p>
            </form>
          </div>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay || event.target.closest("[data-close-ask]")) closeDrawer();
      const tab = event.target.closest("[data-ask-tab]");
      if (tab) switchTab(tab.dataset.askTab);
    });
    $("ask-form").addEventListener("submit", onAsk);
    $("feedback-form").addEventListener("submit", onFeedback);
    return overlay;
  }

  function switchTab(which) {
    buildDrawer();
    $("ask-pane-ask").hidden = which !== "ask";
    $("ask-pane-feedback").hidden = which !== "feedback";
    overlay.querySelectorAll("[data-ask-tab]").forEach((b) =>
      b.setAttribute("aria-selected", b.dataset.askTab === which ? "true" : "false"));
    const input = $(which === "ask" ? "ask-input" : "feedback-input");
    if (input) input.focus();
  }

  function openDrawer(tab) {
    buildDrawer();
    overlay.hidden = false;
    overlay.setAttribute("aria-hidden", "false");
    document.body.classList.add("drawer-open");
    switchTab(tab || "ask");
  }

  function closeDrawer() {
    if (!overlay) return;
    overlay.hidden = true;
    overlay.setAttribute("aria-hidden", "true");
    document.body.classList.remove("drawer-open");
  }

  async function loadData(name) {
    if (dataCache[name]) return dataCache[name];
    const res = await fetch("data/" + name, { cache: "force-cache" });
    if (!res.ok) throw new Error(name + " HTTP " + res.status);
    dataCache[name] = await res.json();
    return dataCache[name];
  }

  function termsOf(question) {
    return [...new Set(String(question).toLowerCase().split(/[^a-z0-9']+/).filter((w) => w.length >= 3))];
  }

  function matches(text, terms) {
    const hay = String(text || "").toLowerCase();
    return terms.some((t) => hay.includes(t));
  }

  async function buildContext(question) {
    const terms = termsOf(question);
    const parts = [];
    const push = (label, text) => {
      if (text) parts.push(label + ": " + String(text).slice(0, 900));
    };
    try {
      const farming = await loadData("farming.json");
      for (const card of (farming.resources || []).slice(0, 400)) {
        if (matches(card.name + " " + (card.aliases || []).join(" ") + " " + card.category, terms)) {
          push("Farming card " + card.name, card.fastest + (card.best ? " Best: " + card.best.method : ""));
        }
      }
    } catch { /* context is best-effort */ }
    try {
      const mech = await loadData("mechanics.json");
      const rows = mech.playbooks || mech.topics || mech.entries || [];
      for (const row of rows) {
        if (matches((row.title || "") + " " + (row.text || row.body || ""), terms)) {
          push("Mechanics " + (row.title || ""), row.text || row.body || "");
        }
      }
    } catch { /* best-effort */ }
    try {
      const issues = await loadData("issues.json");
      const rows = issues.issues || issues.items || (Array.isArray(issues) ? issues : []);
      for (const row of rows) {
        if (matches((row.title || "") + " " + (row.detail || row.text || ""), terms)) {
          push("Known issue " + (row.title || ""), (row.detail || row.text || "") + (row.status ? " Status: " + row.status : ""));
        }
      }
    } catch { /* best-effort */ }
    try {
      const live = (window.WFLive && window.WFLive.data) || (await loadData("live.json"));
      const bits = [];
      if (live.sortie) bits.push("Sortie: " + live.sortie.boss + " until " + live.sortie.expiry);
      if (live.archonHunt) bits.push("Archon Hunt: " + live.archonHunt.archon + " until " + live.archonHunt.expiry);
      if (live.baro) bits.push("Baro Ki'Teer: " + live.baro.status + " at " + live.baro.relay);
      if (live.circuit) bits.push("Circuit Steel Path picks: " + (live.circuit.steelPath || []).join(", "));
      push("Live now (fetched " + (live.fetchedAt || "") + ")", bits.join(". "));
    } catch { /* best-effort */ }
    try {
      const builds = await loadData("builds.json");
      for (const frame of builds.frames || []) {
        if (matches(frame.name, terms)) {
          push("Build " + frame.name, "Status " + (frame.status || "") + ", " + ((frame.steps || []).length) + " ladder steps from 0 Forma to God.");
        }
      }
      for (const qb of builds.quickBuilds || []) {
        if (matches((qb.name || "") + " " + (qb.frame || ""), terms)) {
          push("Quick Build " + (qb.name || ""), "Frame " + (qb.frame || "") + ", Forma " + (qb.forma != null ? qb.forma : ""));
        }
      }
    } catch { /* best-effort */ }
    return parts.join("\n").slice(0, 9000);
  }

  function addExchange(question, answerHtml) {
    const thread = $("ask-thread");
    const block = document.createElement("div");
    block.className = "ask-exchange";
    block.innerHTML = `<p><strong>You:</strong> ${esc(question)}</p><div class="ask-answer">${answerHtml}</div>`;
    thread.prepend(block);
    return block.querySelector(".ask-answer");
  }

  async function onAsk(event) {
    event.preventDefault();
    const input = $("ask-input");
    const question = input.value.trim();
    if (!question) return;
    const send = $("ask-send");
    const status = $("ask-status");
    send.disabled = true;
    status.textContent = "Checking the app's data and asking… this can take a little while.";
    const answerBox = addExchange(question, "<p class=\"muted\">Working on it…</p>");
    try {
      const context = await buildContext(question);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 180000);
      let res;
      try {
        res = await fetch(SERVICE + "/ask", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question, context, page: location.hash || "#home" }),
          signal: controller.signal
        });
      } finally {
        clearTimeout(timer);
      }
      const raw = await res.text();
      let answer = raw;
      try {
        const data = JSON.parse(raw);
        answer = data.answer || data.text || data.response || data.message || raw;
      } catch { /* plain text answer */ }
      if (!res.ok) throw new Error("HTTP " + res.status);
      answerBox.innerHTML = String(answer).split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
      status.textContent = "";
      input.value = "";
    } catch (err) {
      answerBox.innerHTML = "<p>Sorry, no answer came back just now. Check your connection and try again, or use Search and the Farming tab in the meantime.</p>";
      status.textContent = "";
    } finally {
      send.disabled = false;
    }
  }

  function onFeedback(event) {
    event.preventDefault();
    const input = $("feedback-input");
    const message = input.value.trim();
    if (!message) return;
    const status = $("feedback-status");
    const subject = "Warframe Loadouts feedback";
    const body = message + "\n\n(You can attach screenshots to this email before sending if they help show the issue.)\n\nPage: " + (location.hash || "#home") + "\n" + location.href;
    status.textContent = "Opening your email app…";
    location.href = "mailto:anonymousx6x@muse.ai?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
  }

  document.addEventListener("click", (event) => {
    if (event.target.closest("[data-open-ask]")) openDrawer("ask");
    if (event.target.closest("[data-open-feedback]")) openDrawer("feedback");
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && overlay && !overlay.hidden) closeDrawer();
  });
})();
