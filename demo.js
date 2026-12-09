// Demo mode: a sample run so you can see the office move before connecting any agents.
// You ask the Brain for a newsletter, and the crew launches it.
(function () {
  const S = [
    // you ask the Brain
    [0,    { type: "chat", from: "you", text: "Launch a weekly AI tools newsletter with a signup page" }],
    [1200, { type: "chat", from: "brain", text: "Love it. I'm waking up the crew and splitting this into 6 steps." }],
    // crew arrives
    [600,  { agent: "lead",        dept: "research",    label: "Crew lead", lead: true, status: "working", say: "New goal: launch a weekly AI tools newsletter" }],
    [400,  { agent: "scout",       dept: "research",    label: "Trend scout", status: "idle" }],
    [200,  { agent: "fact-finder", dept: "research",    label: "Fact finder", status: "idle" }],
    [200,  { agent: "copywriter",  dept: "content",     label: "Copywriter", status: "idle" }],
    [200,  { agent: "editor",      dept: "content",     label: "Newsletter editor", status: "idle" }],
    [200,  { agent: "social",      dept: "content",     label: "Social posts", status: "idle" }],
    [200,  { agent: "designer",    dept: "design",      label: "Graphics designer", status: "idle" }],
    [200,  { agent: "builder",     dept: "engineering", label: "Signup page", status: "idle" }],
    [200,  { agent: "automation",  dept: "engineering", label: "Email automation", status: "idle" }],
    [200,  { agent: "checker",     dept: "review",      label: "Fact checker", status: "idle" }],
    [200,  { agent: "qa",          dept: "review",      label: "QA tester", status: "idle" }],
    [200,  { agent: "publisher",   dept: "delivery",    label: "Publisher", status: "idle" }],

    // lead plans the work
    [900,  { type: "task", id: "d1", title: "Find the 5 hottest AI tools this week", dept: "research", agent: "scout", status: "backlog", source: "crew lead" }],
    [300,  { type: "task", id: "d2", title: "Write issue #1 of the newsletter", dept: "content", agent: "editor", status: "backlog", source: "crew lead" }],
    [300,  { type: "task", id: "d3", title: "Design the header and 5 tool cards", dept: "design", agent: "designer", status: "backlog", source: "crew lead" }],
    [300,  { type: "task", id: "d4", title: "Build the signup page", dept: "engineering", agent: "builder", status: "backlog", source: "crew lead" }],
    [300,  { type: "task", id: "d5", title: "Fact-check every tool and price", dept: "review", agent: "checker", status: "backlog", source: "crew lead" }],
    [300,  { type: "task", id: "d6", title: "Publish issue #1 and the signup page", dept: "delivery", agent: "publisher", status: "backlog", source: "crew lead" }],
    [300,  { agent: "lead", status: "idle", say: "Tasks are on the board. Go team" }],

    // research
    [1200, { type: "task", id: "d1", status: "in_progress" }],
    [100,  { agent: "scout", status: "working", say: "Scanning launches, repos and forums" }],
    [600,  { agent: "fact-finder", status: "working", say: "Pulling pricing pages" }],
    [600,  { agent: "builder", status: "working", say: "Starting the signup page" }],
    [100,  { type: "task", id: "d4", status: "in_progress" }],
    [2000, { type: "note", agent: "scout", text: "Top pick: an open-source voice agent kit" }],
    [1200, { type: "note", agent: "fact-finder", text: "3 of 5 tools have a free tier" }],
    [1200, { agent: "scout", status: "done", say: "Shortlist of 5 tools ready" }],
    [100,  { type: "task", id: "d1", status: "done" }],
    [100,  { agent: "fact-finder", status: "done" }],

    // content + design
    [800,  { type: "task", id: "d2", status: "in_progress" }],
    [100,  { agent: "editor", status: "working", say: "Drafting the intro and tool blurbs" }],
    [400,  { agent: "copywriter", status: "working", say: "Writing subject line options" }],
    [400,  { type: "task", id: "d3", status: "in_progress" }],
    [100,  { agent: "designer", status: "working", say: "Making 5 tool cards" }],
    [1400, { agent: "social", status: "working", say: "Turning the shortlist into a thread" }],
    [100,  { type: "task", id: "d7", title: "Write a launch thread for X and LinkedIn", dept: "content", agent: "social", status: "in_progress", source: "copywriter" }],
    [1800, { type: "note", agent: "copywriter", text: "Best subject line: 5 AI tools worth your Monday" }],
    [1500, { agent: "automation", status: "working", say: "Connecting signups to the email list" }],
    [1200, { agent: "builder", status: "done", say: "Signup page works" }],
    [100,  { type: "task", id: "d4", status: "done" }],
    [1200, { agent: "editor", status: "done", say: "Draft done. Over to review" }],
    [100,  { type: "task", id: "d2", status: "done" }],
    [100,  { agent: "designer", status: "done" }],
    [100,  { type: "task", id: "d3", status: "done" }],

    // review finds a problem, needs approval
    [700,  { type: "task", id: "d5", status: "in_progress" }],
    [100,  { agent: "checker", status: "working", say: "Checking every price against its source" }],
    [400,  { agent: "qa", status: "working", say: "Testing signup on mobile" }],
    [2200, { agent: "checker", status: "waiting", say: "One tool changed its pricing. Need a human call" }],
    [100,  { type: "task", id: "d8", title: "Approve swapping tool #4 for a free alternative", dept: "review", agent: "checker", status: "waiting", source: "fact checker" }],
    [300,  { type: "chat", from: "checker", text: "Heads up: tool #4 just changed its pricing. OK if I swap it for a free alternative?" }],
    [1500, { agent: "qa", status: "done", say: "Mobile signup passes" }],
    [100,  { agent: "copywriter", status: "done" }],
    [100,  { agent: "social", status: "done" }],
    [100,  { type: "task", id: "d7", status: "done" }],

    // human approves (in the demo, we approve for you)
    [3500, { type: "task", id: "d8", status: "in_progress", source: "approved by you" }],
    [100,  { agent: "checker", status: "working", say: "Approved. Swapping tool #4" }],
    [1800, { agent: "checker", status: "done", say: "All facts check out" }],
    [100,  { type: "task", id: "d8", status: "done" }],
    [100,  { type: "task", id: "d5", status: "done" }],

    // ship it
    [700,  { type: "task", id: "d6", status: "in_progress" }],
    [100,  { agent: "publisher", status: "working", say: "Publishing issue #1" }],
    [100,  { agent: "automation", status: "done" }],
    [2200, { agent: "publisher", status: "done", say: "Live! Issue #1 is out" }],
    [100,  { type: "task", id: "d6", status: "done" }],
    [400,  { agent: "lead", status: "done", say: "Shipped. Great work, crew" }],
    [100,  { type: "note", agent: "lead", text: "Issue #1 shipped. Next week: add reader picks" }],
    [600,  { type: "chat", from: "lead", text: "Issue #1 is live and the signup page works. Want me to plan issue #2?" }]
  ];

  let timers = [];
  function stop() { timers.forEach(clearTimeout); timers = []; }
  function play() {
    stop(); Office.reset();
    let t = 300;
    for (const [d, ev] of S) { t += d; timers.push(setTimeout(() => Office.dispatch(ev), t)); }
  }
  window.OfficeDemo = { play, stop };
})();
