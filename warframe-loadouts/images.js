/* Verified Warframe image helper. Only URLs that returned HTTP 200 are in images.json. */
(function (root) {
  "use strict";

  let manifest = { images: {}, aliases: {} };

  function esc(text) {
    return String(text == null ? "" : text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  async function load() {
    try {
      const res = await fetch(window.__dataUrl ? window.__dataUrl("data/images.json") : "data/images.json", { cache: "force-cache" });
      if (!res.ok) throw new Error("images.json " + res.status);
      manifest = await res.json();
    } catch (err) {
      manifest = { images: {}, aliases: {} };
    }
    return manifest;
  }

  function urlFor(name) {
    if (!name) return "";
    const images = manifest.images || {};
    if (images[name]) return images[name];
    const alias = (manifest.aliases || {})[name];
    if (alias && images[alias]) return images[alias];
    const stripped = String(name).replace(/s$/, "");
    if (images[stripped]) return images[stripped];
    return "";
  }

  function initials(name) {
    const parts = String(name || "?").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "?";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  function html(name, cls) {
    const url = urlFor(name);
    const label = initials(name);
    const klass = cls || "wf-thumb";
    if (!url) {
      return `<span class="wf-thumb-wrap is-fallback" aria-hidden="true"><span class="wf-fallback">${esc(label)}</span></span>`;
    }
    return `<span class="wf-thumb-wrap"><img class="${esc(klass)}" src="${esc(url)}" alt="" loading="lazy" decoding="async" data-wf-img data-fallback-label="${esc(label)}"><span class="wf-fallback hidden">${esc(label)}</span></span>`;
  }

  function bind(rootEl) {
    const scope = rootEl || document;
    scope.querySelectorAll("img[data-wf-img]").forEach((img) => {
      if (img.dataset.bound === "1") return;
      img.dataset.bound = "1";
      img.addEventListener("error", () => {
        img.classList.add("hidden");
        const wrap = img.closest(".wf-thumb-wrap");
        if (wrap) {
          wrap.classList.add("is-fallback");
          const badge = wrap.querySelector(".wf-fallback");
          if (badge) badge.classList.remove("hidden");
        }
      });
    });
  }

  root.WFImages = { load, urlFor, html, bind, initials };
})(typeof window !== "undefined" ? window : globalThis);
