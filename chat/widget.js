// The change desk: a chat that floats over every page of the site. Someone the owner trusts writes what to change;
// the change is made on a draft, shown under /preview/, and goes live only when the owner approves it with the
// owner's code. The server adds this script to every page it serves (server.js), so the pages themselves never
// carry it and a change to the pages cannot remove it. Everything lives in a shadow root, so the site's styles and
// the chat's never touch.
(() => {
  if (window.__changeDesk) return;
  window.__changeDesk = true;
  // Customers never see the desk: it shows only on a phone or computer where the site was once opened with
  // "?desk=1" (and "?desk=0" hides it again), and on the preview pages.
  try { const asked = new URLSearchParams(location.search).get("desk"); if (asked !== null) localStorage.setItem("changeDesk.on", asked === "0" ? "" : "1"); } catch { /* no storage */ }
  let shown = location.pathname === "/preview" || location.pathname.startsWith("/preview/");
  try { shown = shown || localStorage.getItem("changeDesk.on") === "1"; } catch { /* no storage */ }
  if (!shown) return;

  const api = async (route, body) => {
    const response = await fetch(`/api/chat/${route}`, body === undefined ? { credentials: "same-origin" } : { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: response.status, data: await response.json().catch(() => ({})) };
  };
  const NAMES = { ANTHROPIC_API_KEY: "a Claude API key", GITHUB_TOKEN: "a GitHub token", CHAT_INVITE_CODE: "an invite code", CHAT_APPROVE_CODE: "the owner's approval code" };
  const KEY = "changeDesk.talk";
  const inPreview = location.pathname === "/preview" || location.pathname.startsWith("/preview/");
  let talk = [];
  try { talk = JSON.parse(sessionStorage.getItem(KEY) || "[]"); } catch { talk = []; }
  const keep = () => { try { sessionStorage.setItem(KEY, JSON.stringify(talk.slice(-30))); } catch { /* not kept */ } };
  let status = null;
  let busy = false;
  let open = false;
  let askOwner = null; // "approve" | "discard" while the owner's code is being asked for
  let note = "";

  const host = document.createElement("div");
  host.style.cssText = "position:fixed;right:0;bottom:0;z-index:2147483647;";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>
    :host{all:initial}
    [hidden]{display:none!important}
    *{box-sizing:border-box;font-family:system-ui,-apple-system,'Segoe UI',sans-serif}
    .bubble{position:fixed;right:18px;bottom:18px;width:58px;height:58px;border-radius:29px;border:0;background:#241d2c;color:#f0c89b;cursor:pointer;box-shadow:0 6px 22px rgba(20,14,28,.35);display:flex;align-items:center;justify-content:center}
    .bubble:focus-visible,button:focus-visible,input:focus-visible,textarea:focus-visible,a:focus-visible{outline:3px solid #a15231;outline-offset:2px}
    .dot{position:absolute;top:6px;right:6px;width:12px;height:12px;border-radius:6px;background:#f0c89b;border:2px solid #241d2c}
    .panel{position:fixed;right:12px;bottom:86px;width:min(380px,calc(100vw - 24px));height:min(560px,calc(100vh - 110px));background:#f6f2e9;color:#211d25;border:1px solid #241d2c;border-radius:10px;box-shadow:0 14px 44px rgba(20,14,28,.4);display:flex;flex-direction:column;overflow:hidden;font-size:15px;line-height:1.45}
    .head{background:#241d2c;color:#fff4e5;padding:12px 14px;display:flex;justify-content:space-between;align-items:center;gap:10px}
    .head b{font-family:Georgia,serif;font-weight:400;font-size:18px}
    .head small{display:block;color:#d9cdd4;font-size:12px}
    .x{background:none;border:0;color:#fff4e5;font-size:15px;min-width:44px;min-height:44px;cursor:pointer}
    .body{flex:1;overflow:auto;padding:12px 14px;display:flex;flex-direction:column;gap:10px}
    .msg{max-width:88%;padding:9px 12px;border-radius:10px;white-space:pre-wrap;overflow-wrap:anywhere}
    .me{align-self:flex-end;background:#241d2c;color:#f6f2e9}
    .it{align-self:flex-start;background:#fffaf2;border:1px solid #d3c9bb}
    .hint{color:#665f65;font-size:13.5px}
    .draft{border-top:1px solid #d3c9bb;background:#efe2cf;padding:10px 14px;display:flex;flex-direction:column;gap:8px;font-size:14px}
    .row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
    .btn{min-height:40px;padding:0 12px;border-radius:6px;border:1px solid #241d2c;background:#f6f2e9;color:#211d25;font-size:14px;font-weight:650;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center}
    .btn.go{background:#241d2c;color:#f6f2e9}
    .btn:disabled{opacity:.45;cursor:default}
    form{border-top:1px solid #d3c9bb;padding:10px 14px;display:flex;gap:8px;align-items:flex-end;background:#f6f2e9}
    textarea,input{flex:1;min-height:44px;padding:10px 12px;border:1px solid #9c9093;border-radius:6px;background:#fffaf2;color:#211d25;font-size:15px;resize:none}
    label{font-weight:650;font-size:14px}
    .gate{padding:16px 14px;display:flex;flex-direction:column;gap:10px}
  </style>
  <button class="bubble" type="button" aria-label="Open the change desk" aria-expanded="false">
    <svg width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6.5h18v11H11l-5 4v-4H4z"/><path d="M9 11h8M9 14h5"/></svg>
    <span class="dot" hidden></span>
  </button>
  <div class="panel" role="dialog" aria-label="Change desk" hidden></div>`;
  const bubble = root.querySelector(".bubble");
  const panel = root.querySelector(".panel");
  const dot = root.querySelector(".dot");
  const el = (tag, attrs = {}, text) => { const node = document.createElement(tag); for (const [name, value] of Object.entries(attrs)) { if (name === "class") node.className = value; else if (value !== false && value !== null) node.setAttribute(name, value === true ? "" : value); } if (text !== undefined) node.textContent = text; return node; };

  async function refresh() {
    const { data } = await api("status").catch(() => ({ data: null }));
    status = data;
    dot.hidden = !(status && status.draft && status.draft.files.length);
    draw();
  }

  function draw() {
    if (!open) return;
    panel.textContent = "";
    const head = el("div", { class: "head" });
    const title = el("div");
    title.append(el("b", {}, "Change desk"), el("small", {}, inPreview ? "You are looking at the preview" : "Ask for a change to this site"));
    const close = el("button", { class: "x", type: "button", "aria-label": "Close the change desk" }, "Close");
    close.onclick = toggle;
    head.append(title, close);
    panel.append(head);

    if (!status) { panel.append(el("div", { class: "gate hint" }, "Loading…")); return; }
    if (!status.configured) {
      const gate = el("div", { class: "gate" });
      gate.append(el("div", {}, "The change desk is not connected yet."), el("div", { class: "hint" }, `The owner still has to add in Railway: ${status.missing.map((name) => NAMES[name] || name).join(", ")}.`));
      panel.append(gate);
      return;
    }
    if (!status.entered) {
      const gate = el("form", { class: "gate" });
      gate.style.cssText = "border:0;flex-direction:column;align-items:stretch";
      const input = el("input", { id: "code", type: "password", autocomplete: "off", "aria-describedby": "codeNote" });
      const label = el("label", { for: "code" }, "Invite code");
      const go = el("button", { class: "btn go", type: "submit" }, "Enter");
      gate.append(label, input, go, el("div", { class: "hint", id: "codeNote" }, note || "Ask the owner of the site for the code."));
      gate.onsubmit = async (event) => { event.preventDefault(); const { status: code } = await api("enter", { code: input.value }); note = code === 200 ? "" : "That code is not right."; await refresh(); };
      panel.append(gate);
      return;
    }

    const body = el("div", { class: "body", "aria-live": "polite" });
    if (!talk.length) body.append(el("div", { class: "hint" }, "Write what you want changed, in your own words. For example: “Make the Toast price €89” or “Add a line about Greek subtitles under the sample film”. Your change is made on a preview first; the owner approves it before it goes live."));
    for (const turn of talk) body.append(el("div", { class: `msg ${turn.role === "user" ? "me" : "it"}` }, turn.text));
    if (busy) body.append(el("div", { class: "msg it" }, "Working on it… this can take a minute."));
    panel.append(body);
    body.scrollTop = body.scrollHeight;

    const draft = status.draft;
    if (draft && draft.files.length) {
      const bar = el("div", { class: "draft" });
      bar.append(el("div", {}, `A draft is waiting: ${draft.files.length} file${draft.files.length === 1 ? "" : "s"} changed (${draft.files.map((file) => file.path.replace(/^web\//, "")).join(", ")}).`));
      const row = el("div", { class: "row" });
      const view = el("a", { class: "btn", href: inPreview ? "/" : "/preview/" }, inPreview ? "Back to the live site" : "Open the preview");
      const live = el("button", { class: "btn go", type: "button", disabled: busy }, "Make it live");
      const drop = el("button", { class: "btn", type: "button", disabled: busy }, "Discard");
      live.onclick = () => decide("approve");
      drop.onclick = () => decide("discard");
      row.append(view, live, drop);
      bar.append(row);
      if (askOwner) {
        const ask = el("form", { class: "row" });
        ask.style.cssText = "border:0;padding:0;background:none";
        const input = el("input", { id: "owner", type: "password", autocomplete: "off", "aria-label": "Owner's approval code" });
        input.placeholder = "Owner's approval code";
        const ok = el("button", { class: "btn go", type: "submit" }, askOwner === "approve" ? "Approve" : "Discard");
        ask.append(input, ok);
        ask.onsubmit = (event) => { event.preventDefault(); decide(askOwner, input.value); };
        bar.append(ask);
      }
      if (note) bar.append(el("div", { class: "hint" }, note));
      panel.append(bar);
    } else if (note) panel.append(el("div", { class: "draft hint" }, note));

    const form = el("form");
    const box = el("textarea", { rows: "2", "aria-label": "What should change?", disabled: busy });
    box.placeholder = "What should change?";
    const sendButton = el("button", { class: "btn go", type: "submit", disabled: busy }, "Send");
    form.append(box, sendButton);
    form.onsubmit = (event) => { event.preventDefault(); ask(box.value); };
    box.onkeydown = (event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); ask(box.value); } };
    panel.append(form);
  }

  async function decide(what, code) {
    if (!status.owner && code === undefined) { askOwner = what; note = ""; return draw(); }
    busy = true; draw();
    const { status: http, data } = await api(what, code === undefined ? {} : { code });
    busy = false;
    if (http === 403) { askOwner = what; note = "That is not the owner's code."; }
    else if (http === 409) note = data.error === "busy" ? "A change is being made right now. Try again in a moment." : "The draft no longer fits the live site. Discard it and ask again.";
    else if (http !== 200) note = "That did not work. Try again.";
    else { askOwner = null; note = what === "discard" ? "The draft was discarded." : data.result === "merged" ? "Approved. The live site updates in about two minutes." : "There was nothing to make live."; }
    await refresh();
  }

  async function ask(text) {
    const message = (text || "").trim();
    if (busy || message.length < 3) return;
    const history = talk.slice(-12);
    talk.push({ role: "user", text: message }); keep();
    busy = true; note = ""; draw();
    const said = (reply) => { talk.push({ role: "assistant", text: reply }); keep(); };
    const { status: http, data } = await api("send", { message, history }).catch(() => ({ status: 0, data: {} }));
    if (http !== 202) {
      said(http === 409 ? "Another change is being made right now. Try again in a moment." : http === 429 ? "The limit of requests for this hour is reached. Try again later." : http === 401 ? "Please enter the invite code again." : "I could not take this request. Try again.");
      busy = false; return refresh();
    }
    for (let tries = 0; tries < 160; tries += 1) {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      const job = await api(`job?id=${data.id}`).catch(() => null);
      if (job && job.data.state && job.data.state !== "working") { said(job.data.reply || "Done."); break; }
      if (tries === 159) said("This is taking too long. Check again in a few minutes.");
    }
    busy = false;
    await refresh();
  }

  function toggle() {
    open = !open;
    panel.hidden = !open;
    bubble.setAttribute("aria-expanded", String(open));
    bubble.setAttribute("aria-label", open ? "Close the change desk" : "Open the change desk");
    if (open) { draw(); void refresh(); }
  }
  bubble.onclick = toggle;
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && open) toggle(); });
  (document.body || document.documentElement).append(host);
  void refresh();
})();
