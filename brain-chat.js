// Talk to the Brain: type or speak a request, and the Brain routes it to the right department.
//
// How it works:
// - Your message is saved as {"type":"chat","from":"you"} in events.jsonl.
// - With Muse Code installed, server.js sends it straight to your crew lead in Muse Code (bridge.js).
//   The lead's replies and its approval cards (Allow / Deny) show up right here.
// - Without Muse Code, the Brain does a quick first pass in the browser: it splits your request into
//   steps, picks a department for each one by keywords, and puts them on the mission board. Your agents
//   read it with `node log.js --inbox` and reply with `node log.js reply <agent> "<text>"`.
// - Voice in uses your browser's speech recognition. Voice out uses the voices already on your computer.

(function () {
  const DEPTS = OFFICE_CONFIG.departments;
  const deptById = Object.fromEntries(DEPTS.map((d) => [d.id, d]));
  const chat = document.getElementById("chat");
  const input = document.getElementById("chat-input");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Words that point a step at a department. Edit freely.
  const KEYWORDS = {
    research:    ["research", "find", "search", "look up", "compare", "sources", "trend", "trending", "analyze", "analyse", "study", "explore", "what are", "which"],
    content:     ["write", "draft", "post", "caption", "blog", "newsletter", "script", "copy", "article", "thread", "summary", "summarize", "email", "story", "outline"],
    design:      ["design", "logo", "image", "thumbnail", "layout", "banner", "slide", "graphic", "visual", "mockup", "color", "carousel", "poster"],
    engineering: ["build", "code", "app", "website", "landing page", "page", "bug", "fix", "api", "automate", "automation", "integrate", "database", "deploy script", "bot"],
    review:      ["check", "review", "test", "proofread", "verify", "fact", "qa", "audit", "double-check", "edit"],
    delivery:    ["publish", "ship", "launch", "schedule", "send", "upload", "release", "share", "go live"]
  };

  function route(text) {
    const t = " " + text.toLowerCase() + " ";
    let best = null, score = 0;
    for (const [id, words] of Object.entries(KEYWORDS)) {
      const s = words.reduce((n, w) => n + (t.includes(" " + w) ? (w.includes(" ") ? 2 : 1) : 0), 0);
      if (s > score) { score = s; best = id; }
    }
    return best;
  }

  // "Research X, then write a post and design a banner" -> three steps
  function split(text) {
    const parts = text.split(/\s*(?:,?\s+and then\s+|,?\s+then\s+|;\s*|,\s*and\s+|\s+and\s+(?=(?:research|find|search|write|draft|design|make|build|code|check|review|test|publish|ship|post|create|compare)\b))/i)
      .map((p) => p.trim()).filter((p) => p.length > 2);
    return parts.length ? parts : [text];
  }
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1).replace(/[.!?]+$/, "");

  // ---------- Rendering ----------
  function add(ev) {
    const empty = chat.querySelector(".chat-empty"); if (empty) empty.remove();
    const li = document.createElement("li");
    const from = (ev.from || "brain").toLowerCase();
    if (from === "you") { li.className = "msg you"; li.innerHTML = `<span class="who">You</span>${esc(ev.text)}`; }
    else if (from === "brain") {
      li.className = "msg brain";
      li.innerHTML = `<span class="who">🧠 The Brain</span>${esc(ev.text)}` +
        (ev.routes && ev.routes.length ? `<div class="routes">${ev.routes.map((r) => `<span class="route" style="--c:${(deptById[r.dept] || {}).color}">→ ${esc((deptById[r.dept] || {}).name || r.dept)}: ${esc(r.title)}</span>`).join("")}</div>` : "") +
        (ev.ask ? `<div class="pick">${DEPTS.map((d) => `<button style="--c:${d.color}" data-dept="${d.id}" data-text="${esc(ev.ask)}">${d.name}</button>`).join("")}</div>` : "");
    } else if (from === "lead" && !Office.state.agents.get("lead")) {
      li.className = "msg agent"; li.style.setProperty("--c", "#f5c46b");
      li.innerHTML = `<span class="who">⭐ Crew lead (Muse Code)</span>${esc(ev.text)}`;
    } else {
      const a = Office.state.agents.get(from), d = a && deptById[a.dept];
      li.className = "msg agent"; if (d) li.style.setProperty("--c", d.color);
      li.innerHTML = `<span class="who">${esc(a ? a.label : from)}</span>${esc(ev.text)}`;
    }
    chat.appendChild(li); chat.scrollTop = chat.scrollHeight;
  }
  function clear() { chat.innerHTML = `<li class="chat-empty">Tell the Brain what you need.<br>Try: <i>"Research the best cloud certs for 2027, then write a LinkedIn post and design a banner."</i></li>`; }
  clear();

  // ---------- Approval cards from Muse Code ----------
  const cards = new Map();
  function approval(ev, quiet) {
    let li = cards.get(ev.id);
    if (ev.resolved) {
      if (li) li.querySelector(".opts, .done").outerHTML = `<div class="done">✓ ${esc(ev.resolved)}</div>`;
      return;
    }
    const empty = chat.querySelector(".chat-empty"); if (empty) empty.remove();
    li = document.createElement("li");
    li.className = "msg approval"; li.dataset.id = ev.id;
    li.innerHTML = `<span class="who">⚠ The crew lead needs your OK</span>${esc(ev.title)}` +
      (ev.detail ? `<code>${esc(ev.detail)}</code>` : "") +
      `<div class="opts">${(ev.options || []).map((o) => `<button class="${/^allow/.test(o.kind) ? "allow" : ""}" data-option="${esc(o.id)}">${esc(o.name)}</button>`).join("")}</div>`;
    cards.set(ev.id, li);
    chat.appendChild(li); chat.scrollTop = chat.scrollHeight;
    if (!quiet) { document.querySelector('.view[data-v="chat"]').click(); speak("The crew lead needs your OK."); }
  }

  chat.addEventListener("click", async (e) => {
    const o = e.target.closest(".approval .opts button");
    if (o) {
      const li = o.closest(".approval"), opts = li.querySelector(".opts");
      opts.querySelectorAll("button").forEach((x) => (x.disabled = true));
      try {
        const r = await fetch("/api/approval", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: li.dataset.id, option: o.dataset.option }) });
        if (!r.ok) opts.outerHTML = `<div class="done">No longer waiting</div>`;
      } catch { opts.querySelectorAll("button").forEach((x) => (x.disabled = false)); }
      return;
    }
    const b = e.target.closest(".pick button"); if (!b) return;
    b.parentElement.remove();
    dispatchPlan([{ dept: b.dataset.dept, title: cap(b.dataset.text) }]);
  });

  // ---------- Sending ----------
  function dispatchPlan(routes) {
    const names = routes.map((r) => deptById[r.dept].name);
    const reply = routes.length === 1
      ? `On it. Sending this to ${names[0]}.`
      : `Got it. I split that into ${routes.length} steps for ${[...new Set(names)].join(", ").replace(/, ([^,]*)$/, " and $1")}.`;
    routes.forEach((r, i) => Office.send({ type: "task", id: "c" + Date.now().toString(36) + i, title: r.title, dept: r.dept, status: "backlog", source: "you, via the Brain" }));
    Office.send({ type: "chat", from: "brain", text: reply, routes });
  }

  // Is Muse Code the crew lead? Then the lead plans the work, not the keyword router.
  async function museOn() {
    if (!location.protocol.startsWith("http")) return false;
    try { const s = await (await fetch("/api/muse")).json(); return s.enabled && !s.failed; } catch { return false; }
  }

  async function ask(text) {
    text = text.trim(); if (!text) return;
    Office.send({ type: "chat", from: "you", text });
    if (await museOn()) return;
    const steps = split(text).map((s) => ({ title: cap(s), dept: route(s) }));
    let last = null;
    for (const s of steps) { if (!s.dept) s.dept = last; last = s.dept || last; }   // "...and make it shorter" follows the step before
    if (steps.every((s) => !s.dept)) {
      setTimeout(() => Office.send({ type: "chat", from: "brain", text: "Which team should take this one?", ask: text }), 400);
      return;
    }
    steps.forEach((s) => { if (!s.dept) s.dept = steps.find((x) => x.dept).dept; });
    setTimeout(() => dispatchPlan(steps), 500);
  }

  document.getElementById("chat-form").addEventListener("submit", (e) => { e.preventDefault(); ask(input.value); input.value = ""; });

  // ---------- Voice out: your computer's voices ----------
  const synth = window.speechSynthesis;
  const speakBtn = document.getElementById("speak");
  let speakOn = false, voice = null;
  const voiceSel = document.createElement("select");
  voiceSel.className = "voice-pick"; voiceSel.title = "Brain's voice";
  function loadVoices() {
    if (!synth) return;
    const vs = synth.getVoices();
    if (!vs.length) return;
    voiceSel.innerHTML = vs.map((v, i) => `<option value="${i}" ${v.default ? "selected" : ""}>${esc(v.name)} (${esc(v.lang)})</option>`).join("");
    voice = vs.find((v) => v.default) || vs[0];
    wrap.hidden = false;
  }
  const wrap = document.createElement("div"); wrap.className = "voice-row"; wrap.innerHTML = "<span>Brain's voice</span>"; wrap.appendChild(voiceSel);
  wrap.hidden = true;
  document.getElementById("chat-form").after(wrap);
  if (synth) { loadVoices(); synth.onvoiceschanged = loadVoices; voiceSel.onchange = () => (voice = synth.getVoices()[+voiceSel.value]); }
  else speakBtn.hidden = true;

  function setSpeak(on) { speakOn = on; speakBtn.classList.toggle("on", on); speakBtn.textContent = on ? "🔊" : "🔈"; }
  speakBtn.onclick = () => { setSpeak(!speakOn); if (!speakOn && synth) synth.cancel(); };
  function speak(text) {
    if (!speakOn || !synth || !text) return;
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.rate = 1.02; synth.speak(u);
  }

  // ---------- Voice in: browser speech recognition ----------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const mic = document.getElementById("mic"), bar = document.getElementById("listening");
  let rec = null, finalText = "";
  if (!SR) { mic.title = "Voice input isn't supported in this browser. Try Chrome or Edge."; mic.style.opacity = 0.4; }
  function startMic() {
    if (!SR) return alert("Voice input isn't supported in this browser. Try Chrome or Edge.");
    if (synth) synth.cancel();
    rec = new SR(); rec.lang = navigator.language || "en-US"; rec.interimResults = true; rec.continuous = false;
    finalText = "";
    rec.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) finalText += r[0].transcript; else interim += r[0].transcript; }
      input.value = (finalText + " " + interim).trim();
    };
    rec.onerror = (e) => { stopUI(); if (e.error !== "no-speech" && e.error !== "aborted") alert("Mic error: " + e.error); };
    rec.onend = () => { stopUI(); if (input.value.trim()) { setSpeak(true); ask(input.value); input.value = ""; } };
    rec.start(); mic.classList.add("on"); bar.hidden = false;
  }
  function stopUI() { mic.classList.remove("on"); bar.hidden = true; }
  mic.onclick = () => (rec && mic.classList.contains("on") ? rec.stop() : startMic());
  document.getElementById("stop-mic").onclick = () => rec && rec.stop();

  // ---------- Hooks used by office.js ----------
  window.BrainChat = {
    approval,
    receive(ev, quiet) {
      add(ev);
      if (!quiet && ev.from !== "you") speak(ev.text);
    },
    clear: () => { cards.clear(); clear(); }
  };
})();
