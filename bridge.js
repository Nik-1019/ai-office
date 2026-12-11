// The bridge between the Brain chat and Muse Code.
//
// When you send your first message in the Brain chat, server.js starts Muse Code in this folder
// with `muse acp` (the Agent Client Protocol, JSON over stdin and stdout). Muse Code becomes your
// crew lead:
// - Every message you type or speak in the Brain chat is sent to the lead.
// - The lead's replies show up in the chat (and are read aloud if 🔈 is on).
// - When the lead wants to run something that needs your OK, an approval card with
//   Allow / Deny buttons shows up in the chat.
// - When you click Approve on a mission board task, the lead is told so it can carry on.
//
// Settings (environment variables, all optional):
//   AI_OFFICE_MUSE=off       don't start Muse Code; the Brain chat works on its own like before
//   MUSE_CMD=muse            the Muse Code command
//   MUSE_PROVIDER=echo       pick a provider for this run (echo is free and just repeats you, for testing)

const { spawn } = require("child_process");

const LEAD_BRIEF = [
  "You're the crew lead for the AI Office in this folder. Read CREW.md and follow it for the whole run.",
  "The office has just been reset for this run, so don't run `node log.js --reset`.",
  "Split my goal below into tasks on the mission board, run a small crew (one agent per team that's needed), and have every agent report each step with log.js.",
  "Ask for my approval before anything risky. Save every finished file in the output folder.",
  "Before you deliver the final files, create a waiting delivery task and end your turn. I'll message you when I approve it.",
  "Everything you write back to me appears in the AI Office chat and may be read aloud, so keep it to one or two short sentences.",
  "",
  "My goal:"
].join("\n");

