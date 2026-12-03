import type { Question, SubjectId } from '../../data/question.ts';
import type { BookletFilterMode } from '../../shared/question-filter.ts';
import type { MutableAppState, ContentViewMode, QuestionSourceMode } from '../state-types.ts';

export function createBookletActions(_state: MutableAppState) {
  return {
    setQuestionSourceMode(mode: QuestionSourceMode): void { _state.questionSourceMode = mode; },
    setVariantData(questions: readonly Question[]): void { _state.variantData = [...questions]; },
    setCurrentSubject(subject: SubjectId | null): void { _state.currentSubject = subject; },
    setSelectedCourses(courses: Iterable<string>): void { _state.selectedCourses = new Set(courses); },
    addSelectedCourse(course: string): void { _state.selectedCourses.add(course); },
    removeSelectedCourse(course: string): void { _state.selectedCourses.delete(course); },
    clearSelectedCourses(): void { _state.selectedCourses.clear(); },
    setCourseFilterMode(mode: 'AND' | 'OR'): void { _state.courseFilterMode = mode; },
    setSelectedTopicKeys(keys: Iterable<string>): void { _state.selectedTopicKeys = new Set(keys); },
    toggleTopicKey(topicKey: string): void {
      if (_state.selectedTopicKeys.has(topicKey)) {
        _state.selectedTopicKeys.delete(topicKey);
      } else {
        _state.selectedTopicKeys.add(topicKey);
      }
    },
    clearSelectedTopicKeys(): void { _state.selectedTopicKeys.clear(); },
    setSelectedExamPeriod(period: string | null): void { _state.selectedExamPeriod = period; },
    setBookletQuestions(questions: readonly Question[]): void { _state.bookletQuestions = [...questions]; },
    setBookletFilterMode(mode: BookletFilterMode): void { _state.bookletFilterMode = mode; },
    setContentViewMode(mode: ContentViewMode): void { _state.contentViewMode = mode; },
    setActiveSearchFilter(term: string): void { _state.activeSearchFilter = term; },
    setActiveBoardQuestionId(qid: number | null): void { _state.activeBoardQuestionId = qid; },
    setQuestionMealActive(qid: number, active: boolean): void {
      if (active) {
        _state.activeMealQuestionIds.add(qid);
      } else {
        _state.activeMealQuestionIds.delete(qid);
      }
    },
    toggleQuestionMealActive(qid: number): boolean {
      if (_state.activeMealQuestionIds.has(qid)) {
        _state.activeMealQuestionIds.delete(qid);
        return false;
      }
      _state.activeMealQuestionIds.add(qid);
      return true;
    },
    clearActiveQuestionMeals(): void { _state.activeMealQuestionIds.clear(); },
    setFeaturesExpanded(value: boolean): void { _state.isFeaturesExpanded = value; },
    clearExpandedQuestions(): void { _state.expandedQuestionIds.clear(); },
    toggleFeaturesExpanded(): boolean {
      _state.isFeaturesExpanded = !_state.isFeaturesExpanded;
      return _state.isFeaturesExpanded;
    },
    toggleQuestionExpanded(id: number): boolean {
      const isNow = !_state.expandedQuestionIds.has(id);
      if (isNow) _state.expandedQuestionIds.add(id); else _state.expandedQuestionIds.delete(id);
      return isNow;
    },
    toggleAnswerReveal(qid: number): boolean {
      const isNow = !_state.revealedAnswers.has(qid);
      if (isNow) _state.revealedAnswers.add(qid); else _state.revealedAnswers.delete(qid);
      return isNow;
    },
    toggleHintReveal(qid: number): boolean {
      const isNow = !_state.revealedHints.has(qid);
      if (isNow) _state.revealedHints.add(qid); else _state.revealedHints.delete(qid);
      return isNow;
    },
    appendQuestions(questions: readonly Question[]): void {
      const knownIds = new Set(_state.allData.map(question => question.id));
      for (const question of questions) {
        if (knownIds.has(question.id)) continue;
        _state.allData.push(question);
        knownIds.add(question.id);
      }
    },
    setAllData(questions: readonly Question[]): void { _state.allData = [...questions]; },
  };
}
