const form = document.getElementById("contact-form");
const note = document.getElementById("form-note");
form?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = form.querySelector("button[type=submit]");
  btn.disabled = true; note.className = "form-note"; note.textContent = "Transmitting…";
  try {
    const res = await fetch(form.action, { method: "POST", body: new FormData(form), headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error();
    form.reset(); note.className = "form-note ok"; note.textContent = "Signal received. I'll get back to you soon.";
  } catch {
    note.className = "form-note err"; note.textContent = "That didn't go through. Please try again in a moment.";
  } finally { btn.disabled = false; }
});
