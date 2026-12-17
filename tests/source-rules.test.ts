import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
import { reviewSource, unexpectedEvents } from '../scripts/architecture-ast.js';

function review(source: string) {
  return reviewSource(ts.createSourceFile('sample.ts', source, ts.ScriptTarget.Latest, true));
}

test('yeni inline olaylar ve eski işleyicinin ikinci kullanımı reddedilir', () => {
  const path = 'src/features/search/search.js';
  const button = '<button onclick="loadSingleSearchQuestion(1)">';
  assert.deepEqual(unexpectedEvents(path, button), []);
  assert.equal(unexpectedEvents(path, button + button).length, 1);
  const { markup } = review('const html = `<img src="${src}" onError="fail()">`;');
  assert.deepEqual(unexpectedEvents('sample.ts', markup), ['onerror:fail']);
  assert.deepEqual(unexpectedEvents('index.html', '<button data-action="save">'), []);
});

test('okunabilirlik uyarıları yorumları ve açıklamalı catch bloklarını atlar', () => {
  assert.deepEqual(review('// if (a) {}\ntry {} catch { /* isteğe bağlı */ }').warnings, []);
  assert.equal(review('try {} catch {}').warnings.length, 1);
  assert.equal(review('const x = a ? b : c ? d : e;').warnings.length, 1);
  assert.equal(review('if (a) if (b) if (c) if (d) run();').warnings.length, 1);
});
