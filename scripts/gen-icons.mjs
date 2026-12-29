import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const REGISTRY_PATH = path.join(ROOT, 'src/registry/games.ts');
const OUT_DIR = path.join(ROOT, 'public/icons');
const MANIFEST_PATH = path.join(ROOT, 'docs/ICON-MANIFEST.json');

// Tailwind palette hex map (400–950) covering all registry gradients.
const PALETTE = {
  pink:    { 400: '#f472b6', 500: '#ec4899', 600: '#db2777', 700: '#be185d', 800: '#9d174d', 900: '#831843', 950: '#500724' },
  rose:    { 400: '#fb7185', 500: '#f43f5e', 600: '#e11d48', 700: '#be123c', 800: '#9f1239', 900: '#881337', 950: '#4c0519' },
  violet:  { 400: '#a78bfa', 500: '#8b5cf6', 600: '#7c3aed', 700: '#6d28d9', 800: '#5b21b6', 900: '#4c1d95', 950: '#2e1065' },
  purple:  { 400: '#c084fc', 500: '#a855f7', 600: '#9333ea', 700: '#7e22ce', 800: '#6b21a8', 900: '#581c87', 950: '#3b0764' },
  fuchsia: { 400: '#e879f9', 500: '#d946ef', 600: '#c026d3', 700: '#a21caf', 800: '#86198f', 900: '#701a75', 950: '#4a044e' },
  amber:   { 400: '#fbbf24', 500: '#f59e0b', 600: '#d97706', 700: '#b45309', 800: '#92400e', 900: '#78350f', 950: '#451a03' },
  orange:  { 400: '#fb923c', 500: '#f97316', 600: '#ea580c', 700: '#c2410c', 800: '#9a3412', 900: '#7c2d12', 950: '#431407' },
  emerald: { 400: '#34d399', 500: '#10b981', 600: '#059669', 700: '#047857', 800: '#065f46', 900: '#064e3b', 950: '#022c22' },
  teal:    { 400: '#2dd4bf', 500: '#14b8a6', 600: '#0d9488', 700: '#0f766e', 800: '#115e59', 900: '#134e4a', 950: '#042f2e' },
  cyan:    { 400: '#22d3ee', 500: '#06b6d4', 600: '#0891b2', 700: '#0e7490', 800: '#155e75', 900: '#164e63', 950: '#083344' },
  sky:     { 400: '#38bdf8', 500: '#0ea5e9', 600: '#0284c7', 700: '#0369a1', 800: '#075985', 900: '#0c4a6e', 950: '#082f49' },
  blue:    { 400: '#60a5fa', 500: '#3b82f6', 600: '#2563eb', 700: '#1d4ed8', 800: '#1e40af', 900: '#1e3a8a', 950: '#172554' },
  indigo:  { 400: '#818cf8', 500: '#6366f1', 600: '#4f46e5', 700: '#4338ca', 800: '#3730a3', 900: '#312e81', 950: '#1e1b4b' },
  lime:    { 400: '#a3e635', 500: '#84cc16', 600: '#65a30d', 700: '#4d7c0f', 800: '#3f6212', 900: '#365314', 950: '#1a2e05' },
  green:   { 400: '#4ade80', 500: '#22c55e', 600: '#16a34a', 700: '#15803d', 800: '#166534', 900: '#14532d', 950: '#052e16' },
  red:     { 400: '#f87171', 500: '#ef4444', 600: '#dc2626', 700: '#b91c1c', 800: '#991b1b', 900: '#7f1d1d', 950: '#450a0a' },
  slate:   { 400: '#94a3b8', 500: '#64748b', 600: '#475569', 700: '#334155', 800: '#1e293b', 900: '#0f172a', 950: '#020617' },
  yellow:  { 400: '#facc15', 500: '#eab308', 600: '#ca8a04', 700: '#a16207', 800: '#854d0e', 900: '#713f12', 950: '#422006' },
  neutral: { 400: '#a3a3a3', 500: '#737373', 600: '#525252', 700: '#404040', 800: '#262626', 900: '#171717', 950: '#0a0a0a' },
  stone:   { 400: '#a8a29e', 500: '#78716c', 600: '#57534e', 700: '#44403c', 800: '#292524', 900: '#1c1917', 950: '#0c0a09' },
  zinc:    { 400: '#a1a1aa', 500: '#71717a', 600: '#52525b', 700: '#3f3f46', 800: '#27272a', 900: '#18181b', 950: '#09090b' },
};

