/**
 * Badgebase's Script Include, for websites with no edge or server to do the work.
 * Some Launch Platforms may not see Badges added this way.
 * The service serves this file:
 *
 * <script src="https://badgebase.example.workers.dev/script.js" defer></script>
 *
 * It reads from the address it came from, or from data-service if that is set (domain mode).
 */
(() => {
  const script = /** @type {HTMLScriptElement} */ (document.currentScript);
  const service = script.dataset.service ?? new URL(script.src).origin;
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
