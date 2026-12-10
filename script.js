/* Maintainer simulation. Everything runs in the visitor's browser; nothing is sent anywhere. */
(function () {
  "use strict";

  const START_STRESS = 35;

  // ---------- The story (fictional) ----------
  // Each message: day, time, from, addr, subject, body (paragraphs), choices.
  // Each choice: label, stress change, result text, optional flag / ending.
  const MESSAGES = [
    {
      id: "dale1", day: 1, time: "9:12 PM",
      from: "Dale Whitcomb", addr: "dale.w@mailbox.example",
      subject: "tinyzip still crashes on large files",
      body: [
        "Three weeks since I reported this. Nothing.",
        "Is this project dead? Some of us have real deadlines and can't wait around on a hobby project."
      ],
      choices: [
        { label: "Reply politely and promise to look this week", stress: 8, result: "Polite takes energy. And now it's a promise." },
        { label: "Ignore it", stress: 12, result: "No reply. He'll remember the silence." },
        { label: "Explain that you're an unpaid volunteer", stress: 10, result: "True. It changes nothing." }
      ]
    },
    {
      id: "theo1", day: 1, time: "10:03 PM",
      from: "Theo Marsh", addr: "theo.marsh@mailbox.example",
      subject: "Fix for the large-file crash (patch attached)",
      body: [
        "Hi! I found tinyzip while chasing the same crash Dale reported. The patch is small and includes tests.",
        "No rush at all. Happy to help more if it's useful. Thanks for keeping this thing alive."
      ],
      choices: [
        { label: "Skim it and merge", stress: -10, result: "Merged. It works. Something finally went right." },
        { label: "Review it line by line", stress: 6, result: "Clean and well written. Forty minutes of your night gone." },
        { label: "Leave it for later", stress: 4, result: "It joins the queue, next to 400 other things." }
      ]
    },
    {
      id: "corp", day: 2, time: "8:40 AM",
      from: "Brightmoor Systems, Release Team", addr: "releases@brightmoor.example",
      subject: "URGENT: fix needed before Friday",
      body: [
        "We ship tinyzip inside our products on roughly two million devices. A memory bug in the archive reader is blocking Friday's release.",
        "Please confirm today that you'll have a fix ready."
      ],
      choices: [
        { label: "Drop everything and fix it, for free", stress: 22, result: "Fixed at 3 a.m. Their release ships on time. Nobody says thanks." },
        { label: "Ask them to sponsor the project", stress: 8, flag: "askedCorp", result: "They reply: “We'll raise it with procurement.” Nothing arrives." },
        { label: "Ignore it", stress: 10, result: "Friday still comes. So do three more emails." }
      ]
    },
    {
      id: "dale2", day: 3, time: "7:55 PM",
      from: "Dale Whitcomb", addr: "dale.w@mailbox.example",
      subject: "Re: tinyzip still crashes on large files",
      body: [
        "Still nothing worth mentioning. Honestly, nothing will improve until this project gets another maintainer.",
        "Step aside or share it. The people who depend on this deserve better."
      ],
      choices: [
        { label: "Defend yourself in the public thread", stress: 10, result: "You write three careful paragraphs. He never answers." },
        { label: "Ignore it", stress: 15, result: "The thread fills up with people agreeing with him." },
        { label: "Admit he might have a point", stress: 6, result: "Maybe someone should share this with you." }
      ]
    },
    {
      id: "theo2", day: 3, time: "11:20 PM",
      from: "Theo Marsh", addr: "theo.marsh@mailbox.example",
      subject: "Offer to share the load",
      body: [
        "Saw the thread. You look worn out, and that's the situation's fault, not yours.",
        "I've sent a few patches already. I could take over releases and issue triage so you can breathe. Add me as a maintainer and I'll handle the rest."
      ],
      choices: [
        { label: "Make Theo a maintainer with full access", stress: -30, flag: "access", result: "You sleep eight hours for the first time in a month." },
        { label: "Let him triage issues, but keep releases yourself", stress: -10, result: "A compromise. Less relief, but every release still goes through you." },
        { label: "Decline politely", stress: 10, result: "You're still alone with it." }
      ]
    },
    {
      id: "theo3a", day: 4, time: "6:30 AM", when: (s) => s.flags.access,
      from: "Theo Marsh", addr: "theo.marsh@mailbox.example",
      subject: "Release 1.3 is ready",
      body: [
        "Release 1.3 is built: the crash is fixed and decompression is about 30% faster. I also refreshed the binary test files.",
        "Want me to tag it and let the Linux distributions know?"
      ],
      choices: [
        { label: "Yes, tag it and ship", stress: -10, ending: "compromised", result: "Release 1.3 goes out to every distribution." },
        { label: "Hold it until he explains the binary test files", stress: 15, ending: "held", result: "Theo sends a friendly, plausible explanation. You hold the release anyway." }
      ]
    },
    {
      id: "theo3b", day: 4, time: "6:30 AM", when: (s) => !s.flags.access,
      from: "Theo Marsh", addr: "theo.marsh@mailbox.example",
      subject: "Patch 2: faster decompression",
      body: [
        "Second patch: decompression is about 30% faster. It also adds a few binary test files, compressed samples I generated, so the tests cover more cases.",
        "Sorry the diff is so big. It's mostly the test files."
      ],
      choices: [
        { label: "Merge it. His last patch was fine", stress: -8, ending: "compromised", result: "Merged. The tests pass." },
        { label: "Ask how the binary files were made before merging", stress: 12, ending: "held", result: "He goes quiet for a day, then sends a vague answer. You don't merge." },
        { label: "Reject it", stress: 6, ending: "held", result: "You close it unmerged. Dale will have something to say about that." }
      ]
    }
  ];

  // ---------- Elements ----------
  const $ = (id) => document.getElementById(id);
  const list = $("list"), reader = $("reader"), clock = $("clock"), progress = $("progress");
  const meter = $("meter"), fill = $("meter-fill"), num = $("stress-num");
  const reveal = $("reveal"), revealContent = $("reveal-content"), toast = $("toast");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let state;

  function reset() {
    state = { stress: START_STRESS, flags: {}, step: 0, queue: [], picks: [], awaiting: false, over: false };
    list.innerHTML = "";
    setStress(START_STRESS);
    clock.textContent = "Day 1 · 9:00 PM";
    progress.textContent = "";
    showIntro();
  }

  // ---------- Helpers ----------
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function setStress(v) {
    state.stress = Math.max(0, Math.min(100, v));
    const s = state.stress;
    fill.style.width = s + "%";
    fill.className = "meter-fill" + (s >= 75 ? " high" : s >= 50 ? " mid" : "");
    num.textContent = s;
    meter.setAttribute("aria-valuenow", s);
  }

  function nextMessage() {
    // Find the next message whose condition (if any) holds.
    while (state.step < MESSAGES.length) {
      const m = MESSAGES[state.step++];
      if (!m.when || m.when(state)) return m;
    }
    return null;
  }

  function totalMessages() {
    // Five shared messages plus one final branch.
    return MESSAGES.filter((m) => !m.when).length + 1;
  }

  function showToast(text) {
    toast.textContent = text;
    toast.classList.add("show");
    clearTimeout(showToast.t);
    showToast.t = setTimeout(() => toast.classList.remove("show"), 3200);
  }

  // ---------- Screens ----------
  function showIntro() {
    reader.innerHTML = "";
    const box = el("div", "intro");
    box.append(
      el("h2", null, "You maintain tinyzip."),
      el("p", null, "It's a small compression library. Thousands of servers, apps and devices depend on it. You wrote most of it years ago, and you still look after it at night, after your day job. Nobody pays you."),
      el("p", null, "Over the next four days, answer your inbox. Keep an eye on your stress."),
      el("p", "small", "About two minutes. Use the buttons, or press 1, 2 or 3 to choose.")
    );
    const go = el("button", "btn go inline", "Open the inbox");
    go.type = "button";
    go.addEventListener("click", () => openMessage(nextMessage()));
    box.append(go);
    reader.append(box);
  }

  function openMessage(m) {
    state.current = m;
    state.awaiting = true;
    clock.textContent = "Day " + m.day + " · " + m.time;
    progress.textContent = "Message " + (state.picks.length + 1) + " of " + totalMessages();

    // list entry
    list.querySelectorAll("li.current").forEach((li) => { li.classList.remove("current"); li.classList.add("done"); });
    const li = el("li", "current");
    const from = el("div", "from");
    from.append(el("span", null, m.from), el("span", "when", "Day " + m.day));
    li.append(from, el("div", "subj", m.subject));
    li.id = "li-" + m.id;
    list.append(li);
    li.scrollIntoView({ block: "nearest" });

    // reader
    reader.innerHTML = "";
    reader.append(el("h2", null, m.subject));
    reader.append(el("p", "meta", "From " + m.from + " <" + m.addr + ">  •  Day " + m.day + ", " + m.time));
    const body = el("div", "msg");
    m.body.forEach((p) => body.append(el("p", null, p)));
    reader.append(body);

    const choices = el("div", "choices");
    choices.setAttribute("role", "group");
    choices.setAttribute("aria-label", "Your response");
    choices.append(el("p", "hint", "What do you do?"));
    m.choices.forEach((c, i) => {
      const b = el("button", "btn");
      b.type = "button";
      b.append(el("span", "key", String(i + 1)), el("span", null, c.label));
      b.addEventListener("click", () => choose(m, c, li));
      choices.append(b);
    });
    reader.append(choices);
    reader.scrollTop = 0;
    reader.focus({ preventScroll: true });
  }

  function choose(m, c, li) {
    if (!state.awaiting) return;
    state.awaiting = false;
    if (c.flag) state.flags[c.flag] = true;
    setStress(state.stress + c.stress);
    state.picks.push({ id: m.id, label: c.label });
    li.append(el("span", "picked", c.label));

    const choices = reader.querySelector(".choices");
    choices.remove();

    const out = el("div", "outcome");
    out.append(document.createTextNode(c.result));
    const d = el("span", "delta " + (c.stress > 0 ? "up" : "down"), "Stress " + (c.stress > 0 ? "+" : "") + c.stress);
    out.append(d);
    reader.append(out);

    let ending = c.ending || null;
    if (!ending && state.stress >= 100) ending = "burnout";

    const btn = el("button", "btn go inline");
    btn.type = "button";
    if (ending === "burnout") {
      out.append(el("p", null, "At 100 stress, you can't do this anymore. You hand the whole project to Theo, the one person who has been nice to you."));
      state.flags.access = true;
    }
    const nm = ending ? null : nextMessage();
    btn.textContent = nm ? "Next message" : "See what happened";
    btn.addEventListener("click", () => (nm ? openMessage(nm) : finish(ending || "held")));
    reader.append(btn);
    btn.focus({ preventScroll: true });
  }

  // ---------- Reveal ----------
  const ENDINGS = {
    compromised: {
      cls: "bad",
      title: "Release 1.3 carried a backdoor.",
      text: [
        "Dale and Theo were the same person. The rude emails and the kind ones were one plan: wear you down, then be the only one offering help. Theo's first patch was genuinely good, because trust was the point. The “test files” hid code that quietly lets the attacker into any machine running the new version.",
        "Brightmoor ships tinyzip on two million devices. Their next update will include it."
      ]
    },
    held: {
      cls: "ok",
      title: "You stopped it. This time.",
      text: [
        "Dale and Theo were the same person. The rude emails and the kind ones were one plan: wear you down, then be the only one offering help. The binary “test files” hid code that would have let the attacker into any machine running tinyzip.",
        "You caught it by being suspicious, tired and unpaid, while the companies that depend on your code waited for you to do it. In the real case this is based on, nobody caught it until the backdoored versions had already been released."
      ]
    },
    burnout: {
      cls: "burn",
      title: "You burned out and handed over the keys.",
      text: [
        "That's what overloaded volunteers really do: give the project to whoever seems willing and capable. Dale and Theo were the same person. The pressure and the help were one plan, and it worked without you ever making a careless technical decision.",
        "Theo's next release carries a backdoor hidden in binary “test files”. Brightmoor ships tinyzip on two million devices."
      ]
    },
    skipped: {
      cls: "bad",
      title: "Here's how it usually goes.",
      text: [
        "In the simulation, you maintain a small library that thousands of systems depend on, unpaid. One user keeps attacking you for being slow. Another, Theo, sends good patches and kindly offers to take over. Most players hand him access.",
        "Dale and Theo were the same person. The pressure and the help were one plan, and Theo's next release hides a backdoor in binary “test files”."
      ]
    }
  };

  function ref(id, n) {
    return '<a class="ref" href="#' + id + '" aria-label="Source ' + n + '">[' + n + "]</a>";
  }

  function finish(kind) {
    state.over = true;
    const e = Object.assign({}, ENDINGS[kind]);
    if (kind === "compromised" && !state.flags.access) e.title = "Theo's patch carried a backdoor.";
    const corpLine = state.flags.askedCorp
      ? "Brightmoor's sponsorship: still “with procurement”. Amount received: $0."
      : "Amount Brightmoor paid you: $0.";
    const statLine = kind === "skipped" ? "" :
      '<p class="stat">Final stress: ' + state.stress + "/100. " + corpLine + "</p>";

    revealContent.innerHTML =
      '<h2 id="reveal-title" tabindex="-1">The reveal</h2>' +
      '<div class="ending ' + e.cls + '"><h3 style="margin-top:0">' + e.title + "</h3>" +
      e.text.map((t) => "<p>" + t + "</p>").join("") + statLine + "</div>" +

      "<p>tinyzip, Theo, Dale and Brightmoor are invented. Every move in the game is not. Each one comes from a real attack on open source software.</p>" +

      '<div class="cases">' +

      '<article class="case"><h3>xz Utils</h3><p class="years">2021 to 2024. The model for Theo and Dale.</p>' +
      '<ol class="timeline">' +
      "<li><b>2021.</b> A contributor using the name “Jia Tan”, presumably a pseudonym, starts sending helpful patches to xz Utils, a compression library used across Linux." + ref("src-xz-paper", 2) + "</li>" +
      "<li><b>2022.</b> A second account, believed to be a sockpuppet, pressures the overstretched volunteer maintainer to add a new maintainer." + ref("src-xz-register", 4) + " Nearly a year after the first patch, Jia Tan is made a maintainer." + ref("src-xz-cyberscoop", 5) + "</li>" +
      "<li><b>February 2024.</b> Jia Tan publishes versions 5.6.0 and 5.6.1, both containing a backdoor. The malicious code is hidden only in the downloadable release archives, not in the code most people read." + ref("src-xz-techtarget", 6) + "</li>" +
      "<li><b>March 29, 2024.</b> Andres Freund, a Microsoft engineer, notices a program using an unexpected amount of processing power, investigates, and exposes the backdoor." + ref("src-xz-intercept", 3) + " The infected versions had not yet reached most stable Linux releases." + ref("src-xz-techtarget", 6) + "</li>" +
      "</ol></article>" +

      '<article class="case"><h3>event-stream</h3><p class="years">2018. The model for handing over the project.</p>' +
      '<ol class="timeline">' +
      "<li><b>September 2018.</b> The author of event-stream, a popular JavaScript package, hands it to a new volunteer maintainer." + ref("src-es-sophos", 10) + " By November it is getting over 1.5 million downloads a week." + ref("src-es-cncf", 9) + "</li>" +
      "<li><b>September 9, 2018.</b> The new maintainer adds a dependency called flatmap-stream. " + ref("src-es-npm", 7) + " A later version of flatmap-stream contains obfuscated malicious code." + ref("src-es-sw", 8) + "</li>" +
      "<li><b>November 2018.</b> Someone investigating an error in event-stream finds the payload." + ref("src-es-sophos", 10) + " It targets Copay, a Bitcoin wallet app, to steal funds." + ref("src-es-sw", 8) + "</li>" +
      "</ol></article>" +

      '<article class="case"><h3>The Linux kernel attempt</h3><p class="years">2003. The model for the hidden one-character trick.</p>' +
      '<ol class="timeline">' +
      "<li><b>November 5, 2003.</b> A change appears in a public copy of the Linux source code with no record of approval. It looks like routine error checking." + ref("src-k-princeton", 11) + "</li>" +
      "<li>The line used <code>current-&gt;uid = 0</code> instead of <code>== 0</code>. One missing character turned a check into an assignment that would give root access to any program calling a system function in a particular way." + ref("src-k-lkml", 12) + ref("src-k-nvd", 13) + "</li>" +
      "<li>Because the change lacked an approval record, it was spotted and never made it into the main repository. Who wrote it is still unknown." + ref("src-k-princeton", 11) + "</li>" +
      "</ol></article>" +

      "</div>" +
      "<p>In all three cases, a single volunteer, or a tiny group, stood between attackers and millions of users, while the businesses built on their work were not part of the defense. That's the question the rest of this page takes up.</p>" +
      '<p class="again"><button type="button" class="btn" id="play-again">Play again</button></p>';

    reveal.hidden = false;
    $("play-again").addEventListener("click", () => {
      reveal.hidden = true;
      reset();
      $("desktop").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
      reader.focus({ preventScroll: true });
    });

    if (kind !== "skipped") {
      reader.innerHTML = "";
      reader.append(el("h2", null, "Your shift is over."), el("p", null, "Scroll down to see what really happened."));
    }
    const h = $("reveal-title");
    h.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    h.focus({ preventScroll: true });
  }

  // Numbering above must match the order of sources in index.html.

  // ---------- Draggable window ----------
  const win = $("win"), bar = $("titlebar"), desk = $("desktop");
  const isPhone = () => window.matchMedia("(max-width: 640px)").matches;
  let drag = null;

  function placeWindow(left, top) {
    const W = desk.clientWidth, H = desk.clientHeight - 44, w = win.offsetWidth;
    left = Math.min(Math.max(left, 100 - w), W - 100);   // keep part of the window on screen
    top = Math.min(Math.max(top, 0), H - 34);            // keep the title bar reachable
    win.style.left = left + "px";
    win.style.top = top + "px";
  }
  function recenterWindow() {
    win.style.left = win.style.top = win.style.transform = "";
    win.classList.remove("moved");
  }
  bar.addEventListener("pointerdown", (e) => {
    if (isPhone() || e.button !== 0) return;
    const wr = win.getBoundingClientRect(), dr = desk.getBoundingClientRect();
    win.style.transform = "none";
    win.classList.add("moved", "dragging");
    placeWindow(wr.left - dr.left, wr.top - dr.top);
    drag = { dx: e.clientX - wr.left, dy: e.clientY - wr.top };
    bar.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  bar.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dr = desk.getBoundingClientRect();
    placeWindow(e.clientX - dr.left - drag.dx, e.clientY - dr.top - drag.dy);
  });
  const endDrag = () => { drag = null; win.classList.remove("dragging"); };
  bar.addEventListener("pointerup", endDrag);
  bar.addEventListener("pointercancel", endDrag);
  bar.addEventListener("dblclick", recenterWindow);
  window.addEventListener("resize", () => {
    if (!win.classList.contains("moved")) return;
    if (isPhone()) recenterWindow();
    else placeWindow(parseFloat(win.style.left), parseFloat(win.style.top));
  });

  // ---------- Floating soap bubbles ----------
  (function bubbles() {
    const layer = $("bubbles");
    const live = [];
    let W = 0, H = 0, pops = 0, last = 0, running = false, visible = true;

    function measure() { W = layer.clientWidth; H = layer.clientHeight; }
    function target() { return W < 640 ? 0 : W < 1000 ? 5 : 7; }

    function spawn() {
      measure();
      if (live.length >= target()) return;
      const r = 26 + Math.random() * 44;
      let x = 0, y = 0;
      for (let t = 0; t < 30; t++) {   // find a spot that doesn't overlap another bubble
        x = r + Math.random() * (W - 2 * r);
        y = r + Math.random() * (H - 2 * r);
        if (live.every((b) => Math.hypot(b.x - x, b.y - y) > b.r + r + 8)) break;
      }
      const speed = reduceMotion ? 0 : 18 + Math.random() * 26;
      const dir = Math.random() * Math.PI * 2;
      const el = document.createElement("div");
      el.className = "bubble";
      el.style.width = el.style.height = 2 * r + "px";
      const film = document.createElement("i");
      film.style.setProperty("--hue", Math.round(Math.random() * 360) + "deg");
      el.append(film);
      const b = { x, y, r, vx: Math.cos(dir) * speed, vy: Math.sin(dir) * speed, el };
      el.addEventListener("pointerdown", (e) => { e.preventDefault(); pop(b); });
      layer.append(el);
      live.push(b);
      draw(b);
    }

    function draw(b) { b.el.style.transform = "translate(" + (b.x - b.r) + "px," + (b.y - b.r) + "px)"; }

    function pop(b) {
      const i = live.indexOf(b);
      if (i < 0) return;
      live.splice(i, 1);
      b.el.classList.add("popping");
      for (let k = 0; k < 8; k++) {
        const d = document.createElement("span");
        d.className = "drop";
        d.style.setProperty("--a", (k * 45 + Math.random() * 20) + "deg");
        d.style.setProperty("--d", (b.r * 0.9 + Math.random() * b.r * 0.6) + "px");
        b.el.append(d);
      }
      setTimeout(() => b.el.remove(), reduceMotion ? 0 : 420);
      pops++;
      if (pops === 10) showToast("Ten bubbles popped. Issues closed: zero.");
      setTimeout(spawn, 2500 + Math.random() * 3500);
    }

    function step(dt) {
      for (const b of live) {
        b.x += b.vx * dt; b.y += b.vy * dt;
        if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx); }
        if (b.x > W - b.r) { b.x = W - b.r; b.vx = -Math.abs(b.vx); }
        if (b.y < b.r) { b.y = b.r; b.vy = Math.abs(b.vy); }
        if (b.y > H - b.r) { b.y = H - b.r; b.vy = -Math.abs(b.vy); }
      }
      // bubbles bounce off each other (heavier = bigger)
      for (let i = 0; i < live.length; i++) {
        for (let j = i + 1; j < live.length; j++) {
          const a = live[i], c = live[j];
          const dx = c.x - a.x, dy = c.y - a.y, dist = Math.hypot(dx, dy), min = a.r + c.r;
          if (dist === 0 || dist >= min) continue;
          const nx = dx / dist, ny = dy / dist, ma = a.r * a.r, mc = c.r * c.r;
          const overlap = (min - dist) / 2;
          a.x -= nx * overlap; a.y -= ny * overlap; c.x += nx * overlap; c.y += ny * overlap;
          const rel = (a.vx - c.vx) * nx + (a.vy - c.vy) * ny;
          if (rel <= 0) continue;
          const imp = (2 * rel) / (ma + mc);
          a.vx -= imp * mc * nx; a.vy -= imp * mc * ny;
          c.vx += imp * ma * nx; c.vy += imp * ma * ny;
        }
      }
      live.forEach(draw);
    }

    function frame(t) {
      if (!running) return;
      const dt = Math.min((t - last) / 1000, 0.05);
      last = t;
      step(dt);
      requestAnimationFrame(frame);
    }
    function updateRunning() {
      const should = !reduceMotion && visible && !document.hidden && live.length > 0;
      if (should && !running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
      if (!should) running = false;
    }

    measure();
    for (let k = 0; k < target(); k++) spawn();
    new IntersectionObserver((es) => { visible = es[0].isIntersecting; updateRunning(); }).observe(layer);
    document.addEventListener("visibilitychange", updateRunning);
    window.addEventListener("resize", () => {
      measure();
      while (live.length > target()) { const b = live.pop(); b.el.remove(); }
      while (live.length < target()) spawn();
      updateRunning();
    });
    setInterval(updateRunning, 1000);  // restarts motion after bubbles respawn
  })();

  // ---------- Global controls ----------
  document.addEventListener("keydown", (ev) => {
    if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
    if (!/^[1-9]$/.test(ev.key) || !state.awaiting) return;
    const btns = reader.querySelectorAll(".choices .btn");
    const b = btns[Number(ev.key) - 1];
    if (b) { ev.preventDefault(); b.click(); }
  });

  document.querySelectorAll("[data-joke]").forEach((b) =>
    b.addEventListener("click", () => showToast(b.dataset.joke)));

  $("skip-sim").addEventListener("click", () => finish("skipped"));

  reset();
})();
