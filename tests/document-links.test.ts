import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';

function read(file: string) {
  return readFileSync(file, 'utf8');
}

test('özellik haritasındaki dosyalar ve desenler mevcut', () => {
  const missing: string[] = [];
  for (const line of read('docs/ARCHITECTURE.md').split('\n')) {
    if (!line.startsWith('|')) continue;
    let folder = '.';
    for (const [, name] of line.matchAll(/`([^`]+)`/g)) {
      if (!name.includes('/') && !name.includes('.')) continue;
      if (name.includes('/')) folder = dirname(name);
      const path = name.includes('/') || name === 'index.html' ? name : join(folder, name);
      if (!path.includes('*')) {
        if (!existsSync(path)) missing.push(path);
        continue;
      }
      const [start, end] = path.split('*');
      const dir = dirname(path);
      const found = existsSync(dir) && readdirSync(dir).some(file =>
        join(dir, file).startsWith(start) && file.endsWith(end));
      if (!found) missing.push(path);
    }
  }
  assert.deepEqual(missing, []);
});

test('proje kurallarındaki ve skill girişlerindeki yerel bağlantılar geçerli', () => {
  const files = ['AGENTS.md', 'docs/ARCHITECTURE.md'];
  for (const entry of readdirSync('.agents/skills', { withFileTypes: true })) {
    if (entry.isDirectory()) files.push(join('.agents/skills', entry.name, 'SKILL.md'));
  }
  const missing: string[] = [];
  for (const file of files) {
    for (const [, target] of read(file).matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g)) {
      if (/^[a-z]+:/i.test(target)) continue;
      if (!existsSync(resolve(dirname(file), target))) missing.push(file + ' → ' + target);
    }
  }
  assert.deepEqual(missing, []);
});
