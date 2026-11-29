
  /* ── Particles. Drawn in code, never made as assets. A particle is its settings (PT_KEYS).
     “particle maker” and “preset” give it as displayable SVG (a data: link with the settings inside),
     “implement” turns that into raw <svg> code, “add particle” saves it (PT, saved with the project) so it shows
     in the menus as part 1, part 2 … Where each one is on the stage (PTS) and the babies of an explosion (PTB)
     start fresh when the green flag is clicked. In the blocks 0,0 is the middle of the stage and y goes up;
     PTS keeps canvas pixels (0,0 top left). */
  const PT_KEYS = ["id", "color", "brightness", "saturation", "size", "poly sides", "ratio", "transparency", "angle", "strips", "curve", "warp", "fall speed", "gravity"];
  const PT_PRE = {
    blood: { color: "#8a0303", size: 7, "poly sides": 0, ratio: "2:3", curve: 60, warp: 25, strips: 1, "fall speed": 10, gravity: 2 },
    gore: { color: "#5c0a0a", size: 13, "poly sides": 6, ratio: "11:9", curve: 35, warp: 70, strips: 1, "fall speed": 12, gravity: 3 },
    confetti: { color: "#ffcc00", size: 8, "poly sides": 4, ratio: "16:7", angle: 30, strips: 1, "fall speed": 3, gravity: 0.3 },
    "water drop": { color: "#3fa9ff", brightness: 10, transparency: 30, size: 7, "poly sides": 0, ratio: "8:13", curve: 50, strips: 1, "fall speed": 10, gravity: 2 },
    sparks: { color: "#ffc93c", brightness: 20, size: 5, "poly sides": 4, ratio: "1:5", strips: 3, "fall speed": 6, gravity: 1 },
    dust: { color: "#b9a78f", transparency: 55, size: 9, "poly sides": 0, warp: 45, strips: 1, "fall speed": 1, gravity: 0.1 },
    rubble: { color: "#7a7166", size: 11, "poly sides": 5, warp: 55, curve: 15, strips: 1, "fall speed": 14, gravity: 4 },
    /* a minus fall speed goes up: smoke and bubbles float, fire sparks pop up and then fall */
    smoke: { color: "#8c8c8c", brightness: 10, transparency: 60, size: 14, "poly sides": 0, warp: 40, strips: 1, "fall speed": -3, gravity: -0.1 },
    "fire sparks": { color: "#ff7a1a", brightness: 20, size: 4, "poly sides": 4, ratio: "1:3", strips: 2, "fall speed": -9, gravity: 1.3 },
    bubbles: { color: "#7cc4f0", brightness: 10, transparency: 40, size: 9, "poly sides": 0, strips: 1, "fall speed": -4, gravity: -0.15 },
    tears: { color: "#7cc8ff", brightness: 10, transparency: 20, size: 5, "poly sides": 0, ratio: "2:3", curve: 50, strips: 1, "fall speed": 6, gravity: 1.5 },
    "sweat drop": { color: "#b8e6ff", brightness: 15, transparency: 25, size: 4, "poly sides": 0, ratio: "3:4", curve: 50, strips: 1, "fall speed": 4, gravity: 1 },
  };
  let PT = [];
  let PTS = {},
    PTB = [],
    PT_LAST = "";
  const ptList = () => PT.map((p, k) => [p.id, "part " + (k + 1) + (/^p_/.test(p.id) ? "" : " (" + p.id + ")")]);
  /* an empty particle box means the particle that “only for all particles that have id” is on right now */
  const ptCur = (util) => (util && util.thread && util.thread.flPtCur) || "";
  const ptId = (id, util) => (id === "" || id == null ? ptCur(util) : String(id));
  const ptGet = (id, util) => PT.find((p) => p.id === ptId(id, util)) || null;
  const ptN = (p, k, d) => (p[k] === "" || p[k] == null || isNaN(+p[k]) ? d : +p[k]);
  const ptClamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function ptHash(s) {
    let q = 2166136261;
    for (const ch of String(s)) q = Math.imul(q ^ ch.charCodeAt(0), 16777619) >>> 0;
    return q;
  }
  function ptRng(seed) {
    let q = seed >>> 0 || 1;
    return () => ((q = (q * 1664525 + 1013904223) >>> 0), q / 4294967296);
  }
  /* how wide and tall the shape is, from the ratio (the longer side is 1); old particles may still have width / height */
  function ptWH(p) {
    if (p.ratio == null && (p.width != null || p.height != null)) return [ptN(p, "width", 100) / 100, ptN(p, "height", 100) / 100];
    const m = /^\s*(-?[\d.]+)\s*:\s*(-?[\d.]+)\s*$/.exec(str(p.ratio)),
      a = m ? Math.max(0.01, Math.abs(+m[1])) : 1,
      b = m ? Math.max(0.01, Math.abs(+m[2])) : 1,
      M = Math.max(a, b);
    return [a / M, b / M];
  }
  function ptSettings(v) {
    const p = {};
    PT_KEYS.forEach((k, j) => (p[k] = v[j] == null ? "" : typeof v[j] === "object" ? "" : v[j]));
    if (String(p.id).trim() === "") p.id = "p_" + ptHash(JSON.stringify(PT_KEYS.slice(1).map((k) => p[k]))).toString(36);
    p.id = String(p.id).trim();
    return p;
  }
  /* colour: a hex colour (#8a0303) or a number like Scratch's colour (0 to 100 goes round the rainbow: 0 is red);
     brightness and saturation from -100 to 100 change it, 0 leaves it */
  function ptColor(p) {
    const c = str(p.color).trim();
    let H, S, L;
    if (/^#?[0-9a-f]{6}$/i.test(c)) {
      const n = parseInt(c.replace("#", ""), 16),
        r = (n >> 16) / 255,
        g = ((n >> 8) & 255) / 255,
        b = (n & 255) / 255,
        mx = Math.max(r, g, b),
        mn = Math.min(r, g, b),
        d = mx - mn;
      L = ((mx + mn) / 2) * 100;
      S = d === 0 ? 0 : (d / (1 - Math.abs(mx + mn - 1))) * 100;
      H = d === 0 ? 0 : mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
    } else {
      H = ((((+c || 0) % 100) + 100) % 100) * 3.6;
      S = 100;
      L = 50;
    }
    S = ptClamp(S + ptN(p, "saturation", 0), 0, 100);
    L = ptClamp(L + ptN(p, "brightness", 0) / 2, 0, 100);
    return "hsl(" + ((H + 360) % 360).toFixed(1) + "," + S.toFixed(1) + "%," + L.toFixed(1) + "%)";
  }
  /* the shape around (0,0): poly sides (under 3 = round), size, ratio, curve rounds the corners, warp makes it wobbly */
  function ptPath(p, seed) {
    const r = Math.max(1, ptN(p, "size", 10)),
      n = Math.round(ptN(p, "poly sides", 4)),
      [sx, sy] = ptWH(p),
      warp = ptClamp(ptN(p, "warp", 0), 0, 100) / 100,
      round = n < 3,
      N = round ? 24 : Math.min(n, 40),
      curve = round ? 0 : ptClamp(ptN(p, "curve", 0), 0, 100) / 200,
      R = ptRng(seed == null ? ptHash(p.id) : seed),
      pts = [];
    for (let k = 0; k < N; k++) {
      const a = -Math.PI / 2 + (k * 2 * Math.PI) / N,
        rr = r * (1 + (R() * 2 - 1) * warp * 0.6);
      pts.push([Math.cos(a) * rr * sx, Math.sin(a) * rr * sy]);
    }
    const f = (q) => q[0].toFixed(2) + " " + q[1].toFixed(2),
      mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    if (curve <= 0) return "M" + pts.map(f).join(" L") + " Z";
    let d = "";
    pts.forEach((v, k) => {
      const a = mix(v, pts[(k + N - 1) % N], curve),
        b = mix(v, pts[(k + 1) % N], curve);
      d += (k ? " L" : "M") + f(a) + " Q" + f(v) + " " + f(b);
    });
    return d + " Z";
  }
  const ptStrips = (p) => ptClamp(Math.round(ptN(p, "strips", 1)), 1, 12);
  const ptGap = (p) => Math.max(1, ptN(p, "size", 10)) * ptWH(p)[1] * 0.9;
  function ptSvg(p) {
    const r = Math.max(1, ptN(p, "size", 10)) * Math.max(1, ...ptWH(p)) * 1.7,
      ns = ptStrips(p),
      gap = ptGap(p),
      W = Math.ceil(r * 2),
      Hh = Math.ceil(r * 2 + gap * (ns - 1)),
      d = ptPath(p),
      col = ptColor(p),
      op = 1 - ptClamp(ptN(p, "transparency", 0), 0, 100) / 100,
      esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
    let body = "";
    for (let s = ns - 1; s >= 0; s--)
      body += '<path d="' + d + '" fill="' + col + '" opacity="' + (op * (1 - (s / ns) * 0.7)).toFixed(3) + '" transform="translate(0 ' + (-s * gap).toFixed(2) + ") rotate(" + ptN(p, "angle", 0) + ')"/>';
    if (p.inner) {
      const q = p.inner,
        qo = 1 - ptClamp(ptN(q, "transparency", 0), 0, 100) / 100;
      body += '<path d="' + ptPath(q) + '" fill="' + ptColor(q) + '" opacity="' + qo.toFixed(3) + '" transform="scale(0.6) rotate(' + ptN(q, "angle", 0) + ')"/>';
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + Hh + '" viewBox="' + -W / 2 + " " + (-r - gap * (ns - 1)).toFixed(2) + " " + W + " " + Hh + '" data-pt="' + esc(JSON.stringify(p)) + '">' + body + "</svg>";
  }
  const ptShow = (p) => "data:image/svg+xml;utf8," + encodeURIComponent(ptSvg(p));
  function ptRaw(s) {
    s = str(s).trim();
    if (/^data:image\/svg\+xml/i.test(s)) {
      const c = s.indexOf(",");
      try {
        s = /;base64/i.test(s.slice(0, c)) ? atob(s.slice(c + 1)) : decodeURIComponent(s.slice(c + 1));
      } catch (e) {
        return "";
      }
    }
    return /^<svg[\s>]/i.test(s) ? s : "";
  }
  function ptParse(s) {
    const m = /data-pt="([^"]*)"/.exec(ptRaw(s));
    if (!m) return null;
    try {
      const o = JSON.parse(m[1].replace(/&lt;/g, "<").replace(/&quot;/g, '"').replace(/&amp;/g, "&"));
      return o && o.id ? o : null;
    } catch (e) {
      return null;
    }
  }
  function ptAdd(s) {
    const p = ptParse(s);
    if (!p) return "that is not a particle";
    const k = PT.findIndex((q) => q.id === p.id);
    if (k >= 0) PT[k] = p;
    else PT.push(p);
    PT_LAST = p.id;
    menusChanged();
    return "added part " + (PT.findIndex((q) => q.id === p.id) + 1);
  }
  let ptSpawnN = 0;
  const ptBright = (p, db) => (db ? Object.assign({}, p, { brightness: ptN(p, "brightness", 0) + db }) : p);
  /* starting over (green flag): particles placed by clicking blocks (not by a running project) go back to where
     they were put; the rest are cleared, and their scripts make them again */
  function ptReset() {
    ptSpawnN = 0;
    HBG = {};
    const keep = {};
    for (const id in PTS) {
      const s = PTS[id];
      if (s.home && ptGet(id)) keep[id] = Object.assign({}, s, { x: s.home.x, y: s.home.y, vy: 0, shown: true, falling: s.home.falling });
    }
    PTS = keep;
    PTB = [];
  }
  const ptLive = () => ST.playing; /* is the project running right now? */
  /* one frame of falling: fall speed every frame, plus gravity that keeps adding up; it stops on the ground
     (the bottom of the stage) */
  function ptStep() {
    const G = CH();
    for (const id in PTS) {
      const s = PTS[id],
        p = ptGet(id);
      if (!p || !s.shown || !s.falling) continue;
      s.y += ptN(p, "fall speed", 6) + s.vy;
      s.vy += ptN(p, "gravity", 1);
      const floor = G - Math.max(1, ptN(p, "size", 10)) * ptWH(p)[1] * (s.k || 1);
      if (s.y >= floor) {
        s.y = floor;
        s.vy = 0;
        s.falling = false;
      }
    }
    const fps = FPS(),
      W = CW();
    PTB = PTB.filter((b) => {
      b.x += b.vx;
      b.y += b.vy;
      b.vy += b.g;
      b.rot += b.vr;
      const floor = G - b.r;
      if (b.y >= floor) {
        b.y = floor;
        b.vy = 0;
        b.vx *= 0.5;
        b.vr *= 0.5;
        b.landed = true;
      }
      if (b.landed) b.life -= 1 / (fps * 1.2);
      return b.life > 0 && b.x > -W * 0.2 && b.x < W * 1.2;
    });
  }
  function ptExplode(id) {
    const s = PTS[id],
      p = ptGet(id);
    if (!s || !p || !s.shown) return;
    const r = Math.max(1, ptN(p, "size", 10)),
      R = ptRng(ptHash(id + ":" + Math.round(s.x) + ":" + Math.round(s.y))),
      n = 8 + Math.floor(R() * 7),
      g = Math.max(0.6, ptN(p, "gravity", 1)),
      /* bigger and faster particles burst wider (and it grows with the stage size) */
      base = (6 + r * (s.k || 1) * 1.5 + Math.max(0, ptN(p, "fall speed", 6)) * 0.6) * (CH() / 360);
    for (let k = 0; k < n; k++) {
      const a = R() * Math.PI * 2,
        v = base * (0.5 + R());
      PTB.push({ id, p, x: s.x, y: s.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - base * 0.5, g, k: (0.3 + R() * 0.25) * (p.vary ? 0.7 + R() * 0.6 : 1) * (s.k || 1), db: p.vary ? Math.round((R() * 2 - 1) * 25) : s.db || 0, r: r * 0.4, rot: R() * 360, vr: (R() * 2 - 1) * 25, life: 1, seed: ptHash(id) + k * 7919 });
    }
    s.shown = false;
    s.falling = false;
  }
  function ptOne(x, p, X, Y, k, alpha, rot, seed) {
    const path = new Path2D(ptPath(p, seed)),
      ns = ptStrips(p),
      gap = ptGap(p) * k,
      op = (1 - ptClamp(ptN(p, "transparency", 0), 0, 100) / 100) * alpha;
    x.fillStyle = ptColor(p);
    for (let s = ns - 1; s >= 0; s--) {
      x.save();
      x.translate(X, Y - s * gap);
      x.rotate(((ptN(p, "angle", 0) + rot) * Math.PI) / 180);
      x.scale(k, k);
      x.globalAlpha = op * (1 - (s / ns) * 0.7);
      x.fill(path);
      x.restore();
    }
    if (p.inner) ptOne(x, p.inner, X, Y, k * 0.6, alpha, rot, seed == null ? null : seed + 1);
  }
  function ptDraw(x) {
    const ids = Object.keys(PTS).filter((id) => PTS[id].shown && ptGet(id));
    if (!ids.length && !PTB.length) return false;
    x.save();
    for (const id of ids) {
      const s = PTS[id],
        p = ptGet(id);
      ptOne(x, ptBright(p, s.db), s.x, s.y, s.k || 1, 1, 0);
    }
    for (const b of PTB) ptOne(x, ptBright(b.p, b.db), b.x, b.y, b.k, Math.max(0, Math.min(1, b.life)), b.rot, b.seed);
    x.restore();
    return true;
  }
  /* touching color: looks at what the stage shows under the particle (sprites, pen and backdrop; not the other particles) */
  function ptTouchCol(id, col) {
    const s = PTS[id],
      p = PT.find((q) => q.id === id);
    const r = Scratch.renderer;
    if (!s || !s.shown || !p || !r || !r.extractColor || !r.canvas) return false;
    const cw = r.canvas.clientWidth,
      ch = r.canvas.clientHeight;
    if (!cw || !ch) return false;
    const rr = Math.max(2, Math.round(Math.max(1, ptN(p, "size", 10)) * Math.max(...ptWH(p)) * (s.k || 1)));
    let got;
    try {
      got = r.extractColor((s.x / CW()) * cw, (s.y / CH()) * ch, rr);
    } catch (e) {
      return false;
    }
    if (!got || !got.data) return false;
    const n = parseInt(str(col || "#000000").replace("#", ""), 16),
      R = n >> 16,
      G = (n >> 8) & 255,
      B = n & 255,
      d = got.data;
    for (let k = 0; k < d.length; k += 4) if (d[k + 3] > 100 && Math.abs(d[k] - R) + Math.abs(d[k + 1] - G) + Math.abs(d[k + 2] - B) < 48) return true;
    return false;
  }
  const ptState = (id, util) => PTS[ptId(id, util)] || null;
  const ptSetOpts = PT_KEYS.map((k) => [k, k]);

  /* ── Hitbox. Hitboxes are invisible polygons made from points. A points list is text: "x,y x,y x,y"
     (a point can carry an id: "x,y#id"; pieces of one hitbox are split by " | "; " ~live" keeps it warping).
     Shape blocks give points around the middle of the stage. A polygon goes: deployed (a draft, not seen) →
     turned into a hitbox (seen: particles can touch it) → saved for later (kept, not seen) or deleted.
     HB is saved with the project; the points that “make a point” joins up (HBG) start fresh at the green flag. */
  let HB = {};
  let HBG = {},
    HB_LAST = "",
    HB_N = 0;
  const hbId = (v) => str(v).trim() || HB_LAST;
  const HB_BLK = new Map(); /* make-hitbox block id → the hitbox it made */
  const hbNone = (v) => "no hitbox called “" + str(v).trim() + "”. Hitboxes: " + (Object.keys(HB).join(", ") || "none yet");
  const hbList = () => Object.keys(HB).filter((k) => HB[k].state === "hitbox").map((k) => [k, k]);
  function hbParse(s) {
    const ids = [],
      pieces = str(s)
        .split("|")
        .map((part) =>
          part
            .trim()
            .split(/\s+/)
            .map((tk) => {
              const m = /^(-?[\d.]+),(-?[\d.]+)(?:#(.+))?$/.exec(tk);
              if (!m) return null;
              if (m[3]) ids.push(m[3]);
              return [+m[1], +m[2]];
            })
            .filter(Boolean)
            /* the same point twice only counts once (chained “with point” blocks repeat points) */
            .filter((p, k, all) => all.findIndex((o) => o[0] === p[0] && o[1] === p[1]) === k),
        )
        .filter((q) => q.length);
    return { pieces, ids, live: /~live/.test(str(s)) };
  }
  const hbText = (pieces, live) => pieces.map((q) => q.map((p) => Math.round(p[0] * 10) / 10 + "," + Math.round(p[1] * 10) / 10).join(" ")).join(" | ") + (live ? " ~live" : "");
  /* block coordinates (like Scratch): 0,0 is the middle of the stage, x goes right, y goes up */
  const hbMid = () => [0, 0];
  const hbToStage = (q) => q.map((p) => [CW() / 2 + p[0], CH() / 2 - p[1]]);
  function hbReg(n, w, h, rot) {
    const [cx, cy] = hbMid(),
      q = [];
    for (let k = 0; k < n; k++) {
      const a = (rot == null ? Math.PI / 2 : rot) + (k * 2 * Math.PI) / n;
      q.push([cx + (Math.cos(a) * w) / 2, cy + (Math.sin(a) * h) / 2]);
    }
    return q;
  }
  function hbRect(w, h, round) {
    const [cx, cy] = hbMid(),
      x0 = cx - w / 2,
      y0 = cy - h / 2;
    if (!round) return [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]];
    const r = Math.min(w, h) * round,
      q = [],
      C = [[x0 + w - r, y0 + r, -90], [x0 + w - r, y0 + h - r, 0], [x0 + r, y0 + h - r, 90], [x0 + r, y0 + r, 180]];
    C.forEach(([ax, ay, a0]) => {
      for (let k = 0; k <= 4; k++) {
        const a = ((a0 + k * 22.5) * Math.PI) / 180;
        q.push([ax + Math.cos(a) * r, ay + Math.sin(a) * r]);
      }
    });
    return q;
  }
  function hbShape(kind, w, h) {
    switch (kind) {
      case "triangle": return hbReg(3, w, h);
      case "pentagon": return hbReg(5, w, h);
      case "hexagon": return hbReg(6, w, h);
      case "circle": return hbReg(24, w, h);
      case "rounded rectangle": return hbRect(w, h, 0.25);
      default: return hbRect(w, h, 0);
    }
  }
  const hbRnd = () => Math.random();
  function hbFlaw(q, f, lo, hi) {
    const [cx, cy] = q.reduce((a, p) => [a[0] + p[0] / q.length, a[1] + p[1] / q.length], [0, 0]);
    const lo2 = lo == null ? -8 : lo,
      hi2 = hi == null ? 8 : hi,
      amt = () => lo2 + hbRnd() * (hi2 - lo2),
      out = (p, d) => {
        const dx = p[0] - cx,
          dy = p[1] - cy,
          L = Math.hypot(dx, dy) || 1;
        return [p[0] + (dx / L) * d, p[1] + (dy / L) * d];
      };
    if (f === "warp" || f === "warping") return q.map((p) => out(p, amt()));
    if (f === "round" || f === "edges rounding") {
      const r = [];
      q.forEach((p, k) => {
        const a = q[(k + q.length - 1) % q.length],
          b = q[(k + 1) % q.length];
        for (const t of [0.25, 0.5, 0.75]) {
          const u = [p[0] + (a[0] - p[0]) * 0.3 * (1 - t), p[1] + (a[1] - p[1]) * 0.3 * (1 - t)],
            v = [p[0] + (b[0] - p[0]) * 0.3 * t, p[1] + (b[1] - p[1]) * 0.3 * t];
          r.push([u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t]);
        }
      });
      return r;
    }
    const r = [];
    q.forEach((p, k) => {
      const b = q[(k + 1) % q.length],
        d = amt();
      for (let s = 0; s < 6; s++) {
        const t = s / 6,
          m = [p[0] + (b[0] - p[0]) * t, p[1] + (b[1] - p[1]) * t];
        r.push(out(m, Math.sin(t * Math.PI) * d));
      }
    });
    return r;
  }
  function hbBreak(q, n, gap) {
    const xs = q.map((p) => p[0]),
      x0 = Math.min(...xs),
      x1 = Math.max(...xs),
      W = (x1 - x0 - gap * (n - 1)) / n,
      clip = (poly, x, keepRight) => {
        const r = [],
          inside = (p) => (keepRight ? p[0] >= x : p[0] <= x);
        poly.forEach((p, k) => {
          const c = poly[(k + 1) % poly.length];
          if (inside(p)) r.push(p);
          if (inside(p) !== inside(c)) {
            const t = (x - p[0]) / (c[0] - p[0]);
            r.push([x, p[1] + (c[1] - p[1]) * t]);
          }
        });
        return r;
      };
    if (!(W > 0)) return [q];
    const out = [];
    for (let k = 0; k < n; k++) {
      const a = x0 + k * (W + gap);
      const s = clip(clip(q, a, true), a + W, false);
      if (s.length >= 3) out.push(s);
    }
    return out.length ? out : [q];
  }
  function hbLiveWarp(q, t) {
    const [cx, cy] = q.reduce((a, p) => [a[0] + p[0] / q.length, a[1] + p[1] / q.length], [0, 0]);
    return q.map((p, k) => {
      const d = Math.sin(t * 1.7 + k * 2.3) * 6 + Math.sin(t * 2.9 + k) * 3,
        dx = p[0] - cx,
        dy = p[1] - cy,
        L = Math.hypot(dx, dy) || 1;
      return [p[0] + (dx / L) * d, p[1] + (dy / L) * d];
    });
  }
  /* the pieces of a hitbox as they are right now, on the stage (canvas pixels); a live one keeps changing */
  function hbNow(hb) {
    const P = hbParse(hb.pts);
    if (!P.live) return P.pieces.map(hbToStage);
    const t = ST.frame / FPS();
    return P.pieces.map((q) => hbToStage(hbLiveWarp(q, t)));
  }
  function hbInside(q, x, y) {
    let c = false;
    for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
      const [xi, yi] = q[i],
        [xj, yj] = q[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  function hbEdgeDist(q, x, y) {
    let d = Infinity;
    q.forEach((a, k) => {
      const b = q[(k + 1) % q.length],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      d = Math.min(d, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
    });
    return d;
  }
  /* is a point (with a radius) touching this hitbox? only real hitboxes count, not drafts or saved ones */
  function hbTouch(id, x, y, r) {
    const hb = HB[id];
    if (!hb || hb.state !== "hitbox") return false;
    return hbNow(hb).some((q) => hbInside(q, x, y) || hbEdgeDist(q, x, y) <= (r || 0));
  }
  /* is a sprite touching this hitbox? Pixel-exact, like Scratch's own touching: the stage points that are inside
     both the hitbox and the sprite's box are checked against the sprite's drawn pixels. A hidden sprite touches nothing. */
  const HB_HIT = new Set(); /* hitboxes a sprite was found touching on this frame (drawn red) */
  function hbSpriteTouch(id, target) {
    const hb = HB[id],
      r = Scratch.renderer;
    if (!hb || hb.state !== "hitbox" || !r || !target || !target.visible || target.drawableID == null) return false;
    const d = r._allDrawables && r._allDrawables[target.drawableID];
    if (!d) return false;
    let b;
    try {
      b = r.getBounds(target.drawableID);
    } catch (e) {
      return false;
    }
    if (!b) return false;
    d.updateCPURenderAttributes();
    const v = [0, 0, 0];
    /* the hitbox in block coordinates (0,0 in the middle, y up), like the sprite */
    for (const q of hbNow(hb).map((s) => s.map((p) => [p[0] - CW() / 2, CH() / 2 - p[1]]))) {
      const xs = q.map((p) => p[0]),
        ys = q.map((p) => p[1]),
        x0 = Math.max(b.left, Math.min(...xs)),
        x1 = Math.min(b.right, Math.max(...xs)),
        y0 = Math.max(b.bottom, Math.min(...ys)),
        y1 = Math.min(b.top, Math.max(...ys));
      if (x0 > x1 || y0 > y1) continue;
      /* one point per stage pixel; a very big overlap is checked a bit more coarsely so it stays fast */
      const step = Math.max(1, Math.sqrt(((x1 - x0 + 1) * (y1 - y0 + 1)) / 40000));
      for (let y = y0; y <= y1; y += step)
        for (let x = x0; x <= x1; x += step) {
          if (!hbInside(q, x, y)) continue;
          v[0] = x;
          v[1] = y;
          if (d.isTouching(v)) return true;
        }
    }
    return false;
  }
  function hbMake(id, pts, state) {
    id = str(id).trim() || "hitbox " + ++HB_N;
    HB[id] = { pts, state, vis: HB[id] ? HB[id].vis : false };
    HB_LAST = id;
    menusChanged();
    return id;
  }
  /* every hitbox (not drafts or saved ones) is drawn faintly on the stage: green, red while a particle or a sprite touches it.
     They are not drawn in a packaged project (like the studio leaves them out of downloaded videos). */
  function hbDraw(x) {
    if (runtime.isPackaged) return false;
    const ids = Object.keys(HB).filter((k) => HB[k].state === "hitbox");
    if (!ids.length) return false;
    x.save();
    x.lineWidth = 1.5;
    x.font = "bold 11px sans-serif";
    x.textAlign = "left";
    x.textBaseline = "alphabetic";
    for (const id of ids) {
      const hit = HB_HIT.has(id) || Object.keys(PTS).some((pid) => {
          const s = PTS[pid],
            p = PT.find((q) => q.id === pid);
          return s.shown && p && hbTouch(id, s.x, s.y, Math.max(1, ptN(p, "size", 10)) * (s.k || 1));
        }),
        col = hit ? "#ff3b3b" : "#2fd36b";
      hbNow(HB[id]).forEach((q, pi) => {
        x.beginPath();
        q.forEach((p, k) => (k ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])));
        x.closePath();
        x.globalAlpha = 0.2;
        x.fillStyle = col;
        x.fill();
        x.globalAlpha = 1;
        x.setLineDash([5, 4]);
        x.strokeStyle = col;
        x.stroke();
        x.setLineDash([]);
        if (q.length <= 12)
          q.forEach((p, k) => {
            x.fillStyle = col;
            x.beginPath();
            x.arc(p[0], p[1], 3, 0, Math.PI * 2);
            x.fill();
            x.lineWidth = 3;
            x.strokeStyle = "#0009";
            x.strokeText(String(k + 1), p[0] + 4, p[1] - 4);
            x.fillStyle = "#fff";
            x.fillText(String(k + 1), p[0] + 4, p[1] - 4);
            x.lineWidth = 1.5;
          });
        if (!pi) {
          const top = q.reduce((a, p) => (p[1] < a[1] ? p : a), q[0]);
          x.fillStyle = col;
          x.fillText(id, top[0] - x.measureText(id).width / 2, Math.max(12, top[1] - 8));
        }
      });
    }
    x.restore();
    return true;
  }
  function hbSvg(hb, id) {
    const P = hbNow(hb),
      all = P.flat(),
      xs = all.map((p) => p[0]),
      ys = all.map((p) => p[1]),
      x0 = Math.min(...xs) - 4,
      y0 = Math.min(...ys) - 4,
      W = Math.max(...xs) - x0 + 4,
      Hh = Math.max(...ys) - y0 + 4;
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + Math.ceil(W) + '" height="' + Math.ceil(Hh) + '" viewBox="' + x0 + " " + y0 + " " + W + " " + Hh + '" data-hitbox="' + str(id).replace(/[&"<]/g, "") + '">' +
      P.map((q) => '<polygon points="' + q.map((p) => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ") + '" fill="#2fd36b" fill-opacity="0.25" stroke="#2fd36b" stroke-width="1.5" stroke-dasharray="5 4"/>').join("") +
      "</svg>"
    );
  }

  /* ── drawing the layer: once a frame after the scripts ran ── */
  let ovlHad = false;
  function ovlDraw() {
    if (!PT.length && !Object.keys(HB).length && !ovlHad) return;
    const x = ovlCanvas();
    if (!x) return;
    const cv = OVL.cv,
      W = CW(),
      H = CH(),
      k = 2; /* drawn at twice the stage size so it stays sharp when the stage is shown bigger */
    if (cv.width !== W * k || cv.height !== H * k) {
      cv.width = W * k;
      cv.height = H * k;
    }
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, cv.width, cv.height);
    x.setTransform(k, 0, 0, k, 0, 0);
    const a = ptDraw(x),
      b = hbDraw(x);
    ovlHad = a || b;
  }
