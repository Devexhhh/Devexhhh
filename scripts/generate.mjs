// Renders the profile README's images into assets/: one dithered banner and a
// few panels, all animated SVG (CSS + SMIL, since a README image runs no script).
// Type: Sinistre for the name, Geom for headings, Funnel Display for text, Geist Mono for labels; every
// glyph is converted to a path from the bundled fonts, so nothing depends on what
// the viewer has installed. Icons: Simple Icons (CC0).
// Live numbers come from the GitHub GraphQL API (GITHUB_TOKEN or GH_TOKEN);
// without a token the last snapshot in data/stats.json is reused.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const OUT = path.join(root, "assets");
const DATA = path.join(root, "data", "stats.json");
const LOGIN = "Devexhhh";

const { default: sharp } = await import("sharp");
const { default: opentype } = await import("opentype.js");
const SI = await import("simple-icons");
const font = (file) => opentype.loadSync(path.join(here, "fonts", file));
const FONTS = {
  "Geom/400": font("CMGeom-Regular.ttf"),
  "Sinistre/400": font("Sinistre-Regular.ttf"),
  "Funnel/300": font("FunnelDisplay-Light.ttf"),
  "Funnel/400": font("FunnelDisplay-Regular.ttf"),
  "Funnel/500": font("FunnelDisplay-Medium.ttf"),
  "Funnel/600": font("FunnelDisplay-SemiBold.ttf"),
  "Mono/400": font("GeistMono-Regular.ttf"),
  "Mono/500": font("GeistMono-Medium.ttf"),
};
const GEOM = "Geom";
const SINISTRE = "Sinistre";
const FUNNEL = "Funnel";
const MONO = "Mono";
const pick = (family, weight = 400) => {
  const f = FONTS[`${family}/${weight}`];
  if (!f) throw new Error(`no font for ${family} ${weight}`);
  return f;
};

/* ------------------------------------------------------------------ colour */

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

