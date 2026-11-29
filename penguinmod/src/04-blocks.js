
  /* ── the blocks, in the studio's order. Each one: category, shape, words (%1 %2 … are the inputs),
     inputs [type, default, menu, placeholder], and what it does. v holds the inputs; util is PenguinMod's. ── */
  const KEEPC = "#8a8f98"; /* the grey of the keep blocks */
  const EVC = "#ffbf00"; /* the yellow of the command blocks */
  const BL = [];
  const B = (op, cat, shape, tpl, a, run, o) => BL.push(Object.assign({ op, cat, shape, tpl, a: a || [], run }, o || {}));
  const blockId = (util) => (util.thread && util.thread.peekStack && util.thread.peekStack()) || "";
  const warpNow = (util) => {
    const f = util.thread && util.thread.peekStackFrame && util.thread.peekStackFrame();
    return !!(f && f.warpMode);
  };
  const spriteMenu = () => {
    const s = runtime.targets.filter((t) => t.isOriginal && !t.isStage).map((t) => [t.getName(), t.getName()]);
    return s;
  };
  const spriteOf = (name, util) => (name === "_myself_" ? util.target : runtime.getSpriteTargetByName(str(name)));

  /* Operators: + - * / ^ ! < > */
  B("add", "operators", "rep", "%1 + %2", [["num", ""], ["num", ""]], (v) => bkNum(v[0]) + bkNum(v[1]));
  B("sub", "operators", "rep", "%1 - %2", [["num", ""], ["num", ""]], (v) => bkNum(v[0]) - bkNum(v[1]));
  B("mul", "operators", "rep", "%1 * %2", [["num", ""], ["num", ""]], (v) => bkNum(v[0]) * bkNum(v[1]));
  B("div", "operators", "rep", "%1 / %2", [["num", ""], ["num", ""]], (v) => bkNum(v[0]) / bkNum(v[1]));
  B("pow", "operators", "rep", "%1 ^ %2", [["num", ""], ["num", ""]], (v) => Math.pow(bkNum(v[0]), bkNum(v[1])));
  /* factorial: whole numbers from 0 up; past 170 it gives Infinity; a negative or a fraction gives NaN */
  B("fact", "operators", "rep", "%1 !", [["num", ""]], (v) => {
    const n = bkNum(v[0]);
    if (!Number.isInteger(n) || n < 0) return NaN;
    if (n > 170) return Infinity;
    let r = 1;
    for (let i = 2; i <= n; i++) r *= i;
    return r;
  });
  B("lt", "operators", "bool", "%1 < %2", [["num", ""], ["num", ""]], (v) => bkLess(v[0], v[1]));
  B("gt", "operators", "bool", "%1 > %2", [["num", ""], ["num", ""]], (v) => bkLess(v[1], v[0]));
  B("if", "control", "c", "if %1 then", [["bool"]], (v, util) => {
    if (v[0]) util.startBranch(1, false);
  });

  /* Particles */
  B("ptimpl", "particles", "rep", "implement %1", [["str", ""]], (v) => ptRaw(v[0]));
  B("ptmake", "particles", "rep", "particle maker: id %1 color %2 brightness %3 saturation %4 size %5 poly sides %6 ratio %7 : %8 transparency %9 angle %10 strips %11 curve %12 warp %13 fall speed %14 gravity %15",
    [["str", ""], ["str", "2"], ["num", 0], ["num", 0], ["num", 10], ["num", 4], ["num", 1], ["num", 1], ["num", 0], ["num", 0], ["num", 1], ["num", ""], ["num", ""], ["num", ""], ["num", ""]], (v) => {
      const r = (q) => (q === "" || q == null || isNaN(+q) || +q <= 0 ? 1 : +q);
      return ptShow(ptSettings(v.slice(0, 6).concat([r(v[6]) + ":" + r(v[7])], v.slice(8))));
    });
  B("ptspawn", "particles", "cmd", "spawn at x: %1 y: %2", [["num", ""], ["num", ""]], (v, util) => {
    const cur = ptCur(util);
    const id = cur && ptGet(cur) ? cur : PT_LAST && ptGet(PT_LAST) ? PT_LAST : PT.length ? PT[PT.length - 1].id : "";
    if (!id) return "no particle added yet";
    const p = ptGet(id),
      R = ptRng(ptHash(id + ":" + v[0] + ":" + v[1] + ":" + ++ptSpawnN));
    const old = PTS[id];
    /* spawning again at the same spot while it is still out leaves it be (so a frame hat that fires again does not snap it back) */
    if (old && old.shown && old.sx === bkNum(v[0]) && old.sy === bkNum(v[1])) return "";
    const X = CW() / 2 + bkNum(v[0]),
      Y = CH() / 2 - bkNum(v[1]); /* 0,0 is the middle, y goes up */
    PTS[id] = { sx: bkNum(v[0]), sy: bkNum(v[1]), x: X, y: Y, home: ptLive() ? null : { x: X, y: Y, falling: false }, vy: 0, shown: true, falling: false, k: p && p.vary ? 0.7 + R() * 0.6 : 1, db: p && p.vary ? Math.round((R() * 2 - 1) * 25) : 0 };
    if (!ptLive()) ovlDraw();
    return "";
  });
  B("ptadd", "particles", "cmd", "add particle %1", [["str", ""]], (v) => ptAdd(v[0]));
  B("ptdel", "particles", "cmd", "delete particle %1", [["menu", "", ptList, "no selected particle"]], (v, util) => {
    const id = ptId(v[0], util),
      k = PT.findIndex((p) => p.id === id);
    if (k < 0) return "";
    PT.splice(k, 1);
    delete PTS[id];
    PTB = PTB.filter((b) => b.id !== id);
    if (PT_LAST === id) PT_LAST = PT.length ? PT[PT.length - 1].id : "";
    menusChanged();
    if (!ptLive()) ovlDraw();
    return "deleted";
  });
  B("pthitbox", "particles", "bool", "touching hitbox %1", [["menu", "", hbList, () => (hbList().length ? "no selected hitbox" : "no hitboxes yet")]], (v, util) => {
    const id = ptCur(util) || PT_LAST,
      s = PTS[id],
      p = PT.find((q) => q.id === id);
    return !!(s && s.shown && p && hbTouch(str(v[0]), s.x, s.y, Math.max(1, ptN(p, "size", 10)) * (s.k || 1)));
  });
  B("ptfall", "particles", "cmd", "fall with particle %1 each frame with its fall speed", [["menu", "", ptList, "no selected particle"]], (v, util) => {
    const s = ptState(v[0], util);
    if (s && s.shown) {
      s.falling = true;
      if (s.home && !ptLive()) s.home.falling = true;
    }
    return "";
  });
  B("ptstop", "particles", "cmd", "stop falling %1", [["menu", "", ptList, "no selected particle"]], (v, util) => {
    const s = ptState(v[0], util);
    if (s) {
      s.falling = false;
      s.vy = 0;
      if (s.home && !ptLive()) s.home.falling = false;
    }
    return "";
  });
  B("ptboom", "particles", "cmd", "explode %1 and make babies", [["menu", "", ptList, "no selected particle"]], (v, util) => {
    ptExplode(ptId(v[0], util));
    return "";
  });
  B("ptfalling", "particles", "bool", "%1 falling?", [["menu", "", ptList, "no particle"]], (v, util) => !!(ptState(v[0], util) && ptState(v[0], util).shown && ptState(v[0], util).falling));
  B("ptx", "particles", "rep", "x of %1", [["menu", "", ptList, "no particle"]], (v, util) => (ptState(v[0], util) ? Math.round(ptState(v[0], util).x - CW() / 2) : 0));
  B("pty", "particles", "rep", "y of %1", [["menu", "", ptList, "no particle"]], (v, util) => (ptState(v[0], util) ? Math.round(CH() / 2 - ptState(v[0], util).y) : 0));
  B("ptset", "particles", "rep", "%1 of %2", [["menu", "color", ptSetOpts], ["menu", "", ptList, "no particle"]], (v, util) => {
    const p = ptGet(v[1], util);
    return p && p[v[0]] != null ? p[v[0]] : "";
  });
  B("ptver", "particles", "rep", "current version of %1", [["menu", "", ptList, "no particle"]], (v, util) => {
    const p = ptGet(v[0], util);
    return p ? PT_KEYS.map((k) => k + ": " + (p[k] === "" || p[k] == null ? "(empty)" : p[k])).join(", ") : "";
  });
  B("ptpreset", "particles", "rep", "preset %1", [["menu", "blood", Object.keys(PT_PRE).map((k) => [k, k])]], (v) => {
    const o = PT_PRE[v[0]] || PT_PRE.blood;
    const p = ptSettings(PT_KEYS.map((k) => (k === "id" ? (PT_PRE[v[0]] ? v[0] : "blood") : o[k] != null ? o[k] : k === "ratio" ? "1:1" : k === "strips" ? 1 : 0)));
    p.vary = 1; /* each one that spawns gets its own size and brightness */
    return ptShow(p);
  });
  B("pttouch", "particles", "bool", "particle %1 touching color %2 ?", [["menu", "", ptList, "no particle"], ["col", "#ff0000"]], (v, util) => ptTouchCol(ptId(v[0], util), v[1]));
  B("ptcover", "particles", "rep", "cover %1 in particle %2", [["menu", "", ptList, "no particle"], ["str", ""]], (v, util) => {
    const inner = ptGet(v[0], util),
      shell = ptParse(v[1]);
    if (!inner || !shell) return "";
    const p = Object.assign({}, shell, { inner: Object.assign({}, inner) });
    p.id = shell.id + " + " + inner.id;
    return ptShow(p);
  });
  /* only for all particles that have id (): runs its mouth once for every saved particle whose id starts with the text */
  B("ptonly", "particles", "c", "only for all particles that have id %1", [["str", ""]], (v, util) => {
    const sf = util.stackFrame,
      th = util.thread;
    if (!sf.ids) {
      sf.ids = API.ptOnly(v[0]);
      sf.k = 0;
      sf.was = th.flPtCur;
    }
    while (sf.k < sf.ids.length && !PT.find((p) => p.id === sf.ids[sf.k])) sf.k++;
    if (sf.k < sf.ids.length) {
      th.flPtCur = sf.ids[sf.k++];
      util.startBranch(1, true);
    } else th.flPtCur = sf.was;
  }, { loop: true });

  /* Hitbox */
  B("hbmake", "hitbox", "cmd", "make an hitbox, with points %1", [["str", ""]], (v, util) => {
    const P = hbParse(v[0]);
    if (!P.pieces.length) return "no points";
    const cnt = {};
    P.ids.forEach((i) => (cnt[i] = (cnt[i] || 0) + 1));
    const txt = hbText(P.pieces, P.live),
      bid = blockId(util);
    /* no id on the points: the same block (or the same points) keeps its hitbox, so playing again does not pile up new ones */
    const id =
      Object.keys(cnt).sort((x, y) => cnt[y] - cnt[x])[0] ||
      (bid && HB_BLK.get(bid) && HB[HB_BLK.get(bid)] ? HB_BLK.get(bid) : "") ||
      Object.keys(HB).find((k) => /^hitbox \d+$/.test(k) && HB[k].pts === txt) ||
      "";
    const made = hbMake(id, txt, "hitbox");
    if (bid) HB_BLK.set(bid, made);
    return "made hitbox " + made;
  });
  B("hbpoint", "hitbox", "rep", "make a point: x: %1 y: %2 and search for points to connect with, containing id %3", [["num", ""], ["num", ""], ["str", ""]], (v) => {
    const id = str(v[2]).trim(),
      pt = Math.round(bkNum(v[0]) * 10) / 10 + "," + Math.round(bkNum(v[1]) * 10) / 10 + (id ? "#" + id : "");
    if (id && !(HBG[id] || []).includes(pt)) (HBG[id] = HBG[id] || []).push(pt);
    return id ? HBG[id].join(" ") : pt;
  });
  B("hbwith", "hitbox", "rep", "%1 with point %2", [["str", ""], ["str", ""]], (v) => [...new Set([v[0], v[1]].map((s) => str(s).trim()).filter(Boolean).join(" ").split(/\s+/))].join(" "));
  B("hbdeploy", "hitbox", "cmd", "deploy polygon with id %1", [["str", ""]], (v) => {
    const id = str(v[0]).trim();
    if (!id) return "no id";
    const pts = HBG[id] && HBG[id].length ? HBG[id].join(" ").replace(/#[^\s|~]+/g, "") : HB[id] ? HB[id].pts : "";
    if (!pts) return "no points with id " + id;
    hbMake(id, pts, "draft");
    return "deployed " + id + " (a draft: turn it into a hitbox to see it)";
  });
  B("hbpublish", "hitbox", "cmd", "turn polygon to a hitbox", [], () => {
    const hb = HB[HB_LAST];
    if (!hb) return "deploy a polygon first";
    hb.state = "hitbox";
    menusChanged();
    return HB_LAST + " is a hitbox";
  });
  B("hbget", "hitbox", "rep", "hitbox with id %1", [["str", ""]], (v) => (HB[hbId(v[0])] ? HB[hbId(v[0])].pts : hbNone(v[0])));
  /* a reporter: gives an SVG picture of the hitbox */
  B("hbvis", "hitbox", "rep", "visualize hitbox with id %1", [["str", ""]], (v) => {
    const hb = HB[hbId(v[0])];
    return hb && hbParse(hb.pts).pieces.length ? "data:image/svg+xml;utf8," + encodeURIComponent(hbSvg(hb, hbId(v[0]))) : hbNone(v[0]);
  });
  B("hbdel", "hitbox", "cmd", "delete hitbox with id %1", [["str", ""]], (v) => {
    const id = hbId(v[0]);
    if (!HB[id]) return hbNone(v[0]);
    delete HB[id];
    menusChanged();
    return "deleted " + id;
  });
  B("hbkeep", "hitbox", "cmd", "save polygon with id %1 for later", [["str", ""]], (v) => {
    const hb = HB[hbId(v[0])];
    if (!hb) return hbNone(v[0]);
    hb.state = "saved";
    menusChanged();
    return "saved for later (not seen)";
  });
  B("hbwithfn", "hitbox", "rep", "%1 with function %2", [["str", ""], ["str", "curve"]], (v) => {
    const P = hbParse(v[0]);
    return hbText(P.pieces.map((q) => hbFlaw(q, str(v[1]).trim().toLowerCase())), P.live);
  });
  B("hbpreset", "hitbox", "rep", "make a point with a preset polygon %1 ratio %2 : %3", [["menu", "rectangle", [["rectangle", "rectangle"], ["triangle", "triangle"], ["pentagon", "pentagon"], ["hexagon", "hexagon"], ["rounded rectangle", "rounded rectangle"], ["circle", "circle"]]], ["num", 3], ["num", 4]], (v) => {
    const a = Math.max(0.1, bkNum(v[1]) || 1),
      b = Math.max(0.1, bkNum(v[2]) || 1),
      k = (Math.min(CW(), CH()) * 0.4) / Math.max(a, b);
    return hbText([hbShape(v[0], a * k, b * k)]);
  });
  B("hbwarpy", "hitbox", "rep", "make a %1 warping %2 sided polygon", [["menu", "spontaneously constantly", [["spontaneously constantly", "spontaneously constantly"], ["curvy", "curvy"], ["broken", "broken"]]], ["num", 4]], (v) => {
    const n = Math.max(3, Math.min(40, Math.round(bkNum(v[1]) || 4))),
      s = Math.min(CW(), CH()) * 0.4,
      q = hbReg(n, s, s);
    if (v[0] === "curvy") return hbText([hbFlaw(q, "curve", -s * 0.12, s * 0.12)]);
    if (v[0] === "broken") {
      const r = [],
        [cx, cy] = hbMid();
      q.forEach((p, k) => {
        const b = q[(k + 1) % q.length],
          m = [(p[0] + b[0]) / 2, (p[1] + b[1]) / 2],
          d = 0.55 + hbRnd() * 0.3;
        r.push(p, [p[0] + (m[0] - p[0]) * 0.8, p[1] + (m[1] - p[1]) * 0.8], [cx + (m[0] - cx) * d, cy + (m[1] - cy) * d], [m[0] + (b[0] - m[0]) * 0.2, m[1] + (b[1] - m[1]) * 0.2]);
      });
      return hbText([r]);
    }
    return hbText([q], true);
  });
  B("hbnonpoly", "hitbox", "rep", "make a non-polygon similar to a %1 with problem being %2", [["menu", "rectangle", [["rectangle", "rectangle"], ["circle", "circle"]]], ["menu", "edges rounding", [["edges rounding", "edges rounding"], ["warping", "warping"]]]], (v) => {
    const s = Math.min(CW(), CH()) * 0.4,
      q = v[0] === "circle" ? hbReg(32, s, s) : hbRect(s * 1.4, s, 0);
    return hbText([v[1] === "warping" ? hbFlaw(q, "warp", -s * 0.06, s * 0.06) : hbFlaw(q, "round")]);
  });
  B("hbbreak", "hitbox", "rep", "make a polygon using this input %1 then break it into %2 pieces and open up a %3 pixel wide gap", [["str", ""], ["num", 3], ["num", 5]], (v) => {
    const P = hbParse(v[0]);
    if (!P.pieces.length) return "";
    const n = Math.max(1, Math.min(50, Math.round(bkNum(v[1]) || 1))),
      gap = Math.max(0, bkNum(v[2]));
    return hbText(P.pieces.flatMap((q) => hbBreak(q, n, gap)), P.live);
  });
  B("hbcurvy", "hitbox", "rep", "make a polygon preset %1 while %2 slightly between %3 and %4 pixels", [["menu", "rectangle", [["rectangle", "rectangle"], ["circle", "circle"]]], ["menu", "curving", [["curving", "curving"], ["warping", "warping"]]], ["num", -50], ["num", 70]], (v) => {
    const s = Math.min(CW(), CH()) * 0.4,
      q = v[0] === "circle" ? hbReg(24, s, s) : hbRect(s * 1.4, s, 0),
      lo = Math.min(bkNum(v[2]), bkNum(v[3])),
      hi = Math.max(bkNum(v[2]), bkNum(v[3]));
    return hbText([hbFlaw(q, v[1] === "warping" ? "warp" : "curve", lo, hi)]);
  });
  B("hbaddfn", "hitbox", "rep", "add function %1", [["menu", "curve", [["curve", "curve"], ["warp", "warp"], ["round", "round"]]]], (v) => v[0] || "curve");
  B("hbrandom", "hitbox", "rep", "get a random polygon", [], () => {
    const n = 3 + Math.floor(hbRnd() * 7),
      s = Math.min(CW(), CH()) * (0.2 + hbRnd() * 0.3),
      q = hbReg(n, s * (0.7 + hbRnd() * 0.6), s * (0.7 + hbRnd() * 0.6), hbRnd() * Math.PI);
    return hbText([hbRnd() < 0.5 ? hbFlaw(q, "warp", -s * 0.1, s * 0.1) : q]);
  });
  B("hbat", "hitbox", "rep", "%1 at x %2 and y %3", [["str", ""], ["num", ""], ["num", ""]], (v) => {
    const P = hbParse(v[0]),
      all = P.pieces.flat();
    if (!all.length) return "";
    const xs = all.map((q) => q[0]),
      ys = all.map((q) => q[1]),
      dx = bkNum(v[1]) - (Math.min(...xs) + Math.max(...xs)) / 2,
      dy = bkNum(v[2]) - (Math.min(...ys) + Math.max(...ys)) / 2;
    return hbText(P.pieces.map((q) => q.map((p) => [p[0] + dx, p[1] + dy])), P.live);
  });
  B("hbwithid", "hitbox", "rep", "%1 with id %2", [["str", ""], ["str", ""]], (v) => {
    const P = hbParse(v[0]),
      id = str(v[1]).trim().replace(/[\s|#~]+/g, "_");
    if (!P.pieces.length) return "";
    if (!id) return hbText(P.pieces, P.live);
    const pieces = P.pieces.map((q) => q.map((p) => Math.round(p[0] * 10) / 10 + "," + Math.round(p[1] * 10) / 10 + "#" + id).join(" "));
    HBG[id] = [pieces.join(" | ")];
    return pieces.join(" | ") + (P.live ? " ~live" : "");
  });
  /* sprite () touching hitbox () ?: a sprite (or any of its clones) touching a hitbox, pixel-exact */
  B("hbsprite", "hitbox", "bool", "sprite %1 touching hitbox %2 ?", [["menu", "_myself_", () => [["_myself_", "myself"]].concat(spriteMenu())], ["menu", "", hbList, () => (hbList().length ? "no selected hitbox" : "no hitboxes yet")]], (v, util) => {
    const id = str(v[1]);
    if (!HB[id]) return false;
    const t = v[0] === "_myself_" || v[0] === "" ? null : runtime.getSpriteTargetByName(str(v[0])),
      who = t ? t.sprite.clones : v[0] === "_myself_" || v[0] === "" ? [util.target] : [];
    const hit = who.some((q) => hbSpriteTouch(id, q));
    if (hit) HB_HIT.add(id);
    return hit;
  });

  /* Files */
  B("flall", "files", "list", "all files of kind %1", [["menu", "all", [["all", "all"], ["sound", "sounds"], ["picture", "pictures"], ["text", "text"]]]], (v) => asList(FILES.filter((f) => v[0] === "all" || f.kind === v[0]).map((f) => f.n)));
  B("fltext", "files", "rep", "text of file %1", [["menu", "", flList_("text"), "no text files"]], (v) => {
    const f = flFind(v[0]);
    if (!f) throw new FlFail("no file called “" + v[0] + "”");
    return flText(f);
  });
  B("fllines", "files", "list", "lines of file %1", [["menu", "", flList_("text"), "no text files"]], (v) => {
    const f = flFind(v[0]);
    if (!f) throw new FlFail("no file called “" + v[0] + "”");
    const t = flText(f).replace(/\r/g, "");
    return asList(t === "" ? [] : t.replace(/\n$/, "").split("\n"));
  });
  B("flinfo", "files", "rep", "%1 of file %2", [["menu", "size", [["size", "size (bytes)"], ["kind", "kind"], ["seconds", "seconds long"], ["name", "name"]]], ["menu", "", flList_(""), "no files"]], async (v) => {
    const f = flFind(v[1]);
    if (!f) throw new FlFail("no file called “" + v[1] + "”");
    if (v[0] === "kind") return f.kind;
    if (v[0] === "name") return f.n;
    if (v[0] === "seconds") {
      await flReady(f);
      return f.buf ? Math.round(f.buf.duration * 100) / 100 : 0;
    }
    return f.size;
  });
  B("flhas", "files", "bool", "file %1 exists?", [["str", ""]], (v) => !!flFind(v[0]));
  B("flsave", "files", "cmd", "save text %1 as file %2", [["str", ""], ["str", "notes.txt"]], (v) => "saved " + flWrite(v[1], v[0]));
  B("fladdline", "files", "cmd", "add line %1 to file %2", [["str", ""], ["menu", "", flList_("text"), "no text files"]], (v) => {
    const f = flFind(v[1]),
      name = f ? f.n : str(v[1]).trim() || "notes.txt",
      old = f ? flText(f) : "";
    return "added to " + flWrite(name, old + (old && !old.endsWith("\n") ? "\n" : "") + str(v[0]) + "\n");
  });
  B("flget", "files", "cmd", "get file from link %1", [["text", ""]], async (v) => {
    const url = str(v[0]).trim();
    if (!url) throw new FlFail("no link");
    const r = await Scratch.fetch(url);
    if (!r.ok) throw new FlFail("the site said " + r.status);
    const nm = decodeURIComponent(url.split("?")[0].split("/").pop() || "file") || "file";
    if (FILES.find((f) => f.n === nm)) return "already in Files: " + nm; /* running it again does not pile up copies */
    await flAdd(nm, await r.blob());
    return "got " + nm;
  });
  B("fldel", "files", "cmd", "delete file %1", [["menu", "", flList_(""), "no files"]], (v) => {
    const f = flFind(v[0]);
    if (!f) return "no file called “" + v[0] + "”";
    FILES = FILES.filter((q) => q !== f);
    menusChanged();
    return "deleted " + f.n;
  });

  /* Rigs: where a sprite stands (0,0 is the middle of the stage, y goes up) */
  B("xofchar", "rigs", "rep", "x of %1", [["menu", "", spriteMenu, "no sprites"]], (v) => {
    const t = runtime.getSpriteTargetByName(str(v[0]));
    return t ? Math.round(t.x) : 0;
  });
  B("yofchar", "rigs", "rep", "y of %1", [["menu", "", spriteMenu, "no sprites"]], (v) => {
    const t = runtime.getSpriteTargetByName(str(v[0]));
    return t ? Math.round(t.y) : 0;
  });

  /* Audio: the sprite's sounds (and sounds from Files) */
  const sndMenu = () => sndSources(vm.editingTarget);
  B("autalk", "audio", "cmd", "talk with audio %1", [["menu", "", sndMenu, "no given audio"]], (v, util) => bkSndPlay(util, v[0], 1, false));
  B("aubg", "audio", "cmd", "add sound %1 as a background", [["menu", "", sndMenu, "no given background noise"]], (v, util) => bkSndPlay(util, v[0], 1, true));
  B("aurep", "audio", "cmd", "play sound %1 about %2 times", [["menu", "", sndMenu, "no selected sound"], ["num", "2"]], (v, util) => bkSndPlay(util, v[0], Math.max(1, Math.min(100, Math.round(bkNum(v[1])) || 1)), false));
  B("auall", "audio", "list", "all sounds", [], (v, util) => asList(util.target && util.target.sprite ? util.target.sprite.sounds.map((s) => s.name) : []));

  B("text", "operators", "rep", "text %1", [["str", ""]], (v) => str(v[0]));
  /* the hexagon: a number anywhere in the box decides (0 is false); words are true until the word is "false"; empty is false */
  B("truth", "operators", "bool", "%1", [["str", ""]], (v) => bkTruthy(v[0]));

  /* Looks: look glitch (sprite) style: () — on the frame it runs */
  B("lookglitch", "looks", "cmd", "look glitch %1 style: %2", [["menu", "_myself_", () => [["_myself_", "myself"]].concat(spriteMenu())], ["menu", "RGB", [["RGB", "RGB"], ["Slices", "Slices"], ["Static", "Static"], ["All", "All"]]]], (v, util) => {
    const t = spriteOf(v[0], util);
    if (t) glitchApply(t, str(v[1]));
    return "";
  });

  /* try: runs the first mouth; if a block in it fails, “if failed” runs, otherwise the third mouth runs */
  B("trycatch", "control", "c3", "try", [], (v, util) => {
    const sf = util.stackFrame,
      th = util.thread;
    if (!sf.fl) {
      sf.fl = 1;
      sf.entry = { failed: false };
      (th.flTryStack = th.flTryStack || []).push(sf.entry);
      util.startBranch(1, true);
      return;
    }
    if (sf.fl === 1) {
      sf.fl = 2;
      const i = th.flTryStack ? th.flTryStack.indexOf(sf.entry) : -1;
      if (i >= 0) th.flTryStack.splice(i, 1);
      util.startBranch(sf.entry.failed ? 2 : 3, true);
    }
  }, { mids: ["if failed", "if succeed in failure, go to next script else"], bot: "and go to next script", loop: true });
  /* do once: the first time the script gets here and never again (until the page is reloaded) */
  B("doonce", "control", "c", "do once", [], (v, util) => {
    if (API.once(blockId(util))) util.startBranch(1, false);
  });
  /* fast: runs its mouth without waiting for the screen (like “run without screen refresh”); loops that never end stop after 10,000 rounds */
  B("fast", "control", "c", "fast", [], (v, util) => {
    const sf = util.stackFrame,
      fr = util.thread.peekStackFrame();
    if (!sf.fl) {
      sf.fl = 1;
      sf.was = fr.warpMode;
      fr.warpMode = true;
      util.startBranch(1, true);
    } else fr.warpMode = sf.was;
  }, { loop: true });
  /* throw error (text): a failure on purpose, for a try. Outside a try nothing happens (it only writes a note in the log) */
  B("throwerror", "control", "cmd", "throw error %1", [["str", ""]], (v, util) => {
    const msg = v[0] == null || str(v[0]) === "" ? "error" : str(v[0]);
    if (inTry(util.thread) || util.thread.flCallerTry) {
      ST.error = msg;
      throw new FlFail(msg);
    }
    log("throw error · " + msg + " (not inside a try, so nothing happened)");
    return "";
  });
  B("errorval", "control", "rep", "error", [], () => ST.error);
  /* download every () minutes: downloads the project file at a random moment in every stretch of that many minutes; 0 stops it */
  B("autozip", "edit", "cmd", "download every %1 minutes", [["num", 10]], (v) => {
    const mins = bkNum(v[0]);
    clearTimeout(bkZipT);
    bkZipT = 0;
    if (!(mins > 0)) return "download every: stopped";
    const next = () => {
      const wait = Math.max(1000, Math.random() * mins * 60000);
      bkZipT = setTimeout(() => {
        downloadProject().then(
          () => log("⬇ download every · the project was downloaded"),
          (e) => log("✗ download every · couldn’t make the project file (" + ((e && e.message) || e) + ")"),
        );
        bkZipT = setTimeout(next, Math.max(0, mins * 60000 - wait));
      }, wait);
    };
    next();
    return "a random moment in every " + mins + " minute" + (mins === 1 ? "" : "s");
  }, { col: "#ff8c1a" });

  /* store data: a copy of the project's own data; data shows it */
  B("storedata", "operators", "cmd", "store data", [], (v, util) => {
    const t = util.target;
    ST.data = {
      width: CW(),
      height: CH(),
      fps: FPS(),
      "frame now": ST.frame,
      sprites: runtime.targets.filter((q) => q.isOriginal && !q.isStage).length,
      costumes: t && t.sprite ? t.sprite.costumes.length : 0,
      sounds: t && t.sprite ? t.sprite.sounds.length : 0,
      clones: runtime._cloneCounter || 0,
    };
    return "";
  });
  B("data", "operators", "rep", "data", [], () => (ST.data ? Object.keys(ST.data).map((x) => x + " " + ST.data[x]).join(" · ") : ""));
  /* stop: ends THIS script right here (even from inside loops). There is no "stop all" on purpose */
  B("stop", "control", "cap", "stop 🛑", [], (v, util) => {
    util.stopThisScript();
    return "";
  });
  /* get: does exactly what text does (a useless twin, on purpose); pink like in the picture */
  B("get", "operators", "rep", "get %1", [["str", ""]], (v) => str(v[0]), { col: "#ff6680" });
  /* because () do … else …: follows the hexagon's rule */
  B("because", "control", "c2", "because %1 do", [["str", ""]], (v, util) => {
    util.startBranch(bkTruthy(v[0]) ? 1 : 2, false);
  }, { mids: ["else"] });

  /* Watch video */
  B("loadvideo", "watch", "cmd", "load video url %1 id %2", [["text", ""], ["str", ""]], (v) => {
    bkVidLoad(v[0], v[1]);
    return "";
  }, { col: "#ec5959" });
  B("delallvideos", "watch", "cmd", "delete all video urls", [], () => {
    const n = Object.keys(BKV).length;
    Object.keys(BKV).forEach(bkVidDrop);
    return n ? "" : "there were no videos";
  }, { col: "#ec5959" });
  B("delvideo", "watch", "cmd", "delete video with id %1", [["str", ""]], (v) => (bkVidDrop(str(v[0])) ? "" : "no video with that id"), { col: "#ec5959" });
  B("frameis", "watch", "rep", "frame is %1 ?", [["num", ""]], (v) => (v[0] === "" || v[0] == null ? false : ST.frame === Math.round(bkNum(v[0]))));

  /* the pointed true/false blocks */
  B("bAnd", "operators", "bool", "%1 and %2", [["bool"], ["bool"]], (v) => v[0] && v[1]);
  B("bOr", "operators", "bool", "%1 or %2", [["bool"], ["bool"]], (v) => v[0] || v[1]);
  B("bNot", "operators", "bool", "not %1", [["bool"]], (v) => !v[0]);
  /* the round ones: () and () sticks them together; () or () gives the first unless it is false or 0 */
  B("rAnd", "operators", "rep", "%1 and %2", [["str", ""], ["str", ""]], (v) => str(v[0]) + str(v[1]));
  B("rOr", "operators", "rep", "%1 or %2", [["str", ""], ["str", ""]], (v) => (bkTruthy(v[0]) ? v[0] : v[1]));
  B("toBool", "operators", "bool", "%1 converted to boolean", [["str", ""]], (v) => bkTruthy(v[0]));
  B("toNum", "operators", "rep", "%1 converted to number", [["bool"]], (v) => (v[0] ? 1 : 0));
  B("join", "operators", "rep", "join %1 %2", [["str", "apple "], ["str", "banana"]], (v) => str(v[0]) + str(v[1]));
  B("separate", "operators", "rep", "seperate %1", [["str", ""]], (v) => bkSeparate(v[0]));
  B("reverse", "operators", "rep", "reverse %1", [["str", ""]], (v) => Array.from(str(v[0])).reverse().join(""));
  B("everyletter", "operators", "rep", "for every %1 letter for %2 , replace with string %3", [["menu", "odd", [["odd", "odd"], ["even", "even"], ["prime", "prime"], ["other", "other prime"]]], ["str", ""], ["str", ""]], (v) => {
    const isPrime = (n) => {
      if (n < 2) return false;
      for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
      return true;
    };
    const hit = { odd: (k) => k % 2 === 1, even: (k) => k % 2 === 0, prime: isPrime, other: (k) => !isPrime(k) }[v[0]] || ((k) => k % 2 === 1),
      rep = str(v[2]);
    let k = 0;
    return Array.from(str(v[1]))
      .map((ch) => (/\p{L}/u.test(ch) && hit(++k) ? rep : ch))
      .join("");
  });
  B("shuffle", "operators", "rep", "shuffle %1", [["str", ""]], (v) => {
    const a = Array.from(str(v[0]));
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a.join("");
  });
  B("sepeach", "operators", "rep", "seperate %1 for each letter %2", [["str", ""], ["str", ""]], (v) => {
    const bad = new Set(Array.from(str(v[1]).toLowerCase()));
    return Array.from(str(v[0]))
      .filter((ch) => !(ch === " " && bad.has(" ")))
      .map((ch) => (bad.has(ch.toLowerCase()) ? " " : ch))
      .join("");
  });
  /* list (): a list of the things you type, separated by commas ([1, 2, Test]; the [ ] are optional) */
  B("list", "operators", "list", "list %1", [["str", ""]], (v) => {
    let t = str(v[0]).trim();
    if (t.startsWith("[") && t.endsWith("]")) t = t.slice(1, -1);
    if (!t.trim()) return asList([]);
    return asList(
      t.split(",").map((x) => {
        x = x.trim();
        return bkIsNum(x) ? +x : x;
      }),
    );
  }, { col: "#f15a29" });
  /* if <> then () else (): only the chosen input is worked out (when compiled) */
  B("ifelse", "operators", "rep", "if %1 then %2 else %3", [["bool"], ["str", ""], ["str", ""]], (v) => (v[0] ? v[1] : v[2]));
  B("invert", "operators", "rep", "invert %1", [["str", ""]], (v) => {
    const x = v[0];
    if (typeof x === "boolean") return !x;
    if (x == null || x === "") return "";
    const t = String(x).trim();
    if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(t)) {
      const up = /[A-F]/.test(t);
      const r = t.slice(1).replace(/./g, (d) => (15 - parseInt(d, 16)).toString(16));
      return "#" + (up ? r.toUpperCase() : r);
    }
    if (bkIsNum(t)) return -+t === 0 ? 0 : -+t;
    return Array.from(String(x))
      .reverse()
      .map((ch) => {
        const c = ch.charCodeAt(0);
        if (c >= 97 && c <= 122) return String.fromCharCode(219 - c);
        if (c >= 65 && c <= 90) return String.fromCharCode(155 - c);
        return ch;
      })
      .join("");
  });

  /* Variables: named boxes (capitals count), saved with the project */
  const hasVar = (n) => Object.prototype.hasOwnProperty.call(ST.vars, n);
  B("addvar", "variables", "cmd", "add variable %1", [["str", ""]], (v) => {
    const n = str(v[0]);
    if (n === "") throw new FlFail("add variable needs a name");
    if (hasVar(n)) return "“" + n + "” is already a variable";
    ST.vars[n] = "";
    return "made “" + n + "”";
  });
  B("setvar", "variables", "cmd", "set variable %1 to %2", [["str", ""], ["str", ""]], (v) => {
    const n = str(v[0]);
    if (!hasVar(n)) throw new FlFail("there is no variable named “" + n + "” (use add variable first)");
    ST.vars[n] = v[1] == null ? "" : v[1];
    return "“" + n + "” = " + bkFmt(ST.vars[n]).replace(/\n/g, ", ");
  });
  B("valueof", "variables", "rep", "value of %1", [["str", ""]], (v) => {
    const n = str(v[0]);
    if (!hasVar(n)) throw new FlFail("there is no variable named “" + n + "” (use add variable first)");
    return ST.vars[n];
  });
  B("killvar", "variables", "cmd", "kill variable %1", [["str", ""]], (v) => {
    const n = str(v[0]);
    if (!hasVar(n)) throw new FlFail("there is no variable named “" + n + "” to kill");
    delete ST.vars[n];
    return "killed “" + n + "”";
  });

  B("infinityof", "operators", "rep", "infinity of %1", [["num", ""]], (v) => bkInfinityPoint(bkNum(v[0])));
  B("round", "operators", "rep", "round %1", [["num", ""]], (v) => Math.round(bkNum(v[0])) + 0);
  B("floor", "operators", "rep", "floor %1", [["num", ""]], (v) => Math.floor(bkNum(v[0])) + 0);
  B("positiveof", "operators", "rep", "positive of %1", [["num", ""]], (v) => Math.abs(bkNum(v[0])));
  B("negativeof", "operators", "rep", "negative of %1", [["num", ""]], (v) => -Math.abs(bkNum(v[0])) + 0);
  /* wait till <>: waits until the slot is true (checked every frame); inside fast it checks once and goes on */
  B("waittill", "control", "cmd", "wait till %1", [["bool"]], (v, util) => {
    if (!v[0] && !warpNow(util)) util.yield();
  });

  /* Commands: the yellow blocks. A command is a script under a “when keep (name)” hat that runs by itself in the background */
  B("callcmd", "commands", "cmd", "call command %1", [["str", ""]], (v, util) => {
    const name = str(v[0]),
      c = bkCmdOf(name);
    if (c.running) return "";
    const th = keepStart(name, util, false);
    if (!th) throw new FlFail("no “when keep " + name + "” hat found for this command");
    c.running = true;
    c.t0 = performance.now();
    c.value = "";
    c.th = th;
    waitThread(th).then(() => {
      if (c.th !== th) return;
      c.running = false;
      c.value = th.flRet == null ? "" : th.flRet;
    });
    return "";
  }, { col: EVC });
  B("cmdcalled", "commands", "bool", "command %1 called?", [["str", ""]], (v) => bkCmdOf(v[0]).running, { col: EVC });
  B("cmdsince", "commands", "rep", "seconds since command %1", [["str", ""]], (v) => {
    const c = bkCmdOf(v[0]);
    return c.t0 ? Math.round(((performance.now() - c.t0) / 1000) * 10) / 10 : 0;
  }, { col: EVC });
  B("cmdstop", "commands", "cmd", "stop command %1", [["str", ""]], (v) => {
    const c = bkCmdOf(v[0]);
    if (c.running && c.th) {
      runtime.sequencer.retireThread(c.th);
      c.running = false;
    }
    return "";
  }, { col: EVC });
  B("cmdcheck", "commands", "rep", "check command %1", [["str", ""]], (v) => bkCmdOf(v[0]).value, { col: EVC });
  B("cmdreturn", "commands", "cap", "return %1", [["str", ""]], (v, util) => {
    util.thread.flRet = v[0] == null ? "" : v[0];
    util.stopThisScript();
    return "";
  }, { col: EVC });
  /* when <> { }: an if block with another name */
  B("whenif", "control", "c", "when %1", [["bool"]], (v, util) => {
    if (v[0]) util.startBranch(1, false);
  });

  /* Keep: the grey custom blocks */
  B("whenkeep", "keep", "hat", "when keep %1", [["str", ""]], (v, util) => !!(util.thread.flKeep || util.thread.flRestart), { col: KEEPC });
  B("keepcall", "keep", "cmd", "keep %1", [["str", ""]], async (v, util) => {
    await bkRunKeep(v[0], util);
    return "";
  }, { col: KEEPC });
  B("retval", "keep", "cap", "return %1", [["str", ""]], (v, util) => {
    util.thread.flRet = v[0] == null ? "" : v[0];
    util.stopThisScript();
    return "";
  }, { col: KEEPC });
  B("testkeep", "keep", "rep", "test keep %1", [["str", ""]], (v, util) => bkRunKeep(v[0], util), { col: KEEPC });
  B("keeptrue", "keep", "bool", "keep %1 is true?", [["str", ""]], async (v, util) => bkTruthy(await bkRunKeep(v[0], util)), { col: KEEPC });

  B("sqrtb", "operators", "rep", "sqrt %1", [["num", ""]], (v) => Math.sqrt(bkNum(v[0])));
  B("sinb", "operators", "rep", "sin %1", [["num", ""]], (v) => Math.round(Math.sin((bkNum(v[0]) * Math.PI) / 180) * 1e10) / 1e10);
  B("cosb", "operators", "rep", "cos %1", [["num", ""]], (v) => Math.round(Math.cos((bkNum(v[0]) * Math.PI) / 180) * 1e10) / 1e10);
  /* atan2 (): one box, so it works as atan in degrees (atan2 1 = 45) */
  B("atan2b", "operators", "rep", "atan2 %1", [["num", ""]], (v) => Math.round(((Math.atan(bkNum(v[0])) * 180) / Math.PI) * 1e10) / 1e10);
  /* wait till next frame: the script waits here until the next frame; inside fast nothing waits */
  B("waitframe", "control", "cmd", "wait till next frame", [], (v, util) => {
    if (warpNow(util)) return;
    if (!util.stackFrame.flWaited) {
      util.stackFrame.flWaited = true;
      util.yieldTick();
    }
  });
  B("textnot", "operators", "rep", "%1 not %2", [["str", ""], ["str", ""]], (v) => {
    const bad = new Set(Array.from(str(v[1]).toLowerCase()));
    return Array.from(str(v[0]))
      .filter((ch) => !bad.has(ch.toLowerCase()))
      .join("");
  });
  B("withline", "operators", "rep", "%1 with %2", [["str", ""], ["str", ""]], (v) => str(v[0]) + "│" + str(v[1]));
  B("stitch", "operators", "rep", "stitch %1", [["str", ""]], (v) => str(v[0]).replace(/ /g, ""));
  B("indelete", "operators", "rep", "in %1 delete %2", [["str", ""], ["str", ""]], (v) => {
    const bad = new Set(Array.from(str(v[1]).toLowerCase()));
    return Array.from(str(v[0]))
      .filter((ch) => !(ch === " " && bad.has(" ")))
      .map((ch) => (bad.has(ch.toLowerCase()) ? " " : ch))
      .join("");
  });
  B("eat", "operators", "rep", "eat %1 % of %2", [["num", ""], ["str", ""]], (v) => {
    const ch = Array.from(str(v[1])),
      pct = Math.max(0, Math.min(100, bkNum(v[0]))),
      gone = Math.round((ch.length * pct) / 100);
    return ch.slice(0, ch.length - gone).join("");
  });
  B("lookdef", "operators", "rep", "look for %1 definition of %2", [["menu", "slang", [["slang", "slang"], ["original", "original"], ["simple", "simple"], ["complex", "complex"]]], ["str", ""]], (v) => bkDefine(v[0], v[1]));
  B("uses", "operators", "bool", "%1 uses %2", [["str", ""], ["str", ""]], (v) => str(v[0]).toLowerCase().includes(str(v[1]).toLowerCase()));
  B("startswith", "operators", "bool", "%1 %2 with %3", [["str", ""], ["menu", "starts", [["starts", "starts"], ["ends", "ends"]]], ["str", ""]], (v) => {
    const t = str(v[0]).toLowerCase(),
      x = str(v[2]).toLowerCase();
    return v[1] === "ends" ? t.endsWith(x) : t.startsWith(x);
  });
  B("giveid", "operators", "rep", "give random ID containing %1", [["str", ""]], (v) => {
    const r = (n) => Array.from({ length: n }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)]).join(""),
      t = str(v[0]);
    return (ST.lastId = t === "" ? r(6) + "-" + r(4) : r(6) + "-" + t + "-" + r(4));
  });
  B("curid", "operators", "rep", "current given ID", [], () => ST.lastId);
  B("randify2", "operators", "rep", "randify %1 to %2", [["num", 1], ["num", 10]], (v) => bkRand(bkNum(v[0]), bkNum(v[1])));
  B("randify", "operators", "rep", "randify %1", [["num", 6]], (v) => bkRand(1, bkNum(v[0])));
  /* () of (): the mod block (the label says "of") */
  B("ofmod", "operators", "rep", "%1 of %2", [["num", ""], ["num", ""]], (v) => {
    const a = bkNum(v[0]),
      b = bkNum(v[1]);
    let r = a % b;
    if (r / b < 0) r += b;
    return r;
  });
  B("letterat", "operators", "rep", "letter %1 at word %2", [["num", 1], ["str", ""]], (v) => {
    const ch = Array.from(str(v[1])),
      n = Math.round(bkNum(v[0]));
    return n >= 1 && n <= ch.length ? ch[n - 1] : "";
  });
  B("lengthof", "operators", "rep", "length %1", [["str", ""]], (v) => Array.from(str(v[0])).length);

  /* break loop / continue loop / start from beginning: caps, like stop. Outside any loop, break and continue end the script */
  /* (not compiled) finds the nearest loop on the script's stack: Scratch's loops and these loop blocks count,
     try and fast don't (they only come back to themselves to run their next part) */
  const NOT_LOOPS = ["flameyControl_trycatch", "flameyControl_fast"];
  const outerLoop = (type, util) => {
    const th = util.thread;
    let i = th.stack.length - 1;
    for (; i >= 0; i--) {
      if (!th.stackFrames[i] || !th.stackFrames[i].isLoop) continue;
      const blk = th.blockContainer.getBlock(th.stack[i]);
      if (blk && !NOT_LOOPS.includes(blk.opcode)) break;
    }
    if (i < 0) {
      util.stopThisScript(); /* outside any loop it just ends the script */
      return;
    }
    while (th.stack.length > i + 1) th.popStack();
    if (type === "escape") th.goToNextBlock(); /* the block under the loop (or the end of its stack) */
    else th.status = 2; /* STATUS_YIELD: the loop runs its next round (after a breath) */
  };
  B("breakloop", "control", "cap", "break loop", [], (v, util) => outerLoop("escape", util));
  B("contloop", "control", "cap", "continue loop", [], (v, util) => outerLoop("continue", util));
  B("restart", "control", "cap", "start from beginning", [], (v, util) => {
    const nt = runtime._restartThread(util.thread);
    if (nt && nt !== util.thread) {
      nt.flRestart = true;
      ["flKeep", "flKeepName", "flKeepDepth", "flKeepWait", "flCallerTry"].forEach((k) => (nt[k] = util.thread[k]));
      util.stopThisScript();
    }
    return "";
  });
  /* loop: runs its mouth again and again (a frame's pause each round) */
  B("loop", "control", "c", "loop", [], (v, util) => {
    if (warpNow(util)) {
      util.stackFrame.n = (util.stackFrame.n || 0) + 1;
      if (util.stackFrame.n > 10000) return;
    }
    util.startBranch(1, true);
  }, { loop: true });
  /* loop () times: like repeat; a decimal is rounded (2.5 makes 3); the rounds don't wait for the screen */
  B("looptimes", "control", "c", "loop %1 times", [["num", 10]], (v, util) => {
    const sf = util.stackFrame;
    if (sf.left == null) sf.left = Math.round(bkNum(v[0]));
    if (sf.left-- > 0) util.startBranch(1, true);
  }, { loop: true });
  B("looptill", "control", "c", "loop till %1", [["bool"]], (v, util) => {
    if (warpNow(util) && (util.stackFrame.n = (util.stackFrame.n || 0) + 1) > 10000) return;
    if (!v[0]) util.startBranch(1, true);
  }, { loop: true });
  B("whileloop", "control", "c", "while %1", [["bool"]], (v, util) => {
    if (warpNow(util) && (util.stackFrame.n = (util.stackFrame.n || 0) + 1) > 10000) return;
    if (v[0]) util.startBranch(1, true);
  }, { loop: true });

  /* the frame hats: frame 1 is the first frame after the green flag */
  B("whenframe", "watch", "hat", "when frame is %1", [["num", 1]], (v, util) => !!util.thread.flRestart || (ST.playing && Math.round(bkNum(v[0])) === ST.frame));
  B("whenfromto", "watch", "hat", "when from frame %1 to %2", [["num", 1], ["num", 5]], (v, util) => {
    if (util.thread.flRestart) return true;
    let lo = Math.round(bkNum(v[0])),
      hi = Math.round(bkNum(v[1]));
    if (lo > hi) [lo, hi] = [hi, lo]; /* “from 9 to 3” counts as 3 to 9 */
    return ST.playing && ST.frame >= lo && ST.frame <= hi;
  });
  /* when <>: runs its script once each time the slot turns from false to true (checked every frame while the project runs) */
  B("whencond", "function", "hat", "when %1", [["bool"]], (v) => ST.playing && !!v[0], { col: EVC, edge: true });
  /* in editor: runs when the project opens */
  B("ineditor", "edit", "event", "in editor", [], () => true);
  B("curh", "settings", "rep", "current height", [], () => CH());
  B("curw", "settings", "rep", "current width", [], () => CW());
