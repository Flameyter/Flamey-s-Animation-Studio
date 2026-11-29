// Name: Flamey's Animation Studio
// ID: flameyStudio
// Description: The blocks of Flamey's Official Animation Studio, made real in PenguinMod.
// By: Flameyter (CrazyPWAF)
// License: MIT

/* This file is made by penguinmod/build.js from the parts in penguinmod/src. Change the parts, then run
   "node penguinmod/build.js" to make it again. Every block works like it does in the studio's Blocks page,
   with the studio-only parts changed to fit PenguinMod (see penguinmod/README.md). */
(function (Scratch) {
  "use strict";

  if (!Scratch.extensions.unsandboxed) {
    throw new Error("Flamey's Animation Studio has to be loaded unsandboxed (it draws on the stage and runs control blocks).");
  }

  const vm = Scratch.vm;
  const runtime = vm.runtime;
  const Cast = Scratch.Cast;
  const BT = Scratch.BlockType;
  const AT = Scratch.ArgumentType;
  const SHAPE = Scratch.BlockShape || {};

  /* ── shared state ── */
  const ST = {
    playing: false /* true from the green flag until the stop sign: the "video" is playing */,
    frame: 0 /* the frame being played: 1 on the first frame after the green flag */,
    gen: 0 /* goes up every time the project stops, so background sounds and loops know to end */,
    error: "" /* the last error that throw error made inside a try */,
    lastId: "" /* current given ID */,
    data: null /* what store data stored */,
    done: new Set() /* the do once blocks that already ran (until the page is reloaded) */,
    vars: {} /* add variable / set variable: named boxes, saved with the project */,
  };
  const log = (line) => {
    try {
      console.log("[Flamey's Animation Studio] " + line);
    } catch (e) {}
  };

  /* ── failing, like the studio: inside a try the try catches it; outside a try the script ends and a note is logged ── */
  class FlFail extends Error {}
  const asErr = (e) => (e instanceof Error ? e : new FlFail(String(e && e.message ? e.message : e)));
  const inTry = (th) => (th.isCompiled ? (th.flTry || 0) > 0 : !!(th.flTryStack && th.flTryStack.length));
  /* th is the script's thread, taken when the block started (after an await, util.thread can be another script) */
  function onFail(e, util, isAsync, th) {
    th = th || util.thread;
    const err = asErr(e);
    if (inTry(th)) {
      if (th.isCompiled) {
        if (isAsync) return Promise.reject(err);
        throw err;
      }
      /* not compiled: the try is told, and the blocks after this one still run (the rest of the mouth can't be skipped here) */
      const top = th.flTryStack[th.flTryStack.length - 1];
      top.failed = true;
      return "";
    }
    /* a keep script that fails sends the failure back to the script that is waiting for it */
    if (th.flKeepWait) {
      th.flKeepErr = err;
      if (isAsync) {
        runtime.sequencer.retireThread(th);
        return new Promise(() => {});
      }
      util.stopThisScript();
      return "";
    }
    log("✗ " + err.message);
    if (isAsync) {
      runtime.sequencer.retireThread(th);
      return new Promise(() => {});
    }
    util.stopThisScript();
    return "";
  }

  /* ── the studio's helpers, kept the same ── */
  const bkIsNum = (x) => x !== "" && x != null && typeof x !== "boolean" && !isNaN(+x);
  const bkNum = (x) => (x === "" || x == null ? 0 : typeof x === "boolean" ? +x : +x);
  const str = (x) => (x == null ? "" : String(x));
  function bkLess(a, b) {
    const ea = a === "" || a == null,
      eb = b === "" || b == null;
    if ((bkIsNum(a) || ea) && (bkIsNum(b) || eb)) return bkNum(a) < bkNum(b);
    return str(a).toLowerCase() < str(b).toLowerCase();
  }
  /* the hexagon's rule: a real true/false stays as it is; a number anywhere in the text decides (0 is false);
     words are true until the word is "false"; empty is false */
  function bkTruthy(x) {
    if (typeof x === "boolean") return x;
    const t = x == null ? "" : String(x).trim();
    if (t === "") return false;
    const m = t.match(/-?\d*\.?\d+/);
    if (m) return parseFloat(m[0]) !== 0;
    return t.toLowerCase() !== "false";
  }
  const bkRand = (a, b) => {
    if (a > b) [a, b] = [b, a];
    if (Number.isInteger(a) && Number.isInteger(b)) return a + Math.floor(Math.random() * (b - a + 1));
    return a + Math.random() * (b - a);
  };
  /* the infinity point of N: M = N + 1, L = M ^ M, again with L until L carries an E (1e21 and up);
     if a round goes to Infinity, the step before it is the answer */
  function bkInfinityPoint(n) {
    let prev = n;
    for (let round = 0; round < 1000; round++) {
      const m = n + 1,
        L = Math.pow(m, m);
      if (L !== L) return L;
      if (!isFinite(L)) return prev;
      if (Math.abs(L) >= 1e21) return L;
      prev = n = L;
    }
    return prev;
  }
  /* lists come out as JSON text, like ["a","b"], so other PenguinMod blocks (JSON, Arrays) can read them */
  const asList = (arr) => JSON.stringify(arr);
  const bkFmt = (r) => (Array.isArray(r) ? r.map((x, i) => i + 1 + ". " + x).join("\n") : String(r));

  /* ── separate: puts spaces between the words it recognizes (the 20,000 most common English words) ── */
  const BKW = new Map();
  let bkwReady = false;
  const bkwLoad = () => {
    if (bkwReady) return;
    bkwReady = true;
    BKW_TEXT.split(" ").forEach((w, i) => BKW.set(w, i));
  };
  function bkSepRun(run) {
    bkwLoad();
    const s = run.toLowerCase(),
      n = s.length,
      INF = 1e9,
      cost = Array.from({ length: n + 1 }, () => [INF, INF, INF]),
      from = Array.from({ length: n + 1 }, () => [null, null, null]);
    const relax = (i, t, c, pi, pt) => {
      if (c < cost[i][t]) {
        cost[i][t] = c;
        from[i][t] = [pi, pt];
      }
    };
    cost[0][0] = 0;
    for (let i = 0; i < n; i++)
      for (let t = 0; t < 3; t++) {
        const c = cost[i][t];
        if (c >= INF) continue;
        for (let len = 2; len <= Math.min(20, n - i); len++) {
          const r = BKW.get(s.substr(i, len));
          if (r != null) relax(i + len, 0, c + 2 + Math.log(r + 2) * 1.2, i, t);
        }
        if ((s[i] === "a" || s[i] === "i") && t === 0) relax(i + 1, 1, c + 5, i, t);
        if (t !== 1) relax(i + 1, 2, c + 6 + (t === 2 ? 0 : 10), i, t);
      }
    let bt = 0;
    for (let t = 1; t < 3; t++) if (cost[n][t] < cost[n][bt]) bt = t;
    const parts = [];
    let i = n,
      t = bt;
    while (i > 0) {
      const [pi, pt] = from[i][t];
      parts.unshift({ x: run.slice(pi, i), u: t === 2 });
      i = pi;
      t = pt;
    }
    const out = [];
    parts.forEach((p) => {
      if (p.u && out.length && out[out.length - 1].u) out[out.length - 1].x += p.x;
      else out.push({ x: p.x, u: p.u });
    });
    return out.map((p) => p.x).join(" ");
  }
  function bkSeparate(text) {
    let t = str(text).replace(/_/g, " ");
    t = t.replace(/-/g, (m, off, all) => (/[A-Za-z]/.test(all[off - 1] || "") && /[A-Za-z]/.test(all[off + 1] || "") ? "-" : " "));
    t = t.replace(/ {2,}/g, " ").trim();
    return t.replace(/[A-Za-z']+/g, (run) => (run.includes("'") ? run : bkSepRun(run)));
  }

  /* ── look for [slang/original/simple/complex] definition of (): from the internet, remembered once found ── */
  const BKDEF = new Map();
  let bkNote = "";
  async function bkJson(url) {
    const ctl = new AbortController(),
      to = setTimeout(() => ctl.abort(), 7000);
    try {
      const r = await Scratch.fetch(url, { signal: ctl.signal });
      if (!r.ok) {
        bkNote = "the site answered " + r.status + " (" + url.split("/")[2] + ")";
        return null;
      }
      return await r.json();
    } catch (e) {
      bkNote = "couldn’t reach " + url.split("/")[2] + " (" + (e && e.name === "AbortError" ? "took too long" : "no internet, or the site blocks this page") + ")";
      return null;
    } finally {
      clearTimeout(to);
    }
  }
  const bkPlain = (h) => {
    try {
      return (new DOMParser().parseFromString(String(h), "text/html").body.textContent || "").replace(/\s+/g, " ").trim();
    } catch (e) {
      return String(h).replace(/<[^>]*>/g, "").trim();
    }
  };
  const bkWiktDefs = async (host, term) => {
    const j = await bkJson("https://" + host + "/api/rest_v1/page/definition/" + encodeURIComponent(term));
    const out = [];
    if (j && typeof j === "object") Object.keys(j).forEach((lang) => lang === "en" && (j[lang] || []).forEach((e) => (e.definitions || []).forEach((d) => d && d.definition && bkPlain(d.definition) && out.push(bkPlain(d.definition)))));
    return out;
  };
  const bkDictDefs = async (term) => {
    const j = await bkJson("https://api.dictionaryapi.dev/api/v2/entries/en/" + encodeURIComponent(term.toLowerCase()));
    const out = [];
    (Array.isArray(j) ? j : []).forEach((e) => (e.meanings || []).forEach((m) => (m.definitions || []).forEach((x) => x && x.definition && out.push(String(x.definition).trim()))));
    return out.length ? out : await bkWiktDefs("en.wiktionary.org", term.toLowerCase());
  };
  async function bkDefine(kind, term) {
    term = str(term).trim();
    bkNote = "";
    if (!term) return "";
    const key = kind + "|" + term.toLowerCase();
    if (BKDEF.has(key)) return BKDEF.get(key);
    let out = "";
    if (kind === "slang") {
      const ud = "https://api.urbandictionary.com/v0/define?term=" + encodeURIComponent(term);
      let j = await bkJson(ud);
      if (!j) {
        const why = bkNote;
        j = (await bkJson("https://api.allorigins.win/raw?url=" + encodeURIComponent(ud))) || (await bkJson("https://corsproxy.io/?url=" + encodeURIComponent(ud)));
        if (!j) bkNote = why + " · the backup routes failed too";
      }
      const d = j && (j.list || [])[0];
      out = d && d.definition ? String(d.definition).replace(/[\[\]]/g, "").replace(/\s*\r?\n\s*/g, " ").trim() : "";
    } else if (kind === "simple") {
      const sd = await bkWiktDefs("simple.wiktionary.org", term.toLowerCase());
      if (sd.length) out = sd[0];
      else {
        const defs = await bkDictDefs(term);
        if (defs.length) out = defs.reduce((a, b) => (b.length < a.length ? b : a));
      }
    } else {
      const defs = await bkDictDefs(term);
      if (defs.length) out = kind === "complex" ? defs.reduce((a, b) => (b.length > a.length ? b : a)) : defs[0];
    }
    if (out) BKDEF.set(key, out);
    else log("✗ look for definition · " + (bkNote || "no " + kind + " definition found for “" + term + "”"));
    return out;
  }

  /* ── the stage ── */
  const CW = () => runtime.stageWidth || 480;
  const CH = () => runtime.stageHeight || 360;
  const FPS = () => (runtime.frameLoop && runtime.frameLoop.framerate) || 30;
  /* one layer on top of the stage for particles, hitboxes and videos (it scales with the stage) */
  const OVL = { cv: null, x: null, box: null, used: false };
  function ovlCanvas() {
    if (OVL.cv) return OVL.x;
    const r = Scratch.renderer;
    if (!r || typeof document === "undefined") return null;
    const cv = document.createElement("canvas");
    cv.style.cssText = "width:100%;height:100%;pointer-events:none;display:block";
    OVL.cv = cv;
    OVL.x = cv.getContext("2d");
    if (r.addOverlay) r.addOverlay(cv, "scale");
    return OVL.x;
  }
  function videoBox() {
    if (OVL.box) return OVL.box;
    const r = Scratch.renderer;
    if (!r || typeof document === "undefined") return null;
    const box = document.createElement("div");
    box.style.cssText = "width:100%;height:100%;pointer-events:none;position:relative;overflow:hidden";
    OVL.box = box;
    if (r.addOverlay) r.addOverlay(box, "scale");
    return box;
  }
