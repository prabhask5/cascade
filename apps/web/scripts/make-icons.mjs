// Draws the icons: the paper boat on three layers of water. Run by hand when the drawing
// changes; what it makes is in public/demo/icons.
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { water } from "@cascade/paper";
import sharp from "sharp";

const out = resolve(import.meta.dirname, "../public/demo/icons");
mkdirSync(out, { recursive: true });
const layer = (top, fill, period, shift) =>
  `<g transform="translate(${-shift} ${top})" filter="url(#s)"><path d="${water(1200, period, 22, 400)}" fill="${fill}"/></g>`;
const drawing = (
  inset,
) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><filter id="s" x="-10%" y="-20%" width="120%" height="140%"><feDropShadow dx="0" dy="-6" stdDeviation="8" flood-color="#25243F" flood-opacity=".2"/></filter></defs>
<rect width="512" height="512" fill="#E4EAFB"/><circle cx="366" cy="${128 + inset}" r="58" fill="#F5E8B2"/>
${layer(236, "#D3C4EC", 420, 90)}${layer(300, "#B9C8F1", 340, 210)}
<g transform="translate(${116 + inset * 0.6} ${132 + inset * 0.7}) scale(${4.4 - inset / 60}) rotate(-4 32 23)"><path d="M32 3 L46 27 H18Z" fill="#FBFBFD"/><path d="M32 3 L46 27 H32Z" fill="#D9DBEA"/><path d="M3 24 L32 28 L61 24 L49 42 Q48 44 46 44 H18 Q16 44 15 42Z" fill="#F1C4CC"/><path d="M32 28 L61 24 L49 42 Q48 44 46 44 H32Z" fill="#DD9BAA"/></g>
${layer(338, "#8FA8E6", 380, 60)}${layer(410, "#3D3A72", 300, 150)}</svg>`;
const make = (name, size, inset = 0) =>
  sharp(Buffer.from(drawing(inset)), { density: 144 })
    .resize(size, size)
    .png()
    .toFile(resolve(out, name));
await Promise.all([
  make("icon-192.png", 192),
  make("icon-512.png", 512),
  make("maskable-512.png", 512, 24),
  make("apple-touch-icon.png", 180),
  make("favicon-32.png", 32),
]);
