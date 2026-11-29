
  /* ── what compiled scripts call (runtime.flameyStudio) ── */
  const API = {
    truthy: bkTruthy,
    once(id) {
      if (ST.done.has(id)) return false;
      ST.done.add(id);
      return true;
    },
    ptOnly(prefix) {
      const pre = str(prefix).trim().toLowerCase();
      return PT.filter((p) => p.id.toLowerCase().startsWith(pre)).map((p) => p.id);
    },
    ptHas: (id) => !!PT.find((p) => p.id === id),
  };
  runtime.flameyStudio = API;

  /* ── compiled blocks: the control blocks become real JavaScript, so try can catch, break / continue loop leave
     the nearest loop, and fast really doesn't wait. (When PenguinMod runs a script without compiling it, the
     functions in the block table above are used instead.) ── */
  const IR = {};
  const JS = {};
  const sub = (g, b, n) => g.descendSubstack(b, n);
  const inp = (g, b, n) => g.descendInputOfBlock(b, n);
  const fastDepth = (c) => c.flFast || 0;
  /* a loop waits a frame before every round but the first, so continue loop still waits */
  const loopTop = (c, y) => {
    c.source += `if (${y}) {\n`;
    c.yieldLoop();
    c.source += `}\n${y} = true;\n`;
  };
  const fastGuard = (c, n) => {
    if (fastDepth(c)) c.source += `if (++${n} > 10000) break;\n`;
  };
  const ifBlock = (name) => {
    IR[name] = (g, b) => ({ kind: "stack", cond: inp(g, b, "A1"), s1: sub(g, b, "SUBSTACK") });
    JS[name] = (node, c, im) => {
      c.source += `if (${c.descendInput(node.cond).asBoolean()}) {\n`;
      c.descendStack(node.s1, new im.Frame(false));
      c.source += `}\n`;
    };
  };
  ifBlock("if");
  ifBlock("whenif");
  IR.because = (g, b) => ({ kind: "stack", cond: inp(g, b, "A1"), s1: sub(g, b, "SUBSTACK"), s2: sub(g, b, "SUBSTACK2") });
  JS.because = (node, c, im) => {
    c.source += `if (runtime.flameyStudio.truthy(${c.descendInput(node.cond).asUnknown()})) {\n`;
    c.descendStack(node.s1, new im.Frame(false));
    c.source += `} else {\n`;
    c.descendStack(node.s2, new im.Frame(false));
    c.source += `}\n`;
  };
  IR.doonce = (g, b) => ({ kind: "stack", id: b.id, s1: sub(g, b, "SUBSTACK") });
  JS.doonce = (node, c, im) => {
    c.source += `if (runtime.flameyStudio.once(${JSON.stringify(node.id)})) {\n`;
    c.descendStack(node.s1, new im.Frame(false));
    c.source += `}\n`;
  };
  IR.fast = (g, b) => ({ kind: "stack", s1: sub(g, b, "SUBSTACK") });
  JS.fast = (node, c, im) => {
    const was = c.isWarp;
    c.isWarp = true;
    c.flFast = fastDepth(c) + 1;
    c.source += `{\n`;
    c.descendStack(node.s1, new im.Frame(false));
    c.source += `}\n`;
    c.flFast--;
    c.isWarp = was;
  };
  IR.trycatch = (g, b) => ({ kind: "stack", s1: sub(g, b, "SUBSTACK"), s2: sub(g, b, "SUBSTACK2"), s3: sub(g, b, "SUBSTACK3") });
  JS.trycatch = (node, c, im) => {
    const f = c.localVariables.next();
    c.source += `var ${f} = false;\nthread.flTry = (thread.flTry || 0) + 1;\ntry {\n`;
    c.descendStack(node.s1, new im.Frame(false));
    c.source += `} catch (${f}_e) {\n${f} = true;\n} finally {\nthread.flTry--;\n}\n`;
    c.source += `if (${f}) {\n`;
    c.descendStack(node.s2, new im.Frame(false));
    c.source += `} else {\n`;
    c.descendStack(node.s3, new im.Frame(false));
    c.source += `}\n`;
  };
  const loopIR = (cond) => (g, b) => {
    g.script.yields = true;
    return { kind: "stack", cond: cond ? inp(g, b, "A1") : null, s1: sub(g, b, "SUBSTACK") };
  };
  IR.loop = loopIR(false);
  JS.loop = (node, c, im) => {
    const y = c.localVariables.next(),
      n = c.localVariables.next();
    c.source += `var ${y} = false;\nvar ${n} = 0;\nwhile (true) {\n`;
    loopTop(c, y);
    fastGuard(c, n);
    c.descendStack(node.s1, new im.Frame(true, "flamey.loop"));
    c.source += `}\n`;
  };
  IR.looptill = loopIR(true);
  IR.whileloop = loopIR(true);
  const condLoop = (stopWhen) => (node, c, im) => {
    const y = c.localVariables.next(),
      n = c.localVariables.next();
    c.source += `var ${y} = false;\nvar ${n} = 0;\nwhile (true) {\n`;
    loopTop(c, y);
    fastGuard(c, n);
    c.source += `if (${stopWhen ? "" : "!"}(${c.descendInput(node.cond).asBoolean()})) break;\n`;
    c.descendStack(node.s1, new im.Frame(true, "flamey.loop"));
    c.source += `}\n`;
  };
  JS.looptill = condLoop(true);
  JS.whileloop = condLoop(false);
  IR.looptimes = (g, b) => {
    g.script.yields = true;
    return { kind: "stack", times: inp(g, b, "A1"), s1: sub(g, b, "SUBSTACK") };
  };
  JS.looptimes = (node, c, im) => {
    const i = c.localVariables.next(),
      t = c.localVariables.next();
    c.source += `var ${t} = Math.round(${c.descendInput(node.times).asNumber()});\nfor (var ${i} = 0; ${i} < ${t}; ${i}++) {\n`;
    if (!fastDepth(c)) {
      /* all the rounds run one after the other; it takes a breath every 500 rounds so a huge number can't freeze the page */
      c.source += `if (${i} > 0 && ${i} % 500 === 0) {\n`;
      c.yieldNotWarp();
      c.source += `}\n`;
    }
    c.descendStack(node.s1, new im.Frame(true, "flamey.loop"));
    c.source += `}\n`;
  };
  IR.waittill = (g, b) => {
    g.script.yields = true;
    return { kind: "stack", cond: inp(g, b, "A1") };
  };
  JS.waittill = (node, c) => {
    if (fastDepth(c)) return; /* inside fast it checks once and goes on */
    c.resetVariableInputs();
    c.source += `while (!(${c.descendInput(node.cond).asBoolean()})) {\n`;
    c.yieldStuckOrNotWarp();
    c.source += `}\n`;
  };
  const exitLoop = (word) => (node, c) => {
    if (c.currentFrame && c.currentFrame.importantData.containedByLoop) c.source += word + ";\n";
    else if (c.compatBranchInfo) c.source += `${word} ${c.compatBranchInfo.label};\n`;
    /* outside any loop it just ends the script */ else if (c.isProcedure) c.source += "return;\n";
    else c.retire();
  };
  IR.breakloop = () => ({ kind: "stack" });
  IR.contloop = () => ({ kind: "stack" });
  JS.breakloop = exitLoop("break");
  JS.contloop = exitLoop("continue");
  IR.ptonly = (g, b) => ({ kind: "stack", pre: inp(g, b, "A1"), s1: sub(g, b, "SUBSTACK") });
  JS.ptonly = (node, c, im) => {
    const ids = c.localVariables.next(),
      k = c.localVariables.next(),
      was = c.localVariables.next();
    c.source += `var ${ids} = runtime.flameyStudio.ptOnly(${c.descendInput(node.pre).asString()});\nvar ${was} = thread.flPtCur;\ntry {\n`;
    c.source += `for (var ${k} = 0; ${k} < ${ids}.length; ${k}++) {\nif (!runtime.flameyStudio.ptHas(${ids}[${k}])) continue;\nthread.flPtCur = ${ids}[${k}];\n`;
    c.descendStack(node.s1, new im.Frame(true, "flamey.loop"));
    c.source += `}\n} finally {\nthread.flPtCur = ${was};\n}\n`;
  };
  IR.ifelse = (g, b) => ({ kind: "input", cond: inp(g, b, "A1"), a: inp(g, b, "A2"), b: inp(g, b, "A3") });
  JS.ifelse = (node, c, im) => new im.TypedInput(`(${c.descendInput(node.cond).asBoolean()} ? ${c.descendInput(node.a).asUnknown()} : ${c.descendInput(node.b).asUnknown()})`, im.TYPE_UNKNOWN);
  const COMPILED = { control: ["if", "whenif", "because", "doonce", "fast", "trycatch", "loop", "looptill", "whileloop", "looptimes", "waittill", "breakloop", "contloop"], particles: ["ptonly"], operators: ["ifelse"] };

  /* ── categories, in the studio's order ── */
  const CATS = [
    ["watch", "flameyWatch", "Watch video", "#59c059"],
    ["settings", "flameySettings", "Settings", "#ff0000"],
    ["operators", "flameyOperators", "Flamey Operators", "#59c059"],
    ["control", "flameyControl", "Flamey Control", "#ffab19"],
    ["keep", "flameyKeep", "Keep", KEEPC],
    ["commands", "flameyCommands", "Commands", EVC],
    ["function", "flameyFunction", "Function", "#2bb0a6"],
    ["rigs", "flameyRigs", "Rigs", "#ff5a2a"],
    ["audio", "flameyAudio", "Audio", "#855cd6"],
    ["looks", "flameyLooks", "Flamey Looks", "#9966ff"],
    ["particles", "flameyParticles", "Particles", "#8a0303"],
    ["hitbox", "flameyHitbox", "Hitbox", "#9966ff"],
    ["files", "flameyFiles", "Files", "#2b8a3e"],
    ["edit", "flameyEdit", "Edit video", "#4c97ff"],
    ["variables", "flameyVariables", "Flamey Variables", "#ff8c1a"],
  ];
  const darker = (hex, k) => {
    const n = parseInt(hex.slice(1), 16),
      f = (c) => Math.max(0, Math.min(255, Math.round(c * k)));
    return "#" + [n >> 16, (n >> 8) & 255, n & 255].map((c) => f(c).toString(16).padStart(2, "0")).join("");
  };
  const icon = (col, ch) =>
    "data:image/svg+xml;utf8," +
    encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="18" fill="' + col + '" stroke="' + darker(col, 0.75) + '" stroke-width="2"/><text x="20" y="27" text-anchor="middle" font-size="20" font-family="sans-serif" fill="#fff">' + ch + "</text></svg>");
  const ICONS = { watch: "▶", settings: "⚙", operators: "+", control: "⟳", keep: "📌", commands: "📣", function: "ƒ", rigs: "🦴", audio: "🎙", looks: "👁", particles: "🩸", hitbox: "⬠", files: "📁", edit: "✎", variables: "📦" };

  /* what each category keeps in the project file */
  const SAVE = {
    particles: {
      serialize: () => ({ particles: PT, last: PT_LAST }),
      deserialize: (d) => {
        PT = Array.isArray(d && d.particles) ? d.particles : [];
        PT_LAST = (d && d.last) || (PT.length ? PT[PT.length - 1].id : "");
        PTS = {};
        PTB = [];
      },
    },
    hitbox: {
      serialize: () => ({ hitboxes: HB, last: HB_LAST }),
      deserialize: (d) => {
        HB = (d && d.hitboxes && typeof d.hitboxes === "object" && d.hitboxes) || {};
        HB_LAST = (d && d.last) || "";
        HB_N = Object.keys(HB).reduce((m, k) => Math.max(m, +(/^hitbox (\d+)$/.exec(k) || [0, 0])[1]), 0);
      },
    },
    files: {
      serialize: () => ({ files: FILES.map(({ buf, bad, ...f }) => f) }),
      deserialize: (d) => {
        FILES = Array.isArray(d && d.files) ? d.files : [];
      },
    },
    variables: {
      serialize: () => ({ vars: ST.vars }),
      deserialize: (d) => {
        ST.vars = (d && d.vars && typeof d.vars === "object" && d.vars) || {};
      },
    },
  };

  /* the value of a menu's “no selected …” item (scratch-blocks can't show an item whose value is empty); blocks get "" */
  const NONE = "_none_";
  const TYPES = { rep: BT.REPORTER, bool: BT.BOOLEAN, list: BT.REPORTER, cmd: BT.COMMAND, cap: BT.COMMAND, hat: BT.HAT, event: BT.EVENT, c: BT.CONDITIONAL, c2: BT.CONDITIONAL, c3: BT.CONDITIONAL };
  function makeExtension(cat, id, name, col) {
    const blocks = BL.filter((b) => b.cat === cat);
    const menus = {};
    const ext = {};
    const info = blocks.map((b) => {
      const args = {};
      const names = b.a.map((a, i) => "A" + (i + 1));
      b.a.forEach((a, i) => {
        const [type, def, opts, ph] = a,
          an = names[i];
        /* a number box that starts empty stays empty (PenguinMod would show and send 0, and empty means
           something else in some blocks, like fall speed in particle maker) */
        if (type === "num") args[an] = def === "" ? { type: AT.STRING, defaultValue: "" } : { type: AT.NUMBER, defaultValue: def };
        else if (type === "str" || type === "text") args[an] = { type: AT.STRING, defaultValue: def };
        else if (type === "bool") args[an] = { type: AT.BOOLEAN };
        else if (type === "col") args[an] = { type: AT.COLOR, defaultValue: def };
        else if (type === "menu") {
          const mn = "m_" + b.op + "_" + i;
          if (typeof opts === "function") {
            /* a menu that follows what is saved; empty means “the current one” like in the studio */
            const fn = "_menu_" + mn;
            ext[fn] = () => {
              const items = opts().map(([v, t]) => ({ text: String(t), value: String(v) }));
              const p = typeof ph === "function" ? ph() : ph;
              return items.length ? (p ? [{ text: p, value: NONE }].concat(items) : items) : [{ text: p || "none", value: NONE }];
            };
            menus[mn] = { acceptReporters: true, items: fn };
          } else menus[mn] = { acceptReporters: false, items: opts.map(([v, t]) => ({ text: String(t), value: String(v) })) };
          args[an] = { type: AT.STRING, menu: mn, defaultValue: typeof opts === "function" && def === "" ? NONE : def };
        }
      });
      const text = b.tpl.replace(/%(\d+)/g, (m, n) => "[A" + n + "]");
      const o = { opcode: b.op, blockType: TYPES[b.shape], text, arguments: args, disableMonitor: true };
      if (b.shape === "c2" || b.shape === "c3") {
        o.branchCount = b.shape === "c2" ? 2 : 3;
        o.text = [text].concat(b.mids || [], b.bot ? [b.bot] : []);
      }
      if (b.shape === "c") o.branchCount = 1;
      if (b.shape === "cap") o.isTerminal = true;
      if (b.shape === "list" && SHAPE.SQUARE) o.blockShape = SHAPE.SQUARE;
      if (b.shape === "hat" || b.shape === "event") o.isEdgeActivated = !!b.edge;
      if (b.col && b.col !== col) {
        o.color1 = b.col;
        o.color2 = darker(b.col, 0.88);
        o.color3 = darker(b.col, 0.75);
      }
      /* the block's function: inputs in order, true/false slots turned into true/false; a failure goes to onFail */
      ext[b.op] = function (args2, util) {
        const v = names.map((n, i) => (b.a[i][0] === "bool" ? Cast.toBoolean(args2[n]) : args2[n] === NONE ? "" : args2[n]));
        const th = util.thread;
        let r;
        try {
          r = b.run(v, util, args2);
        } catch (e) {
          return onFail(e, util, false, th);
        }
        if (r && typeof r.then === "function") return r.then((x) => x, (e) => onFail(e, util, true, th));
        /* commands give nothing back (the studio shows their message in its log) */
        if (b.shape === "cmd" || b.shape === "cap") return;
        return r;
      };
      return o;
    });
    class Ext {
      getInfo() {
        return { id, name, color1: col, color2: darker(col, 0.88), color3: darker(col, 0.75), menuIconURI: icon(col, ICONS[cat] || "•"), blocks: info, menus };
      }
    }
    Object.assign(Ext.prototype, ext);
    if (SAVE[cat]) Object.assign(Ext.prototype, SAVE[cat]);
    const inst = new Ext();
    if (COMPILED[cat] && runtime.registerCompiledExtensionBlocks) {
      const ir = {},
        js = {};
      COMPILED[cat].forEach((op) => {
        ir[op] = IR[op];
        js[op] = JS[op];
      });
      runtime.registerCompiledExtensionBlocks(id, { ir, js });
    }
    Scratch.extensions.register(inst);
  }
  CATS.forEach((c) => makeExtension(...c));
  /* in editor: once now that the blocks are here */
  setTimeout(() => runtime._hats.flameyEdit_ineditor && runtime.startHats("flameyEdit_ineditor"), 0);
})(Scratch);
