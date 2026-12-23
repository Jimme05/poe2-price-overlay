import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(__dirname, '..');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const body = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderOrbIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const rOuter = size * 0.46;
  const rRingInner = size * 0.385;
  const rDiamond = size * 0.21;
  const rDiamondBorder = size * 0.26;
  const aa = Math.max(0.8, size / 64);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      const manhattan = Math.abs(dx) + Math.abs(dy);

      if (dist > rOuter + aa) {
        continue;
      }

      // Smooth outer circle alpha
      const alphaFactor = Math.max(0, Math.min(1, (rOuter + aa - dist) / (aa * 1.4)));

      // Subtle radial lighting on deep crimson orb
      const light = Math.max(0, 1 - Math.hypot(dx + size * 0.12, dy + size * 0.14) / (size * 0.72));
      let r = Math.round(115 + light * 75);
      let g = Math.round(18 + light * 26);
      let b = Math.round(22 + light * 22);

      // Metallic gold outer ring
      if (dist >= rRingInner) {
        const ringLight = Math.max(0, 1 - Math.abs(dx + dy) / (size * 0.95));
        r = Math.round(215 + ringLight * 38);
        g = Math.round(150 + ringLight * 65);
        b = Math.round(28 + ringLight * 42);
      } else if (manhattan <= rDiamond) {
        // Bright gold inner diamond
        const facet = dx <= 0 && dy <= 0 ? 1 : dx > 0 && dy > 0 ? 0.78 : 0.9;
        r = Math.round(253 * facet);
        g = Math.round(224 * facet);
        b = Math.round(85 * facet);
      } else if (manhattan <= rDiamondBorder) {
        // Dark gold bevel around diamond
        r = 185;
        g = 110;
        b = 18;
      }

      rgba[idx] = Math.min(255, r);
      rgba[idx + 1] = Math.min(255, g);
      rgba[idx + 2] = Math.min(255, b);
      rgba[idx + 3] = Math.round(255 * alphaFactor);
    }
  }

  return encodePng(size, size, rgba);
}

function buildIco(pngBuffers, sizes) {
  const count = pngBuffers.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = ICO
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (let i = 0; i < count; i++) {
    const png = pngBuffers[i];
    const sz = sizes[i];
    const entry = Buffer.alloc(16);
    entry[0] = sz >= 256 ? 0 : sz;
    entry[1] = sz >= 256 ? 0 : sz;
    entry[2] = 0; // color palette
    entry[3] = 0; // reserved
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bit count
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...pngBuffers]);
}

const sizes = [16, 32, 48, 256];
const pngs = sizes.map((s) => renderOrbIcon(s));
const ico = buildIco(pngs, sizes);

const outDir = join(projectRoot, 'build');
mkdirSync(outDir, { recursive: true });
const outPath = join(outDir, 'icon.ico');
writeFileSync(outPath, ico);
console.log(`Generated ${outPath} (${ico.length} bytes, sizes: ${sizes.join(', ')})`);