const oklabToRgb = ([L, a, b]) => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((c) => Math.round(clamp(toGamma(clamp(c))) * 255));
};
const rgbToOklab = (rgb) => {
  const [r, g, b] = rgb.map((c) => toLinear(c / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};
const oklch = (L, C, h) => oklabToRgb([L, C * Math.cos((h * Math.PI) / 180), C * Math.sin((h * Math.PI) / 180)]);
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const css = ([r, g, b]) => `rgb(${r},${g},${b})`;
/** `share`% of a mixed into b, in Oklab (like CSS color-mix in oklab). */
const mix = (a, share, b) => {
  const A = rgbToOklab(a);
  const B = rgbToOklab(b);
  const t = share / 100;
  return oklabToRgb(A.map((v, i) => v * t + B[i] * (1 - t)));
};

// Dark only: dvxh.space's blue-black tokens and dithercn's dark accents.
const C = {
  paper: "#04060b",
  fg: "#e8eaf0",
  fg2: "#8a91a3",
  fg3: "#585f73",
  line: "#1e2435",
};
const toHex = (rgb) => `#${rgb.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
Object.assign(C, {
  blue: toHex(oklch(0.72, 0.14, 240)),
  purple: toHex(oklch(0.7, 0.18, 304)),
  green: toHex(oklch(0.78, 0.17, 152)),
  pink: toHex(oklch(0.74, 0.17, 354)),
  orange: toHex(oklch(0.79, 0.15, 62)),
  red: toHex(oklch(0.68, 0.2, 25)),
  grey: toHex(oklch(0.66, 0, 0)),
  gold: toHex(oklch(0.84, 0.15, 88)),
});

/** Paper, four deepening tints, then the colour: dithercn's marble ramp. */
const ramp = (paper, color) => [paper, mix(color, 10, paper), mix(color, 22, paper), mix(color, 40, paper), mix(color, 65, paper), color];

/* ------------------------------------------------------------- dithering */

const BAYER = (() => {
  const size = 8;
  const t = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let rank = 0;
      for (let bit = 1; bit < size; bit *= 2) {
        const xb = Math.floor(x / bit) % 2;
        const yb = Math.floor(y / bit) % 2;
        rank = rank * 4 + 2 * ((xb + yb) % 2) + yb;
      }
      t[y * size + x] = (rank + 0.5) / 64;
    }
  return t;
})();
const threshold = (gx, gy) => BAYER[(gy & 7) * 8 + (gx & 7)];
const level = (tone, n, thr) => {
  const v = clamp(tone) * (n - 1);
  const i = Math.floor(v);
  return Math.min(n - 1, i + (v - i > thr ? 1 : 0));
};

const canvas = (w, h, bg) => {
  const data = new Uint8Array(w * h * 4);
  if (bg) for (let i = 0; i < w * h; i++) data.set([...bg, 255], i * 4);
  return { w, h, data };
};
const rect = (cv, x, y, w, h, rgb) => {
  x = Math.round(x);
  y = Math.round(y);
  for (let yy = Math.max(0, y); yy < Math.min(cv.h, y + h); yy++)
    for (let xx = Math.max(0, x); xx < Math.min(cv.w, x + w); xx++) cv.data.set([...rgb, 255], (yy * cv.w + xx) * 4);
};

/**
 * Dither a tone field into a box. `tone(u, v, i, j)` gets the cell's position
 * across the box (0..1) and its cell index; returning null leaves it alone.
 * With `skipPaper`, cells that land on the first colour stay untouched.
 */
const dither = (cv, { x = 0, y = 0, w = cv.w, h = cv.h, cell, palette, tone, skipPaper = false, skipBelow = skipPaper ? 1 : 0 }) => {
  const cols = Math.ceil(w / cell);
  const rows = Math.ceil(h / cell);
  const gx0 = Math.round(x / cell);
  const gy0 = Math.round(y / cell);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const t = tone((i + 0.5) / cols, (j + 0.5) / rows, i, j);
      if (t == null) continue;
      const k = level(t, palette.length, threshold(gx0 + i, gy0 + j));
      if (k < skipBelow) continue;
      rect(cv, x + i * cell, y + j * cell, cell, cell, palette[k]);
    }
};

/* ------------------------------------------------------------------ noise */

const hash = (x, y, s) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const vnoise = (x, y, s) => {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi, s);
  const b = hash(xi + 1, yi, s);
  const c = hash(xi, yi + 1, s);
  const d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
const fbm = (x, y, s = 0) => {
  let sum = 0;
  let amp = 0.5;
  for (let o = 0; o < 5; o++) {
    sum += amp * vnoise(x, y, s + o * 17);
    // rotate a little each octave so the grid never lines up
    const nx = 1.6 * x + 1.2 * y;
    y = -1.2 * x + 1.6 * y;
    x = nx;
    amp *= 0.5;
  }
  return sum;
};

/** Domain-warped fbm, bright at the top and fading to paper: dithercn's Marble. */
const marble = ({ aspect, scale = 1.6, warp = 1.6, seed = 0, fade = 0.85, intensity = 0.95, base = 0.14 }) =>
  (u, v) => {
    const px = u * aspect * scale;
    const py = v * scale;
    const q0 = fbm(px, py, seed);
    const q1 = fbm(px + 5.2, py + 1.3, seed);
    const r0 = fbm(px + warp * q0 + 1.7, py + warp * q1 + 9.2, seed);
    const r1 = fbm(px + warp * q0 + 8.3, py + warp * q1 + 2.8, seed);
    const n = fbm(px + warp * r0, py + warp * r1, seed);
    let tone = smooth(0.3, 0.72, n);
    tone = tone ** 1.15 * (0.75 + 0.45 * q0);
    let keep = smooth(1 - fade, 1, 1 - v);
    keep = keep * keep * (3 - 2 * keep);
    return clamp(Math.max(tone * keep, base * keep)) * intensity;
  };

/* ------------------------------------------------------------------- data */

const fetchStats = async () => {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (!token) {
    console.warn("no GITHUB_TOKEN: reusing data/stats.json");
    return JSON.parse(fs.readFileSync(DATA, "utf8"));
  }
  const query = `{
    user(login: "${LOGIN}") {
      contributionsCollection {
        contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
        totalCommitContributions totalPullRequestContributions totalIssueContributions
        totalPullRequestReviewContributions totalRepositoriesWithContributedPullRequests
      }
      repositories(ownerAffiliations: OWNER, isFork: false) { totalCount }
    }
    merged: search(query: "author:${LOGIN} is:pr is:merged -user:${LOGIN}", type: ISSUE) { issueCount }
  }`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json", "User-Agent": "profile-readme" },
    body: JSON.stringify({ query }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors ?? json));
  const u = json.data.user;
  const c = u.contributionsCollection;
  const days = c.contributionCalendar.weeks.flatMap((w) => w.contributionDays.map((d) => [d.date, d.contributionCount]));
  const stats = {
    updated: new Date().toISOString().slice(0, 10),
    total: c.contributionCalendar.totalContributions,
    commits: c.totalCommitContributions,
    prs: c.totalPullRequestContributions,
    issues: c.totalIssueContributions,
    reviews: c.totalPullRequestReviewContributions,
    prRepos: c.totalRepositoriesWithContributedPullRequests,
    merged: json.data.merged.issueCount,
    repos: u.repositories.totalCount,
    days,
  };
  fs.mkdirSync(path.dirname(DATA), { recursive: true });
  fs.writeFileSync(DATA, JSON.stringify(stats));
  return stats;
};

/* ------------------------------------------------------------------- text */

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const fmt = (n) => n.toLocaleString("en-US");

/** Glyph outlines as SVG path data, left edge at x, baseline at y. */
const shape = (text, x, y, size, family, weight = 400, spacing = 0) =>
  pick(family, weight).getPath(text, x, y, size, { letterSpacing: spacing / size, kerning: true }).toPathData(1);
const width = (text, size, family, weight = 400, spacing = 0) =>
  pick(family, weight).getAdvanceWidth(text, size, { letterSpacing: spacing / size, kerning: true });
const txt = (x, y, text, { size = 22, family = FUNNEL, weight = 400, spacing = 0, fill = C.fg, anchor = "start", cls = "", style = "" } = {}) => {
  const w = width(text, size, family, weight, spacing);
  const sx = anchor === "middle" ? x - w / 2 : anchor === "end" ? x - w : x;
  const d = shape(text, sx, y, size, family, weight, spacing);
  return d ? `<path d="${d}" fill="${fill}"${cls ? ` class="${cls}"` : ""}${style ? ` style="${style}"` : ""}/>` : "";
};
const label = (x, y, text, opts = {}) => txt(x, y, String(text).toUpperCase(), { size: 14, family: MONO, spacing: 2.4, fill: C.fg3, ...opts });

/* ------------------------------------------------------------------- svg */

// Motion runs on CSS and SMIL only (no script reaches a README image), and
// stops for anyone who asked their system for reduced motion.
const BASE_CSS = `
.up{opacity:0;animation:up .7s cubic-bezier(.2,.8,.2,1) forwards}
@keyframes up{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
.blur{opacity:0;animation:blur .9s cubic-bezier(.2,.8,.2,1) forwards}
@keyframes blur{from{opacity:0;filter:blur(10px);transform:translateY(10px)}to{opacity:1;filter:blur(0);transform:none}}
@media (prefers-reduced-motion:reduce){*{animation:none!important;opacity:1!important}}
`;
const svg = (W, H, body, css = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none"><style>${BASE_CSS}${css}</style>${body}</svg>\n`;
const panel = (W, H) =>
  `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="22" fill="${C.paper}" stroke="${C.line}" stroke-width="2"/>`;
const write = (name, content) => fs.writeFileSync(path.join(OUT, name), content);

/** Numbers that roll up from zero, odometer style; other characters stay put. */
let clipId = 0;
const odometer = (x, y, text, { size = 15, fill = C.fg2, delay = 0.6 } = {}) => {
  const f = pick(MONO, 500);
  const adv = f.getAdvanceWidth("0", size);
  const lh = size * 1.25;
  let out = "";
  [...text].forEach((ch, i) => {
    const cx = x + i * adv;
    if (!/\d/.test(ch)) {
      out += `<path d="${shape(ch, cx, y, size, MONO, 500)}" fill="${fill}"/>`;
      return;
    }
    const d = Number(ch);
    const id = `od${clipId++}`;
    const column = Array.from({ length: d + 1 }, (_, k) => `<path d="${shape(String(k), cx, y + k * lh, size, MONO, 500)}" fill="${fill}"/>`).join("");
    out += `<clipPath id="${id}"><rect x="${cx}" y="${y - size}" width="${adv}" height="${size * 1.3}"/></clipPath>`;
    out += `<g clip-path="url(#${id})"><g>${column}<animateTransform attributeName="transform" type="translate" from="0 0" to="0 ${-d * lh}" begin="${delay + i * 0.04}s" dur="1.4s" fill="freeze" calcMode="spline" keyTimes="0;1" keySplines=".16 1 .3 1"/></g></g>`;
  });
  return { markup: out, width: text.length * adv };
};

/* ----------------------------------------------------------------- content */

const PROJECTS = [
  ["NexusChat", "blue", "Chat rooms that vanish when everyone leaves.", ["siNextdotjs", "siTypescript", "siNodedotjs"]],
  ["SolForge", "purple", "A Solana devnet workbench in the browser.", ["siReact", "siVite", "siSolana"]],
  ["SilvX", "grey", "Buy, sell and track digital silver.", ["siNextdotjs", "siPrisma", "siPostgresql"]],
  ["Kryptix", "pink", "One seed phrase, wallets on Ethereum and Solana.", ["siReact", "siEthereum", "siSolana"]],
  ["FloodCast", "red", "Next-day flood risk for India's rivers.", ["siPython", "siJupyter"]],
  ["MagicKeys", "green", "A Magic Keyboard that feels like hardware.", ["siNextdotjs", "siTailwindcss", "siTypescript"]],
];

const OPEN_SOURCE = [
  ["GirlScript", "GSSoC 2026", "Rank #332 of 47,924, 31 PRs merged", "top 1%"],
  ["Priyanshu-byte-coder", "devtrack", "Discord webhook validation and rate limits", "401"],
  ["dhairyagothi", "100_days_100_web_project", "Revamped the BMI calculator", "534"],
  ["aryandas2911", "DailyForge", "401 on invalid JWT verification", "135"],
  ["knoxiboy", "DoubtDesk", "Heartbeats for SSE notification streams", "97"],
  ["RatLoopz", "sahidawa-india", "API rate limiter", "81"],
];

const STACK = [
  [["siTypescript", "TypeScript"], ["siJavascript", "JavaScript"], ["siRust", "Rust"], ["siPython", "Python"], ["siSolidity", "Solidity"], ["siPostgresql", "PostgreSQL"], ["siPrisma", "Prisma"], ["siMongodb", "MongoDB"], ["siRedis", "Redis"], ["siFirebase", "Firebase"]],
  [["siNextdotjs", "Next.js"], ["siReact", "React"], ["siNodedotjs", "Node"], ["siExpress", "Express"], ["siTailwindcss", "Tailwind"], ["siVite", "Vite"], ["siSolana", "Solana"], ["siEthereum", "Ethereum"], ["siVercel", "Vercel"], ["siTurborepo", "Turborepo"]],
];

const ROLES = ["builds websites.", "ships web apps.", "writes Solana programs.", "runs odd experiments."];

/* ------------------------------------------------------------------ icons */

const icon = (key, x, y, size) => {
  const ic = SI[key];
  if (!ic) throw new Error(`no icon ${key}`);
  const brand = hex(`#${ic.hex}`);
  // brand colours too close to the paper (black logos, mostly) fall back to ink
  const fill = Math.abs(rgbToOklab(brand)[0] - rgbToOklab(hex(C.paper))[0]) < 0.3 ? C.fg : `#${ic.hex}`;
  return `<path transform="translate(${x} ${y}) scale(${size / 24})" d="${ic.path}" fill="${fill}"/>`;
};
const star = (x, y, s, color) => {
  const pts = [];
  for (let k = 0; k < 10; k++) {
    const r = (k % 2 ? 0.2 : 0.5) * s;
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    pts.push(`${(x + s / 2 + r * Math.cos(a)).toFixed(1)},${(y + s / 2 + r * Math.sin(a)).toFixed(1)}`);
  }
  return `<polygon points="${pts.join(" ")}" fill="${color}"/>`;
};

/* ----------------------------------------------------------------- images */

const banner = async (S) => {
  const W = 1600;
  const H = 372;
  const cell = 5;
  // the dither is a little wider than the frame so it can drift
  const DW = W + 160;
  const cv = canvas(DW, H, hex(C.paper));
  dither(cv, { cell, palette: ramp(hex(C.paper), hex(C.blue)), tone: marble({ aspect: DW / H, scale: 2.1, fade: 0.7, seed: 3 }) });
  const png = await sharp(Buffer.from(cv.data), { raw: { width: DW, height: H, channels: 4 } })
    .png({ palette: true, colors: 16, dither: 0, compressionLevel: 9 })
    .toBuffer();

  const b = [];
  b.push(`<clipPath id="frame"><rect width="${W}" height="${H}" rx="22"/></clipPath>`);
  b.push(`<g clip-path="url(#frame)"><rect width="${W}" height="${H}" fill="${C.paper}"/>`);
  b.push(`<image class="drift" width="${DW}" height="${H}" href="data:image/png;base64,${png.toString("base64")}" style="image-rendering:pixelated"/>`);
  // a soft shade on the left so the type always reads
  b.push(`<linearGradient id="shade" x1="0" x2="1"><stop offset="0" stop-color="${C.paper}" stop-opacity=".75"/><stop offset=".6" stop-color="${C.paper}" stop-opacity="0"/></linearGradient><rect width="${W}" height="${H}" fill="url(#shade)"/></g>`);
  b.push(`<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="22" stroke="${C.line}" stroke-width="2"/>`);

  // status
  b.push(`<circle cx="74" cy="66" r="6" fill="${C.green}"/><circle class="ping" cx="74" cy="66" r="6" fill="${C.green}"/>`);
  b.push(`<g class="up" style="animation-delay:.1s">${label(92, 71, "available for freelance", { fill: C.fg2 })}</g>`);
  b.push(`<g class="up" style="animation-delay:.2s">${label(W - 64, 71, "dvxh.space  ↗", { fill: C.fg2, anchor: "end" })}</g>`);

  // title, one letter at a time
  let x = 62;
  [..."Devex"].forEach((ch, i) => {
    b.push(`<g class="blur" style="animation-delay:${0.15 + i * 0.07}s">${txt(x, 200, ch, { size: 116, family: SINISTRE, weight: 400 })}</g>`);
    x += width(ch, 116, SINISTRE, 400);
  });

  // one-liner with a rotating ending
  const lead = "Independent developer who ";
  const ly = 258;
  b.push(`<g class="up" style="animation-delay:.55s">${txt(68, ly, lead, { size: 34, weight: 300, fill: C.fg2 })}</g>`);
  const rx = 68 + width(lead, 34, FUNNEL, 300);
  b.push(`<clipPath id="roll"><rect x="${rx - 4}" y="${ly - 40}" width="700" height="54"/></clipPath><g clip-path="url(#roll)">`);
  ROLES.forEach((r, i) => b.push(`<g class="role" style="animation-delay:${0.6 + i * 3}s">${txt(rx, ly, r, { size: 34, weight: 400, fill: C.fg })}</g>`));
  b.push(`</g>`);

  // the numbers, rolling up
  const parts = [
    [fmt(S.total), " contributions this year"],
    [String(S.merged), " PRs merged upstream"],
    ["332", " of 47,924 in GSSoC '26"],
  ];
  let sx = 70;
  parts.forEach(([num, rest], k) => {
    const od = odometer(sx, 316, num, { size: 15, fill: C.fg, delay: 0.8 + k * 0.15 });
    b.push(od.markup);
    sx += od.width;
    const restText = rest.toUpperCase();
    b.push(`<g class="up" style="animation-delay:${0.8 + k * 0.15}s">${txt(sx, 316, restText, { size: 15, family: MONO, spacing: 1.5, fill: C.fg3 })}</g>`);
    sx += width(restText, 15, MONO, 400, 1.5);
    if (k < parts.length - 1) {
      b.push(`<circle cx="${sx + 18}" cy="311" r="2.5" fill="${C.fg3}"/>`);
      sx += 36;
    }
  });

  const css = `
.drift{animation:drift 26s ease-in-out infinite alternate}
@keyframes drift{from{transform:translateX(0)}to{transform:translateX(-160px)}}
.ping{transform-box:fill-box;transform-origin:center;animation:ping 2s cubic-bezier(0,0,.2,1) infinite}
@keyframes ping{0%{transform:scale(1);opacity:.7}80%,100%{transform:scale(2.6);opacity:0}}
.role{opacity:0;animation:role 12s infinite}
@keyframes role{0%{opacity:0;transform:translateY(30px)}4%,22%{opacity:1;transform:none}26%,100%{opacity:0;transform:translateY(-30px)}}`;
  write("banner.svg", svg(W, H, b.join(""), css));
};

const heading = (slug, n, title, color) => {
  const W = 1600;
  const H = 64;
  const tw = width(title, 40, GEOM);
  const b = [
    `<linearGradient id="shine" gradientUnits="userSpaceOnUse" x1="-400" x2="0" y1="0" y2="0"><stop offset="0" stop-color="${C.fg}"/><stop offset=".5" stop-color="${color}"/><stop offset="1" stop-color="${C.fg}"/>`,
    `<animate attributeName="x1" values="-400;${tw + 64};${tw + 64}" keyTimes="0;.4;1" dur="6s" begin=".4s" repeatCount="indefinite"/>`,
    `<animate attributeName="x2" values="0;${tw + 464};${tw + 464}" keyTimes="0;.4;1" dur="6s" begin=".4s" repeatCount="indefinite"/></linearGradient>`,
    `<g class="up">${label(0, 40, n)}</g>`,
    `<g class="up" style="animation-delay:.08s">${txt(52, 44, title, { size: 40, family: GEOM, fill: "url(#shine)" })}</g>`,
    `<line class="draw" x1="0" y1="${H - 1}" x2="${W}" y2="${H - 1}" stroke="${C.line}" stroke-width="2"/>`,
  ];
  const css = `.draw{stroke-dasharray:${W};stroke-dashoffset:${W};animation:draw 1.4s .2s cubic-bezier(.2,.8,.2,1) forwards}@keyframes draw{to{stroke-dashoffset:0}}`;
  write(`heading-${slug}.svg`, svg(W, H, b.join(""), css));
};

const work = () => {
  const W = 1600;
  const rowH = 74;
  const H = 60 + PROJECTS.length * rowH + 8;
  const b = [panel(W, H), label(60, 42, "project"), label(520, 42, "in one line"), label(W - 60, 42, "built with", { anchor: "end" })];
  PROJECTS.forEach(([name, color, line, icons], i) => {
    const y = 60 + i * rowH;
    const g = [];
    g.push(`<line x1="60" y1="${y}" x2="${W - 60}" y2="${y}" stroke="${C.line}" stroke-width="2"/>`);
    g.push(`<circle cx="66" cy="${y + 37}" r="6" fill="${C[color]}"/>`);
    g.push(txt(88, y + 46, name, { size: 30, weight: 500 }));
    g.push(txt(520, y + 45, line, { size: 25, weight: 300, fill: C.fg2 }));
    icons.forEach((k, n) => g.push(icon(k, W - 60 - 26 - (icons.length - 1 - n) * 42, y + 24, 26)));
    b.push(`<g class="up" style="animation-delay:${0.1 + i * 0.09}s">${g.join("")}</g>`);
  });
  write("work.svg", svg(W, H, b.join("")));
};

const openSource = () => {
  const W = 1600;
  const rowH = 66;
  const H = 60 + OPEN_SOURCE.length * rowH + 8;
  const b = [panel(W, H), label(60, 42, "org / repo"), label(720, 42, "what i shipped"), label(W - 60, 42, "stars", { anchor: "end" })];
  OPEN_SOURCE.forEach(([org, repo, what, stars], i) => {
    const y = 60 + i * rowH;
    const first = i === 0;
    const g = [];
    g.push(`<line x1="60" y1="${y}" x2="${W - 60}" y2="${y}" stroke="${C.line}" stroke-width="2"/>`);
    const orgText = `${org} / `;
    g.push(txt(60, y + 42, orgText, { size: 24, weight: 300, fill: C.fg3 }));
    g.push(txt(60 + width(orgText, 24, FUNNEL, 300), y + 42, repo, { size: 24, weight: 500, fill: C.fg }));
    g.push(txt(720, y + 42, what, { size: 24, weight: 300, fill: first ? C.fg : C.fg2 }));
    if (first) g.push(txt(W - 60, y + 41, stars.toUpperCase(), { size: 15, family: MONO, spacing: 2, fill: C.orange, anchor: "end" }));
    else {
      g.push(txt(W - 60, y + 41, stars, { size: 17, family: MONO, fill: C.fg2, anchor: "end" }));
      g.push(star(W - 60 - width(stars, 17, MONO) - 26, y + 24, 18, C.gold));
    }
    b.push(`<g class="up" style="animation-delay:${0.1 + i * 0.09}s">${g.join("")}</g>`);
  });
  write("opensource.svg", svg(W, H, b.join("")));
};

const stack = () => {
  const W = 1600;
  const H = 164;
  const b = [panel(W, H)];
  b.push(`<linearGradient id="fade" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".08" stop-color="#fff"/><stop offset=".92" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`);
  b.push(`<mask id="edges"><rect width="${W}" height="${H}" fill="url(#fade)"/></mask>`);
  let css = "";
  STACK.forEach((items, r) => {
    const y = 22 + r * 62;
    let x = 0;
    const one = items
      .map(([key, name]) => {
        const s = `${icon(key, x, y + 12, 28)}${txt(x + 42, y + 35, name, { size: 24, weight: 400, fill: C.fg2 })}`;
        x += 42 + width(name, 24, FUNNEL) + 64;
        return s;
      })
      .join("");
    const setW = Math.round(x);
    b.push(`<g mask="url(#edges)"><g class="loop${r}"><g>${one}</g><g transform="translate(${setW} 0)">${one}</g></g></g>`);
    // rows run opposite ways
    css += `.loop${r}{animation:loop${r} ${38 + r * 6}s linear infinite}@keyframes loop${r}{from{transform:translateX(${r ? -setW : 0}px)}to{transform:translateX(${r ? 0 : -setW}px)}}`;
  });
  write("stack.svg", svg(W, H, b.join(""), css));
};

/* ------------------------------------------------------------------- main */

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const S = await fetchStats();
await banner(S);
heading("work", "01", "Selected work", C.blue);
heading("opensource", "02", "Open source", C.orange);
heading("stack", "03", "Stack", C.purple);
work();
openSource();
stack();
console.log(`rendered ${fs.readdirSync(OUT).length} files, stats from ${S.updated}`);
