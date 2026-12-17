import { StorageKeys, progressStorageKey } from '../../../src/shared/storage-keys.ts';

// Browser regressions use checked-in lesson JSON, never a developer's live database.
// Classroom contract tests install their narrower RPC handler after this route.
export async function isolateRemoteData(target, { responsibleCourses = true } = {}) {
  // Harici font sunucularının yanıtı yerel akış testlerini geciktirmesin.
  await target.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.abort());
  if (responsibleCourses) {
    const owners = ['guest', ...['e2e-user-1', 'e2e-lesson-user', 'user-1', 'qr-test', 'student', 'other', 'ali',
      '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002']
      .map(id => `account:${id}`)];
    const keys = owners.map(owner => progressStorageKey(StorageKeys.RESPONSIBLE_COURSES, owner));
    await target.addInitScript(storageKeys => {
      for (const key of storageKeys) {
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ AOIHL: ['TÜRK DİLİ VE EDEBİYATI – 1'] }));
      }
    }, keys);
  }
  await target.route('**/rest/v1/**', route => route.fulfill({
    status: 404,
    contentType: 'application/json',
    body: JSON.stringify({ message: 'E2E uses local question fixtures.' }),
  }));
  await target.route('**/auth/v1/**', route => route.fulfill({
    status: 503,
    contentType: 'application/json',
    body: JSON.stringify({ message: 'Auth is explicitly mocked by each browser test.' }),
  }));
}