function createBridge({ root, append }) {
  const enabled = !/^(off|0|false|no)$/i.test(process.env.AI_OFFICE_MUSE || "");
  const cmd = process.env.MUSE_CMD || "muse";
  const args = ["acp"];
  if (process.env.MUSE_PROVIDER) args.push("--provider", process.env.MUSE_PROVIDER);

  let proc = null, sessionId = null, starting = null, dead = false;
  let busy = false, briefed = false, lastError = "";
  const queue = [];                 // prompts waiting for the current turn to finish
  const calls = new Map();          // our requests to Muse Code, by id
  const approvals = new Map();      // Muse Code's permission requests waiting on you, by card id
  let nextId = 0, cardSeq = 0, buf = "";
  let msg = { id: null, text: "" };  // the lead message being streamed

  const say = (from, text) => append({ type: "chat", from, text });

  function rpc(method, params) {
    return new Promise((resolve, reject) => {
      const id = ++nextId;
      calls.set(id, { resolve, reject });
      proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });
  }
  const reply = (id, result) => proc && proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, result }) + "\n");
  const replyError = (id, message) => proc && proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32601, message } }) + "\n");

  function flush() {
    const text = msg.text.trim();
    msg = { id: null, text: "" };
    if (text) say("lead", text.length > 1800 ? text.slice(0, 1800) + "…" : text);
  }

  function onMessage(m) {
    // A reply to one of our requests
    if (m.id != null && !m.method) {
      const c = calls.get(m.id); if (!c) return;
      calls.delete(m.id);
      return m.error ? c.reject(Object.assign(new Error(m.error.message || "Muse Code error"), { data: m.error.data })) : c.resolve(m.result);
    }
    // A streamed update about the current turn
    if (m.method === "session/update") {
      const u = (m.params && m.params.update) || {};
      if (u.sessionUpdate === "agent_message_chunk" && u.content && u.content.type === "text") {
        if (msg.id && u.messageId && u.messageId !== msg.id) flush();
        if (u.messageId) msg.id = u.messageId;
        msg.text += u.content.text;
      } else if (u.sessionUpdate === "tool_call") flush();   // keep "before" and "after" messages apart
      return;
    }
    // Muse Code asks before running something
    if (m.method === "session/request_permission") {
      const p = m.params || {}, tc = p.toolCall || {};
      const card = "p" + Date.now().toString(36) + (++cardSeq);
      const options = (p.options || []).map((o) => ({ id: o.optionId, name: o.name, kind: o.kind }));
      approvals.set(card, { rpcId: m.id, options });
      let detail = "";
      const raw = tc.rawInput || {};
      if (typeof raw.command === "string") detail = raw.command;
      else if (Array.isArray(raw.command)) detail = raw.command.join(" ");
      else if (raw.path || raw.file_path) detail = raw.path || raw.file_path;
      append({ type: "approval", id: card, title: tc.title || "Muse Code wants to run a tool", detail: String(detail).slice(0, 400), options });
      return;
    }
    // Any other request from Muse Code: we don't offer it
    if (m.id != null && m.method) replyError(m.id, `The AI Office doesn't support ${m.method}`);
  }

  function explain(err) {
    const t = String((err && err.message) || err) + " " + JSON.stringify((err && err.data) || "");
    if (err && err.code === "ENOENT") return "I can't find Muse Code on this computer. Install it (Step 1), then stop the AI Office with Ctrl + C and run npm start again.";
    if (/auth|log ?in|sign ?in|credential|unauthori/i.test(t)) return "Muse Code isn't signed in. Run muse login in a terminal, then stop the AI Office with Ctrl + C and run npm start again.";
    return "Muse Code stopped with an error: " + t.trim().slice(0, 300);
  }

  function fail(err) {
    if (dead) return;
    dead = true; busy = false; queue.length = 0;
    flush();
    for (const [card] of approvals) append({ type: "approval", id: card, resolved: "Muse Code stopped" });
    approvals.clear();
    lastError = explain(err);
    say("brain", lastError);
  }

  function start() {
    if (starting) return starting;
    starting = new Promise((resolve, reject) => {
      proc = spawn(cmd, args, { cwd: root, shell: process.platform === "win32", stdio: ["pipe", "pipe", "pipe"] });
      let errText = "";
      proc.on("error", (e) => { fail(e); reject(e); });
      proc.stderr.on("data", (d) => { errText = (errText + d).slice(-2000); });
      proc.on("exit", (code) => {
        for (const [, c] of calls) c.reject(new Error(errText.trim() || `Muse Code exited (code ${code})`));
        calls.clear();
        fail(new Error(errText.trim() || `Muse Code exited (code ${code})`));
      });
      proc.stdout.on("data", (d) => {
        buf += d; let k;
        while ((k = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, k).trim(); buf = buf.slice(k + 1);
          if (!line) continue;
          try { onMessage(JSON.parse(line)); } catch {}
        }
      });
      (async () => {
        await rpc("initialize", { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false } });
        const s = await rpc("session/new", { cwd: root, mcpServers: [] });
        sessionId = s && s.sessionId;
        if (!sessionId) throw new Error("Muse Code didn't start a session");
        console.log("Muse Code is connected. Brain chat messages go to the crew lead.");
        resolve();
      })().catch((e) => { fail(e); reject(e); });
    });
    starting.catch(() => {});
    return starting;
  }

  async function pump() {
    if (busy || dead || !queue.length) return;
    busy = true;
    const text = queue.shift();
    try {
      await start();
      await rpc("session/prompt", { sessionId, prompt: [{ type: "text", text }] });
      flush();
    } catch (e) { if (!dead) say("brain", explain(e)); }
    busy = false;
    pump();
  }

  function prompt(text) {
    if (!enabled) return;
    if (dead) return say("brain", lastError);
    if (!briefed) {
      briefed = true;
      // Fresh run: clear the test events from Step 1, keep your goal on screen
      append({ type: "reset" });
      append({ type: "chat", from: "you", text });
      say("brain", "Got it. I'm handing this to your crew lead in Muse Code. Watch the islands, and check this chat for approvals.");
      queue.push(LEAD_BRIEF + "\n" + text);
    } else {
      if (busy) say("brain", "Passing that to the lead. It'll read it when it finishes its current step.");
      queue.push(text);
    }
    pump();
  }

  return {
    enabled,
    // Called for every event the browser posts to /api/event
    onEvent(ev) {
      if (ev.type === "chat" && ev.from === "you" && ev.text) prompt(String(ev.text));
      else if (ev.type === "task" && ev.source === "approved by you" && ev.id && briefed) prompt(`I approved task ${ev.id} on the mission board. Carry on with it.`);
    },
    // Called when you click a button on an approval card
    decide(card, optionId) {
      const a = approvals.get(card);
      if (!a) return false;
      const opt = a.options.find((o) => o.id === optionId);
      if (!opt) return false;
      approvals.delete(card);
      reply(a.rpcId, { outcome: { outcome: "selected", optionId } });
      append({ type: "approval", id: card, resolved: opt.name });
      return true;
    },
    status() { return { enabled, connected: !!sessionId && !dead, failed: dead, briefed }; },
    stop() { if (proc) try { proc.kill(); } catch {} }
  };
}

module.exports = { createBridge };
