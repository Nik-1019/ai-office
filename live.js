// Live mode: when the page is served by server.js, every new line in events.jsonl
// is streamed here and the office updates right away.
(function () {
  const mode = document.getElementById("mode");
  const set = (text, on) => { mode.className = "chip mode " + (on ? "on" : "off"); mode.querySelector("span").textContent = text; };
  document.getElementById("runs-on").textContent = OFFICE_CONFIG.runsOn || "";

  if (!location.protocol.startsWith("http")) { set("Demo only · run npm start for live", false); return; }

  // Load the current run first, so a page refresh doesn't lose state.
  fetch("/history").then((r) => r.json()).then((events) => {
    events.forEach((ev) => Office.dispatch({ ...ev, say: undefined, _history: true }));
    const es = new EventSource("/events");
    es.onopen = () => set("Live", true);
    es.onmessage = (m) => {
      let ev; try { ev = JSON.parse(m.data); } catch { return console.warn("Bad event", m.data); }
      if (window.OfficeDemo) OfficeDemo.stop(); // real agents take over from the demo
      Office.dispatch(ev);
    };
    es.onerror = () => set("Reconnecting…", false);
  });

  // Replay the latest run from the start, one event every 1.2 seconds.
  window.OfficeReplay = async function () {
    if (window.OfficeDemo) OfficeDemo.stop();
    const events = await (await fetch("/history")).json();
    Office.reset();
    events.forEach((ev, i) => setTimeout(() => Office.dispatch(ev), 500 + i * 1200));
  };
})();
