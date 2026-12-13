/* Copies the studio's Instructions page (index.html) into help.js, so Flamey Helper knows the studio without
   internet. Run before building: node build-help.js */
const fs = require("fs"),
  path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const a = html.indexOf('<div class="v v-instructions"'),
  b = html.indexOf('<div class="v v-', a + 10);
const part = html.slice(a, b > a ? b : undefined);
const ent = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " ", rarr: "→", larr: "←", times: "×" };
const plain = (s) => s.replace(/<[^>]+>/g, "").replace(/&(\w+|#\d+);/g, (m, k) => ent[k] || (k[0] === "#" ? String.fromCodePoint(+k.slice(1)) : m)).replace(/\s+/g, " ").trim();
const out = [];
part.split("<details").slice(1).forEach((d) => {
  const sm = d.match(/<summary[^>]*>([\s\S]*?)<\/summary>/);
  if (!sm) return;
  const sec = plain(sm[1]);
  const re = /<li[^>]*>([\s\S]*?)<\/li>|<div class="lbl"[^>]*>([\s\S]*?)<\/div>/g;
  let m;
  while ((m = re.exec(d))) {
    const raw = m[1] || m[2] || "",
      t = plain(raw),
      lead = (raw.match(/<b>([\s\S]*?)<\/b>/) || [])[1];
    if (t.length > 8) out.push({ s: sec, t, b: lead ? plain(lead) : "" });
  }
});
const ver = (html.match(/id="studiover">Version ([0-9.]+)/) || [])[1] || "";
fs.writeFileSync(path.join(__dirname, "help.js"), "window.FH_HELP = " + JSON.stringify({ version: ver, rows: out }) + ";\n");
console.log("help.js:", out.length, "lines from", new Set(out.map((r) => r.s)).size, "sections, studio", ver);