function resolveColor(token) {
  const m = /^([a-z]+)-(\d+)$/.exec(token);
  if (!m) return '#7c3aed';
  const family = PALETTE[m[1]];
  if (!family) {
    throw new Error(`Unknown color family: ${m[1]} (in ${token})`);
  }
  return family[Number(m[2])] || family[500];
}

// Parse JS string literal arguments from a g(...) call line.
function parseArgs(line) {
  const start = line.indexOf('g(');
  if (start === -1) return null;
  let i = start + 2;
  const args = [];
  while (args.length < 6 && i < line.length) {
    while (i < line.length && /\s/.test(line[i])) i++;
    const quote = line[i];
    if (quote !== "'" && quote !== '"') {
      throw new Error(`Expected quote at index ${i} in: ${line.slice(0, 100)}`);
    }
    i++;
    let val = '';
    while (i < line.length && line[i] !== quote) {
      if (line[i] === '\\' && i + 1 < line.length) {
        val += line[i + 1];
        i += 2;
      } else {
        val += line[i];
        i++;
      }
    }
    if (line[i] !== quote) {
      throw new Error(`Unterminated string in: ${line.slice(0, 100)}`);
    }
    i++;
    args.push(val);
    while (i < line.length && /\s/.test(line[i])) i++;
    if (line[i] === ',') i++;
  }
  return args.length === 6 ? args : null;
}

// Deterministic FNV-1a 32-bit hash + Mulberry32 PRNG seeded by slug.
function hashSlug(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

function starPath(cx, cy, rOuter, rInner) {
  // Crisp 4-point sparkle star path
  return (
    `M${round1(cx)} ${round1(cy - rOuter)}` +
    `L${round1(cx + rInner)} ${round1(cy - rInner)}` +
    `L${round1(cx + rOuter)} ${round1(cy)}` +
    `L${round1(cx + rInner)} ${round1(cy + rInner)}` +
    `L${round1(cx)} ${round1(cy + rOuter)}` +
    `L${round1(cx - rInner)} ${round1(cy + rInner)}` +
    `L${round1(cx - rOuter)} ${round1(cy)}` +
    `L${round1(cx - rInner)} ${round1(cy - rInner)}Z`
  );
}

function buildSvg(entry) {
  const { slug, emoji, gradient } = entry;
  const rng = makeRng(hashSlug(slug));

  const gm = /from-([a-z]+-\d+)\s+to-([a-z]+-\d+)/.exec(gradient);
  if (!gm) {
    throw new Error(`Invalid gradient for ${slug}: ${gradient}`);
  }
  const c1 = resolveColor(gm[1]);
  const c2 = resolveColor(gm[2]);

  // Seeded gradient angle (diagonal band, clean top-left to bottom-right feel)
  const angleDeg = 115 + Math.floor(rng() * 50); // 115..164 deg
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  const dx = Math.cos(rad) * 50;
  const dy = Math.sin(rad) * 50;
  const x1 = Math.round(50 - dx);
  const y1 = Math.round(50 - dy);
  const x2 = Math.round(50 + dx);
  const y2 = Math.round(50 + dy);

  // Seeded gloss ellipse variation (kept inside upper half of tile)
  const glossCx = round1(120 + rng() * 16);
  const glossRx = round1(84 + rng() * 14);
  const glossRy = round1(42 + rng() * 8);

  // 2–3 seeded decorative circles/stars in the tile periphery (avoiding center emoji)
  const decorSpots = [
    { x: 56 + rng() * 24, y: 56 + rng() * 22 },
    { x: 176 + rng() * 26, y: 56 + rng() * 24 },
    { x: 54 + rng() * 26, y: 174 + rng() * 26 },
    { x: 174 + rng() * 26, y: 176 + rng() * 24 },
  ];
  // Deterministic Fisher-Yates shuffle
  for (let i = decorSpots.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [decorSpots[i], decorSpots[j]] = [decorSpots[j], decorSpots[i]];
  }
  const decorCount = rng() < 0.45 ? 2 : 3;
  const decorEls = [];
  for (let i = 0; i < decorCount; i++) {
    const pt = decorSpots[i];
    if (rng() < 0.5) {
      const rOuter = 9 + rng() * 9;
      const rInner = rOuter * 0.34;
      decorEls.push(`<path d="${starPath(pt.x, pt.y, rOuter, rInner)}" fill="#fff" opacity=".18"/>`);
    } else {
      const r = 6 + rng() * 9;
      decorEls.push(`<circle cx="${round1(pt.x)}" cy="${round1(pt.y)}" r="${round1(r)}" fill="#fff" opacity=".18"/>`);
    }
  }

  // Short unique prefix avoids ID collisions if SVGs are ever inlined.
  const id = 'g';
  const safeEmoji = escapeXml(emoji);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">`,
    `<defs>`,
    `<linearGradient id="${id}b" x1="${x1}%" y1="${y1}%" x2="${x2}%" y2="${y2}%">`,
    `<stop offset="0%" stop-color="${c1}"/>`,
    `<stop offset="100%" stop-color="${c2}"/>`,
    `</linearGradient>`,
    `<linearGradient id="${id}s" x1="0%" y1="0%" x2="0%" y2="100%">`,
    `<stop offset="55%" stop-color="#000" stop-opacity="0"/>`,
    `<stop offset="100%" stop-color="#000" stop-opacity=".24"/>`,
    `</linearGradient>`,
    `<clipPath id="${id}c"><rect x="28" y="28" width="200" height="200" rx="52"/></clipPath>`,
    `<filter id="${id}sh" x="-25%" y="-40%" width="150%" height="200%"><feGaussianBlur stdDeviation="8"/></filter>`,
    `<filter id="${id}em" x="-25%" y="-25%" width="150%" height="150%"><feDropShadow dx="0" dy="5" stdDeviation="4" flood-color="#000" flood-opacity=".26"/></filter>`,
    `</defs>`,
    `<ellipse cx="128" cy="233" rx="76" ry="12" fill="#000" opacity=".18" filter="url(#${id}sh)"/>`,
    `<rect x="28" y="28" width="200" height="200" rx="52" fill="url(#${id}b)"/>`,
    `<g clip-path="url(#${id}c)">`,
    `<rect x="28" y="28" width="200" height="200" fill="url(#${id}s)"/>`,
    `<ellipse cx="${glossCx}" cy="64" rx="${glossRx}" ry="${glossRy}" fill="#fff" opacity=".28"/>`,
    ...decorEls,
    `<rect x="30" y="30" width="196" height="196" rx="50" fill="none" stroke="#fff" stroke-opacity=".26" stroke-width="3"/>`,
    `</g>`,
    `<text x="128" y="132" text-anchor="middle" dominant-baseline="central" font-size="104" font-family="Apple Color Emoji,Segoe UI Emoji,Noto Color Emoji,sans-serif" filter="url(#${id}em)">${safeEmoji}</text>`,
    `</svg>`,
  ].join('');
}

