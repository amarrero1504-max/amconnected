import { cpSync, mkdirSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, '../pos-3b-source/dist');
const dest = join(root, 'public/app');
if (!existsSync(dist)) throw new Error('Missing pos-3b-source/dist — run vite build first');
rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });
cpSync(dist, dest, { recursive: true });
// Ensure index uses absolute asset paths under /app/
const indexPath = join(dest, 'index.html');
let html = readFileSync(indexPath, 'utf8');
html = html.replace(/(href|src)="\//g, '$1="/app/');
html = html.replace(/\/app\/app\//g, '/app/');
writeFileSync(indexPath, html);
console.log('SPA copied to public/app');
