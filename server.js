// Tiny local server for AI Office. No dependencies.
// - Serves the office page at http://localhost:3000
// - Watches events.jsonl and streams every new line to the page (live mode)
// - GET /history returns every event since the last reset (for page refresh and replay)
// - POST /api/event adds one event to the file (used by the ADD task box and Approve buttons)

const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const LOG = path.join(ROOT, "events.jsonl");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".md": "text/plain" };

if (!fs.existsSync(LOG)) fs.writeFileSync(LOG, "");

const clients = new Set();
let offset = fs.statSync(LOG).size; // only stream lines written after the server starts
let buffer = "";

function broadcast(line) {
  for (const res of clients) res.write(`data: ${line}\n\n`);
}

function readNew() {
  let size;
  try { size = fs.statSync(LOG).size; } catch { return; }
  if (size < offset) { offset = 0; buffer = ""; } // file was reset
  if (size === offset) return;
  const fd = fs.openSync(LOG, "r");
  const chunk = Buffer.alloc(size - offset);
  fs.readSync(fd, chunk, 0, chunk.length, offset);
  fs.closeSync(fd);
  offset = size;
  buffer += chunk.toString("utf8");
  const lines = buffer.split("\n");
  buffer = lines.pop();
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    try { JSON.parse(line); broadcast(line); } catch { console.warn("Skipped a line that isn't valid JSON:", line); }
  }
}
setInterval(readNew, 300);

http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");

  if (url.pathname === "/events") {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
    res.write(": connected\n\n");
    clients.add(res);
    const ping = setInterval(() => res.write(": ping\n\n"), 15000);
    req.on("close", () => { clients.delete(res); clearInterval(ping); });
    return;
  }

  if (url.pathname === "/api/event" && req.method === "POST") {
    let body = "";
    req.on("data", (c) => { body += c; if (body.length > 4000) req.destroy(); });
    req.on("end", () => {
      try {
        const ev = JSON.parse(body);
        if (!ev || typeof ev !== "object" || Array.isArray(ev)) throw new Error("not an object");
        ev.time = new Date().toISOString();
        fs.appendFileSync(LOG, JSON.stringify(ev) + "\n");
        res.writeHead(200, { "Content-Type": "application/json" }); res.end('{"ok":true}');
      } catch { res.writeHead(400); res.end("Bad event"); }
    });
    return;
  }

  if (url.pathname === "/history") {
    const events = fs.readFileSync(LOG, "utf8").split("\n").map((l) => l.trim()).filter(Boolean)
      .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
    const lastReset = events.map((e) => e.type).lastIndexOf("reset");
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(events.slice(lastReset + 1)));
  }

  const file = path.join(ROOT, url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname));
  if (!file.startsWith(ROOT) || path.basename(file).startsWith(".")) { res.writeHead(403); return res.end("Forbidden"); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end("Not found"); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    res.end(data);
  });
}).listen(PORT, () => {
  console.log(`AI Office is running at http://localhost:${PORT}`);
  console.log(`Watching ${path.basename(LOG)} for new agent events…`);
});
