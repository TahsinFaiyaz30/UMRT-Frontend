/**
 * Bake the Valles Marineris hillshade used by the Learning Hub.
 * node scripts/prepare-learning-relief.mjs path/to/megt00n270hb.img
 * The first 20 degrees of latitude are sufficient. See public/models/SOURCES.md.
 */
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const input = await readFile(process.argv[2]);
const ppd = 128,
  width = ppd * 32,
  height = ppd * 20,
  stride = ppd * 90;
if (input.length < stride * height * 2) throw new Error('Incomplete MOLA elevation grid');

const tile = new Int16Array(width * height);
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) tile[y * width + x] = input.readInt16BE(2 * (y * stride + x));
}

// The Sun is to the east in this fixed orbital pass. Sweep from the sunlit
// side so higher ground casts a shadow onto slopes farther down the canyon.
const shade = Buffer.alloc(width * height);
const elevation = (9 * Math.PI) / 180;
for (let y = 0; y < height; y++) {
  const step = 3389500 * (Math.PI / 180 / ppd) * Math.cos((((y + 0.5) / ppd) * Math.PI) / 180);
  let horizon = -Infinity;
  for (let x = width - 1; x >= 0; x--) {
    const i = y * width + x;
    const dx = (tile[i + (x < width - 1 ? 1 : 0)] - tile[i - (x > 0 ? 1 : 0)]) / (2 * step);
    const dy = (tile[i + (y < height - 1 ? width : 0)] - tile[i - (y > 0 ? width : 0)]) / (2 * step);
    const light = (Math.sin(elevation) - dx * Math.cos(elevation)) / Math.hypot(1, dx, dy);
    horizon -= Math.tan(elevation) * step;
    const visibility = Math.max(0, Math.min(1, (tile[i] - horizon + 70) / 100));
    const response = (0.17 + visibility * 0.83) * Math.max(0, light);
    shade[i] = Math.round(255 * Math.min(1, Math.sqrt(response * 1.6)));
    horizon = Math.max(horizon, tile[i]);
  }
}

await sharp(shade, { raw: { width, height, channels: 1 } })
  .webp({ quality: 91, effort: 5 })
  .toFile('public/textures/solar/learning-valles.webp');

// A 16 samples/degree readout grid. Heights are signed metres relative
// to the MOLA areoid. Each cell averages 8 × 8 original samples.
const survey = Buffer.alloc(((width * height) / 64) * 2);
for (let y = 0; y < height; y += 8) {
  for (let x = 0; x < width; x += 8) {
    let sum = 0;
    for (let dy = 0; dy < 8; dy++) {
      for (let dx = 0; dx < 8; dx++) sum += tile[(y + dy) * width + x + dx];
    }
    survey.writeInt16LE(Math.round(sum / 64), 2 * (((y / 8) * width) / 8 + x / 8));
  }
}
await writeFile('public/textures/solar/learning-valles.bin', survey);
