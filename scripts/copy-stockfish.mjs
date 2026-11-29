import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const sourceDir = path.join(rootDir, 'node_modules', 'stockfish', 'bin');
const targetDir = path.join(rootDir, 'public', 'engine');

const filesToCopy = [
  'stockfish-19-lite-single.js',
  'stockfish-19-lite-single.wasm',
];

fs.mkdirSync(targetDir, { recursive: true });

for (const file of filesToCopy) {
  const src = path.join(sourceDir, file);
  const dst = path.join(targetDir, file);
  if (!fs.existsSync(src)) {
    console.error(`[copy-stockfish] Missing source file: ${src}`);
    process.exit(1);
  }
  fs.copyFileSync(src, dst);
  const sizeKb = (fs.statSync(dst).size / 1024).toFixed(1);
  console.log(`[copy-stockfish] Copied ${file} (${sizeKb} KB) -> public/engine/`);
}
