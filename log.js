#!/usr/bin/env node
// Agents use this to report what they're doing. Every command adds one line to
// events.jsonl, and the office updates live.
//
//   node log.js status <agent> <dept> "<what you're doing>" [working|idle|waiting|blocked|done] [--label "Role name"] [--lead]
//   node log.js task <id> "<title>" <dept> [backlog|in_progress|waiting|done] [agent]
//   node log.js move <id> <backlog|in_progress|waiting|done>
//   node log.js note <agent> "<something worth remembering>"
//   node log.js reply <agent> "<message to the user>"   (shows up in the Brain chat)
//   node log.js --inbox      read what the user said to the Brain
//   node log.js --tasks      list open tasks (check this for new work and approvals)
//   node log.js --reset      start a fresh run

const fs = require("fs");
const path = require("path");

const LOG = path.join(__dirname, "events.jsonl");
const DEPTS = ["research", "content", "design", "engineering", "review", "delivery"]; // keep in sync with config.js
const AGENT_STATUS = ["working", "idle", "waiting", "blocked", "done"];
const TASK_STATUS = ["backlog", "in_progress", "waiting", "done"];

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, v && !v.startsWith("--") ? 2 : 1); return v && !v.startsWith("--") ? v : true; };
const fail = (msg) => { console.error(msg); process.exit(1); };
const write = (ev) => { ev.time = new Date().toISOString(); fs.appendFileSync(LOG, JSON.stringify(ev) + "\n"); };
const need = (v, list, what) => { if (!list.includes(v)) fail(`Unknown ${what} "${v}". Use one of: ${list.join(", ")}`); };

function readRun() {
  if (!fs.existsSync(LOG)) return [];
  const evs = fs.readFileSync(LOG, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  return evs.slice(evs.map((e) => e.type).lastIndexOf("reset") + 1);
}

const label = flag("--label"), lead = flag("--lead");
const [cmd, ...rest] = args;

switch (cmd) {
  case "--reset":
    write({ type: "reset" }); console.log("Office reset. Fresh run started."); break;

  case "--tasks": {
    const tasks = new Map();
    for (const e of readRun()) if (e.type === "task") tasks.set(e.id, { ...(tasks.get(e.id) || {}), ...e });
    const open = [...tasks.values()].filter((t) => t.status !== "done");
    if (!open.length) { console.log("No open tasks."); break; }
    for (const t of open) console.log(`[${t.status}] ${t.id} · ${t.title} · ${t.dept}${t.agent ? " · " + t.agent : ""}${t.source ? " · from " + t.source : ""}`);
    break;
  }

  case "--inbox": {
    const msgs = readRun().filter((e) => e.type === "chat");
    if (!msgs.length) { console.log("No messages yet."); break; }
    for (const m of msgs.slice(-20)) console.log(`${m.from === "you" ? "USER" : m.from}: ${m.text}`);
    break;
  }

  case "reply": {
    const [agent, text] = rest;
    if (!agent || !text) fail('Usage: node log.js reply <agent> "<message>"');
    write({ type: "chat", from: agent, text }); console.log(`✓ ${agent} replied in the Brain chat`); break;
  }

  case "status": {
    const [agent, dept, say = "", status = "working"] = rest;
    if (!agent || !dept) fail('Usage: node log.js status <agent> <dept> "<message>" [status]');
    need(dept, DEPTS, "department"); need(status, AGENT_STATUS, "status");
    const ev = { agent, dept, say, status };
    if (label) ev.label = label;
    if (lead) ev.lead = true;
    write(ev); console.log(`✓ ${agent} @ ${dept} (${status})${say ? `: ${say}` : ""}`); break;
  }

  case "task": {
    const [id, title, dept, status = "backlog", agent] = rest;
    if (!id || !title || !dept) fail('Usage: node log.js task <id> "<title>" <dept> [status] [agent]');
    need(dept, DEPTS, "department"); need(status, TASK_STATUS, "task status");
    write({ type: "task", id, title, dept, status, agent, source: agent || "agent" }); console.log(`✓ task ${id} [${status}] ${title}`); break;
  }

  case "move": {
    const [id, status] = rest;
    if (!id || !status) fail("Usage: node log.js move <task-id> <status>");
    need(status, TASK_STATUS, "task status");
    write({ type: "task", id, status }); console.log(`✓ task ${id} → ${status}`); break;
  }

  case "note": {
    const [agent, text] = rest;
    if (!agent || !text) fail('Usage: node log.js note <agent> "<text>"');
    write({ type: "note", agent, text }); console.log(`✓ note from ${agent} saved to the Brain`); break;
  }

  default:
    console.log(fs.readFileSync(__filename, "utf8").split("\n").slice(1, 13).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
}
