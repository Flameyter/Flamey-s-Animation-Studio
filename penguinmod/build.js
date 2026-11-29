/* Makes penguinmod/flameys-animation-studio.js from the parts in penguinmod/src.
   The word list for the “seperate” block is taken from the studio itself (index.html), so the two always match.
   Run: node penguinmod/build.js */
const fs = require("fs");
const path = require("path");

const here = __dirname;
const html = fs.readFileSync(path.join(here, "..", "index.html"), "utf8");
const m = /const BKW = new Map\(\);\s*"([^"]*)"\.split\(" "\)/.exec(html);
if (!m) throw new Error("couldn't find the word list (BKW) in index.html");
const words = m[1];

const parts = fs
  .readdirSync(path.join(here, "src"))
  .filter((f) => /^\d\d-.*\.js$/.test(f))
  .sort()
  .map((f) => fs.readFileSync(path.join(here, "src", f), "utf8"));

/* the word list goes right after the first part (inside the extension's function) */
const out = parts[0] + "\n  /* the 20,000 most common English words, most common first (from the studio) */\n  const BKW_TEXT = " + JSON.stringify(words) + ";\n" + parts.slice(1).join("");
const file = path.join(here, "flameys-animation-studio.js");
fs.writeFileSync(file, out);
console.log("made " + path.relative(process.cwd(), file) + " (" + Math.round(out.length / 1024) + " KB, " + words.split(" ").length + " words)");
