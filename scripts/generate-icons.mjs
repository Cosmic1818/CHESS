import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.resolve(__dirname, '..', 'public');

fs.mkdirSync(publicDir, { recursive: true });

// Write crisp brand SVG icon
const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none">
  <rect width="512" height="512" rx="112" fill="#181613"/>
  <rect x="28" y="28" width="456" height="456" rx="88" stroke="#C89B3C" stroke-opacity="0.35" stroke-width="6"/>
  <!-- Subtle chessboard corners -->
  <rect x="64" y="64" width="64" height="64" rx="8" fill="#C89B3C" fill-opacity="0.12"/>
  <rect x="384" y="384" width="64" height="64" rx="8" fill="#C89B3C" fill-opacity="0.12"/>
  <!-- Grandmaster Crown & Knight emblem -->
  <path d="M168 380H344V352C344 338 332 328 318 328H194C180 328 168 338 168 352V380Z" fill="#C89B3C"/>
  <path d="M188 328C194 282 214 252 246 232C228 230 206 238 188 248C176 254 162 248 160 234C158 216 172 190 198 166C204 148 214 134 230 124L236 146C260 144 286 154 306 174C334 202 342 254 328 328H188Z" fill="#F4EFE6"/>
  <circle cx="232" cy="184" r="10" fill="#181613"/>
  <path d="M152 406H360" stroke="#C89B3C" stroke-width="14" stroke-linecap="round"/>
</svg>`;

fs.writeFileSync(path.join(publicDir, 'icon.svg'), svgContent);

// Pure Node PNG encoder (no native binary deps needed)
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // filter none
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderChessIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  // Safe zone inset for maskable icon (~15% margin on each side)
  const scale = maskable ? 0.72 : 0.92;
  const cx = size / 2;
  const cy = size / 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Normalized coordinates [-1, 1] inside safe zone
      const nx = (x - cx) / (size * 0.5 * scale);
      const ny = (y - cy) / (size * 0.5 * scale);

      // Base warm obsidian background (#181613)
      let r = 24, g = 22, b = 19, a = 255;

      // Subtle radial gold glow in center
      const dist = Math.sqrt(nx * nx + ny * ny);
      if (dist < 1.15) {
        const glow = Math.max(0, 1 - dist / 1.15) * 0.14;
        r = Math.min(255, Math.round(r + 200 * glow));
        g = Math.min(255, Math.round(g + 155 * glow));
        b = Math.min(255, Math.round(b + 60 * glow));
      }

      // Subtle geometric chessboard 2x2 badge border
      const absX = Math.abs(nx);
      const absY = Math.abs(ny);
      if (!maskable && absX > 0.88 && absX < 0.93 && absY < 0.93) {
        r = 120; g = 94; b = 42;
      }
      if (!maskable && absY > 0.88 && absY < 0.93 && absX < 0.93) {
        r = 120; g = 94; b = 42;
      }

      // Chess Crown & Rook/King Geometric Emblem (clean, crisp at all sizes)
      // Base pedestal
      const inBase = absX <= 0.54 && ny >= 0.44 && ny <= 0.62;
      const inSubBase = absX <= 0.46 && ny >= 0.32 && ny <= 0.44;
      // Tapered column
      const colHalfW = 0.28 + Math.max(0, (ny - -0.22) * 0.22);
      const inColumn = absX <= colHalfW && ny >= -0.22 && ny <= 0.32;
      // Crown collar
      const inCollar = absX <= 0.42 && ny >= -0.34 && ny <= -0.22;
      // Three-point Grandmaster Crown battlements
      const inLeftPeak = nx >= -0.44 && nx <= -0.20 && ny >= -0.58 && ny <= -0.34;
      const inMidPeak = absX <= 0.13 && ny >= -0.66 && ny <= -0.34;
      const inRightPeak = nx >= 0.20 && nx <= 0.44 && ny >= -0.58 && ny <= -0.34;
      // Cross finial above center peak
      const inCrossV = absX <= 0.045 && ny >= -0.82 && ny <= -0.66;
      const inCrossH = absX <= 0.12 && ny >= -0.77 && ny <= -0.71;

      if (inBase || inCollar || inCrossV || inCrossH) {
        // Burnished gold (#C89B3C)
        r = 200; g = 155; b = 60;
      } else if (inSubBase || inColumn || inLeftPeak || inMidPeak || inRightPeak) {
        // Warm tournament ivory (#F4EFE6) with subtle shading
        const shade = 1 - Math.max(0, nx * 0.12);
        r = Math.round(244 * shade);
        g = Math.round(239 * shade);
        b = Math.round(230 * shade);
      }

      // Inner gold accent diamond in column center
      if (Math.abs(nx) + Math.abs(ny - 0.05) < 0.11) {
        r = 200; g = 155; b = 60;
      }

      const idx = (y * size + x) * 4;
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = a;
    }
  }

  return encodePNG(size, size, buf);
}

const targets = [
  { name: 'pwa-192x192.png', size: 192, maskable: false },
  { name: 'pwa-512x512.png', size: 512, maskable: false },
  { name: 'pwa-maskable-512x512.png', size: 512, maskable: true },
  { name: 'apple-touch-icon.png', size: 180, maskable: false },
];

for (const t of targets) {
  const png = renderChessIcon(t.size, t.maskable);
  fs.writeFileSync(path.join(publicDir, t.name), png);
  console.log(`[generate-icons] Generated public/${t.name} (${t.size}x${t.size}, ${(png.length / 1024).toFixed(1)} KB)`);
}
