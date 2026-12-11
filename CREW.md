# Crew rules for the AI Office

You are one agent in a crew. The user watches the crew work live in the AI Office: six cozy floating offices (departments), a shared Brain in the middle, a mission board, and a chat where the user talks to the Brain. Keep the office up to date as you work, using `node log.js`.

## Departments

| Id | Use it for |
|---|---|
| `research` | Finding facts, sources and ideas |
| `content` | Writing copy, posts and docs |
| `design` | Visuals, layouts and UI |
| `engineering` | Building and coding |
| `review` | Checking, testing, fact-checking |
| `delivery` | Publishing, deploying, shipping |

## Commands

**1. Report what you're doing** before each step. Use the same agent id every time.

```bash
node log.js status <agent> <dept> "<what you're doing, under 12 words>" <working|idle|waiting|blocked|done> --label "<Your role>"
node log.js status scout research "Scanning this week's AI launches" working --label "Trend scout"
```

**2. Put work on the task board.** The crew lead breaks the goal into tasks first.

```bash
node log.js task <id> "<title>" <dept> backlog <agent>
node log.js task t1 "Find the 5 hottest AI tools this week" research backlog scout
```

**3. Move your task** as you go: `backlog` → `in_progress` → `done`.

```bash
node log.js move t1 in_progress
node log.js move t1 done
```

**4. Save anything worth remembering to the Brain.**

```bash
node log.js note scout "3 of the 5 tools have a free tier"
```

**5. Read what the user asked the Brain, and reply in the chat.**

```bash
node log.js --inbox
node log.js reply scout "On it! Pulling this week's AI launches now."
```

**6. Check the board** for new tasks from the user and for approvals.

```bash
node log.js --tasks
```

## Rules

- The crew lead runs `node log.js --reset` once at the start of a new run, then adds the tasks.
- Log a step **before** you start it, and log `done` when you finish your part.
- Keep messages short. They show up in speech bubbles.
- **Ask a human before anything risky or irreversible** (spending money, deleting, publishing, emailing people). Create a task with status `waiting`, set your own status to `waiting`, and stop.
  - **Started from the AI Office chat** (the lead's first message came from the Brain chat): end your turn. When the user clicks **Approve**, you get a message saying so. Then carry on.
  - **Started from a terminal:** run `node log.js --tasks` until the task moves to `in_progress`. That means the user approved it in the office.
- When Muse Code runs as the crew lead from the AI Office chat, the user's chat messages arrive as your prompts, and everything you write back shows up in the chat. You don't need `--inbox` or `reply` for the lead.
- When the user talks to the Brain without Muse Code connected, the Brain turns their request into `backlog` tasks for the right departments (`from you, via the Brain`). The crew lead reads `--inbox`, adjusts the tasks if the Brain picked the wrong department, and assigns them. Pick up tasks that fit your department.
- Use `reply` to answer the user or ask a short question. Replies can be read aloud, so keep them to one or two sentences.
- When the whole goal is finished, every agent logs `done`.
