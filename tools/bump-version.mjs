#!/usr/bin/env node
// Fuente única de versión: app-version.json.
// Uso: node tools/bump-version.mjs 11.0.1 "Descripción corta del cambio"
// Actualiza index.html, manifest.json, service-worker.js, js/*.js y app-version.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [, , next, ...labelParts] = process.argv;
if (!/^\d+\.\d+\.\d+$/.test(next || '')) {
  console.error('Uso: node tools/bump-version.mjs 11.0.1 "Descripción"');
  process.exit(1);
}
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const write = (p, s) => fs.writeFileSync(path.join(root, p), s);
const current = JSON.parse(read('app-version.json')).version;
if (current === next) { console.error(`Ya estás en la versión ${next}.`); process.exit(1); }
const dash = v => v.replace(/\./g, '-');
const files = ['index.html', 'manifest.json', 'service-worker.js',
  ...fs.readdirSync(path.join(root, 'js')).filter(f => f.endsWith('.js')).map(f => `js/${f}`)];

let touched = 0;
for (const f of files) {
  const before = read(f);
  let after = before.split(current).join(next);
  if (f === 'service-worker.js') {
    after = after
      .replace(/const VERSION = '[^']*';/, `const VERSION = 'natura-vida-v${dash(next)}';`)
      .replace(/const APP_CACHE = '[^']*';/, `const APP_CACHE = 'nv-app-shell-v${dash(next)}';`)
      .replace(/const RUNTIME_CACHE = '[^']*';/, `const RUNTIME_CACHE = 'nv-runtime-v${dash(next)}';`);
  }
  if (f === 'js/supabase-config.js') after = after.replace(/version: '[^']*'/, `version: '${next}'`);
  if (after !== before) { write(f, after); touched++; }
}
const label = labelParts.join(' ') || `Natura Vida ${next}`;
const now = new Date().toISOString();
write('app-version.json', JSON.stringify({
  version: next,
  build: `${now.slice(0, 10)}-v${dash(next)}`,
  channel: JSON.parse(read('app-version.json')).channel === 'candidate' ? 'candidate' : 'stable',
  label,
  releasedAt: now,
  createdAt: now
}, null, 2) + '\n');
console.log(`Versión ${current} → ${next} (${touched} archivos actualizados + app-version.json).`);
