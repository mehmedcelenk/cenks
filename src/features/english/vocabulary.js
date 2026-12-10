import { escapeHtml } from '../../shared/escape.ts';
import { formatConceptBubbleHtml } from '../../shared/math-render.ts';
import { getGrammarColor, extractGrammarLabels, renderJunctionFraction } from './grammar-bubble.ts';

export const MEB_TRAPS_DICT = {};

import rawVocabDict from '../../data/generated/vocab_dict.json';
export const MEB_VOCAB_DICT = rawVocabDict;

export const CONTRACTIONS_BREAKDOWN = {
  "isn't": { tr: "değil", ar: "ليس", note: "is (-dır) + n't (olumsuzluk)" },
  "aren't": { tr: "değiller", ar: "ليسوا", note: "are (-dırlar) + n't (olumsuzluk)" },
  "wasn't": { tr: "değildi", ar: "لم يكن", note: "was (-idi) + n't (olumsuzluk)" },
  "weren't": { tr: "değildiler", ar: "لم يكونوا", note: "were (-idiler) + n't (olumsuzluk)" },
  "don't": { tr: "yapmam/yapmaz", ar: "لا / لا يفعل", note: "do (yapmak) + n't (geniş zaman olumsuz)" },
  "doesn't": { tr: "yapmaz/etmez", ar: "لا يفعل", note: "does (yapar) + n't (olumsuzluk)" },
  "didn't": { tr: "yapmadı/etmedi", ar: "لم يفعل", note: "did (yaptı) + n't (geçmiş zaman olumsuz)" },
  "can't": { tr: "yapamaz/edemez", ar: "لا يستطيع", note: "can (-ebilmek) + n't (yetersizlik)" },
  "won't": { tr: "yapmayacak", ar: "لن يفعل", note: "will (gelecek zaman) + n't (olumsuzluk)" },
  "haven't": { tr: "yapmadı / sahip değil", ar: "لم يسبq له", note: "have + n't (olumsuzluk)" },
  "hasn't": { tr: "yapmadı / sahip değil", ar: "لم يسبق له", note: "has + n't (olumsuzluk)" },
  "hadn't": { tr: "yapmamıştı", ar: "لم يكن قد", note: "had (-mişti) + n't (olumsuzluk)" },
  "wouldn't": { tr: "yapmazdı / etmezdi", ar: "ما كان ليفعل", note: "would (-erdi) + n't (olumsuzluk)" },
  "shouldn't": { tr: "yapmamalı", ar: "لا ينبغي", note: "should (-meli) + n't (olumsuz tavsiye)" },
  "couldn't": { tr: "yapamadı / edemedi", ar: "لم يستطع", note: "could (-ebildi) + n't (olumsuzluk)" },
  "mustn't": { tr: "yapmamalı (kesin yasak)", ar: "ممنوع", note: "must (zorunluluk) + n't (kesin yasak)" },
  "i'm": { tr: "ben (-im)", ar: "أنا", note: "I (ben) + 'm (am kısaltması)" },
  "you're": { tr: "sen (-sin) / siz (-siniz)", ar: "أنت / أنتم", note: "you + 're (are kısaltması)" },
  "he's": { tr: "o (-dur)", ar: "هو", note: "he (erkek) + 's (is kısaltması)" },
  "she's": { tr: "o (-dur)", ar: "هي", note: "she (kadın) + 's (is kısaltması)" },
  "it's": { tr: "o (-dur)", ar: "هو/هي لغير العاقل", note: "it (nesne/hayvan) + 's (is kısaltması)" },
  "we're": { tr: "biz (-iz)", ar: "نحن", note: "we + 're (are kısaltması)" },
  "they're": { tr: "onlar (-dırlar)", ar: "هم", note: "they + 're (are kısaltması)" }
};

