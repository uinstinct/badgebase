/**
 * Badgebase's Script Include, for websites with no edge or server to do the work.
 * Some Launch Platforms may not see Badges added this way.
 *
 * <script src="/badgebase.js" data-service="https://badgebase.example.workers.dev" defer></script>
 */
(() => {
  const service = /** @type {HTMLScriptElement} */ (document.currentScript).dataset.service;
  for (const placeholder of document.querySelectorAll("[data-badgebase]")) {
    const siteId = encodeURIComponent(placeholder.getAttribute("data-badgebase") ?? "");
    fetch(new URL(`/f/${siteId}`, service), { signal: AbortSignal.timeout(5000) })
      .then(async (response) => {
        if (response.ok) {
          placeholder.innerHTML = await response.text();
        }
      })
      // Whatever is in the Placeholder stays.
      .catch((error) => console.warn("Badgebase:", error));
  }
})();
