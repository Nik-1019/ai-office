# AI Office

Cozy floating offices where you can **watch your AI agent crew work, and talk to them**.

Your crew lives on six floating islands in a night sky: Research, Content, Design, Engineering, Review and Delivery. Each island is a warm little office with wooden desks, desk lamps, a sofa corner, bookshelves, plants and string lights. Agents sit at their desk while they work, wander to the sofa or the plants when they're idle, and walk across the glowing bridges when they move between teams.

In the middle floats **the Brain**. Tell it what you need, by typing or by voice, and it splits your request into steps and sends each one across the bridges to the right team. It can answer you out loud with your computer's own voice.

![AI Office](screenshot.png)

Everything is drawn in code. There are no image files and no dependencies, just Node.js.

---

## Quick start

You need [Node.js](https://nodejs.org) 18 or newer.

```bash
npm start
```

Open **http://localhost:3000** and click **▶ Play demo** to watch a crew launch a newsletter.

- **Hover an island** to see its stats. **Click an island** to pin its card open.
- Drag to pan, scroll to zoom, or use the **+ − ⌂** buttons.

---

## Talk to the Brain

Open **💬 Talk to the Brain** in the side panel.

- **Type** something like *"Research the best cloud certs for 2027, then write a LinkedIn post and design a banner."* The Brain splits it into three tasks and sends them to Research, Content and Design. You'll see light fly across the bridges.
- **Speak** by pressing 🎙. When you stop talking, your words are sent. Voice input works in Chrome and Edge.
- **Hear replies** by pressing 🔈. The Brain and your agents speak using the voices already installed on your computer. Pick one under *Brain's voice*.

### With Muse Code: the chat is your crew lead

If [Muse Code](https://dev.meta.ai/docs/muse-code) is installed and signed in (`muse login`), `npm start` connects the Brain chat to it. No extra terminal needed:

- Your first message is your goal. The office resets, and Muse Code becomes your **crew lead**: it reads `CREW.md`, puts tasks on the mission board and runs the crew.
- The lead's replies show up in the chat (and are read aloud if 🔈 is on).
- When the lead wants to run a command or change a file, an approval card shows up in the chat. Click **Allow once** (or another option) or **Deny**.
- When you click **Approve** on a waiting task on the mission board, the lead is told and carries on.
- Every later message goes to the same lead, so you can add tasks or change plans by just talking.

Settings: `AI_OFFICE_MUSE=off npm start` turns the connection off. `MUSE_PROVIDER=echo npm start` uses Muse Code's free echo provider, which just repeats you, to test the connection. It all lives in `bridge.js`.

### Without Muse Code

The Brain makes a quick first pass by keyword, right in the browser. Your agents read your message with `node log.js --inbox`, fix anything the Brain routed to the wrong team, and reply in the chat with `node log.js reply`.

> Voice input uses your browser's speech recognition. In Chrome, that audio is processed by Google's speech service. Voice output stays on your computer.

---

## Go live with your own agents

1. Keep `npm start` running.
2. In another terminal, try:

   ```bash
   node log.js status scout research "Scanning AI launches" working --label "Trend scout"
   ```

   A Trend Scout walks out of the Brain, crosses the bridge to Research and sits down to work.

3. Hand **`CREW.md`** to your agent crew (for example, a Muse Code crew). It tells every agent how to report status, move tasks, save notes to the Brain, read your messages, reply, and wait for your approval on risky steps.

> **The connection point:** every line added to `events.jsonl` is streamed to the page by `server.js`. Anything that can write a line to that file can drive the AI Office.

## Mission board

Open **📋 Mission board** to see every task from backlog to done.

- **Add a task** directly: pick a team, type it, click **Add**.
- **Approve a step:** when an agent needs a human decision, its island card stays open with **⚠ needs your approval**. Click **Approve** on the task, and the agent carries on.

Click **↺ Replay last run** to watch the latest run again from the start. It's great for recording a demo video.

---

## `log.js` commands

```bash
node log.js status <agent> <dept> "<what I'm doing>" <working|idle|waiting|blocked|done> [--label "Role"] [--lead]
node log.js task <id> "<title>" <dept> [backlog|in_progress|waiting|done] [agent]
node log.js move <id> <backlog|in_progress|waiting|done>
node log.js note <agent> "<something worth remembering>"
node log.js reply <agent> "<message to the user>"
node log.js --inbox
node log.js --tasks
node log.js --reset
```

Departments: `research`, `content`, `design`, `engineering`, `review`, `delivery`.

## Files

| File | What it does |
|---|---|
| `index.html`, `style.css` | The page |
| `office.js` | Draws the islands, people, bridges, Brain, cards and mission board |
| `brain-chat.js` | Brain chat: routing, voice in and voice out. Edit `KEYWORDS` to tune routing |
| `config.js` | Team names, colors and positions |
| `demo.js` | The sample run behind **Play demo** |
| `live.js` | Connects the page to the server for live mode and replay |
| `server.js` | Tiny server: serves the page, streams `events.jsonl`, accepts tasks, chat and approvals. Only this computer can reach it |
| `bridge.js` | Connects the Brain chat to Muse Code (`muse acp`): your messages go to the crew lead, its replies and approval cards come back |
| `log.js` | The command your agents use |
| `CREW.md` | Instructions to give your agent crew |
| `events.jsonl` | The live event log |

## License

MIT. Use it, remix it, show it off.
