import type { Formula } from '../../data/formula.ts';
import { libraryManifest } from '../../data/library-manifest.ts';
import type { ConceptPair } from '../../data/pair.ts';
import type { Question } from '../../data/question.ts';
import { trNormalize } from '../../shared/search.ts';
import { getBaseSubject } from '../../shared/subject-base.ts';

export interface CompiledPair {
  readonly pair: ConceptPair;
  readonly reA: RegExp | null;
  readonly reB: RegExp | null;
}

export interface SubjectAids {
  readonly pairs: readonly CompiledPair[];
  readonly formulas: readonly Formula[];
}

function compilePattern(pattern: string): RegExp | null {
  try {
    return new RegExp(pattern, 'iu');
  } catch {
    return null;
  }
}

export function compilePairs(pairs: readonly ConceptPair[]): CompiledPair[] {
  return pairs.map(pair => ({
    pair,
    reA: compilePattern(pair.pattern_a),
    reB: compilePattern(pair.pattern_b),
  }));
}

export function hasSources(subject: string): boolean {
  const key = getBaseSubject(subject);
  return libraryManifest.some(s => s.subject === key && (s.kind === 'pairs' || s.kind === 'formulas'));
}

export function matchPairs(q: Question, pairs: readonly CompiledPair[]): ConceptPair[] {
  const haystack = `${q.soru || ''} ${Object.values(q.secenekler || {}).join(' ')}`;
  const matched: ConceptPair[] = [];
  for (const { pair, reA, reB } of pairs) {
    if ((reA && reA.test(haystack)) || (reB && reB.test(haystack))) {
      matched.push(pair);
      if (matched.length >= 2) break;
    }
  }
  return matched;
}

export function matchFormulas(q: Question, formulas: readonly Formula[]): Formula[] {
  const topicText = trNormalize(`${q.ana_konu || ''} ${q.alt_konu || ''}`);
  if (!topicText) return [];
  const topicTokens = new Set(topicText.split(/\s+/).filter(t => t.length >= 3));
  const scored: { item: Formula; score: number }[] = [];
  for (const item of formulas) {
    const kTokens = trNormalize(`${item.konu} ${item.ad}`).split(/\s+/).filter(t => t.length >= 3);
    const hits = kTokens.filter(t => topicTokens.has(t)).length;
    if (hits >= 2 || (hits === 1 && trNormalize(item.konu) === topicText)) {
      scored.push({ item, score: hits });
    }
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, 2).map(s => s.item);
}
