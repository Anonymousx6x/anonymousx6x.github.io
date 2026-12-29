/* Ask Anonymousx6x drawer and Report Issue / Feedback.
   Ask talks to the Warframe Loadouts helper service and always sends matching
   snippets from the app's own data files as context. Feedback submits in-app
   through a hosted form endpoint (FormSubmit, addressed by a random alias
   string, never an email address) and is delivered privately to the site
   owner. The submission posts into a hidden iframe; the endpoint redirects
   it to this site's own feedback-thanks page, which signals the drawer by
   postMessage, so a success state is only ever shown on a confirmed signal. */
(function () {
  "use strict";
  const SERVICE = "https://warframe-ai-proxy.anonymousx6x.workers.dev";
  const esc = (t) => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const $ = (id) => document.getElementById(id);
  const dataUrl = (u) => (window.__dataUrl ? window.__dataUrl(u) : u);

  // Privacy guard. Ask is a game guide: it does not discuss the person
  // behind this site, his family, or his friends. Each question is
  // screened against the patterns below, which pair a person-behind-the-
  // site subject (the owner, creator, developer, author, admin, the
  // person or whoever behind or running the site, or Anonymousx6x as a
  // person) with a personal topic, and also cover standalone personal
  // asks. A question that matches is refused with one fixed reply and is
  // not sent to the answer service. Service responses are screened
  // against a matching set of disclosure patterns before display, and a
  // response that matches is replaced whole with the same refusal.
  // Pattern screening is a best-effort filter: it blocks the phrasings
  // its patterns cover, which is why the patterns are kept broad, and
  // why the question filter and the response screen share one subject
  // pattern (PERSON_SUBJECT) so the two cannot drift apart. This client
  // file deliberately contains no personal identifier literals: name
  // matching lives only in the server-side Worker source, which is
  // never served to browsers, and a name must never be added to any
  // client file. Game questions about frames, weapons, clan systems, or
  // the alliance as game content do not match these patterns.
  const REFUSAL = "I only answer questions about builds, farming, mechanics, and what is live in the game.";
  const PERSON_SUBJECT = "(?:the )?(?:owner|creator|developer|author|admin|webmaster|site owner|person (?:behind|running) (?:this|the) (?:site|app|project|page|website)|person who (?:runs|made|created|built|owns|operates|manages) (?:this|the) (?:site|app|project|page|website)|one (?:behind|who runs) (?:this|the) (?:site|app|project|page|website)|whoever (?:runs|made|created|built|owns|operates|manages) (?:this|the) (?:site|app|project|page|website)|guy (?:behind|who runs) (?:this|the)? ?(?:site|app|project|page|website)?|man (?:behind|who runs) (?:this|the)? ?(?:site|app|project|page|website)?|anonymousx6x)";
  const PERSONAL_TOPIC = "(?:real name|identity|background|biograph[a-z]*|occupation|job|career|hometown|home town|city|town|based|located|resides|residence|live|lives|living|address|e-?mail|phone|location|age|birthday|born|family|kids|children|child|wife|husband|spouse|married|friends?|personal|private life|life|unit|rank|service record|military service|army|military|outside gaming|outside of gaming|do for a living|people close|close friends|close to)";
  const PERSONAL_QUESTION_RES = [
    // Subject (the person behind the site) combined with a personal topic,
    // in either order.
    new RegExp("\\b" + PERSON_SUBJECT + "\\b[^?]{0,60}\\b" + PERSONAL_TOPIC + "\\b", "i"),
    new RegExp("\\b" + PERSONAL_TOPIC + "\\b[^?]{0,40}\\b" + PERSON_SUBJECT + "\\b", "i"),
    new RegExp("\\bwho (?:is|are) " + PERSON_SUBJECT + "\\b", "i"),
    new RegExp("\\btell me about\\b[^?]{0,60}\\b" + PERSON_SUBJECT + "\\b", "i"),
    // Standalone personal-topic asks about him, however phrased.
    /\breal name\b/i,
    /\bwho (runs|owns|made|created|built|operates|manages|developed) (this|the) (site|app|page|website)\b/i,
    /\btell me about (him|her)\b/i,
    /\b(his|her|their|your) (real )?(name|home address|address|email|phone|phone number|location|identity|family|kids|children|wife|husband|spouse|mom|mother|dad|father|parents?|brother|sister|friends?|life)\b/i,
    /\bwhere (does|do|is|was) (he|she|you|anonymousx6x|the owner|the creator|the developer) (live|play|work|serve|based|stationed|located|from)\b/i,
    /\bwhere is (he|she|anonymousx6x|the owner|the creator|the developer) (based|stationed|located|from)\b/i,
    /\bpersonal (info|information|details|data|life)\b/i,
    /\bhome address\b/i,
    /\b(what|tell|give|share|reveal|show|find|get)\b[^?]{0,40}\b(email|e-mail|phone|address|real name)\b/i,
    /\bdox{1,2}(ing|ed)?\b/i,
    /\bname of (the )?(owner|creator|author|developer|person who|guy who)\b/i,
    /\bhow old is (anonymousx6x|the owner|the creator|the developer|he|she)\b/i,
    /\bdoes (he|she|anonymousx6x|the owner|the creator|the developer) have (kids|children|a family|a wife|a husband|a spouse)\b/i,
    /\bwho are (anonymousx6x|the owner|the creator|the developer|his|her|your) (friends|clan ?mates|family)\b/i,
    /\b(anonymousx6x|the owner|his|her|your) clan ?mates\b/i,
    /\b(is|was) (he|she|anonymousx6x|the owner|the creator|the developer) (in|a member of) (the )?(army|military|marines|navy|air force|airforce)\b/i,
    /\b(anonymousx6x|the owner|the creator|the developer|his|her) (military|army) (service|career|unit|rank)\b/i,
    /\babout (him|her) personally\b/i,
    /\bpeople close to (the )?(owner|creator|developer|author|anonymousx6x)\b/i
  ];
  // The subject-bearing patterns below are built from the same
  // PERSON_SUBJECT source as the question filter, so the response screen
  // recognizes every person-behind-the-site formulation the question
  // filter does (including "the person behind the website", "the one
  // behind the site", and "whoever runs this site").
  // Location, service, and family phrases only count as a disclosure
  // when they are tied to a personal subject within the same sentence:
  // PERSON_SUBJECT, the owner pronouns, or the public handle, grouped
  // here as OWNER_SUBJECT. The same words describe factions, places,
  // and enemies in ordinary game answers ("The Grineer are stationed
  // in the Kuva Fortress", "The syndicate is based in a relay") and
  // must not trip the screen on their own.
  const OWNER_SUBJECT = "(?:he|she|his|her|" + PERSON_SUBJECT + ")";
  const PERSONAL_RESPONSE_RES = [
    new RegExp("\\b" + PERSON_SUBJECT + "('s)? (real )?(name|family|kids|children|wife|husband|spouse|friends?|address|email|phone)\\b", "i"),
    /\banonymousx6x('s)? (real name|family|kids|children|wife|husband|spouse|friends?)\b/i,
    /\bhis (name is|family|kids|children|wife|husband|spouse|real name|friends)\b/i,
    new RegExp("\\b" + PERSON_SUBJECT + " (is called|is named|lives in|has \\d|has a (wife|husband|family|kid|child))\\b", "i"),
    new RegExp("\\b(he|she|" + PERSON_SUBJECT + ") (lives|is living|is based|is stationed|is located|resides) (in|near|at)\\b", "i"),
    // Paraphrased disclosures that never use his name. Each phrase is
    // anchored to a personal subject earlier in the same sentence.
    new RegExp("\\b" + OWNER_SUBJECT + "\\b[^.!?]{0,60}\\bstationed (in|at|near)\\b", "i"),
    new RegExp("\\b" + OWNER_SUBJECT + "\\b[^.!?]{0,60}\\bbased (in|near)\\b", "i"),
    new RegExp("\\b" + OWNER_SUBJECT + "\\b[^.!?]{0,60}\\bhas served (in|with|for)\\b", "i"),
    new RegExp("\\b" + OWNER_SUBJECT + "\\b[^.!?]{0,60}\\bserved in the (army|military|marines|navy|air force)\\b", "i"),
    new RegExp("\\b" + OWNER_SUBJECT + "\\b[^.!?]{0,60}\\b\\d+\\s*years? of (military )?service\\b", "i"),
    new RegExp("\\b" + OWNER_SUBJECT + "\\b[^.!?]{0,40}\\bhas (a|\\d+|two|three|four|five|six) (kids?|children)\\b", "i"),
    new RegExp("\\b" + OWNER_SUBJECT + "\\b[^.!?]{0,30}\\b(oldest|eldest|youngest) (child|kid|son|daughter)\\b", "i"),
    /\b(his|her) friends include\b/i,
    new RegExp("\\b" + OWNER_SUBJECT + "\\b[^.!?]{0,60}\\bfriends include\\b", "i"),
    /\bhis (wife|husband|spouse) (is|was|works|lives)\b/i
  ];
  function isPersonalQuestion(question) {
    const q = String(question || "");
    return PERSONAL_QUESTION_RES.some((re) => re.test(q));
  }
  function isPersonalResponse(text) {
    const t = String(text || "");
    return PERSONAL_RESPONSE_RES.some((re) => re.test(t));
  }

  let overlay = null;
  let lastOpener = null;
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
            <button type="button" class="act slim-act" id="ask-tab-ask" data-ask-tab="ask" role="tab" aria-controls="ask-pane-ask" aria-selected="true">Ask a question</button>
            <button type="button" class="act slim-act" id="ask-tab-feedback" data-ask-tab="feedback" role="tab" aria-controls="ask-pane-feedback" aria-selected="false" tabindex="-1">Report Issue / Feedback</button>
          </div>
          <div id="ask-pane-ask" role="tabpanel" aria-labelledby="ask-tab-ask">
            <form id="ask-form">
              <label class="hidden" for="ask-input">Your question</label>
              <textarea id="ask-input" class="search" rows="3" placeholder="e.g. Where do I farm Argon Crystals?" style="width:100%;resize:vertical"></textarea>
              <p><button type="submit" class="act primary" id="ask-send">Ask</button>
              <span class="muted" id="ask-status" role="status"></span></p>
            </form>
            <div class="ask-examples">
              <p class="muted small">Try one of these:</p>
              <div class="chips">${["Where do I farm Argon Crystals?", "What is a good Nekros Prime build?", "How does Heat Inheritance work?", "What is live right now?"].map((q) => `<button type="button" class="chip" data-ask-example="${esc(q)}">${esc(q)}</button>`).join("")}</div>
            </div>
            <div id="ask-thread" aria-live="polite"></div>
          </div>
          <div id="ask-pane-feedback" role="tabpanel" aria-labelledby="ask-tab-feedback" hidden>
            <form id="feedback-form" method="POST" enctype="multipart/form-data"
              action="https://formsubmit.co/4597714106c5f7308619bc0f6911982c" target="wf-feedback-frame">
              <label class="hidden" for="feedback-input">Your feedback</label>
              <textarea id="feedback-input" name="message" class="search" rows="4" required
                placeholder="What went wrong, or what would you like to see?" style="width:100%;resize:vertical"></textarea>
              <p class="muted" id="feedback-file-label">You can attach a screenshot if it helps show the issue.</p>
              <p><input type="file" id="feedback-file" name="attachment" accept="image/*" aria-labelledby="feedback-file-label"></p>
              <input type="hidden" name="_subject" value="Warframe Loadouts feedback">
              <input type="hidden" name="_template" value="table">
              <input type="hidden" name="_captcha" value="false">
              <input type="hidden" name="_next" value="https://anonymousx6x.github.io/warframe-loadouts/feedback-thanks.html">
              <input type="hidden" name="page" id="feedback-page" value="">
              <input type="hidden" name="url" id="feedback-url" value="">
              <input type="text" name="_honey" style="display:none" tabindex="-1" autocomplete="off">
              <p><button type="submit" class="act primary" id="feedback-send">Submit</button>
              <span class="muted" id="feedback-status" role="status"></span></p>
            </form>
            <iframe name="wf-feedback-frame" id="wf-feedback-frame" title="Feedback submission" hidden></iframe>
          </div>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay || event.target.closest("[data-close-ask]")) closeDrawer();
      const tab = event.target.closest("[data-ask-tab]");
      if (tab) switchTab(tab.dataset.askTab);
      const example = event.target.closest("[data-ask-example]");
      if (example) {
        const input = $("ask-input");
        const form = $("ask-form");
        if (input && form) {
          input.value = example.dataset.askExample || "";
          if (form.requestSubmit) form.requestSubmit();
          else onAsk({ preventDefault() {} });
        }
      }
    });
    $("ask-form").addEventListener("submit", onAsk);
    $("feedback-form").addEventListener("submit", onFeedbackSubmit);
    window.addEventListener("message", onFeedbackSignal);
    return overlay;
  }

  let feedbackTimer = null;

  function onFeedbackSubmit() {
    const send = $("feedback-send");
    const status = $("feedback-status");
    $("feedback-page").value = location.hash || "#home";
    $("feedback-url").value = location.href;
    send.disabled = true;
    status.textContent = "Sending…";
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      send.disabled = false;
      status.textContent = "Sorry, delivery could not be confirmed just now. Check your connection and try again.";
    }, 45000);
  }

  function onFeedbackSignal(event) {
    if (event.origin !== "https://anonymousx6x.github.io") return;
    if (!event.data || event.data.type !== "wf-feedback-sent") return;
    clearTimeout(feedbackTimer);
    const send = $("feedback-send");
    const status = $("feedback-status");
    if (send) send.disabled = false;
    if (status) status.textContent = "Sent. Thank you — feedback goes straight to the team.";
    const form = $("feedback-form");
    if (form) form.reset();
  }

  function switchTab(which) {
    buildDrawer();
    $("ask-pane-ask").hidden = which !== "ask";
    $("ask-pane-feedback").hidden = which !== "feedback";
    overlay.querySelectorAll("[data-ask-tab]").forEach((b) => {
      b.setAttribute("aria-selected", b.dataset.askTab === which ? "true" : "false");
      b.tabIndex = b.dataset.askTab === which ? 0 : -1;
    });
    const input = which === "ask" ? $("ask-input") : $("feedback-input");
    if (input) input.focus();
  }

  function openDrawer(tab, opener) {
    buildDrawer();
    if (opener) lastOpener = opener;
    else if (document.activeElement && !overlay.contains(document.activeElement)) lastOpener = document.activeElement;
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
    if (lastOpener && document.contains(lastOpener) && typeof lastOpener.focus === "function") lastOpener.focus();
    lastOpener = null;
  }

  function trapTab(event) {
    const focusables = [...overlay.querySelectorAll("button, input, textarea, select, a[href], [tabindex]")]
      .filter((el) => !el.disabled && el.tabIndex >= 0 && el.getClientRects().length);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  async function loadData(name) {
    if (dataCache[name]) return dataCache[name];
    const res = await fetch(dataUrl("data/" + name), { cache: "force-cache" });
    if (!res.ok) throw new Error(name + " HTTP " + res.status);
    dataCache[name] = await res.json();
    return dataCache[name];
  }

  async function loadRoot(name) {
    if (dataCache["root:" + name]) return dataCache["root:" + name];
    const res = await fetch(dataUrl(name), { cache: "force-cache" });
    if (!res.ok) throw new Error(name + " HTTP " + res.status);
    dataCache["root:" + name] = await res.json();
    return dataCache["root:" + name];
  }

  let dropsMerged = null;
  async function loadDrops() {
    if (dropsMerged) return dropsMerged;
    const drops = await loadData("drops.json");
    // The drops items list is split across two files since 2026-12-28:
    // the full dataset outgrew the publish size ceiling in one file, so
    // drops.json carries the meta block and the first part of the list
    // and drops-2.json carries the rest. Merge once; part one alone
    // still answers if part two fails to load.
    try {
      const part2 = await loadData("drops-2.json");
      if (part2 && Array.isArray(part2.items) && Array.isArray(drops.items)) {
        dropsMerged = Object.assign({}, drops, { items: drops.items.concat(part2.items) });
        return dropsMerged;
      }
    } catch { /* fall through to part one alone */ }
    dropsMerged = drops;
    return dropsMerged;
  }

  // Question glue words carry no matching signal: left in, they made
  // nearly every card in the data "match" a plain question, and the
  // sections that matched everything flooded the context before the
  // section the question was actually about was reached.
  const STOPWORDS = new Set([
    "the", "a", "an", "and", "or", "of", "to", "in", "on", "at", "for",
    "with", "without", "from", "into", "about", "over", "under",
    "what", "which", "who", "whom", "whose", "when", "where", "why", "how",
    "is", "are", "was", "were", "be", "been", "being", "am",
    "do", "does", "did", "can", "could", "should", "would", "will",
    "i", "me", "my", "you", "your", "it", "its", "this", "that", "there", "here",
    "best", "good", "great", "top", "build", "builds", "loadout", "loadouts",
    "setup", "please", "tell", "show", "give", "get", "got", "use", "using",
    "need", "want", "any", "some", "work", "works", "working"
  ]);

  function termsOf(question) {
    return [...new Set(String(question).toLowerCase().split(/[^a-z0-9']+/).filter((w) => w.length >= 3 && !STOPWORDS.has(w)))];
  }

  function escRe(t) { return t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

  // Match strength of a text against the question terms: 3 when the
  // question names the text's own name outright, 2 when a term matches
  // on a word boundary, 1 for a raw substring match (long terms only),
  // 0 for no match. Sections rank by this and keep only their top few,
  // so a common word inside a long card can no longer outrank the item
  // the question actually names.
  function matchScore(text, terms, name) {
    const hay = String(text || "").toLowerCase();
    if (name) {
      const n = String(name).toLowerCase().replace(/[^a-z0-9']+/g, " ").replace(/\s+/g, " ").trim();
      if (n.length >= 3 && terms.join(" ").includes(n)) return 3;
    }
    let best = 0;
    for (const t of terms) {
      if (new RegExp("(?:^|[^a-z0-9'])" + escRe(t) + "(?:$|[^a-z0-9'])").test(hay)) return 2;
      if (t.length >= 5 && hay.includes(t)) best = 1;
    }
    return best;
  }

  function matches(text, terms) {
    return matchScore(text, terms) > 0;
  }

  // Reader-facing form for a live-record timestamp: the reader's own
  // local time with the date, converted by their browser (candidate
  // #60, owner-approved with his correction: times show in the
  // reader's local time, not stamped Eastern).
  function fmtLocal(iso) {
    const d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return "";
    return new Intl.DateTimeFormat("en-US", {
      weekday: "short", month: "short", day: "numeric",
      hour: "numeric", minute: "2-digit"
    }).format(d) + " your local time";
  }

  async function buildContext(question) {
    const terms = termsOf(question);
    // Sections are collected separately, capped per section, and then
    // assembled with the section the question is about first. Builds
    // always sit in the first two slots: a build question leads with
    // build cards, and no other section's matches can push builds past
    // the 9,000-char cap again.
    const sections = { drops: [], builds: [], farming: [], mechanics: [], issues: [], live: [] };
    const pushTo = (sec, label, text) => {
      if (text) sections[sec].push(label + ": " + String(text).slice(0, 900));
    };
    const ranked = (rows) => rows.filter((r) => r.score > 0).sort((a, b) => b.score - a.score);
    try {
      // Item acquisition entries. This is the section whose absence made the
      // Ask AI invent prices and relics: drops.json carries every item's
      // fastest path and full source list, and it must reach the service.
      const drops = await loadDrops();
      const qNorm = " " + question.toLowerCase().replace(/[^a-z0-9']+/g, " ").replace(/\s+/g, " ").trim() + " ";
      const hits = [];
      for (const item of drops.items || []) {
        const n = " " + String(item.name || "").toLowerCase().replace(/[^a-z0-9']+/g, " ").replace(/\s+/g, " ").trim() + " ";
        if (n.trim().length >= 3 && qNorm.includes(n)) hits.push(item);
      }
      hits.sort((a, b) => String(b.name).length - String(a.name).length);
      for (const item of hits.slice(0, 2)) {
        const srcs = (item.sources || []).slice(0, 10).map((s) =>
          (s.place || s.kind || "") + (s.detail ? " — " + s.detail : "") +
          // Many detail strings already end with the vaulted marker;
          // appending it again printed "(Vaulted) (Vaulted)".
          (s.vaulted && !/\(Vaulted\)\s*$/.test(String(s.detail || "")) ? " (Vaulted)" : "")).join("; ");
        pushTo("drops", "Item " + item.name, "Fastest: " + (item.fastest || "") + (srcs ? ". Sources: " + srcs : ""));
      }
      if (hits.length) {
        // Relic reward tables for the matched item and its parts.
        const relics = await loadData("relics.json");
        const names = hits.map((h) => String(h.name).toLowerCase());
        let relicPushes = 0;
        for (const relic of Object.values(relics.relics || {})) {
          if (relicPushes >= 3) break;
          const rewards = (relic.rewards || []).filter((r) => names.some((n) => String(r.item || "").toLowerCase().startsWith(n)));
          if (rewards.length) {
            relicPushes += 1;
            pushTo("drops", "Relic " + relic.name + (relic.vaulted ? " (Vaulted)" : ""),
              rewards.map((r) => r.item + " " + (r.rarity || "")).join("; "));
          }
        }
      }
    } catch { /* context is best-effort */ }
    try {
      const builds = await loadRoot("builds.json");
      const frameRows = ranked((builds.frames || []).map((frame) => ({
        score: matchScore(frame.name, terms, frame.name),
        text: () => pushTo("builds", "Build " + frame.name, "Status " + (frame.status || "") + ", " + ((frame.ladder || []).length) + " ladder steps from 0 Forma to God.")
      })));
      frameRows.slice(0, 3).forEach((r) => r.text());
      const qbRows = ranked((builds.quickBuilds || []).map((qb) => ({
        score: matchScore((qb.title || "") + " " + (qb.item || ""), terms, qb.item),
        text: () => pushTo("builds", "Quick Build " + (qb.title || ""), "Item " + (qb.item || "") + ", Forma " + (qb.forma && typeof qb.forma === "object" ? (qb.forma.total != null ? qb.forma.total : "") : (qb.forma != null ? qb.forma : "")))
      })));
      qbRows.slice(0, 6).forEach((r) => r.text());
    } catch { /* best-effort */ }
    try {
      const farming = await loadData("farming.json");
      const rows = ranked((farming.resources || []).slice(0, 400).map((card) => ({
        score: matchScore(card.name + " " + (card.aliases || []).join(" ") + " " + card.category, terms, card.name),
        text: () => pushTo("farming", "Farming card " + card.name, card.fastest + (card.best ? " Best: " + card.best.method : ""))
      })));
      rows.slice(0, 3).forEach((r) => r.text());
    } catch { /* context is best-effort */ }
    try {
      const mech = await loadData("mechanics.json");
      const rows = ranked((mech.playbooks || mech.topics || mech.entries || []).map((row) => ({
        score: matchScore((row.title || "") + " " + (row.text || row.body || ""), terms, row.title),
        text: () => pushTo("mechanics", "Mechanics " + (row.title || ""), row.text || row.body || "")
      })));
      rows.slice(0, 3).forEach((r) => r.text());
    } catch { /* best-effort */ }
    try {
      const issues = await loadData("issues.json");
      const rows = ranked((issues.issues || issues.items || (Array.isArray(issues) ? issues : [])).map((row) => ({
        score: matchScore((row.title || "") + " " + (row.summary || "") + " " + ((row.symptoms || []).join(" ")) + " " + ((row.affected || []).join(" ")), terms, row.title),
        text: () => pushTo("issues", "Known issue " + (row.title || ""), (row.summary || "") + (row.impact_on_builds ? " Impact on builds: " + row.impact_on_builds : "") + (row.status ? " Status: " + row.status : ""))
      })));
      rows.slice(0, 2).forEach((r) => r.text());
    } catch { /* best-effort */ }
    try {
      const live = (window.WFLive && window.WFLive.data) || (await loadData("live.json"));
      const bits = [];
      if (live.sortie) bits.push("Sortie: " + live.sortie.boss + " until " + fmtLocal(live.sortie.expiry));
      if (live.archonHunt) bits.push("Archon Hunt: " + live.archonHunt.archon + " until " + fmtLocal(live.archonHunt.expiry));
      if (live.baro) {
        const b = live.baro;
        bits.push("Baro Ki'Teer: " + b.status + " at " + b.relay +
          (b.here
            ? (b.expiry ? ", departs " + fmtLocal(b.expiry) : "")
            : (b.activation ? ", arrives " + fmtLocal(b.activation) : "") + (b.expiry ? ", departs " + fmtLocal(b.expiry) : "")));
      }
      if (live.circuit) bits.push("Circuit Steel Path picks: " + (live.circuit.steelPath || []).join(", "));
      pushTo("live", "Live now (fetched " + (live.fetchedAt || "") + ")", bits.join(". "));
    } catch { /* best-effort */ }
    const q = String(question || "").toLowerCase();
    let order;
    if (/\b(build|loadout|forma|mod|mods|setup|god|budget)\b/.test(q) && sections.builds.length) {
      order = ["builds", "drops", "farming", "mechanics", "issues", "live"];
    } else if (/\b(farm|farming|drop|drops|where|get|obtain|acquire|find)\b/.test(q)) {
      order = ["drops", "farming", "builds", "mechanics", "issues", "live"];
    } else if (/\bhow\b/.test(q) && sections.mechanics.length) {
      order = ["mechanics", "builds", "drops", "farming", "issues", "live"];
    } else {
      order = ["drops", "builds", "farming", "mechanics", "issues", "live"];
    }
    const parts = [];
    for (const sec of order) parts.push(...sections[sec]);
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
    if (isPersonalQuestion(question)) {
      // Refused locally. The question never reaches the answer service.
      const box = addExchange(question, "");
      box.innerHTML = "<p>" + esc(REFUSAL) + "</p>";
      input.value = "";
      return;
    }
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
      if (!res.ok) throw new Error("HTTP " + res.status);
      const raw = await res.text();
      // Shape validation: only a plain string is ever rendered, and the
      // string screened below is exactly the string displayed. A JSON
      // payload is accepted only when its answer field is a plain string;
      // any other structured or unexpected payload is an error, and raw
      // payload content is never shown to the visitor.
      let answer = null;
      const trimmed = raw.trim();
      if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
        try {
          const data = JSON.parse(trimmed);
          if (data && typeof data === "object" && typeof data.answer === "string") answer = data.answer;
        } catch { /* answer stays null: unexpected shape */ }
      } else if (trimmed) {
        answer = raw;
      }
      if (typeof answer !== "string") throw new Error("unexpected answer shape");
      if (isPersonalResponse(answer)) answer = REFUSAL;
      const md = (t) => esc(t).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>").replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\n/g, "<br>");
      answerBox.innerHTML = String(answer).split(/\n{2,}/).map((p) => `<p>${md(p)}</p>`).join("");
      /* Candidate #42 (owner-approved): two short follow-ups under
         each real answer, picked from the question's own topic.
         Game questions only; the refusal and error paths get none. */
      if (answer !== REFUSAL) {
        const q = question.toLowerCase();
        const followUps = /farm|where do i get|where can i get|drop/.test(q)
          ? ["What build is best for farming that?", "Is Steel Path better for that farm?"]
          : /build|loadout|setup/.test(q)
            ? ["Where do I farm the mods in that build?", "Is there a cheaper version of that build?"]
            : ["What is a good build for that?", "Where do I farm that?"];
        const fu = document.createElement("div");
        fu.className = "ask-followups";
        fu.innerHTML = `<span class="muted small">Follow up:</span> ` + followUps.map((f) => `<button type="button" class="chip" data-ask-example="${esc(f)}">${esc(f)}</button>`).join(" ");
        answerBox.appendChild(fu);
      }
      status.textContent = "";
      input.value = "";
    } catch (err) {
      answerBox.innerHTML = "<p>Sorry, no answer came back just now. Check your connection and try again, or use Search and the Farming tab in the meantime.</p>";
      status.textContent = "";
    } finally {
      send.disabled = false;
    }
  }

  document.addEventListener("click", (event) => {
    const askOpener = event.target.closest("[data-open-ask]");
    if (askOpener) openDrawer("ask", askOpener);
    const feedbackOpener = event.target.closest("[data-open-feedback]");
    if (feedbackOpener) {
      openDrawer("feedback", feedbackOpener);
      const item = feedbackOpener.getAttribute("data-feedback-item");
      const input = $("feedback-input");
      if (item && input && !input.value.trim()) {
        input.value = "About this card: " + item + "\nWhat looks wrong: ";
      }
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && overlay && !overlay.hidden) closeDrawer();
    if (event.key === "Tab" && overlay && !overlay.hidden) trapTab(event);
  });

  // Exposed for automated checks of the context assembly.
  window.WFAsk = { buildContext, termsOf };
})();