function main() {
  const src = fs.readFileSync(REGISTRY_PATH, 'utf8');
  const entries = [];
  for (const line of src.split(/\r?\n/)) {
    if (!line.trimStart().startsWith('g(')) continue;
    const args = parseArgs(line);
    if (!args) {
      throw new Error(`Failed to parse registry entry: ${line.slice(0, 120)}`);
    }
    const [slug, name, category, description, emoji, gradient] = args;
    entries.push({ slug, name, category, description, emoji, gradient });
  }

  if (entries.length !== 500) {
    throw new Error(`Expected 500 registry entries, parsed ${entries.length}`);
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  // Remove stale SVGs if any exist
  const slugSet = new Set(entries.map((e) => `${e.slug}.svg`));
  for (const existing of fs.readdirSync(OUT_DIR)) {
    if (existing.endsWith('.svg') && !slugSet.has(existing)) {
      fs.unlinkSync(path.join(OUT_DIR, existing));
    }
  }

  const files = [];
  let totalBytes = 0;
  let maxBytes = 0;
  let maxFile = '';

  for (const entry of entries) {
    const filename = `${entry.slug}.svg`;
    const svg = buildSvg(entry);
    const bytes = Buffer.byteLength(svg, 'utf8');
    fs.writeFileSync(path.join(OUT_DIR, filename), svg, 'utf8');
    files.push(filename);
    totalBytes += bytes;
    if (bytes > maxBytes) {
      maxBytes = bytes;
      maxFile = filename;
    }
  }

  const manifest = {
    count: files.length,
    source: 'procedural-svg-pipeline',
    files,
  };
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  const totalKB = (totalBytes / 1024).toFixed(1);
  const maxKB = (maxBytes / 1024).toFixed(2);
  console.log(`Generated ${files.length} icons -> public/icons/`);
  console.log(`Total size: ${totalKB} KB (${totalBytes} bytes)`);
  console.log(`Max file: ${maxFile} (${maxKB} KB)`);
  console.log(`Manifest: docs/ICON-MANIFEST.json`);
}

main();
