// AI Office: the live isometric view, stat cards and task board.
// Everything is drawn in code. Public API:
//   Office.dispatch({ agent: "writer", dept: "content", say: "Drafting the intro", status: "working" })
//   Office.dispatch({ type: "task", id: "t1", title: "Write the launch post", dept: "content", status: "backlog" })
//   Office.dispatch({ type: "note", agent: "researcher", text: "AWS cert costs $150" })
//   Office.reset()

(function () {
  const CFG = window.OFFICE_CONFIG;
  const DEPTS = CFG.departments;
  const deptById = Object.fromEntries(DEPTS.map((d) => [d.id, d]));
  const TW = 64, TH = 32, PLAT = 6, THICK = 16;

  // ---------- State ----------
  const state = { agents: new Map(), tasks: new Map(), notes: 0, deptNotes: {}, brainPulse: 0, taskSeq: 0, waves: [] };

  // Desk slots per department: 3 x 3 grid
  const DESKS = [];
  for (const r of [-2.35, -0.55]) for (const c of [-2.55, -0.7, 1.15]) DESKS.push({ c, r });
  const bobOf = (d, now) => Math.sin(now / 1600 + d.phase) * 5;   // islands float gently
  DEPTS.forEach((d, i) => (d.phase = i * 1.3));
  const packets = [];                                            // light moving along the bridges

  // ---------- Canvas + camera ----------
  const stage = document.getElementById("stage");
  const canvas = document.getElementById("office");
  const ctx = canvas.getContext("2d");
  const cam = { scale: 1, panX: 0, panY: 0 };
  let W = 0, H = 0, DPR = 1;

  function resize() {
    DPR = window.devicePixelRatio || 1;
    W = stage.clientWidth; H = stage.clientHeight;
    canvas.width = W * DPR; canvas.height = H * DPR;
    canvas.style.width = W + "px"; canvas.style.height = H + "px";
  }
  function fit() {
    const cw = (document.querySelector(".card") || { offsetWidth: 190 }).offsetWidth, ch = (document.querySelector(".card") || { offsetHeight: 170 }).offsetHeight;
    cam.scale = Math.max(0.35, Math.min((W - 120) / 1320, (H - 150) / 800, 1.3));
    cam.panX = 0; cam.panY = 0;
  }
  window.addEventListener("resize", () => { resize(); fit(); });

  const iso = (x, y, z = 0) => ({ x: (x - y) * TW / 2, y: (x + y) * TH / 2 - z });
  const toScreen = (p) => ({ x: W / 2 + cam.panX + p.x * cam.scale, y: H / 2 + cam.panY + p.y * cam.scale });

  // pan + zoom
  let drag = null;
  canvas.addEventListener("mousedown", (e) => (drag = { x: e.clientX, y: e.clientY, px: cam.panX, py: cam.panY }));
  window.addEventListener("mouseup", () => (drag = null));
  window.addEventListener("mousemove", (e) => { if (drag) { cam.panX = drag.px + e.clientX - drag.x; cam.panY = drag.py + e.clientY - drag.y; } });
  // hover an island to see its card; click an island to pin it open
  let hoverDept = null; const pinned = new Set(); let downAt = null;
  function deptAt(mx, my) {
    const r = canvas.getBoundingClientRect(), sx = (mx - r.left - (W / 2 + cam.panX)) / cam.scale, sy = (my - r.top - (H / 2 + cam.panY)) / cam.scale + 20;
    const x = (sx / 32 + sy / 16) / 2, y = (sy / 16 - sx / 32) / 2;
    const d = DEPTS.find((o) => Math.abs(x - o.x) < 3.6 && Math.abs(y - o.y) < 3.6);
    return d ? d.id : null;
  }
  canvas.addEventListener("mousemove", (e) => { hoverDept = drag && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4 ? null : deptAt(e.clientX, e.clientY); canvas.style.cursor = hoverDept ? "pointer" : ""; });
  canvas.addEventListener("mouseleave", () => (hoverDept = null));
  canvas.addEventListener("mousedown", (e) => (downAt = [e.clientX, e.clientY]));
  canvas.addEventListener("click", (e) => {
    if (downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 4) return;
    const id = deptAt(e.clientX, e.clientY); if (!id) return;
    pinned.has(id) ? pinned.delete(id) : pinned.add(id);
  });
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1); }, { passive: false });
  function zoom(f) { cam.scale = Math.max(0.35, Math.min(2.5, cam.scale * f)); }

  // ---------- Drawing helpers ----------
  function poly(pts, fill, stroke) {
    ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
  }
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const c = (v) => Math.max(0, Math.min(255, v + amt));
    return "#" + ((1 << 24) | (c(n >> 16) << 16) | (c((n >> 8) & 255) << 8) | c(n & 255)).toString(16).slice(1);
  }
  function box(x, y, w, d, h, top, z0 = 0) {
    poly([iso(x + w, y, z0 + h), iso(x + w, y + d, z0 + h), iso(x + w, y + d, z0), iso(x + w, y, z0)], shade(top, -35));
    poly([iso(x, y + d, z0 + h), iso(x + w, y + d, z0 + h), iso(x + w, y + d, z0), iso(x, y + d, z0)], shade(top, -20));
    poly([iso(x, y, z0 + h), iso(x + w, y, z0 + h), iso(x + w, y + d, z0 + h), iso(x, y + d, z0 + h)], top);
  }
  function platform(cx, cy, size, floor, edge, glow) {
    const h = size / 2;
    const a = iso(cx - h, cy - h), b = iso(cx + h, cy - h), c = iso(cx + h, cy + h), d = iso(cx - h, cy + h);
    if (glow) {                                                    // soft glow under the island
      const m = iso(cx, cy, -40), g = ctx.createRadialGradient(m.x, m.y, 10, m.x, m.y, size * 40);
      g.addColorStop(0, glow + "55"); g.addColorStop(1, glow + "00");
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(m.x, m.y, size * 40, size * 20, 0, 0, 7); ctx.fill();
    }
    const down = (p, k = THICK) => ({ x: p.x, y: p.y + k });
    poly([b, c, down(c), down(b)], shade(floor, -38));            // island sides
    poly([d, c, down(c), down(d)], shade(floor, -26));
    poly([down(b), down(c), down(c, THICK + 10), down(b, THICK + 4)], "#2b1d14");
    poly([down(d), down(c), down(c, THICK + 10), down(d, THICK + 4)], "#33231a");
    poly([a, b, c, d], floor);                                    // floor
    ctx.strokeStyle = shade(floor, -14); ctx.lineWidth = 0.7;      // wood planks
    for (let i = 0.5; i < size; i += 0.5) { const p1 = iso(cx - h, cy - h + i), p2 = iso(cx + h, cy - h + i); ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke(); }
    if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(d.x, d.y); ctx.lineTo(c.x, c.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  }

  function bridge(d, now) {
    const b = bobOf(d, now) * 0.5, len = Math.hypot(d.x, d.y), nx = (-d.y / len) * 0.55, ny = (d.x / len) * 0.55;
    const A = (k, z) => iso(nx * k, ny * k, z), B = (k, z) => iso(d.x + nx * k, d.y + ny * k, z + b);
    poly([A(1, -4), B(1, -4), B(-1, -4), A(-1, -4)], "rgba(140,170,255,.05)");
    const active = agentsIn(d.id).some((a) => a.status === "working");
    for (const k of [1, -1]) {                                    // two glowing rails
      const p = A(k, -4), q = B(k, -4);
      ctx.strokeStyle = active ? d.color + "aa" : "rgba(150,170,220,.28)"; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
    }
    ctx.setLineDash([2, 10]); ctx.lineDashOffset = -now / 40;      // drifting center line
    ctx.strokeStyle = active ? d.color + "66" : "rgba(150,170,220,.18)"; ctx.lineWidth = 1;
    const p = A(0, -4), q = B(0, -4); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
    ctx.setLineDash([]);
    if (active && Math.random() < 0.025) packets.push({ d, t: 0, dir: Math.random() < 0.5 ? 1 : -1, speed: 0.35 + Math.random() * 0.2, size: 2 });
  }
  function drawPackets(now, dt) {
    for (let i = packets.length - 1; i >= 0; i--) {
      const k = packets[i]; k.t += dt * k.speed;
      if (k.t >= 1) { packets.splice(i, 1); if (k.dir < 0) state.brainPulse = Math.max(state.brainPulse, now + 300); continue; }
      const t = k.dir > 0 ? k.t : 1 - k.t, b = bobOf(k.d, now) * 0.5 * t;
      const p = iso(k.d.x * t, k.d.y * t, 2 + b);
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 9 * k.size);
      g.addColorStop(0, "#ffffff"); g.addColorStop(0.25, k.d.color); g.addColorStop(1, k.d.color + "00");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, 9 * k.size, 0, 7); ctx.fill();
    }
  }
  const burst = (d, dir, n) => { for (let i = 0; i < n; i++) packets.push({ d, t: -i * 0.12, dir, speed: 0.6, size: 2.4 }); };

  function plant(x, y) {
    const p = iso(x, y, 0);
    ctx.fillStyle = "#3b2a22"; ctx.fillRect(p.x - 4, p.y - 8, 8, 8);
    ctx.fillStyle = "#2f6b3a"; ctx.beginPath(); ctx.arc(p.x, p.y - 14, 8, 0, 7); ctx.fill();
    ctx.fillStyle = "#3f8a4a"; ctx.beginPath(); ctx.arc(p.x - 3, p.y - 17, 5, 0, 7); ctx.fill();
  }
  function pill(text, x, y, opts = {}) {
    ctx.font = "600 9px Inter, ui-sans-serif, system-ui, sans-serif";
    const tw = ctx.measureText(text).width, pw = tw + 12 + (opts.icon ? 12 : 0), ph = 15;
    const px = x - pw / 2, py = y - ph;
    ctx.fillStyle = opts.bg || "rgba(18,18,22,.88)"; roundRect(px, py, pw, ph, 7.5); ctx.fill();
    ctx.strokeStyle = opts.border || "rgba(255,255,255,.14)"; ctx.lineWidth = 0.8; ctx.stroke();
    let tx = px + 6;
    if (opts.icon) { drawIcon(opts.icon, tx + 4, py + ph / 2, opts.iconColor); tx += 12; }
    ctx.fillStyle = opts.color || "#e9e6e0"; ctx.textBaseline = "middle"; ctx.fillText(text, tx, py + ph / 2 + 0.5);
  }
  function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function drawIcon(kind, x, y, color) {
    if (kind === "dot") { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill(); }
    if (kind === "warn") { ctx.fillStyle = "#f2c14e"; ctx.beginPath(); ctx.moveTo(x, y - 4.5); ctx.lineTo(x + 5, y + 4); ctx.lineTo(x - 5, y + 4); ctx.closePath(); ctx.fill(); ctx.fillStyle = "#1a1a1a"; ctx.fillRect(x - 0.6, y - 1.5, 1.2, 3); ctx.fillRect(x - 0.6, y + 2.2, 1.2, 1); }
    if (kind === "check") { ctx.strokeStyle = "#6fd38a"; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(x - 3.5, y); ctx.lineTo(x - 1, y + 3); ctx.lineTo(x + 4, y - 3); ctx.stroke(); }
    if (kind === "block") { ctx.fillStyle = "#e06c6c"; ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill(); ctx.fillStyle = "#1a1a1a"; ctx.fillRect(x - 2.5, y - 0.7, 5, 1.4); }
  }

  // ---------- Brain ----------
  const NODES = Array.from({ length: 70 }, () => { const u = Math.random() * 2 - 1, t = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u); return [r * Math.cos(t), u, r * Math.sin(t)]; });
  function drawBrain(now) {
    const float = Math.sin(now / 1200) * 6;
    const base = iso(0, 0, 0);
    // pedestal
    ctx.fillStyle = "rgba(124,243,208,.10)"; ctx.beginPath(); ctx.ellipse(base.x, base.y, 70, 35, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = "rgba(124,243,208,.35)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(base.x, base.y, 54, 27, 0, 0, 7); ctx.stroke();
    // shockwaves when a note lands
    for (let i = state.waves.length - 1; i >= 0; i--) {
      const w = state.waves[i], age = (now - w) / 1400;
      if (age > 1) { state.waves.splice(i, 1); continue; }
      if (age < 0) continue;
      ctx.strokeStyle = `rgba(124,243,208,${0.6 * (1 - age)})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(base.x, base.y, 54 + age * 160, 27 + age * 80, 0, 0, 7); ctx.stroke();
    }
    const c = iso(0, 0, 70 + float), pulse = Math.max(0, state.brainPulse - now) / 900;
    const R = 34 + pulse * 8 + Math.sin(now / 500) * 1.5;
    // beam down to the pedestal
    const beam = ctx.createLinearGradient(c.x, c.y, base.x, base.y);
    beam.addColorStop(0, "rgba(124,243,208,.35)"); beam.addColorStop(1, "rgba(124,243,208,0)");
    ctx.fillStyle = beam; ctx.beginPath(); ctx.moveTo(c.x - 14, c.y); ctx.lineTo(c.x + 14, c.y); ctx.lineTo(base.x + 40, base.y); ctx.lineTo(base.x - 40, base.y); ctx.closePath(); ctx.fill();
    // glow + orb
    const glow = ctx.createRadialGradient(c.x, c.y, 4, c.x, c.y, R * 2.4);
    glow.addColorStop(0, `rgba(124,243,208,${0.35 + pulse * 0.3})`); glow.addColorStop(1, "rgba(124,243,208,0)");
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(c.x, c.y, R * 2.4, 0, 7); ctx.fill();
    const orb = ctx.createRadialGradient(c.x - R * 0.35, c.y - R * 0.4, 2, c.x, c.y, R);
    orb.addColorStop(0, "#d9fff3"); orb.addColorStop(0.35, "#5fd3b5"); orb.addColorStop(1, "#173a45");
    ctx.fillStyle = orb; ctx.beginPath(); ctx.arc(c.x, c.y, R, 0, 7); ctx.fill();
    // thought network inside the orb
    const rot = now / 4000;
    const pts = NODES.map(([x, y, z]) => { const X = x * Math.cos(rot) - z * Math.sin(rot); return { x: c.x + X * R * 0.8, y: c.y + y * R * 0.8 }; });
    ctx.lineWidth = 0.5;
    for (let i = 0; i < pts.length; i += 2) for (let j = i + 1; j < pts.length; j += 3) {
      const dd = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y);
      if (dd < 16) { ctx.strokeStyle = `rgba(230,255,248,${0.5 * (1 - dd / 16)})`; ctx.beginPath(); ctx.moveTo(pts[i].x, pts[i].y); ctx.lineTo(pts[j].x, pts[j].y); ctx.stroke(); }
    }
    // orbiting rings with little moons
    for (const [rx, ry, tilt, sp, col] of [[R * 1.7, R * 0.55, -0.35, 1, "124,243,208"], [R * 1.45, R * 0.45, 0.5, -1.4, "160,180,255"]]) {
      ctx.strokeStyle = `rgba(${col},.45)`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(c.x, c.y, rx, ry, tilt, 0, 7); ctx.stroke();
      const a = now / 1000 * sp, mx = Math.cos(a) * rx, my = Math.sin(a) * ry;
      ctx.fillStyle = `rgb(${col})`; ctx.beginPath(); ctx.arc(c.x + mx * Math.cos(tilt) - my * Math.sin(tilt), c.y + mx * Math.sin(tilt) + my * Math.cos(tilt), 3, 0, 7); ctx.fill();
    }
  }

  // ---------- Departments ----------
  function agentsIn(deptId) { return [...state.agents.values()].filter((a) => a.dept === deptId); }

  function lampGlow(p, r, a = 0.35) {
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    g.addColorStop(0, `rgba(255,200,120,${a})`); g.addColorStop(1, "rgba(255,200,120,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
  }
  function bookshelf(x, y, w) {
    box(x, y, w, 0.35, 38, "#5a3a24");
    const cols = ["#c0504d", "#4f81bd", "#9bbb59", "#f2c14e", "#8064a2", "#e8a33d"];
    for (let row = 0; row < 3; row++) for (let i = 0; i < 6; i++) {
      const t = (i + 0.3) / 6.2, x0 = x + t * w, z = 6 + row * 11;
      poly([iso(x0, y + 0.36, z), iso(x0 + w / 9, y + 0.36, z), iso(x0 + w / 9, y + 0.36, z + 8), iso(x0, y + 0.36, z + 8)], cols[(i + row * 2) % 6]);
    }
  }
  function sofa(x, y, w, color) {
    box(x, y, w, 0.85, 8, shade(color, -70));                       // seat
    box(x, y, w, 0.25, 17, shade(color, -55));                      // back
    box(x - 0.15, y, 0.2, 0.85, 12, shade(color, -80)); box(x + w - 0.05, y, 0.2, 0.85, 12, shade(color, -80));
    poly([iso(x + 0.3, y + 0.3, 9), iso(x + 0.7, y + 0.3, 9), iso(x + 0.7, y + 0.3, 15), iso(x + 0.3, y + 0.3, 15)], "#f2c14e"); // cushion
  }
  function floorLamp(x, y, now) {
    const p = iso(x, y, 0);
    lampGlow({ x: p.x, y: p.y - 30 }, 46, 0.28 + Math.sin(now / 900) * 0.03);
    ctx.fillStyle = "#2a201a"; ctx.fillRect(p.x - 1, p.y - 30, 2, 30); ctx.fillRect(p.x - 4, p.y - 2, 8, 2);
    ctx.fillStyle = "#f6d59a"; ctx.beginPath(); ctx.moveTo(p.x - 6, p.y - 30); ctx.lineTo(p.x + 6, p.y - 30); ctx.lineTo(p.x + 4, p.y - 38); ctx.lineTo(p.x - 4, p.y - 38); ctx.closePath(); ctx.fill();
  }
  function stringLights(d, now) {
    const h = PLAT / 2, pts = [];
    for (let i = 0; i <= 12; i++) pts.push(iso(d.x - h + (i / 12) * PLAT, d.y - h, 44 - Math.sin((i / 12) * Math.PI) * 8));
    for (let i = 1; i <= 12; i++) pts.push(iso(d.x - h, d.y - h + (i / 12) * PLAT, 44 - Math.sin((i / 12) * Math.PI) * 8));
    ctx.strokeStyle = "rgba(60,45,35,.8)"; ctx.lineWidth = 0.8; ctx.beginPath();
    pts.slice(0, 13).forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.moveTo(pts[0].x, pts[0].y); pts.slice(13).forEach((p) => ctx.lineTo(p.x, p.y)); ctx.stroke();
    pts.forEach((p, i) => { const on = Math.sin(now / 500 + i * 1.7) > -0.3; ctx.fillStyle = on ? ["#ffd27a", "#ff9f7a", "#ffe9b0"][i % 3] : "#6b5a40"; ctx.beginPath(); ctx.arc(p.x, p.y + 2, on ? 1.8 : 1.3, 0, 7); ctx.fill(); });
  }

  function drawDept(d, now) {
    const bob = bobOf(d, now);
    ctx.save(); ctx.translate(0, -bob);
    platform(d.x, d.y, PLAT, "#7a563b", d.color + "aa", d.color);
    const h = PLAT / 2;
    // back walls: bookshelf and window
    bookshelf(d.x - h + 0.15, d.y - h + 0.05, 1.6);
    poly([iso(d.x + 0.6, d.y - h + 0.02, 14), iso(d.x + 2.4, d.y - h + 0.02, 14), iso(d.x + 2.4, d.y - h + 0.02, 34), iso(d.x + 0.6, d.y - h + 0.02, 34)], "#1c2a4a");
    poly([iso(d.x + 0.7, d.y - h + 0.03, 16), iso(d.x + 2.3, d.y - h + 0.03, 16), iso(d.x + 2.3, d.y - h + 0.03, 32), iso(d.x + 0.7, d.y - h + 0.03, 32)], "#2d4470");
    // rug in the department color
    const rug = [iso(d.x - 2.8, d.y - 2.7), iso(d.x + 2.8, d.y - 2.7), iso(d.x + 2.8, d.y + 0.6), iso(d.x - 2.8, d.y + 0.6)];
    poly(rug, shade(d.color, -85)); poly([iso(d.x - 2.6, d.y - 2.5), iso(d.x + 2.6, d.y - 2.5), iso(d.x + 2.6, d.y + 0.4), iso(d.x - 2.6, d.y + 0.4)], null, shade(d.color, -40));
    // cozy corner at the front
    sofa(d.x - 2.5, d.y + 1.5, 2.2, d.color);
    box(d.x - 1.9, d.y + 0.85, 1.0, 0.5, 5, "#6b4527");             // coffee table
    floorLamp(d.x - 2.75, d.y + 2.7, now);
    plant(d.x + h - 0.45, d.y + h - 0.45); plant(d.x + 2.4, d.y + 1.3); plant(d.x + h - 0.4, d.y - h + 0.4);
    box(d.x + 0.3, d.y + 1.6, 1.3, 0.8, 4, "#3d2c22");                // beanbag spot
    poly([iso(d.x + 0.45, d.y + 1.75, 5), iso(d.x + 1.45, d.y + 1.75, 5), iso(d.x + 1.45, d.y + 2.25, 5), iso(d.x + 0.45, d.y + 2.25, 5)], shade(d.color, -50));
    // desks
    const seated = agentsIn(d.id);
    const bySlot = Object.fromEntries(seated.map((a) => [a.slot, a]));
    const order = DESKS.map((s, i) => ({ s, i })).sort((A, B) => (A.s.c + A.s.r) - (B.s.c + B.s.r));
    for (const { s, i } of order) {
      const x0 = d.x + s.c, y0 = d.y + s.r, a = bySlot[i];
      box(x0, y0, 1.4, 0.7, 12, a ? "#a0703f" : "#7d5733");            // wooden desk
      if (a) lampGlow(iso(x0 + 1.2, y0 + 0.25, 20), 22, 0.4);
      const p0 = iso(x0 + 1.2, y0 + 0.25, 12); ctx.fillStyle = "#2a201a"; ctx.fillRect(p0.x - 0.5, p0.y - 8, 1, 8); ctx.fillStyle = a ? "#ffd27a" : "#5a4a35"; ctx.fillRect(p0.x - 2.5, p0.y - 10, 5, 3); // desk lamp
      const mug = iso(x0 + 0.2, y0 + 0.5, 12); ctx.fillStyle = "#f4efe3"; ctx.fillRect(mug.x - 1.5, mug.y - 4, 3, 4);
      const on = a && (a.status === "working" || a.status === "waiting");
      poly([iso(x0 + 0.3, y0 + 0.12, 13), iso(x0 + 1.0, y0 + 0.12, 13), iso(x0 + 1.0, y0 + 0.12, 25), iso(x0 + 0.3, y0 + 0.12, 25)], "#1b1714");
      poly([iso(x0 + 0.35, y0 + 0.13, 14.5), iso(x0 + 0.95, y0 + 0.13, 14.5), iso(x0 + 0.95, y0 + 0.13, 23.5), iso(x0 + 0.35, y0 + 0.13, 23.5)], on ? d.color : a ? "#3a3f4a" : "#2a2520");
      if (a) { const p = iso(x0 + 0.7, y0 + 1.1, 0); ctx.fillStyle = "#3a2a20"; ctx.fillRect(p.x - 8, p.y - 13, 16, 13); } // chair
    }
    stringLights(d, now);
    ctx.restore();
  }

  // ---------- People: walking, sitting, hanging out ----------
  const HANG = [[-1.95, 1.95], [-1.2, 1.95], [0.95, 2.05], [2.3, 0.6], [-0.35, 1.05], [1.9, 2.4]]; // sofa, beanbag, plant, coffee table…
  const seatOf = (a) => { const d = deptById[a.dept], s = DESKS[a.slot]; return [d.x + s.c + 0.7, d.y + s.r + 1.1]; };
  function retarget(a, now) {
    const d = deptById[a.dept];
    let dest;
    if (a.status === "working" || a.status === "waiting" || a.status === "blocked") dest = seatOf(a);
    else { const taken = new Set([...state.agents.values()].filter((o) => o !== a && o.dept === a.dept).map((o) => o.spot)); const free = HANG.map((_, i) => i).filter((i) => !taken.has(i)); a.spot = free.length ? free[Math.floor(Math.random() * free.length)] : 0; dest = [d.x + HANG[a.spot][0], d.y + HANG[a.spot][1]]; }
    a.path = [];
    const fromDept = DEPTS.find((o) => Math.abs(a.wx - o.x) < 3.2 && Math.abs(a.wy - o.y) < 3.2);
    if (fromDept && fromDept.id !== d.id) { a.path.push([fromDept.x, fromDept.y + 1.2], [0, 0], [d.x, d.y + 1.2]); }   // cross the bridges
    else if (!fromDept) a.path.push([d.x, d.y + 1.2]);
    a.path.push(dest);
    a.nextWander = now + 6000 + Math.random() * 8000;
  }
  function moveAgents(now, dt) {
    for (const a of state.agents.values()) {
      if (!a.path.length && a.status !== "working" && a.status !== "waiting" && a.status !== "blocked" && now > a.nextWander) retarget(a, now);
      if (!a.path.length) { a.walking = false; continue; }
      const [tx, ty] = a.path[0], dx = tx - a.wx, dy = ty - a.wy, dist = Math.hypot(dx, dy), step = 2.6 * dt;
      a.walking = true; if (Math.abs(dx - dy) > 0.01) a.face = dx - dy > 0 ? 1 : -1;
      if (dist <= step) { a.wx = tx; a.wy = ty; a.path.shift(); } else { a.wx += (dx / dist) * step; a.wy += (dy / dist) * step; }
    }
  }
  function agentLift(a, now) {
    const d = DEPTS.find((o) => Math.abs(a.wx - o.x) < 3.2 && Math.abs(a.wy - o.y) < 3.2);
    return d ? bobOf(d, now) : 0;
  }
  function drawPeople(now) {
    const list = [...state.agents.values()].sort((A, B) => (A.wx + A.wy) - (B.wx + B.wy));
    for (const a of list) {
      const d = deptById[a.dept], p = iso(a.wx, a.wy, agentLift(a, now));
      const seated = !a.walking && (a.status === "working" || a.status === "waiting" || a.status === "blocked" || a.spot === 0 || a.spot === 1 || a.spot === 2);
      const step = a.walking ? Math.sin(now / 90) : 0, bb = a.status === "working" && !a.walking ? Math.sin(now / 250 + a.wx) : 0;
      const up = seated ? 0 : 6;
      ctx.fillStyle = "rgba(0,0,0,.25)"; ctx.beginPath(); ctx.ellipse(p.x, p.y, 7, 3, 0, 0, 7); ctx.fill();
      if (!seated) { ctx.fillStyle = "#2a2230"; ctx.fillRect(p.x - 4, p.y - 9 - step * 1.5, 3, 9 + step * 1.5); ctx.fillRect(p.x + 1, p.y - 9 + step * 1.5, 3, 9 - step * 1.5); } // legs
      ctx.fillStyle = shade(d.color, -30); ctx.beginPath(); ctx.ellipse(p.x, p.y - 21 - up + bb, 9, 10.5, 0, 0, 7); ctx.fill();         // sweater
      ctx.fillStyle = shade(d.color, 15); ctx.fillRect(p.x - 9, p.y - 28 - up + bb, 18, 3);
      if (a.walking) { ctx.fillStyle = shade(d.color, -45); ctx.fillRect(p.x - 11, p.y - 24 - up + step * 2, 3, 8); ctx.fillRect(p.x + 8, p.y - 24 - up - step * 2, 3, 8); } // arms swing
      ctx.fillStyle = "#e9c6a1"; ctx.beginPath(); ctx.arc(p.x, p.y - 36 - up + bb, 6, 0, 7); ctx.fill();
      ctx.fillStyle = a.hair; ctx.beginPath(); ctx.arc(p.x, p.y - 38 - up + bb, 6.1, Math.PI, 0); ctx.fill();
      if (!a.walking && a.spot === 2 && !seated) {} // standing by the plant
      if (!a.walking && !seated && a.status !== "working") { const m = { x: p.x + 9 * (a.face || 1), y: p.y - 24 }; ctx.fillStyle = "#f4efe3"; ctx.fillRect(m.x - 2, m.y - 3, 4, 4); } // coffee mug
    }
  }

  function drawLabels(d, now) {
    const tag = toScreen(iso(d.x - PLAT / 2, d.y - PLAT / 2, 70 + bobOf(d, now)));
    pill(d.name.toUpperCase(), tag.x, tag.y, { icon: "dot", iconColor: d.color, bg: "rgba(14,18,34,.85)", border: d.color + "66", color: "#f3efe6" });
    const seated = agentsIn(d.id);
    for (const a of seated) {
      const q = toScreen(iso(a.wx, a.wy, 46 + agentLift(a, now))), p = { x: q.x, y: q.y - 4 };
      const icon = a.status === "waiting" ? "warn" : a.status === "done" ? "check" : a.status === "blocked" ? "block" : a.status === "working" ? "dot" : null;
      const pulse = a.status === "working" ? (Math.sin(now / 300) > 0 ? d.color : shade(d.color, -50)) : d.color;
      pill((a.lead ? "★ " : "") + a.label.toUpperCase(), p.x, p.y, { icon, iconColor: pulse });
      if (a.say && now < a.sayUntil) bubble(a.say, p.x, p.y - 20, Math.min(1, (a.sayUntil - now) / 500));
    }
  }

  function bubble(text, x, y, alpha) {
    ctx.globalAlpha = alpha;
    ctx.font = "500 10.5px Inter, ui-sans-serif, system-ui, sans-serif";
    const words = text.split(" "), lines = []; let line = "";
    for (const w of words) { const t = line ? line + " " + w : w; if (ctx.measureText(t).width > 170 && line) { lines.push(line); line = w; } else line = t; }
    lines.push(line);
    const bw = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 16, bh = lines.length * 14 + 10;
    ctx.fillStyle = "#f4f1ea"; roundRect(x - bw / 2, y - bh, bw, bh, 8); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x - 5, y); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#1a1a1e"; ctx.textBaseline = "top";
    lines.forEach((l, i) => ctx.fillText(l, x - bw / 2 + 8, y - bh + 5 + i * 14));
    ctx.globalAlpha = 1;
  }

  // ---------- Cards (HTML overlays) ----------
  const cardsEl = document.getElementById("cards");
  const cards = {};
  for (const d of DEPTS) {
    const el = document.createElement("div");
    el.className = "card"; el.style.setProperty("--c", d.color);
    el.innerHTML = `<div class="bar"></div>
      <div class="ch"><span class="nm">${d.name}</span><span class="pill-n"><b class="n-agents">0</b> agents</span></div>
      <div class="now"><span class="live"></span><span class="n-working">0</span> working now · <span class="n-notes">0</span> notes</div>
      <div class="grid"><div><b class="n-doing">0</b><span>doing</span></div><div><b class="n-next">0</b><span>next</span></div><div><b class="n-done">0</b><span>done</span></div></div>
      <div class="prog"><i class="n-prog"></i></div>
      <button class="approval" hidden>⚠ <span class="n-wait">1</span> needs your approval</button>`;
    el.addEventListener("click", () => { document.getElementById("dept").value = d.id; document.getElementById("dept").dispatchEvent(new Event("change")); Panel.setFilter("all", d.id); showView("board"); });
    el.querySelector(".approval").addEventListener("click", (e) => { e.stopPropagation(); document.getElementById("dept").value = d.id; Panel.setFilter("waiting", d.id); showView("board"); });
    cardsEl.appendChild(el); cards[d.id] = el;
  }
  const brainEl = document.createElement("div");
  brainEl.className = "brain-pill"; brainEl.innerHTML = `<span class="dot"></span>The Brain · <b class="n-brain">0</b> notes`;
  cardsEl.appendChild(brainEl);

  function updateCards() {
    for (const d of DEPTS) {
      const el = cards[d.id], ag = agentsIn(d.id), ts = [...state.tasks.values()].filter((t) => t.dept === d.id);
      const count = (s) => ts.filter((t) => t.status === s).length;
      el.querySelector(".n-agents").textContent = ag.length;
      el.querySelector(".n-working").textContent = ag.filter((a) => a.status === "working").length;
      el.querySelector(".n-notes").textContent = state.deptNotes[d.id] || 0;
      el.querySelector(".n-doing").textContent = count("in_progress");
      el.querySelector(".n-next").textContent = count("backlog");
      el.querySelector(".n-done").textContent = count("done");
      el.querySelector(".n-prog").style.width = (ts.length ? Math.round((count("done") / ts.length) * 100) : 0) + "%";
      const w = count("waiting");
      el.querySelector(".approval").hidden = !w; el.querySelector(".n-wait").textContent = w;
      el.classList.toggle("active", ag.some((a) => a.status === "working"));
      el.classList.toggle("empty", ag.length === 0 && ts.length === 0);
    }
    brainEl.querySelector(".n-brain").textContent = state.notes;
    const waiting = [...state.tasks.values()].filter((t) => t.status === "waiting").length;
    const wb = document.getElementById("waiting-badge"); wb.hidden = !waiting; wb.querySelector("b").textContent = waiting;
  }

  function placeCards() {
    const lines = [], sc = cam.scale, cx0 = W / 2 + cam.panX;
    for (const d of DEPTS) {
      const el = cards[d.id], c = toScreen(iso(d.x, d.y, 0)), cw = el.offsetWidth, ch = el.offsetHeight;
      const show = hoverDept === d.id || pinned.has(d.id) || el.matches(":hover") || !el.querySelector(".approval").hidden;
      el.classList.toggle("show", show);
      let x, y, ax, ay;
      if (c.x < cx0 - 100 * sc) { x = c.x - 192 * sc - 14 - cw; y = c.y - ch / 2 - 10; ax = x + cw; ay = y + ch / 2; }        // left column: card on the left
      else if (c.x > cx0 + 100 * sc) { x = c.x + 192 * sc + 14; y = c.y - ch / 2 - 10; ax = x; ay = y + ch / 2; }            // right column: card on the right
      else if (c.y < H / 2 + cam.panY) { x = c.x - cw / 2; y = c.y - 96 * sc - 64 - ch; ax = x + cw / 2; ay = y + ch; }     // top middle: card above
      else { x = c.x - cw / 2; y = c.y + 96 * sc + THICK * sc + 14; ax = x + cw / 2; ay = y; }                              // bottom middle: card below
      x = Math.max(8, Math.min(W - cw - 8, x)); y = Math.max(8, Math.min(H - ch - 8, y));
      el.style.transform = `translate(${x}px, ${y}px)`;
      if (show) lines.push([c, { x: Math.max(8, Math.min(W - 8, ax)), y: Math.max(8, Math.min(H - 8, ay)) }, d.color]);
    }
    const b = toScreen(iso(0, 0, 0));
    brainEl.style.transform = `translate(${b.x + 70 * sc}px, ${b.y - 80 * sc - brainEl.offsetHeight / 2}px)`;
    return lines;
  }

  // ---------- Loop ----------
  function frame(now) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const lines = placeCards();
    ctx.setLineDash([3, 5]); ctx.lineWidth = 1;
    for (const [a, b, col] of lines) {                       // dashed links from cards to floors
      ctx.strokeStyle = col + "88"; ctx.beginPath(); ctx.moveTo(b.x, b.y);
      ctx.quadraticCurveTo((a.x + b.x) / 2, Math.min(a.y, b.y) - 30, a.x, a.y); ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.setTransform(DPR * cam.scale, 0, 0, DPR * cam.scale, DPR * (W / 2 + cam.panX), DPR * (H / 2 + cam.panY));
    const dt = Math.min(0.05, (now - (frame.last || now)) / 1000); frame.last = now;
    for (const d of DEPTS) bridge(d, now);
    drawPackets(now, dt);
    const order = [{ brain: true, k: 0 }, ...DEPTS.map((d) => ({ d, k: d.x + d.y }))].sort((A, B) => A.k - B.k);
    for (const o of order) o.brain ? drawBrain(now) : drawDept(o.d, now);
    moveAgents(now, dt);
    drawPeople(now);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);               // labels and bubbles stay the same size at any zoom
    for (const d of DEPTS) drawLabels(d, now);
    requestAnimationFrame(frame);
  }

  // ---------- Events ----------
  const HAIR = ["#2a1d16", "#1b1b20", "#6b4226", "#c9a25a", "#4a3040", "#8a8a8a"];
  function dispatch(ev) {
    if (!ev || typeof ev !== "object") return;
    if (ev.type === "reset") return reset();
    if (ev.type === "task") return upsertTask(ev);
    if (ev.type === "chat") {
      state.brainPulse = performance.now() + 700;
      if (ev.from === "you" && !ev._history) state.waves.push(performance.now());
      if (window.BrainChat) BrainChat.receive(ev, ev._history);
      return;
    }
    if (ev.type === "approval") {
      if (window.BrainChat) BrainChat.approval(ev, ev._history);
      return;
    }
    if (ev.type === "note") {
      state.notes++; state.brainPulse = performance.now() + 900; state.waves.push(performance.now() + 700);
      const a = ev.agent && state.agents.get(String(ev.agent).toLowerCase());
      const dept = ev.dept || (a && a.dept);
      if (dept) { state.deptNotes[dept] = (state.deptNotes[dept] || 0) + 1; burst(deptById[dept], -1, 4); }
      if (a && ev.text) { a.say = "📝 " + ev.text; a.sayUntil = performance.now() + 6000; }
      Panel.activity(ev); updateCards(); return;
    }
    if (!ev.agent) return;
    const id = String(ev.agent).toLowerCase().trim();
    let a = state.agents.get(id);
    const dept = deptById[ev.dept] ? ev.dept : a ? a.dept : DEPTS[0].id;
    let isNew = false;
    if (!a) { isNew = true; a = { id, label: ev.label || ev.role || id.replace(/[-_]/g, " "), dept: null, slot: -1, status: "idle", say: "", sayUntil: 0, hair: HAIR[state.agents.size % HAIR.length], lead: !!ev.lead, wx: 0, wy: 0, path: [], spot: -1, nextWander: 0, face: 1 }; state.agents.set(id, a); }
    if (ev.label || ev.role) a.label = ev.label || ev.role;
    if (ev.lead !== undefined) a.lead = !!ev.lead;
    if (a.dept !== dept) {
      const used = new Set(agentsIn(dept).map((x) => x.slot));
      const slot = DESKS.findIndex((_, i) => !used.has(i));
      a.dept = dept; a.slot = slot < 0 ? agentsIn(dept).length % DESKS.length : slot;
      isNew = true;
    }
    const was = a.status;
    if (ev.status) a.status = ev.status;
    if (isNew || ev.status && ev.status !== was) retarget(a, performance.now());
    if (ev.say) { a.say = ev.say; a.sayUntil = performance.now() + 7000; }
    Panel.activity(ev); updateCards();
  }

  function upsertTask(ev) {
    const id = ev.id || "t" + ++state.taskSeq;
    if (!state.tasks.has(id) && !ev.title) return; // ignore updates to tasks we've never seen
    const t = state.tasks.get(id) || { id, created: Date.now(), title: "Untitled task", dept: DEPTS[0].id, status: "backlog", agent: "", source: "" };
    for (const k of ["title", "dept", "status", "agent", "source"]) if (ev[k] !== undefined) t[k] = ev[k];
    t.updated = Date.now();
    if (!state.tasks.has(id) && deptById[t.dept] && !ev._history) burst(deptById[t.dept], 1, 3);   // new task flies out from the Brain
    state.tasks.set(id, t);
    Panel.render(); updateCards();
  }

  function reset() {
    state.agents.clear(); state.tasks.clear(); state.notes = 0; state.deptNotes = {}; state.taskSeq = 0; packets.length = 0;
    Panel.render(); Panel.clearActivity(); updateCards();
    if (window.BrainChat) BrainChat.clear();
  }

  // ---------- Task panel ----------
  const Panel = (() => {
    const list = document.getElementById("tasks"), tabs = document.getElementById("tabs"), feed = document.getElementById("feed");
    let filter = "all", deptFilter = null;
    const LABEL = { backlog: "Backlog", in_progress: "In progress", waiting: "Needs you", done: "Done" };
    const ago = (t) => { const s = (Date.now() - t) / 1000; return s < 45 ? "just now" : s < 3600 ? Math.round(s / 60) + " min" : Math.round(s / 3600) + " h"; };
    const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

    function render() {
      const all = [...state.tasks.values()].filter((t) => !deptFilter || t.dept === deptFilter);
      const bc = document.getElementById("board-count"); if (bc) bc.textContent = [...state.tasks.values()].filter((t) => t.status !== "done").length;
      const counts = { all: all.length }; for (const s of Object.keys(LABEL)) counts[s] = all.filter((t) => t.status === s).length;
      tabs.innerHTML = ["all", "backlog", "in_progress", "waiting", "done"].map((s) =>
        `<button class="tab ${s === filter ? "on" : ""} ${s === "waiting" ? "warn" : ""}" data-s="${s}">${s === "all" ? "All" : LABEL[s]} <b>${counts[s]}</b></button>`).join("");
      document.getElementById("scope").innerHTML = deptFilter ? `${esc(deptById[deptFilter].name)} · <a href="#" id="clear-scope">show all</a>` : "Whole crew";
      const shown = all.filter((t) => filter === "all" || t.status === filter).sort((a, b) => b.updated - a.updated);
      list.innerHTML = shown.length ? shown.map((t) => `
        <li class="task s-${t.status}">
          <span class="st">${(LABEL[t.status] || esc(t.status)).toUpperCase()}</span>
          <div class="tb"><div class="tt">${esc(t.title)}</div>
            <div class="tm">${[t.agent && esc(t.agent), esc((deptById[t.dept] || {}).name || t.dept), t.source && "from " + esc(t.source)].filter(Boolean).join(" · ")}</div>
            ${t.status === "waiting" ? `<button class="approve" data-id="${esc(t.id)}">Approve</button>` : ""}</div>
          <span class="ago">${ago(t.updated)}</span>
        </li>`).join("") : `<li class="empty-list">No tasks here yet. Add one above, or let your agents create them.</li>`;
    }
    tabs.addEventListener("click", (e) => { const b = e.target.closest(".tab"); if (b) { filter = b.dataset.s; render(); } });
    document.getElementById("scope").addEventListener("click", (e) => { if (e.target.id === "clear-scope") { e.preventDefault(); deptFilter = null; render(); } });
    list.addEventListener("click", (e) => { const b = e.target.closest(".approve"); if (b) send({ type: "task", id: b.dataset.id, status: "in_progress", source: "approved by you" }); });
    setInterval(render, 30000);

    function activity(ev) {
      const li = document.createElement("li");
      const d = deptById[ev.dept] || deptById[(state.agents.get(String(ev.agent || "").toLowerCase()) || {}).dept];
      li.innerHTML = `<span class="dot" style="background:${d ? d.color : "#888"}"></span><b>${esc(ev.agent || "office")}</b> ${esc(ev.type === "note" ? "📝 " + (ev.text || "") : ev.say || ev.status || "")}`;
      feed.prepend(li); while (feed.children.length > 40) feed.lastChild.remove();
    }
    return { render, activity, clearActivity: () => (feed.innerHTML = ""), setFilter: (f, d) => { filter = f; deptFilter = d; render(); } };
  })();

  // Add-task form. With the server running, the task is written to events.jsonl so agents can see it.
  const deptSel = document.getElementById("dept");
  deptSel.innerHTML = DEPTS.map((d) => `<option value="${d.id}">${d.name}</option>`).join("");
  const syncDeptDot = () => document.getElementById("dept-dot").style.background = deptById[deptSel.value].color;
  deptSel.addEventListener("change", () => { syncDeptDot(); document.getElementById("task-input").placeholder = `Give ${deptById[deptSel.value].name.toLowerCase()} a task…`; });
  syncDeptDot();
  document.getElementById("add-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = document.getElementById("task-input"), title = input.value.trim();
    if (!title) return;
    send({ type: "task", id: "t" + Date.now().toString(36), title, dept: deptSel.value, status: "backlog", source: "you" });
    input.value = "";
  });

  async function send(ev) {
    if (location.protocol.startsWith("http")) {
      try { const r = await fetch("/api/event", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ev) }); if (r.ok) return; } catch {}
    }
    dispatch(ev); // demo / offline fallback
  }

  // panel views: Brain chat / mission board
  document.querySelectorAll(".view").forEach((b) => b.addEventListener("click", () => showView(b.dataset.v)));
  function showView(v) {
    document.querySelectorAll(".view").forEach((x) => x.classList.toggle("on", x.dataset.v === v));
    document.getElementById("v-chat").hidden = v !== "chat"; document.getElementById("v-board").hidden = v !== "board";
  }

  // zoom controls + clock
  document.getElementById("zin").onclick = () => zoom(1.15);
  document.getElementById("zout").onclick = () => zoom(1 / 1.15);
  document.getElementById("zhome").onclick = fit;
  const clock = document.getElementById("clock");
  setInterval(() => (clock.textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })), 1000);

  // ---------- Start ----------
  resize(); fit(); Panel.render(); updateCards();
  requestAnimationFrame(frame);
  window.Office = { dispatch, reset, send, state };
})();
