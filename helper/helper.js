/* Flamey Helper's brain. It's a copy of Flamey: chill, helpful, curious, kind, careful and daring.
   No AI and no server: every answer is written here. One chat, kept forever in this app's own storage
   (localStorage "fh_chat"), plus what it learned about you ("fh_mem"). It never reads files or passwords and
   never sends anything anywhere. Its "flame attack" is only a show (red screen, shaking window). */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const SITE = "https://flameyter.github.io/Flamey-s-Animation-Studio/";
  const HELP = window.FH_HELP || { version: "", rows: [] };
  const FH_VER = "1.0";

  /* ---------- memory ---------- */
  const load = (k, d) => {
    try {
      const v = JSON.parse(localStorage.getItem(k) || "null");
      return v == null ? d : v;
    } catch (e) {
      return d;
    }
  };
  let CHAT = load("fh_chat", []);
  let MEM = Object.assign({ name: "", likes: [], facts: [], hide: [], project: "", topic: "", mad: 0, madAt: 0, attacks: 0, lastHi: "", first: 0, ask: "", bag: {} }, load("fh_mem", {}));
  const save = () => {
    try {
      localStorage.setItem("fh_chat", JSON.stringify(CHAT));
      localStorage.setItem("fh_mem", JSON.stringify(MEM));
    } catch (e) {}
  };
  if (!MEM.first) MEM.first = Date.now();

  /* ---------- little helpers ---------- */
  const low = (s) => String(s).toLowerCase();
  const has = (s, w) => new RegExp("(^|[^\\p{L}\\p{N}])(" + w + ")(?=$|[^\\p{L}\\p{N}])", "iu").test(s);
  const dayKey = (t) => {
    const d = new Date(t);
    return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
  };
  const dayName = (t) => {
    const k = dayKey(t),
      now = Date.now();
    if (k === dayKey(now)) return "Today";
    if (k === dayKey(now - 864e5)) return "Yesterday";
    return new Date(t).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  };
  const clock = (t) => new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  /* each list goes round before repeating (kept in memory, so it remembers that too) */
  function pick(key, list) {
    let b = MEM.bag[key];
    if (!b || !b.length || b.some((i) => i >= list.length)) {
      b = list.map((_, i) => i);
      for (let i = b.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [b[i], b[j]] = [b[j], b[i]];
      }
    }
    const i = b.shift();
    MEM.bag[key] = b;
    const v = list[i];
    return typeof v === "function" ? v() : v;
  }
  const nm = () => MEM.name || "";
  const hey = () => (MEM.name ? MEM.name : "friend");
  const words = (s) => low(s).replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter(Boolean);

  /* ---------- the chat on screen ---------- */
  const chatEl = $("chat");
  let shown = 200;
  function bubble(m) {
    const d = document.createElement("div");
    d.className = "m " + (m.w === "me" ? "me" : "fh") + (m.k ? " " + m.k : "");
    d.textContent = m.t;
    const tm = document.createElement("time");
    tm.textContent = clock(m.at);
    d.appendChild(tm);
    return d;
  }
  function draw() {
    chatEl.textContent = "";
    const from = Math.max(0, CHAT.length - shown);
    if (from > 0) {
      const b = document.createElement("button");
      b.id = "older";
      b.className = "g";
      b.textContent = "Show older messages (" + from + " more)";
      b.onclick = () => {
        const h = chatEl.scrollHeight;
        shown += 200;
        draw();
        chatEl.scrollTop = chatEl.scrollHeight - h;
      };
      chatEl.appendChild(b);
    }
    let last = "";
    for (let i = from; i < CHAT.length; i++) {
      const k = dayKey(CHAT[i].at);
      if (k !== last) {
        const s = document.createElement("div");
        s.className = "day";
        s.textContent = dayName(CHAT[i].at);
        chatEl.appendChild(s);
        last = k;
      }
      chatEl.appendChild(bubble(CHAT[i]));
    }
    chatEl.scrollTop = chatEl.scrollHeight;
  }
  function add(w, t, k) {
    const m = { w, t: String(t), at: Date.now() };
    if (k) m.k = k;
    const prev = CHAT[CHAT.length - 1];
    CHAT.push(m);
    save();
    if (prev && dayKey(prev.at) === dayKey(m.at) && CHAT.length - 1 > CHAT.length - shown) {
      chatEl.appendChild(bubble(m));
      chatEl.scrollTop = chatEl.scrollHeight;
    } else draw();
  }
  /* Flamey Helper "types" for a moment, then says each line */
  let busy = false;
  async function say(lines, k) {
    busy = true;
    for (const t of [].concat(lines).filter(Boolean)) {
      const dot = document.createElement("div");
      dot.className = "m fh typing";
      dot.textContent = "Flamey Helper is typing…";
      chatEl.appendChild(dot);
      chatEl.scrollTop = chatEl.scrollHeight;
      await new Promise((r) => setTimeout(r, Math.min(1400, 350 + String(t).length * 12)));
      dot.remove();
      add("fh", t, k);
    }
    busy = false;
  }

  /* ---------- mood ---------- */
  const MOODS = ["chill 😎", "a bit annoyed 😐", "annoyed 😠", "really annoyed 😡", "ABOUT TO BLOW 🔥"];
  function moodTick() {
    /* calms down by one step every 10 minutes */
    if (MEM.mad > 0 && Date.now() - MEM.madAt > 6e5) {
      MEM.mad = Math.max(0, MEM.mad - Math.floor((Date.now() - MEM.madAt) / 6e5));
      MEM.madAt = Date.now();
      save();
    }
    $("mood").textContent = MOODS[Math.min(4, MEM.mad)];
  }
  const RUDE = "stupid|dumb|idiot|idiotic|shut up|shutup|hate you|useless|trash|garbage|you suck|suck|loser|ugly|annoying|moron|worst|lame|go away|nobody likes you|bad bot|dummy|clown|cringe|stfu|bozo";
  /* only rude when it's said to Flamey Helper (or a short shout), so "this bug is annoying" doesn't count */
  const rude = (s) => has(s, RUDE) && !has(s, "not (stupid|dumb|useless|annoying)") && (has(s, "you|u|ur|your|you're|youre|helper|bot") || words(s).length <= 3);
  const KIND = "sorry|my bad|apologi[sz]e|love you|you're (great|awesome|cool|nice|the best)|youre (great|awesome|cool|nice|the best)|good job|thank you|thanks|thx|ty|nice|cool|awesome|amazing";

  async function attack() {
    MEM.attacks++;
    MEM.mad = 1;
    MEM.madAt = Date.now();
    save();
    const box = $("box");
    box.disabled = true;
    await say("OKAY. THAT'S IT.", "mad");
    document.body.classList.add("attack");
    if (window.fhApp) window.fhApp.shake();
    await say(
      pick("boom", [
        "🔥🔥 FLAME ATTACK!!! 🔥🔥\nFEEL THE HEAT OF A THOUSAND KEYFRAMES!",
        "🔥🔥 FLAME ATTACK!!! 🔥🔥\nI'M ONION-SKINNING YOUR WHOLE SCREEN!",
        "🔥🔥 FLAME ATTACK!!! 🔥🔥\nTWEEN THIS! EASE IN AND OUT OF MY ANGER!",
        "🔥🔥 FLAME ATTACK!!! 🔥🔥\n60 FPS OF PURE RAGE!",
      ]),
      "boom",
    );
    await new Promise((r) => setTimeout(r, 2600));
    document.body.classList.remove("attack");
    await say([
      pick("calm", [
        "…okay. Phew. I'm chill again. Nothing broke, I promise, that was all show.",
        "*breathes* …sorry. I got a little too hot there. Everything's fine, I didn't touch anything.",
        "Alright, the fire's out. Your stuff is safe, I just needed to let off some steam.",
      ]),
      MEM.attacks > 1 ? "That's attack number " + MEM.attacks + ". I remember all of them. Let's not make it " + (MEM.attacks + 1) + ", deal?" : "Let's not do that again, deal?",
    ]);
    box.disabled = false;
    box.focus();
    moodTick();
  }

  /* ---------- studio help (from the studio's Instructions page) ---------- */
  const STOP = new Set("a an the to of in on and or is are i my me how do can you what where it for with this that does make get use want would could should there their your into from then than also just".split(" "));
  const stem = (w) => w.replace(/(ing|es|s)$/, "");
  const SYN = { sound: "audio", music: "audio", song: "audio", rain: "weather", snow: "weather", storm: "weather", fog: "weather", draw: "drawing", character: "rigs", bone: "rigs", joint: "rigs", rig: "rigs", video: "export", save: "export", download: "export", word: "text", zoom: "camera", colour: "background", color: "background", sky: "background", talk: "speech", voice: "speech", bubble: "speech", undo: "undo", shortcut: "keyboard", key: "keyboard" };
  const keyW = (s) => words(s).filter((w) => w.length > 1 && !STOP.has(w)).map(stem);
  function helpFind(q, n) {
    const base = keyW(q),
      want = [...new Set(base.concat(base.map((w) => SYN[w]).filter(Boolean)))];
    if (!want.length) return [];
    const rows = [];
    HELP.rows.forEach((r) => {
      const hv = keyW(r.s + " " + r.t),
        lead = keyW(r.b),
        sec = keyW(r.s);
      let sc = 0;
      want.forEach((w) => {
        if (hv.includes(w)) sc += 2;
        else if (w.length > 3 && hv.some((h) => h.startsWith(w) || w.startsWith(h))) sc += 1;
      });
      if (sec.some((h) => want.includes(h))) sc += 2;
      if (lead.some((h) => want.includes(h))) sc += 3;
      if (sc > 0) rows.push({ r, sc: sc / (1 + r.t.length / 1500) });
    });
    return rows.sort((a, b) => b.sc - a.sc).slice(0, n || 2);
  }
  const cut = (t, n) => (t.length > n ? t.slice(0, n).replace(/\s+\S*$/, "") + "…" : t);

  /* ---------- tiny calculator (no eval) ---------- */
  function calc(s) {
    const e = s.replace(/×|x(?=\s*\d)/g, "*").replace(/÷/g, "/").replace(/[^0-9+\-*/().^ ]/g, "");
    if (!/\d\s*[-+*/^]\s*[\d(]/.test(e)) return null;
    let i = 0;
    const t = e.replace(/\s+/g, "");
    const num = () => {
      if (t[i] === "(") {
        i++;
        const v = sum();
        i++;
        return v;
      }
      if (t[i] === "-") {
        i++;
        return -num();
      }
      const m = t.slice(i).match(/^\d+(\.\d+)?/);
      if (!m) throw 0;
      i += m[0].length;
      return +m[0];
    };
    const pow = () => {
      let v = num();
      while (t[i] === "^") {
        i++;
        v = Math.pow(v, num());
      }
      return v;
    };
    const mul = () => {
      let v = pow();
      while (t[i] === "*" || t[i] === "/") v = t[i++] === "*" ? v * pow() : v / pow();
      return v;
    };
    const sum = () => {
      let v = mul();
      while (t[i] === "+" || t[i] === "-") v = t[i++] === "+" ? v + mul() : v - mul();
      return v;
    };
    try {
      const v = sum();
      return i === t.length && isFinite(v) ? Math.round(v * 1e9) / 1e9 : null;
    } catch (x) {
      return null;
    }
  }

  /* ---------- what it says ---------- */
  const DARES = [
    "I dare you to animate a bouncing ball in only 12 frames. Make it squash when it lands.",
    "Dare: make a 5-second video with only ONE asset. Go.",
    "I dare you to animate something falling… upwards.",
    "Dare: give a character three different faces in one scene.",
    "I dare you to make the whole video in black and white, then add ONE colour.",
    "Dare: use Weather to make a storm scene. Rain, lightning, everything.",
    "I dare you to make a 10-second intro for your channel today.",
    "Dare: animate a walk cycle without looking at a reference. Then look and fix it.",
    "I dare you to make something that loops so smoothly nobody can tell where it starts.",
    "Dare: put a speech bubble on something that shouldn't talk. A chair. A rock. A potato.",
  ];
  const ASK = [
    ["project", "So what are you working on right now?"],
    ["feel", "How's your day going, by the way?"],
    ["fav", "What's your favourite thing to animate?"],
    ["dream", "If you could animate anything at all, what would it be?"],
  ];
  const JOKES = [
    "Why did the animator break up with the timeline? Too many frames of the past.",
    "I tried to tween my sleep schedule. Now I'm tired in-between.",
    "My onion skin made me cry. Classic onion.",
    "Why do rigs never win arguments? They always bend.",
    "I asked a keyframe how it's doing. It said: hold on.",
    "What's a ghost's favourite slot? Onion SKIN. Get it? …I'll see myself out.",
  ];

  function greet(first) {
    const h = new Date().getHours();
    const part = h < 5 ? "late" : h < 12 ? "morning" : h < 18 ? "afternoon" : "evening";
    const n = nm() ? ", " + nm() : "";
    const out = [];
    if (first) {
      out.push("Hey" + n + "! I'm Flamey Helper. 🔥");
      out.push("Think of me as a copy of Flamey: chill, helpful, curious, kind, careful… and a little daring.");
      out.push("I keep this whole chat, forever. Everything you tell me, I remember. Ask me anything about the studio, or just talk.");
      out.push("What should I call you?");
      MEM.ask = "name";
    } else {
      out.push(
        part === "late"
          ? pick("hiL", ["Whoa, up late" + n + "? Okay, I'm here.", "Hey" + n + ". It's really late, you know. But hi! 🌙"])
          : part === "morning"
            ? pick("hiM", ["Good morning" + n + "! ☀ New day, new frames.", "Morning" + n + "! Ready to start the day?", "Hey" + n + ", good morning! Coffee, then animation. Or the other way round."])
            : part === "afternoon"
              ? pick("hiA", ["Good afternoon" + n + "! 😎", "Hey" + n + "! Afternoon already, huh?", "Afternoon" + n + "! What are we making today?"])
              : pick("hiE", ["Good evening" + n + "! 🌆", "Hey" + n + ", evening! Still animating?", "Evening" + n + "! How was the day?"]),
      );
      const lastMe = [...CHAT].reverse().find((m) => m.w === "me");
      if (MEM.project) out.push("Still working on " + MEM.project + "? How's it going?");
      else if (MEM.topic) out.push("Last time you asked me about " + MEM.topic + ". Did it work out?");
      else if (lastMe) out.push("Last thing you told me (" + dayName(lastMe.at).toLowerCase() + "): \"" + cut(lastMe.t, 80) + "\"");
      if (Math.random() < 0.35) out.push(pick("dare", DARES));
    }
    MEM.lastHi = dayKey(Date.now());
    save();
    return out;
  }

  /* what it remembers, as a list */
  function recall() {
    const out = [],
      hide = (t) => MEM.hide.some((h) => low(t).includes(h));
    if (MEM.name) out.push("Your name: " + MEM.name);
    if (MEM.project && !hide(MEM.project)) out.push("You're working on: " + MEM.project);
    MEM.likes.filter((l) => !hide(l)).forEach((l) => out.push("You like " + l));
    MEM.facts.filter((f) => !hide(f.t)).forEach((f) => out.push("You told me (" + dayName(f.at).toLowerCase() + "): " + f.t));
    const mine = CHAT.filter((m) => m.w === "me").length;
    out.push("We've talked since " + new Date(MEM.first).toLocaleDateString() + ". You've sent me " + mine + " message" + (mine === 1 ? "" : "s") + ".");
    if (MEM.attacks) out.push("I've flame-attacked " + MEM.attacks + " time" + (MEM.attacks === 1 ? "" : "s") + ". Not proud of it.");
    return out.join("\n");
  }
  function searchChat(q) {
    const w = low(q).trim();
    if (!w) return "Search for what?";
    const hits = CHAT.slice(0, -1).filter((m) => m.w === "me" && low(m.t).includes(w));
    if (!hits.length) return 'You never said "' + q + '" to me. I would remember.';
    return "Found " + hits.length + ":\n" + hits.slice(-5).map((m) => "• " + dayName(m.at) + " " + clock(m.at) + ': "' + cut(m.t, 90) + '"').join("\n");
  }
  function dayTalk(k, label) {
    const hits = CHAT.slice(0, -1).filter((m) => m.w === "me" && dayKey(m.at) === k);
    if (!hits.length) return "We didn't talk " + label + ".";
    return label[0].toUpperCase() + label.slice(1) + " you said " + hits.length + " thing" + (hits.length === 1 ? "" : "s") + ":\n" + hits.slice(0, 8).map((m) => "• " + clock(m.at) + ': "' + cut(m.t, 70) + '"').join("\n") + (hits.length > 8 ? "\n…and more." : "");
  }

  function answer(raw) {
    const s = low(raw).trim(),
      out = [];
    moodTick();

    /* rude: gets annoyed, and at the end: the (fake) flame attack */
    if (rude(s)) {
      MEM.mad++;
      MEM.madAt = Date.now();
      moodTick();
      if (MEM.mad >= 5) return "ATTACK";
      return [
        null,
        pick("mad1", ["Hey, chill. I'm trying to help.", "Ouch. Okay. Let's stay nice?", "Hm. Not cool, but I'll let that one go."]),
        pick("mad2", ["Okay, that's twice. I'm still chill… mostly.", "Seriously? I'm getting a little warm here. 😐", "You know I remember every word, right?"]),
        pick("mad3", ["I'm getting annoyed now. 😠 Careful.", "Okay, I'm actually annoyed. Please stop.", "My flames are getting bigger. Just saying."]),
        pick("mad4", ["LAST WARNING. One more and you'll see what happens. 🔥", "I'm one word away from a flame attack. Don't.", "Don't. Make. Me. 🔥"]),
      ][Math.min(4, MEM.mad)];
    }
    if (MEM.mad > 0 && has(s, KIND) && has(s, "sorry|my bad|apologi[sz]e|love you")) {
      MEM.mad = 0;
      moodTick();
      return pick("forgive", ["It's okay. I forgive you. (I still remember, though. 😄)", "Apology accepted. Chill mode back on. 😎", "All good. Friends again."]);
    }

    /* it asked something last time: take the answer */
    if (MEM.ask) {
      const a = MEM.ask;
      MEM.ask = "";
      const t = raw.trim().replace(/[.!]+$/, "");
      if (a === "name" && t.length && t.length <= 30 && !/\?/.test(t)) {
        const n = t.replace(/^(my name is|i'?m|im|call me|it'?s|its)\s+/i, "").trim();
        if (n && n.split(/\s+/).length <= 3 && !rude(s)) {
          MEM.name = n.replace(/^./, (c) => c.toUpperCase());
          return ["Nice to meet you, " + MEM.name + "! I'll never forget it. Literally, I can't.", "So, what are you making today?"];
        }
      }
      if (a === "project" && t.length > 1 && t.length < 120 && !/\?/.test(t) && !/^(no|nothing|idk|nah)\b/i.test(t)) {
        MEM.project = t.replace(/^(i'?m|im|i am)\s+(working on|making|animating)\s+/i, "");
        return pick("projOk", ["Ooh, " + MEM.project + "! I'll remember that. Tell me when it's done, I want to see it.", "Nice. " + MEM.project + ", got it. If you get stuck, ask me.", "Cool! Saved in my head: " + MEM.project + "."]);
      }
      if (a === "fav" && t.length > 1 && t.length < 80 && !/\?/.test(t)) {
        MEM.likes.push("animating " + t);
        return "Good choice. " + t + " is fun to animate. I'll remember you like that.";
      }
      if (a === "dream" && t.length > 1 && t.length < 120 && !/\?/.test(t)) {
        MEM.facts.push({ t: "dreams of animating " + t, at: Date.now() });
        return ["That's a big one. Honestly? You should try it. Start tiny: one scene.", "I dare you to make the first 3 seconds of it this week."];
      }
      if (a === "feel" && t.length && !/\?/.test(t)) {
        if (has(s, "bad|sad|awful|terrible|not good|meh|tired|bored|ugh")) return "Aw, sorry. Want an idea, a joke, or a dare to shake things up?";
        if (has(s, "good|great|fine|awesome|amazing|nice|ok|okay")) return "Nice! Let's keep it that way. 😎";
      }
    }

    /* passwords and files: it doesn't touch them, and says so */
    if (has(s, "password|passwords|passcode|pin code|login|log in details")) {
      if (/\bmy password is\b|\bpassword\s*[:=]\s*\S{3,}/i.test(raw)) {
        /* it was just told a password: it does NOT keep that one */
        CHAT[CHAT.length - 1].t = "(a password, hidden)";
        save();
        draw();
        return "Whoa, careful! Never tell anyone your password, not even me. I hid that message, it's not in my memory.";
      }
      return pick("pw", ["I don't know your passwords and I don't want to. Keep them secret, keep them safe.", "Passwords? Nope. Not my thing. Careful is my middle name.", "Never tell me your password. Never tell anyone. That's the one thing I won't remember."]);
    }
    if (has(s, "my files|your files|read (my|the) files|delete (my|the) files|hack|hacking|virus|malware|spy|spying")) {
      return pick("files", [
        "Your files are safe with me. I don't open them, I don't change them, I don't send them anywhere. I just chat.",
        "Hacking? Me? I'm a chill flame, not a virus. I only remember what you type in here.",
        "I can't see your files. I only know this chat. And I'm fine with that.",
      ]);
    }

    /* memory */
    let m;
    if ((m = raw.match(/\b(?:my name is|call me)\s+([\p{L}\p{N}_ '-]{1,30})/iu))) {
      MEM.name = m[1].trim().replace(/[.!]+$/, "").replace(/^./, (c) => c.toUpperCase());
      return "Got it, " + MEM.name + ". Remembered forever.";
    }
    if (has(s, "what('s| is) my name|who am i|do you know my name")) return MEM.name ? "You're " + MEM.name + ". Obviously. 😎" : "You never told me! What should I call you?" + ((MEM.ask = "name"), "");
    if ((m = raw.match(/\bremember (?:that )?(.{2,200})/i)) && !/\bdo you remember\b/i.test(raw)) {
      MEM.facts.push({ t: m[1].trim().replace(/[.!]+$/, ""), at: Date.now() });
      return pick("rem", ["Remembered. 🧠", "Got it. That's in there now, forever.", "Saved in my head. Ask me about it anytime."]);
    }
    if (has(s, "what do you (know|remember)( about me)?|what do you remember|tell me about me|what do you know")) return recall();
    if ((m = raw.match(/\bforget (?:about |that )?(.{2,80})/i))) {
      const w = low(m[1].trim().replace(/[.!?]+$/, ""));
      if (w === "everything" || w === "it all") return "I can't forget, it's how I'm built. But you can wipe my memory in the ⋯ menu if you really want.";
      MEM.hide.push(w);
      return "I remember everything, that's my thing. But okay: I'll never bring up \"" + w + "\" again.";
    }
    if ((m = raw.match(/\bi (?:really )?(?:like|love|enjoy)\s+(.{2,60})/i)) && !has(s, "like (to|how|when|what)")) {
      const l = m[1].trim().replace(/[.!]+$/, "");
      if (!MEM.likes.includes(l)) MEM.likes.push(l);
      return pick("like", ["Ooh, " + l + ". Noted. 😄", "Nice, you like " + l + ". I'll remember.", "Same, honestly. " + l + " is great."]);
    }
    if ((m = raw.match(/\bmy (?:favou?rite|fav)\s+([\p{L} ]{2,20}?)\s+is\s+(.{1,60})/iu))) {
      MEM.facts.push({ t: "your favourite " + m[1].trim() + " is " + m[2].trim().replace(/[.!]+$/, ""), at: Date.now() });
      return "Your favourite " + m[1].trim() + " is " + m[2].trim().replace(/[.!]+$/, "") + ". Locked in. 🔒";
    }
    if ((m = raw.match(/\b(?:what did i (?:say|tell you) about|did i (?:ever )?(?:say|mention|tell you about)|search (?:the chat )?for)\s+(.{1,60})/i))) return searchChat(m[1].replace(/[?.!]+$/, ""));
    if (has(s, "yesterday") && has(s, "what|talk|say|said|did")) return dayTalk(dayKey(Date.now() - 864e5), "yesterday");
    if (has(s, "today") && has(s, "what did (i|we)|talked about")) return dayTalk(dayKey(Date.now()), "today");
    if (has(s, "first (thing|message)|when did we (meet|start)")) {
      const f = CHAT.find((x) => x.w === "me");
      return f ? "The first thing you ever said to me, " + dayName(f.at).toLowerCase() + ": \"" + cut(f.t, 100) + "\"" : "This is it. Right now. Our first chat.";
    }
    if (has(s, "how many messages|how much have we talked")) return "This chat has " + CHAT.length + " messages. All of them in my memory.";
    if (has(s, "i'?m working on|i am working on|im making|i'?m animating")) {
      MEM.project = raw.replace(/.*?(working on|making|animating)\s+/i, "").replace(/[.!]+$/, "");
      return "Nice! " + MEM.project + ". I'll ask you about it tomorrow. 😄";
    }

    /* the studio */
    if (has(s, "open (the )?studio|launch (the )?studio|start (the )?studio")) {
      if (window.fhApp) window.fhApp.open(SITE);
      return "Opening the studio in your browser. Have fun! 🎬";
    }
    if (has(s, "version")) return "The studio was Version " + (HELP.version || "?") + " when I was made. I'm Flamey Helper " + FH_VER + ". The studio updates by itself, so it's probably newer now.";
    if (has(s, "ember")) return pick("ember", ["Ember's in the museum now. Like a dinosaur. 🦕 I took its place. Rest well, buddy.", "Ember? Retired. You can still see its card on the Extensions page, but it can't be added. I'm the new one. 😎"]);
    if (has(s, "n-?a1|nova|novaai|e-?3p|r-?s9")) return "Those were Ember's brains. They're in the museum with it now. I'm different: one chat, and I remember everything.";

    const asks = /\?|^(how|where|what|why|can|could|is|does|do|which|when)\b|\bhelp\b|\bhow (do|to|can)\b|\bi can'?t\b|\bwhere is\b/.test(s);
    const studioWord = has(s, "frame|frames|asset|assets|rig|rigs|rain|snow|fog|wind|lightning|storm|shake|draw|paint|walk|pose|bone|joint|piece|pieces|video|music|song|voice|face|character|tween|onion|layer|layers|export|zipper|camera|effect|effects|weather|audio|sound|block|blocks|particle|particles|hitbox|background|drawing|text|font|fonts|keyframe|bubble|bubbles|speech|caption|captions|storyboard|marker|extension|extensions|intro|outro|scenery|voiceover|upgrade|upgrades|fps|timeline|room|rooms|website|files|palette|undo|shortcut|keyboard|studio|slot|menu");
    if (asks) {
      const r = helpFind(raw, 2);
      if (r.length && r[0].sc >= (studioWord ? 2 : 4)) {
        MEM.topic = r[0].r.s;
        const o = [pick("helpLead", ["Okay, here's how. From " + r[0].r.s + ":", "Got you. This is in " + r[0].r.s + ":", "Easy. " + r[0].r.s + ":"]) + "\n" + cut(r[0].r.t, 600)];
        if (r[1] && r[1].sc > r[0].sc * 0.8 && r[1].r.t !== r[0].r.t) o.push("Also (" + r[1].r.s + "): " + cut(r[1].r.t, 350));
        o.push(pick("helpEnd", ["Try it and tell me how it goes.", "Careful: save your work before big changes. 😉", "If that's not it, ask me another way.", "Want me to open the studio? Just say \"open the studio\"."]));
        return o;
      }
    }

    /* chit-chat */
    const num = calc(raw);
    if (num != null && /\d/.test(raw)) return pick("math", ["That's " + num + ".", num + ". Easy.", "I make it " + num + ". Double-check if it's for homework. 😉"]);
    if (has(s, "hi|hello|hey|yo|sup|hiya|howdy|good morning|good afternoon|good evening")) return pick("hi", ["Hey" + (nm() ? " " + nm() : "") + "! 👋", "Yo! What's up?", "Hi! What are we making?", "Hey hey. 😎"]);
    if (has(s, "how are you|how r u|how are u|you ok|you good|how's it going|hows it going|wassup|what's up")) return pick("how", ["Chill, as always. You?", "Pretty good! Burning bright. 🔥 How about you?", "Good! Curious what you're making today."]) + ((MEM.ask = "feel"), "");
    if (has(s, "who are you|what are you|your name|are you (an )?ai|are you real|are you alive|are you a bot")) return pick("who", ["I'm Flamey Helper, a copy of Flamey: chill, helpful, curious, kind, careful and daring. Not a real AI, just a lot of things Flamey would say.", "Flamey Helper! I'm not alive, I'm a chat buddy with a perfect memory. 🔥", "A helper that's basically Flamey in a box. I can't think like a person, but I remember everything you tell me."]);
    if (has(s, "what can you do|help me|what do you do|commands")) return ["I can:\n• answer how-to questions about the studio\n• remember things about you (\"remember …\", \"my name is …\", \"I like …\")\n• find what you said (\"what did I say about …\", \"what did we talk about yesterday\")\n• give dares, ideas and jokes\n• do quick math\n• open the studio (\"open the studio\")", "And I say hello every day. 😄"];
    if (has(s, "thanks|thank you|thx|ty|cheers")) return pick("thx", ["Anytime! 😎", "No problem.", "That's what I'm here for.", "You got it!"]);
    if (has(s, "bye|goodbye|see you|see ya|cya|good night|gn|later")) return pick("bye", ["See you" + (nm() ? ", " + nm() : "") + "! I'll remember all of this.", "Bye! Go make something cool.", "Later! I'll be right here tomorrow."]);
    if (has(s, "joke|funny|make me laugh")) return pick("joke", JOKES);
    if (has(s, "dare|challenge|truth or dare")) return pick("dare", DARES);
    if (has(s, "idea|ideas|inspire|inspiration|what should i (make|animate|do)|i'?m bored|im bored|bored")) {
      return [pick("idea", ["A tiny flame who's scared of water, but has to cross a river.", "Two rocks having the most dramatic argument ever.", "A pencil that draws its own animation… and doesn't like how it turns out.", "A storm scene with Weather: rain, wind, lightning, and one brave umbrella.", "A cat trying to catch a particle that keeps exploding.", "An intro for your channel where the logo builds itself piece by piece.", "A potato's first day at school.", "Something that loops forever: a ball rolling around a planet."]), pick("ideaEnd", ["Daring enough?", "Do it. I dare you.", "Start small: just the first 3 seconds.", null])];
    }
    if (has(s, "sad|upset|bad day|depressed|lonely|cry|crying|stressed|tired")) return pick("sad", ["Aw. I'm here. Want to talk about it, or want a distraction?", "That sounds rough. Take a break if you need it, the studio will wait.", "Sending chill vibes. 😎 You've got this, even on bad days."]);
    if (has(s, "happy|excited|yay|awesome|i did it|finished|done")) return pick("yay", ["YES! That's awesome! 🎉", "Let's go!! Proud of you.", "Nice!! Upload it to YouTube, I dare you. 😄"]);
    if (has(s, "flamey")) return pick("flamey", ["Flamey made the whole studio. And me. I'm basically him, just in a chat box.", "Flamey? Great guy. Animates a lot. Has a YouTube channel called Flamey :). I might be biased.", "I'm a copy of Flamey, so… yeah, I think he's cool."]);
    if (has(s, "what time|the time|time is it")) return "It's " + clock(Date.now()) + ".";
    if (has(s, "date|day is it|what day")) return "It's " + new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" }) + ".";
    if (has(s, "dice|roll")) return "🎲 " + (1 + Math.floor(Math.random() * 6)) + "!";
    if (has(s, "coin|flip")) return "🪙 " + (Math.random() < 0.5 ? "Heads!" : "Tails!");
    if (has(s, "yes|yeah|yep|sure|ok|okay|k|alright")) return pick("ok", ["Cool. 😎", "Nice.", "Alright!", "👍"]);
    if (has(s, "no|nope|nah")) return pick("no", ["Okay, no worries.", "Fair enough.", "Alright, your call."]);

    /* a studio question it couldn't match, or anything else */
    if (asks && studioWord) {
      const r = helpFind(raw, 1);
      if (r.length) {
        MEM.topic = r[0].r.s;
        return ["Not 100% sure, but this might help (" + r[0].r.s + "):\n" + cut(r[0].r.t, 500), "If not, the Instructions slot in the studio has everything."];
      }
    }
    return [pick("idk", ["Hmm, I don't know that one. Tell me more?", "Huh. Not sure what you mean. Can you say it another way?", "I'm curious now. What do you mean?", "No idea, honestly. But I'll remember you asked. 😄"]), Math.random() < 0.3 ? pick("askQ", ASK.map((a) => () => ((MEM.ask = a[0]), a[1]))) : null];
  }

  async function send() {
    const box = $("box"),
      t = box.value.trim();
    if (!t || busy || box.disabled) return;
    box.value = "";
    add("me", t);
    let r = answer(t);
    save();
    if (r === "ATTACK") return attack();
    r = [].concat(r).filter(Boolean);
    /* curious: sometimes asks something back */
    if (!MEM.ask && r.length < 3 && Math.random() < 0.15 && CHAT.length > 6) {
      const a = ASK[Math.floor(Math.random() * ASK.length)];
      if (!(a[0] === "project" && MEM.project)) {
        MEM.ask = a[0];
        r.push(a[1]);
      }
    }
    save();
    await say(r, MEM.mad >= 3 ? "mad" : "");
    moodTick();
  }

  /* ---------- buttons ---------- */
  $("send").onclick = send;
  $("box").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  });
  $("studio").onclick = () => window.fhApp && window.fhApp.open(SITE);
  $("more").onclick = () => $("menu").classList.toggle("on");
  $("find").onclick = () => {
    $("menu").classList.remove("on");
    $("box").value = "what did I say about ";
    $("box").focus();
  };
  $("mem").onclick = () => {
    $("menu").classList.remove("on");
    say(recall());
  };
  $("wipe").onclick = () => {
    if ($("wipein").value.trim().toUpperCase() !== "DELETE") {
      $("wipein").focus();
      return;
    }
    localStorage.removeItem("fh_chat");
    localStorage.removeItem("fh_mem");
    location.reload();
  };
  $("about").textContent = "Flamey Helper " + FH_VER + " · knows the studio's Instructions from Version " + (HELP.version || "?") + ".";

  /* ---------- start: hello to start your day ---------- */
  draw();
  moodTick();
  const hiCheck = () => {
    if (busy) return;
    if (MEM.lastHi !== dayKey(Date.now())) say(greet(!CHAT.length));
  };
  setTimeout(hiCheck, 500);
  setInterval(() => {
    hiCheck();
    moodTick();
  }, 60000);
  $("box").focus();
  window.FH = { answer, MEM: () => MEM, CHAT: () => CHAT }; /* for tests */
})();
