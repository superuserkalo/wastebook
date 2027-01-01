// Pick a request to see the words it came from.
const requests = document.querySelectorAll("[data-from]");
function show(chosen) {
  for (const r of requests) r.setAttribute("aria-pressed", String(r === chosen));
  for (const m of document.querySelectorAll(".said mark")) m.classList.toggle("on", m.id === chosen.dataset.from);
}
for (const r of requests) {
  r.addEventListener("click", () => show(r));
  r.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && show(r));
}
if (requests.length) show(requests[0]);

// Copy buttons. Without JavaScript the command can still be selected by hand.
for (const button of document.querySelectorAll("[data-copy]")) {
  const label = button.querySelector("span");
  const code = button.parentElement.querySelector("code");
  button.hidden = false;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(code.textContent.trim());
      label.textContent = "Copied";
    } catch {
      getSelection().selectAllChildren(code);
      label.textContent = "Selected";
    }
    setTimeout(() => (label.textContent = "Copy"), 2000);
  });
}
