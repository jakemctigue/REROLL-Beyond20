import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const iconsDir = path.resolve(__dirname, "..", "icons");
fs.mkdirSync(iconsDir, { recursive: true });

// Precompute CRC32 table for PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function createIconPng(size) {
  // RGBA pixel buffer with 1 filter byte per scanline
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const rOuter = size * 0.46;
  const rInner = size * 0.34;
  const rCore = size * 0.14;

  for (let y = 0; y < size; y++) {
    const rowOffset = y * stride;
    raw[rowOffset] = 0; // filter type None
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      const manhattan = Math.abs(dx) + Math.abs(dy);

      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;

      if (dist <= rOuter) {
        // Deep arcane indigo backdrop with subtle radial gradient
        const t = Math.min(1, dist / rOuter);
        r = Math.round(24 + (1 - t) * 28);
        g = Math.round(28 + (1 - t) * 34);
        b = Math.round(68 + (1 - t) * 62);
        a = 255;

        // Gold ring border
        if (dist >= rOuter - Math.max(1.2, size * 0.06)) {
          r = 228;
          g = 186;
          b = 92;
        }

        // Arcane d20 diamond facet
        if (manhattan <= rInner) {
          const edge = Math.abs(manhattan - rInner);
          if (edge <= Math.max(1, size * 0.055)) {
            r = 122;
            g = 216;
            b = 255;
          } else {
            r = 56;
            g = 86;
            b = 172;
          }
        }

        // Bright blade/star vertical accent & core
        if (Math.abs(dx) <= Math.max(0.7, size * 0.045) && Math.abs(dy) <= rInner * 0.92) {
          r = 245;
          g = 214;
          b = 128;
        }
        if (dist <= rCore) {
          r = 255;
          g = 242;
          b = 196;
        }
      }

      const p = rowOffset + 1 + x * 4;
      raw[p] = r;
      raw[p + 1] = g;
      raw[p + 2] = b;
      raw[p + 3] = a;
    }
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", idat),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

for (const size of [16, 48, 128]) {
  const outPath = path.join(iconsDir, `icon${size}.png`);
  fs.writeFileSync(outPath, createIconPng(size));
  console.log(`Generated ${outPath}`);
}
