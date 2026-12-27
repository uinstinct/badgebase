// The few things on the page that htmx and plain HTML can't do.
const say = (message) => {
  document.getElementById("status").textContent = message;
};

document.addEventListener("click", async (event) => {
  const button = event.target.closest("button");
  if (!button) {
    return;
  }
  if (button.dataset.copy) {
    const source = document.getElementById(button.dataset.copy);
    try {
      await navigator.clipboard.writeText(source.value ?? source.textContent);
      say("Copied.");
    } catch {
      say("Couldn't copy. Select the text and copy it yourself.");
    }
  } else if ("dismiss" in button.dataset) {
    document.getElementById("key").replaceChildren();
    document.getElementById("snippets")?.focus();
  }
});

for (const failure of ["htmx:sendError", "htmx:responseError", "htmx:timeout"]) {
  document.addEventListener(failure, () => {
    say("That didn't go through. Check your connection, reload the page and try again.");
  });
}

// A status message gets out of the way once it has been read.
const status = document.getElementById("status");
let clearing;
const clearLater = () => {
  clearTimeout(clearing);
  if (status.textContent) {
    clearing = setTimeout(() => status.replaceChildren(), 5000);
  }
};
new MutationObserver(clearLater).observe(status, { childList: true });
clearLater();