export function enrichEnglishVocab(rawText) {
  if (!rawText) return '';
  const TOKEN_REGEX = /(<[^>]+>)|([A-Za-z]+(?:'[A-Za-z]+)?)/g;
  return rawText.replace(TOKEN_REGEX, (match, tag, word) => {
    if (tag) return tag;
    const lower = word.toLowerCase();
    const contraction = CONTRACTIONS_BREAKDOWN[lower];
    let tr = '';
    let ar = '';
    let note = '';

    if (contraction) {
      tr = contraction.tr;
      ar = contraction.ar;
      note = contraction.note || '';
    } else if (MEB_VOCAB_DICT[lower]) {
      const entry = MEB_VOCAB_DICT[lower];
      if (Array.isArray(entry)) {
        tr = entry[0] || '';
        ar = entry[1] || '';
      } else {
        tr = String(entry);
      }
    } else if (lower.endsWith("'s") && MEB_VOCAB_DICT[lower.slice(0, -2)]) {
      const entry = MEB_VOCAB_DICT[lower.slice(0, -2)];
      tr = (Array.isArray(entry) ? entry[0] : entry) + " (-in eki)";
      ar = (Array.isArray(entry) ? entry[1] : '') + " (ملكية)";
    }

    if (!tr && !ar) return word;
    const trAttr = escapeHtml(tr);
    const arAttr = escapeHtml(ar);
    const noteAttr = escapeHtml(note);
    return `<span class="vocab-word" data-tr="${trAttr}" data-ar="${arAttr}" data-note="${noteAttr}" onclick="showVocabBubble(this, event)">${word}</span>`;
  });
}

export let activeVocabTimeout = null;

export let activeVocabWordEl = null;

export function showVocabBubble(el, event) {
  if (event) {
    event.stopPropagation();
    event.preventDefault();
  }

  const trText = el.getAttribute('data-tr') || '';
  const arText = el.getAttribute('data-ar') || '';
  const noteText = el.getAttribute('data-note') || '';
  if (!trText && !arText) return;

  if (el.classList.contains('xray-junction')) return;
  const isSoundOff = Boolean(el.closest('.hide-sound'));
  if (el.classList.contains('sound-word') && isSoundOff) return;
  if (el.classList.contains('pos-word') && !el.classList.contains('concept-word')) {
    if (!el.classList.contains('has-sound') || isSoundOff) return;
  }

  const existingBubble = document.getElementById('activeVocabBubble');
  if (existingBubble) existingBubble.remove();
  if (activeVocabWordEl) activeVocabWordEl.classList.remove('vocab-active');
  if (activeVocabTimeout) clearTimeout(activeVocabTimeout);

  activeVocabWordEl = el;
  el.classList.add('vocab-active');

  const bubble = document.createElement('div');
  bubble.id = 'activeVocabBubble';
  bubble.className = 'vocab-bubble';

  const isJunction = el.classList.contains('xray-junction');
  let junctionData = null;
  let grammarColor = getGrammarColor(el);

  if (isJunction) {
    junctionData = renderJunctionFraction(el, trText);
    grammarColor = junctionData.roleColor;
  } else if (el.closest('.xray-sub')) grammarColor = '#2563eb';
  else if (el.closest('.xray-verb')) grammarColor = '#e11d48';
  else if (el.closest('.xray-obj')) grammarColor = '#059669';
  else if (el.closest('.xray-adv')) grammarColor = '#d97706';

  if (grammarColor) {
    bubble.style.borderColor = grammarColor;
    bubble.style.setProperty('--vocab-bubble-accent', grammarColor);
    bubble.style.boxShadow = grammarColor.startsWith('var(')
      ? '0 6px 20px -2px rgba(0, 0, 0, 0.28), 0 2px 6px rgba(0, 0, 0, 0.12)'
      : `0 10px 28px -4px ${grammarColor}40, 0 3px 8px rgba(0,0,0,0.12)`;
  }

  let mainContent = '';
  let subContent = '';
  const grammarLabels = extractGrammarLabels(el, trText, noteText);

  if (grammarLabels) {
    if (!grammarLabels.soundLabel) return;
    bubble.classList.add('vocab-bubble-compact');
    bubble.style.borderColor = 'var(--pos-edat)';
    bubble.style.setProperty('--vocab-bubble-accent', 'var(--pos-edat)');
    mainContent = `<div class="vocab-grammar-row"><span class="vocab-grammar-sound" style="color:var(--pos-edat);">${escapeHtml(grammarLabels.soundLabel)}</span></div>`;
    subContent = '';
  } else if (isJunction && junctionData) {
    mainContent = junctionData.html;
    subContent = ''; // Ayracın balonunda ampule veya alt notlara gerek yok
  } else if (trText && arText) {
    mainContent = `<span class="vocab-bubble-main"><span>${escapeHtml(trText)}</span> <span style="opacity:0.4; font-weight:400;">|</span> <span dir="rtl" style="font-family:'Amiri','Segoe UI',serif;">${escapeHtml(arText)}</span></span>`;
  } else {
    const rawVal = trText || arText;
    const parts = rawVal.split(/\s*---+\s*/);
    if (parts.length > 1) {
      const renderedParts = parts
        .map((p, idx) => {
          const isLatest = idx === parts.length - 1;
          const style = isLatest ? 'font-weight:600;' : 'opacity:0.85; font-size:0.92em; font-weight:500;';
          return `<div style="${style}">${formatConceptBubbleHtml(p.trim())}</div>`;
        })
        .join('<div class="vocab-bubble-divider" style="margin:5px 0; border-top:1px dashed color-mix(in srgb, currentColor 25%, transparent);"></div>');
      mainContent = `<span class="vocab-bubble-main">${renderedParts}</span>`;
    } else {
      mainContent = `<span class="vocab-bubble-main">${formatConceptBubbleHtml(rawVal)}</span>`;
    }
  }

  if (!grammarLabels && !isJunction && noteText) {
    subContent = `<span class="vocab-bubble-sub">${escapeHtml(noteText)}</span>`;
  }

  bubble.innerHTML = mainContent + subContent;
  document.body.appendChild(bubble);

  const positionBubble = () => {
    const rect = el.getBoundingClientRect();
    const pad = 12;
    const maxW = Math.max(180, Math.min(380, window.innerWidth - pad * 2));
    bubble.style.maxWidth = `${maxW}px`;
    bubble.style.fontSize = '';

    const spaceAbove = Math.max(80, rect.top - pad);
    const spaceBelow = Math.max(80, window.innerHeight - rect.bottom - pad);
    const maxAvailH = Math.max(spaceAbove, spaceBelow);

    let fontPx = parseFloat(window.getComputedStyle(bubble).fontSize) || 13;
    while (bubble.scrollHeight > maxAvailH && fontPx > 12) {
      fontPx = Math.max(12, fontPx - 2);
      bubble.style.fontSize = `${fontPx}px`;
    }

    bubble.style.maxHeight = `${Math.floor(maxAvailH)}px`;
    bubble.style.overflowY = 'auto';

    const bubbleRect = bubble.getBoundingClientRect();
    const below = rect.top < bubbleRect.height + pad && spaceBelow >= spaceAbove;
    bubble.classList.toggle('bubble-below', below);
    bubble.style.top = `${(below ? rect.bottom : rect.top) + window.scrollY}px`;

    const center = rect.left + rect.width / 2;
    const minCenter = pad + bubbleRect.width / 2;
    const maxCenter = Math.max(minCenter, window.innerWidth - pad - bubbleRect.width / 2);
    const left = Math.max(minCenter, Math.min(center, maxCenter));
    bubble.style.left = `${left + window.scrollX}px`;
    bubble.style.setProperty('--arrow-left', `${Math.max(14, Math.min(bubbleRect.width - 14, center - left + bubbleRect.width / 2))}px`);
  };
  positionBubble();

  bubble.querySelectorAll('.vocab-bubble-more').forEach((button) => {
    button.addEventListener('click', (e) => {
      e.stopPropagation();
      const tip = button.parentElement.querySelector('.vocab-bubble-tip');
      tip.hidden = false;
      button.setAttribute('aria-expanded', 'true');
      button.hidden = true;
      positionBubble();
      clearTimeout(activeVocabTimeout);
      activeVocabTimeout = setTimeout(closeBubble, 9000);
    });
  });

  // Kompakt dil bilgisi rozetleri için 3.5 saniye, uzun kavramlar için 9 saniye
  const isLongText = (trText.length + noteText.length) > 30;
  const timeoutMs = grammarLabels ? 3500 : (isLongText ? 9000 : 2800);

  const closeBubble = () => {
    bubble.style.animation = 'vocabPopOut 0.2s cubic-bezier(0.16, 1, 0.3, 1) forwards';
    setTimeout(() => {
      bubble.remove();
      if (activeVocabWordEl === el) {
        el.classList.remove('vocab-active');
        activeVocabWordEl = null;
      }
    }, 180);
  };
  activeVocabTimeout = setTimeout(closeBubble, timeoutMs);
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.vocab-word') && !e.target.closest('.vocab-bubble')) {
      const existingBubble = document.getElementById('activeVocabBubble');
      if (existingBubble) {
        existingBubble.remove();
        if (activeVocabWordEl) {
          activeVocabWordEl.classList.remove('vocab-active');
          activeVocabWordEl = null;
        }
        if (activeVocabTimeout) clearTimeout(activeVocabTimeout);
      }
    }
  });
}
