
  /* menus that follow the saved particles, hitboxes, files and sounds are refreshed (not more than once a frame) */
  let menuT = 0;
  function menusChanged() {
    if (menuT) return;
    menuT = setTimeout(() => {
      menuT = 0;
      try {
        if (vm.extensionManager && vm.extensionManager.refreshBlocks) vm.extensionManager.refreshBlocks();
      } catch (e) {}
    }, 50);
  }

  /* ── Files: FILES = [{ id, n, kind: sound|picture|text|other, mime, size, u (data: URL) }], saved with the project.
     Sounds get a decoded .buf (not saved) for “seconds” and for the Audio blocks. ── */
  let FILES = [];
  const flKind = (m, n) =>
    /^audio\//.test(m) || /\.(mp3|wav|ogg|m4a|aac|flac|webm)$/i.test(n)
      ? "sound"
      : /^image\//.test(m) || /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(n)
        ? "picture"
        : /^text\/|json|xml|javascript/.test(m) || /\.(txt|json|csv|md|svg)$/i.test(n)
          ? "text"
          : "other";
  const u2ab = (u) => {
    const b = atob(u.split(",")[1] || "");
    const a = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
    return a.buffer;
  };
  const actx = () => (runtime.audioEngine && runtime.audioEngine.audioContext) || null;
  async function flReady(f) {
    if (f.kind === "sound" && !f.buf && actx())
      try {
        f.buf = await actx().decodeAudioData(u2ab(f.u));
      } catch (e) {
        f.bad = true;
      }
  }
  async function flAdd(name, blob) {
    if (blob.size > 25 * 1048576) throw new Error(name + " is bigger than 25 MB");
    const u = await new Promise((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(fr.result);
        fr.onerror = rej;
        fr.readAsDataURL(blob);
      }),
      mime = blob.type || "",
      f = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), n: name, kind: flKind(mime, name), mime, size: blob.size, u };
    await flReady(f);
    FILES.push(f);
    menusChanged();
    return f;
  }
  const flList_ = (kind) => () => FILES.filter((f) => !kind || f.kind === kind).map((f) => [f.id, f.n]);
  const flFind = (x) => FILES.find((f) => f.id === String(x)) || FILES.find((f) => f.n === String(x)) || FILES.find((f) => f.n.toLowerCase() === String(x).trim().toLowerCase()) || null;
  function flText(f) {
    if (!f) return "";
    try {
      const b = atob(f.u.split(",")[1] || "");
      return new TextDecoder().decode(Uint8Array.from(b, (c) => c.charCodeAt(0)));
    } catch (e) {
      return "";
    }
  }
  function flWrite(name, text) {
    name = str(name).trim() || "notes.txt";
    if (!/\.\w+$/.test(name)) name += ".txt";
    const bytes = new TextEncoder().encode(str(text));
    let s = "";
    bytes.forEach((c) => (s += String.fromCharCode(c)));
    const u = "data:text/plain;charset=utf-8;base64," + btoa(s),
      old = FILES.find((f) => f.n === name);
    if (old) Object.assign(old, { u, size: bytes.length, kind: "text", mime: "text/plain" });
    else FILES.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), n: name, kind: "text", mime: "text/plain", size: bytes.length, u });
    menusChanged();
    return name;
  }

  /* ── Audio: the sounds of the sprite (and sound files from Files, as f:<id>). A block never restarts its sound
     while that sound is still going. ── */
  const BK_SND = new Map(); /* key -> true while it plays */
  function sndSources(target) {
    const own = target && target.sprite ? target.sprite.sounds.map((s) => [s.name, s.name]) : [];
    return own.concat(FILES.filter((f) => f.kind === "sound").map((f) => ["f:" + f.id, "📁 " + f.n]));
  }
  function sndOnce(target, which) {
    which = str(which);
    if (/^f:/.test(which)) {
      const f = FILES.find((q) => q.id === which.slice(2));
      if (!f) return null;
      return (async () => {
        await flReady(f);
        const ctx = actx();
        if (!f.buf || !ctx) return;
        await new Promise((res) => {
          const src = ctx.createBufferSource();
          src.buffer = f.buf;
          src.connect(runtime.audioEngine.inputNode || ctx.destination);
          src.onended = res;
          const stop = () => {
            try {
              src.stop();
            } catch (e) {}
          };
          runtime.once("PROJECT_STOP_ALL", stop);
          src.start();
        });
      })();
    }
    if (!target || !target.sprite) return null;
    const sounds = target.sprite.sounds;
    let s = sounds.find((q) => q.name === which);
    if (!s && bkIsNum(which) && sounds[Math.round(+which) - 1]) s = sounds[Math.round(+which) - 1];
    if (!s) return null;
    return target.sprite.soundBank.playSound(target, s.soundId);
  }
  /* times: how many times back to back; loop: again and again until the project stops */
  function bkSndPlay(util, which, times, loop) {
    const target = util.target,
      key = (/^f:/.test(str(which)) ? "" : target.id + ":") + str(which);
    if (!str(which)) return "no sound picked";
    if (BK_SND.get(key)) return "";
    const gen = ST.gen;
    const one = () => sndOnce(target, which);
    const first = one();
    if (!first) return "no sound called “" + which + "”";
    BK_SND.set(key, true);
    (async () => {
      try {
        await first;
        for (let k = 1; (loop || k < times) && gen === ST.gen; k++) {
          const p = one();
          if (!p) break;
          await p;
        }
      } catch (e) {
      } finally {
        BK_SND.delete(key);
      }
    })();
    return "";
  }

  /* ── videos from links: they play on top of the stage (pointer events go through) ── */
  const BKV = {}; /* id -> { url, el } */
  function bkVidDrop(id) {
    const x = BKV[id];
    if (!x) return false;
    x.el.pause();
    x.el.removeAttribute("src");
    try {
      x.el.load();
    } catch (e) {}
    x.el.remove();
    delete BKV[id];
    return true;
  }
  function bkVidLoad(url, id) {
    url = str(url).trim();
    id = str(id);
    if (!url) return;
    if (BKV[id] && BKV[id].url === url) return; /* the same link with the same id is not restarted */
    bkVidDrop(id);
    const box = videoBox();
    if (!box) return;
    const el = document.createElement("video");
    el.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;object-fit:contain";
    el.playsInline = true;
    el.autoplay = true;
    el.crossOrigin = "anonymous";
    el.src = url;
    el.onerror = () => {
      log("✗ load video url · couldn’t load " + url);
      bkVidDrop(id);
    };
    box.appendChild(el);
    BKV[id] = { url, el };
    const go = el.play();
    if (go && go.catch)
      go.catch(() => {
        el.muted = true; /* the browser may only start a video at once without sound */
        const again = el.play();
        if (again && again.catch) again.catch(() => {});
      });
  }

  /* ── keep and commands: a “when keep (name)” hat holds a script. keep runs it and waits; a command runs it in the
     background. The script is found in the sprite that asks first, then in any sprite. ── */
  const KEEP_OP = "flameyKeep_whenkeep";
  function keepHatName(target, blockId) {
    const b = target.blocks.getBlock(blockId);
    if (!b || !b.inputs || !b.inputs.A1) return null;
    const sh = target.blocks.getBlock(b.inputs.A1.shadow || b.inputs.A1.block);
    if (!sh || !sh.fields) return null;
    const f = sh.fields.TEXT || Object.values(sh.fields)[0];
    return f ? str(f.value) : null;
  }
  function keepFind(name, from) {
    const order = [from].concat(runtime.targets.filter((t) => t !== from && t.isOriginal), runtime.targets.filter((t) => t !== from && !t.isOriginal));
    for (const t of order) {
      if (!t || !t.blocks) continue;
      for (const id of t.blocks.getScripts()) {
        const b = t.blocks.getBlock(id);
        if (b && b.opcode === KEEP_OP && keepHatName(t, id) === name) return { target: t, id };
      }
    }
    return null;
  }
  /* waiters: promises that end when a thread is done (checked once a frame, after the scripts ran) */
  const WAIT = new Set();
  const threadDone = (th) => th.status === 4 /* STATUS_DONE */ || !runtime.threads.includes(th);
  const waitThread = (th) =>
    new Promise((res) => {
      if (threadDone(th)) return res();
      WAIT.add({ th, res });
    });
  function waitCheck() {
    for (const w of WAIT) {
      if (threadDone(w.th)) {
        WAIT.delete(w);
        w.res();
      }
    }
  }
  function keepStart(name, util, waiting) {
    name = str(name);
    const hit = keepFind(name, util.target);
    if (!hit) return null;
    const th = runtime._pushThread(hit.id, hit.target, {});
    th.flKeep = true;
    th.flKeepName = name;
    th.flKeepDepth = (util.thread.flKeepDepth || 0) + 1;
    th.flRet = "";
    if (waiting) {
      th.flKeepWait = true;
      /* a throw error inside the keep script fails the try around the keep block */
      th.flCallerTry = inTry(util.thread) || !!util.thread.flCallerTry;
    }
    return th;
  }
  async function bkRunKeep(name, util) {
    name = str(name);
    if ((util.thread.flKeepDepth || 0) >= 200) throw new FlFail("keep " + name + " calls itself too many times");
    const th = keepStart(name, util, true);
    if (!th) throw new FlFail("no “when keep " + name + "” hat found");
    await waitThread(th);
    if (th.flKeepErr) throw th.flKeepErr;
    return th.flRet == null ? "" : th.flRet;
  }
  const BKCMD = new Map(); /* command name -> { running, t0, value, th } */
  const bkCmdOf = (n) => {
    n = str(n);
    if (!BKCMD.has(n)) BKCMD.set(n, { running: false, t0: 0, value: "", th: null });
    return BKCMD.get(n);
  };

  /* ── look glitch: only on the frame it runs (run it every frame to keep it flickering); the sprite looks
     glitchy but stays where it is for touching and motion ── */
  const GLITCH = new Set();
  function glitchApply(target, style) {
    const r = Scratch.renderer;
    if (!r || !target || target.drawableID == null) return;
    const id = target.drawableID,
      rnd = (a, b) => a + Math.random() * (b - a),
      fx = (n, v) => {
        try {
          r.updateDrawableEffect(id, n, v);
        } catch (e) {}
      },
      at = (dx, dy) => {
        try {
          r.updateDrawablePosition(id, [target.x + dx, target.y + dy]);
        } catch (e) {}
      };
    const all = style === "All";
    let dx = 0,
      dy = 0;
    if (style === "RGB" || all) {
      fx("color", (target.effects.color || 0) + rnd(-35, 35));
      fx("saturation", rnd(20, 80));
      dx += rnd(-3, 3);
    }
    if (style === "Slices" || all) {
      dx += (Math.random() < 0.5 ? -1 : 1) * rnd(3, 9);
      fx("pixelate", rnd(4, 14));
    }
    if (style === "Static" || all) {
      fx("brightness", (target.effects.brightness || 0) + rnd(-35, 35));
      fx("ghost", (target.effects.ghost || 0) + rnd(0, 35));
      fx("mosaic", Math.random() < 0.3 ? rnd(1, 4) : 0);
      dy += rnd(-1.5, 1.5);
    }
    at(dx, dy);
    GLITCH.add(target);
  }
  function glitchClear() {
    if (!GLITCH.size) return;
    /* putting the sprite back must not ask for a redraw: that would make the scripts skip this frame
       (PenguinMod draws every frame anyway) */
    const was = runtime.redrawRequested;
    for (const t of GLITCH) {
      try {
        if (!t.isDisposed) t.updateAllDrawableProperties();
      } catch (e) {}
    }
    runtime.redrawRequested = was;
    GLITCH.clear();
  }

  /* ── download every () minutes: the project file, at a random moment in each stretch ── */
  let bkZipT = 0;
  async function downloadProject() {
    const blob = await vm.saveProjectSb3();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = (runtime.projectName || document.title || "Project").replace(/[\\/:*?"<>|]+/g, "_").trim() + ".sb3";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }

  /* ── the frame clock: the green flag starts frame 1, every step of the project is the next frame ── */
  const FRAME_HATS = ["flameyWatch_whenframe", "flameyWatch_whenfromto"];
  runtime.on("PROJECT_START", () => {
    ST.playing = true;
    ST.frame = 0;
    ptReset();
  });
  runtime.on("PROJECT_STOP_ALL", () => {
    ST.playing = false;
    ST.gen++;
    BK_SND.clear();
  });
  runtime.on("BEFORE_EXECUTE", () => {
    glitchClear();
    HB_HIT.clear();
    if (!ST.playing) return;
    ST.frame++;
    if (ST.frame > 1) ptStep();
    for (const op of FRAME_HATS) if (runtime._hats[op]) runtime.startHats(op);
  });
  runtime.on("AFTER_EXECUTE", () => {
    waitCheck();
    ovlDraw();
  });
  runtime.on("RUNTIME_DISPOSED", () => {
    /* a new project: nothing from the old one stays */
    PT = [];
    PTS = {};
    PTB = [];
    PT_LAST = "";
    HB = {};
    HBG = {};
    HB_LAST = "";
    HB_N = 0;
    FILES = [];
    ST.vars = {};
    ST.frame = 0;
    ST.playing = false;
    Object.keys(BKV).forEach(bkVidDrop);
    clearTimeout(bkZipT);
    bkZipT = 0;
    menusChanged();
  });
  runtime.on("PROJECT_LOADED", () => setTimeout(() => runtime._hats.flameyEdit_ineditor && runtime.startHats("flameyEdit_ineditor"), 0));
