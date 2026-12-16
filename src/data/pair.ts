export type PairRelation = 'confused' | 'opposite' | 'companion';

export interface ConceptPair {
  id: string;
  relation_type: PairRelation;
  domain: string;
  term_a: string;
  term_b: string;
  pattern_a: string;
  pattern_b: string;
  fark: string;
  ipucu?: string;
  concept_ids: string[];
  source: string;
}

const brands = /\b(?:valorant|minecraft|league of legends|counter.strike|cs:go|lol)\b/i;
const generic = new Set(['ankara', 'istanbul', 'izmir', 'türkiye', 'şehir', 'ülke', 'insan', 'zaman', 'yol', 'su']);

function literalPattern(term: string): string | null {
  if (term.length < 2 || term.length > 70 || term !== term.trim() ||
      !/^[\p{L}\p{N}]+(?:[ -][\p{L}\p{N}]+)*$/u.test(term) ||
      generic.has(term.toLocaleLowerCase('tr'))) return null;
  const escaped = term.toLocaleLowerCase('tr').replace(/[-]/g, '\\-');
  return `(?<!\\w)${escaped}(?:['’]?\\w{0,5})(?!\\w)`;
}

export function compilePairPattern(term: string): RegExp {
  if (!literalPattern(term)) throw new Error('Geçersiz ikili terimi.');
  const escaped = term.toLocaleLowerCase('tr').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?:['’]?\\p{L}{0,5})(?![\\p{L}\\p{N}_])`, 'u');
}

function legacyPattern(term: string): string {
  return `\\b${term.replace(/-/g, '\\-')}\\b`;
}

import { isRecord } from '../shared/guards.ts';

export function parsePairs(value: unknown): ConceptPair[] {
  if (!Array.isArray(value)) throw new Error('İkili verisi dizi olmalı.');
  const ids = new Set<string>();
  const pairs = new Set<string>();
  return value.map((item: unknown) => {
    if (!isRecord(item)) throw new Error('Geçersiz ikili.');
    const { id, relation_type, domain, term_a, term_b, pattern_a, pattern_b, fark, ipucu, concept_ids, source } = item;
    if (typeof id !== 'string' || !id.trim() || typeof domain !== 'string' || !/^[A-Z][A-Z0-9_]*$/.test(domain) ||
        (relation_type !== 'confused' && relation_type !== 'opposite' && relation_type !== 'companion') ||
        typeof term_a !== 'string' || typeof term_b !== 'string' ||
        !literalPattern(term_a) || !literalPattern(term_b) || (pattern_a !== literalPattern(term_a) && pattern_a !== legacyPattern(term_a)) ||
        (pattern_b !== literalPattern(term_b) && pattern_b !== legacyPattern(term_b)) ||
        typeof fark !== 'string' || !fark.trim() || fark.length > 140 ||
        (ipucu !== undefined && (typeof ipucu !== 'string' || !ipucu.trim() || ipucu.length > 120)) ||
        !Array.isArray(concept_ids) || !concept_ids.every((id: unknown) => typeof id === 'string' && !!id.trim()) ||
        typeof source !== 'string' || !source.trim() || brands.test([term_a, term_b, fark, ipucu ?? ''].join(' '))) {
      throw new Error('Geçersiz ikili alanı.');
    }
    const key = [term_a.toLocaleLowerCase('tr'), term_b.toLocaleLowerCase('tr')].sort().join('\0');
    if (ids.has(id) || pairs.has(`${domain}\0${key}`) || term_a.toLocaleLowerCase('tr') === term_b.toLocaleLowerCase('tr') ||
        compilePairPattern(term_a).test(term_b.toLocaleLowerCase('tr')) || compilePairPattern(term_b).test(term_a.toLocaleLowerCase('tr'))) {
      throw new Error('Tekrarlanan veya çakışan ikili.');
    }
    ids.add(id);
    pairs.add(`${domain}\0${key}`);
    return { id, relation_type, domain, term_a, term_b, pattern_a: pattern_a as string, pattern_b: pattern_b as string,
      fark, ...(ipucu === undefined ? {} : { ipucu }), concept_ids, source };
  });
}
