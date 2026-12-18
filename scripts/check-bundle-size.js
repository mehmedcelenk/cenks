import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

// Only the current entry points count. Previous releases can coexist in dist.
const html = readFileSync('dist/index.html', 'utf8');
const budgets = [
  [/assets\/app-[\w-]+\.js/, 200],
  [/assets\/styles-[\w-]+\.css/, 55],
];
for (const [pattern, kib] of budgets) {
  const file = html.match(pattern)?.[0];
  if (!file) throw new Error('Derleme giriş dosyası bulunamadı ' + pattern);
  const bytes = gzipSync(readFileSync('dist/' + file)).length;
  console.log(file, (bytes / 1024).toFixed(1), '/', kib, 'KiB gzip');
  if (bytes > kib * 1024) process.exitCode = 1;
}
