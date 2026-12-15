// Downloads the card catalog and images from RoyaleAPI, then writes
// data/cards.json and public/cards/<key>.webp.
// Usage: node scripts/import-cards.mjs
// RoyaleAPI asks people to copy its assets instead of hotlinking them, so the
// output is committed to the repo.
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const DATA_URL = 'https://raw.githubusercontent.com/RoyaleAPI/cr-api-data/master/docs/json/cards.json';
const IMAGE_URL = (key) => `https://raw.githubusercontent.com/RoyaleAPI/cr-api-assets/master/cards-150/${key}.png`;
const root = new URL('..', import.meta.url);
const KEY = /^[a-z0-9-]+$/;

async function download(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

const raw = JSON.parse((await download(DATA_URL)).toString('utf8'));
const cards = raw
  .filter((c) => typeof c.key === 'string' && KEY.test(c.key))
  .map((c) => ({
    key: c.key,
    name: String(c.name),
    elixir: Number(c.elixir),
    type: String(c.type),
    rarity: String(c.rarity),
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

const outDir = fileURLToPath(new URL('public/cards/', root));
await mkdir(outDir, { recursive: true });
for (const card of cards) {
  const png = await download(IMAGE_URL(card.key));
  await sharp(png).webp({ quality: 80, effort: 6 }).toFile(`${outDir}${card.key}.webp`);
  process.stdout.write('.');
}
await writeFile(new URL('data/cards.json', root), JSON.stringify(cards, null, 2) + '\n');
console.log(`\nImported ${cards.length} cards.`);
