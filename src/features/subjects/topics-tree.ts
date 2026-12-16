import { escapeHtml, escapeJs } from '../../shared/escape.ts';
import { matchesSubject } from '../../data/subjects.js';

export interface AggregatedTopic {
  key: string;
  ana_konu?: string;
  alt_konu?: string;
  count: number;
  courses: Record<string, number>;
  avg_per_exam?: number;
  period_count?: number;
  instWrong?: number;
  instTotal?: number;
  roomWrong?: number;
  roomTotal?: number;
}

function renderTopicStatBadge(t: AggregatedTopic): string {
  if (t.roomWrong && t.roomWrong > 0) {
    return `<span class="topic-error-badge room" title="Oda Hatası: ${t.roomWrong}">👥 ${t.roomWrong}Y</span>`;
  }
  if (t.instWrong && t.instWrong > 0) {
    return `<span class="topic-error-badge inst" title="Kurs Hatası: ${t.instWrong}">🔥 ${t.instWrong}Y</span>`;
  }
  return '';
}

export interface SubjectFolderInfo {
  id: string;
  name: string;
  icon: string;
}

function groupTopicsByParent(subjTopics: AggregatedTopic[]): Map<string, AggregatedTopic[]> {
  const grouped = new Map<string, AggregatedTopic[]>();
  subjTopics.forEach(t => {
    const parentKey = (t.ana_konu && t.alt_konu && t.ana_konu !== t.alt_konu)
      ? t.ana_konu
      : (t.ana_konu || t.alt_konu || 'Genel');
    const group = grouped.get(parentKey) || [];
    group.push(t);
    grouped.set(parentKey, group);
  });
  return grouped;
}

function renderTopicGroupHtml(parentKey: string, group: AggregatedTopic[], selectedTopicKeys: ReadonlySet<string>): string {
  const allKeys = group.map(t => t.key);
  const isAll = allKeys.length > 0 && allKeys.every(k => selectedTopicKeys.has(k));
  const isPartial = !isAll && allKeys.some(k => selectedTopicKeys.has(k));
  const expanded = isAll || isPartial;
  const totalGroupQuestions = group.reduce((sum, item) => sum + item.count, 0);

  const nestedHtml = group.map(t => {
    const isSelected = selectedTopicKeys.has(t.key);
    return `
      <div class="drawer-topic-item child-item ${isSelected ? 'selected' : ''}" data-select-topic="${escapeJs(t.key)}">
        <span class="tree-checkbox ${isSelected ? 'checked' : ''}" aria-hidden="true">${isSelected ? '✓' : ''}</span>
        <span class="drawer-topic-name">${escapeHtml(t.alt_konu || t.ana_konu || 'Genel')}</span>
        <span class="drawer-topic-count-num">${t.count} soru</span>
        ${renderTopicStatBadge(t)}
      </div>`;
  }).join('');

  return `
    <div class="drawer-topic-group ${expanded ? 'open' : ''}" data-topic-group="${escapeJs(parentKey)}">
      <button type="button" class="drawer-topic-group-header" data-topic-toggle-group="${escapeJs(parentKey)}" aria-expanded="${expanded ? 'true' : 'false'}">
        <span class="drawer-topic-group-title">
          <span class="tree-checkbox ${isAll ? 'checked' : (isPartial ? 'partial' : '')}" data-group-checkbox="${escapeJs(parentKey)}" aria-hidden="true">${isAll ? '✓' : (isPartial ? '–' : '')}</span>
          <span class="drawer-topic-group-name">${escapeHtml(parentKey || 'Genel')}</span>
        </span>
        <div class="drawer-topic-group-meta">
          <span class="drawer-topic-count-num group-count">${totalGroupQuestions} soru</span>
          <span class="drawer-topic-dropdown-caret" aria-hidden="true">${expanded ? '⌄' : '›'}</span>
        </div>
      </button>
      <div class="drawer-topic-group-body">${nestedHtml}</div>
    </div>`;
}

function renderSingleTopicHtml(t: AggregatedTopic, selectedTopicKeys: ReadonlySet<string>): string {
  const isSelected = selectedTopicKeys.has(t.key);
  const topicLabelHtml = (t.ana_konu && t.alt_konu && t.ana_konu !== t.alt_konu)
    ? `<span class="topic-ak">${escapeHtml(t.ana_konu)}</span><span class="topic-slash">/</span><span class="topic-sub">${escapeHtml(t.alt_konu)}</span>`
    : `<span class="topic-sub">${escapeHtml(t.alt_konu || t.ana_konu)}</span>`;

  return `
    <div class="drawer-topic-item ${isSelected ? 'selected' : ''}" data-select-topic="${escapeJs(t.key)}">
      <span class="tree-checkbox ${isSelected ? 'checked' : ''}" aria-hidden="true">${isSelected ? '✓' : ''}</span>
      <span class="drawer-topic-name">${topicLabelHtml}</span>
      <span class="drawer-topic-count-num">${t.count} soru</span>
      ${renderTopicStatBadge(t)}
    </div>`;
}

function renderSubjectFolderHtml(s: SubjectFolderInfo, subjTopics: AggregatedTopic[], selectedTopicKeys: ReadonlySet<string>): string {
  const subjTotal = subjTopics.reduce((sum, t) => sum + t.count, 0);
  const groupedTopics = groupTopicsByParent(subjTopics);
  let innerHtml = '';
  groupedTopics.forEach((group, parentKey) => {
    innerHtml += group.length > 1
      ? renderTopicGroupHtml(parentKey, group, selectedTopicKeys)
      : renderSingleTopicHtml(group[0], selectedTopicKeys);
  });

  const allSubjKeys = subjTopics.map(t => t.key);
  const isAll = allSubjKeys.length > 0 && allSubjKeys.every(k => selectedTopicKeys.has(k));
  const isPartial = !isAll && allSubjKeys.some(k => selectedTopicKeys.has(k));

  return `
    <div class="drawer-subject-folder open" data-subject-folder="${s.id}">
      <button type="button" class="drawer-subject-folder-header" data-toggle-subject-folder="${s.id}">
        <div class="folder-header-left">
          <span class="tree-checkbox ${isAll ? 'checked' : (isPartial ? 'partial' : '')}" data-folder-checkbox="${s.id}" aria-hidden="true">${isAll ? '✓' : (isPartial ? '–' : '')}</span>
          <span>${s.icon}</span>
          <span>${escapeHtml(s.name)}</span>
        </div>
        <div class="folder-header-right">
          <span class="folder-count">${subjTotal} soru</span>
          <span class="folder-caret">⌄</span>
        </div>
      </button>
      <div class="drawer-subject-folder-body">${innerHtml}</div>
    </div>`;
}

export function renderTopicsTreeHtml(
  topics: AggregatedTopic[],
  activeSubjects: SubjectFolderInfo[],
  selectedTopicKeys: ReadonlySet<string>
): string {
  let html = '';
  activeSubjects.forEach(s => {
    const subjTopics = topics.filter(t => Object.keys(t.courses).some(c => matchesSubject({ ders: c }, s.id)));
    if (subjTopics.length > 0) html += renderSubjectFolderHtml(s, subjTopics, selectedTopicKeys);
  });
  return html;
}
