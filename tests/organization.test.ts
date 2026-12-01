import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canUseInstitutionalFeature,
  isInstitutionalPlanActive,
  normalizeInviteCode,
  normalizeOrganizationName,
  validateInviteCode,
  validateOrganizationName,
  type InstitutionalFeature,
  type OrganizationMembership,
} from '../src/shared/entitlements.ts';
import {
  fetchMyOrganization,
  fetchOrganizationMembers,
  joinOrganizationByCode,
  leaveOrganization,
  setOrganizationMemberRole,
} from '../src/data/organization.ts';
import { submitInstitutionalLead } from '../src/data/organization-lead.ts';
import { setSupabaseConfigOverride } from '../src/data/supabase-client.ts';
import { renderOrganizationCardSection } from '../src/features/welcome/organization-card-view.ts';
import { buildOrganizationInviteUrl } from '../src/features/welcome/organization-controller.ts';

const ALL_FEATURES: readonly InstitutionalFeature[] = ['classroom_manage', 'canvas', 'course_analytics'];
const NOW = new Date('2026-11-29T12:00:00.000Z');
const SESSION = { accessToken: 'token-1', refreshToken: 'refresh-1', user: { id: 'user-1' } };

function makeOrg(overrides: Partial<OrganizationMembership> = {}): OrganizationMembership {
  return {
    id: 'org-1',
    name: 'Örnek Kurum',
    inviteCode: 'A1B2C3D4',
    plan: 'institutional',
    planExpiresAt: null,
    role: 'owner',
    joinedAt: '2026-11-01T00:00:00.000Z',
    ...overrides,
  };
}

test('canUseInstitutionalFeature yalnızca aktif kurumsal planlı owner ve teacher rollerine izin verir', () => {
  for (const feature of ALL_FEATURES) {
    assert.equal(canUseInstitutionalFeature(null, feature, NOW), false);
    assert.equal(canUseInstitutionalFeature(makeOrg({ plan: 'free', role: 'owner' }), feature, NOW), false);
    assert.equal(canUseInstitutionalFeature(makeOrg({ plan: 'free', role: 'teacher' }), feature, NOW), false);
    assert.equal(canUseInstitutionalFeature(makeOrg({ plan: 'institutional', role: 'student' }), feature, NOW), false);
    assert.equal(canUseInstitutionalFeature(makeOrg({ plan: 'institutional', role: 'owner', planExpiresAt: null }), feature, NOW), true);
    assert.equal(canUseInstitutionalFeature(makeOrg({ plan: 'institutional', role: 'teacher', planExpiresAt: '2027-01-01T00:00:00.000Z' }), feature, NOW), true);
    assert.equal(canUseInstitutionalFeature(makeOrg({ plan: 'institutional', role: 'owner', planExpiresAt: '2026-11-29T11:59:59.000Z' }), feature, NOW), false);
    assert.equal(canUseInstitutionalFeature(makeOrg({ plan: 'institutional', role: 'owner', planExpiresAt: NOW.toISOString() }), feature, NOW), false);
    assert.equal(canUseInstitutionalFeature(makeOrg({ plan: 'institutional', role: 'owner', planExpiresAt: 'invalid-date' }), feature, NOW), false);
  }
  assert.equal(isInstitutionalPlanActive(makeOrg({ plan: 'institutional', role: 'student' }), NOW), true);
});

test('kurum adı ve davet kodu doğrulama yardımcıları sınırları kontrol eder', () => {
  assert.equal(normalizeOrganizationName('  Anadolu   İHL  '), 'Anadolu İHL');
  assert.notEqual(validateOrganizationName('A'), null);
  assert.equal(validateOrganizationName('AB'), null);
  assert.notEqual(validateOrganizationName('X'.repeat(81)), null);

  assert.equal(normalizeInviteCode('  ab 12 cd  '), 'AB12CD');
  assert.notEqual(validateInviteCode('abc'), null);
  assert.equal(validateInviteCode('abcd'), null);
});

test('fetchMyOrganization, joinOrganizationByCode, leaveOrganization ve üye yönetimi RPC akışları', async () => {
  setSupabaseConfigOverride({ url: 'https://mock.supabase.co', anonKey: 'anon-key' });
  const originalFetch = globalThis.fetch;
  const requests: { url: string; method: string; body: Record<string, unknown> }[] = [];

  try {
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
      requests.push({ url, method, body });

      if (url.endsWith('/rpc/get_my_organization')) {
        return Response.json(null);
      }
      if (url.endsWith('/rpc/join_organization_by_code')) {
        if (body.p_invite_code === 'MISSING9') {
          return Response.json({ message: 'INVITE_NOT_FOUND' }, { status: 400 });
        }
        return Response.json({
          id: 'org-2',
          name: 'Katılınan Kurum',
          invite_code: '',
          plan: 'institutional',
          plan_expires_at: '2027-01-01T00:00:00Z',
          role: 'student',
          joined_at: '2026-11-29T12:05:00Z',
        });
      }
      if (url.endsWith('/rpc/list_organization_members')) {
        return Response.json([
          { user_id: 'owner-1', name: 'Müdür', role: 'owner', joined_at: '2026-11-01T00:00:00Z' },
          { user_id: 'user-2', name: 'Ahmet Hoca', role: 'student', joined_at: '2026-11-02T00:00:00Z' },
        ]);
      }
      if (url.endsWith('/rpc/set_organization_member_role')) {
        return Response.json(true);
      }
      if (url.endsWith('/rpc/leave_organization')) {
        return Response.json(true);
      }
      return new Response('', { status: 404 });
    };

    const emptyOrg = await fetchMyOrganization(SESSION);
    assert.equal(emptyOrg.error, null);
    assert.equal(emptyOrg.data, null);
    assert.equal(requests[0].method, 'GET');

    const shortCode = await joinOrganizationByCode(SESSION, 'ab');
    assert.ok(shortCode.error);
    assert.equal(requests.length, 1);

    const notFound = await joinOrganizationByCode(SESSION, ' missing9 ');
    assert.equal(notFound.data, null);
    assert.match(notFound.error ?? '', /bulunamadı/i);
    assert.equal(requests[1].method, 'POST');

    const joined = await joinOrganizationByCode(SESSION, ' abcd 1234 ');
    assert.equal(joined.error, null);
    assert.equal(joined.data?.role, 'student');
    assert.equal(joined.data?.plan, 'institutional');

    const members = await fetchOrganizationMembers(SESSION);
    assert.equal(members.error, null);
    assert.equal(members.data?.length, 2);
    assert.equal(members.data?.[1].name, 'Ahmet Hoca');
    assert.equal(requests[3].method, 'GET');

    const promoted = await setOrganizationMemberRole(SESSION, 'user-2', 'teacher');
    assert.equal(promoted.error, null);
    assert.equal(promoted.data, true);
    assert.equal(requests[4].method, 'POST');
    assert.deepEqual(requests[4].body, { p_user_id: 'user-2', p_role: 'teacher' });

    const left = await leaveOrganization(SESSION);
    assert.equal(left.error, null);
    assert.equal(left.data, true);
    assert.equal(requests[5].method, 'POST');
  } finally {
    globalThis.fetch = originalFetch;
    setSupabaseConfigOverride(null);
  }
});

test('renderOrganizationCardSection Öğrenci Planında sadece vitrin bağlantısı sunar; Kurucu davet linki kopyalar ve üyeleri yönetir', () => {
  const baseUi = {
    busy: false,
    error: '',
    copied: false,
    members: [
      { userId: 'owner-1', name: 'Kurucu', role: 'owner', joinedAt: '2026-11-01T00:00:00Z' },
      { userId: 'stu-1', name: 'Ayşe Yılmaz', role: 'student', joinedAt: '2026-11-02T00:00:00Z' },
    ],
    membersLoading: false,
  } as const;

  assert.equal(renderOrganizationCardSection(null, baseUi, false), '');

  const emptyHtml = renderOrganizationCardSection(null, baseUi, true);
  assert.match(emptyHtml, /Biliyor musun\?/);
  assert.doesNotMatch(emptyHtml, /ps-org-card/);
  assert.doesNotMatch(emptyHtml, /data-action="org-open-create"/);
  assert.doesNotMatch(emptyHtml, /data-action="org-open-join"/);
  assert.match(emptyHtml, /data-action="org-open-upgrade"/);

  const expiredOwnerHtml = renderOrganizationCardSection(
    makeOrg({ plan: 'institutional', planExpiresAt: '2020-01-01T00:00:00.000Z', inviteCode: 'CODE9999', role: 'owner' }),
    baseUi,
    true,
  );
  assert.match(expiredOwnerHtml, /Biliyor musun\?/);
  assert.doesNotMatch(expiredOwnerHtml, /ps-org-card/);
  assert.doesNotMatch(expiredOwnerHtml, /data-action="org-copy-link"/);
  assert.doesNotMatch(expiredOwnerHtml, /data-action="org-toggle-member-role"/);
  assert.match(expiredOwnerHtml, /data-action="org-open-upgrade"/);

  const ownerHtml = renderOrganizationCardSection(makeOrg({ name: 'Test <Kurum>', inviteCode: 'CODE9999', role: 'owner' }), baseUi, true);
  assert.match(ownerHtml, /Test &lt;Kurum&gt;/);
  assert.match(ownerHtml, /Kurumsal Plan/);
  assert.match(ownerHtml, /1 Kurucu/);
  assert.match(ownerHtml, /1 Öğrenci/);
  assert.match(ownerHtml, /data-action="org-copy-link"/);
  assert.match(ownerHtml, /Ayşe Yılmaz/);
  assert.match(ownerHtml, /data-action="org-toggle-member-role"/);
  assert.match(ownerHtml, /data-next-role="teacher"/);
  assert.match(ownerHtml, /data-action="org-request-role-change"/);
  assert.match(ownerHtml, /data-next-role="owner"/);
  assert.doesNotMatch(ownerHtml, /data-action="org-leave"/);

  const confirmHtml = renderOrganizationCardSection(
    makeOrg({ inviteCode: 'CODE9999', role: 'owner' }),
    { ...baseUi, confirmRoleChange: { userId: 'stu-1', nextRole: 'owner' } },
    true,
  );
  assert.match(confirmHtml, /Kurucu yapılsın mı\?/);
  assert.match(confirmHtml, /data-action="org-confirm-role-change"/);
  assert.match(confirmHtml, /data-action="org-cancel-role-change"/);

  const teacherHtml = renderOrganizationCardSection(
    makeOrg({ role: 'teacher', inviteCode: 'CODE9999' }),
    { ...baseUi, canShare: true },
    true,
  );
  assert.match(teacherHtml, /data-action="org-copy-link"/);
  assert.match(teacherHtml, /data-action="org-share-link"/);
  assert.doesNotMatch(teacherHtml, /data-action="org-toggle-member-role"/);
  assert.doesNotMatch(teacherHtml, /data-action="org-request-role-change"/);

  assert.equal(buildOrganizationInviteUrl(' code9999 ', 'https://anlatansorular.com/'), 'https://anlatansorular.com/?kurum=CODE9999');

  const studentHtml = renderOrganizationCardSection(makeOrg({ role: 'student', inviteCode: '' }), baseUi, true);
  assert.match(studentHtml, /Öğrenci/);
  assert.match(studentHtml, /data-action="org-leave"/);
  assert.doesNotMatch(studentHtml, /data-action="org-copy-link"/);
  assert.doesNotMatch(studentHtml, /data-action="org-toggle-member-role"/);
});


test('kurumsal talep doğrulanır ve RPC kaynağı ile oturumu gönderir', async () => {
  setSupabaseConfigOverride({ url: 'https://mock.supabase.co', anonKey: 'anon-key' });
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async (url, init) => {
    called = true;
    assert.equal(url, 'https://mock.supabase.co/rest/v1/rpc/submit_institutional_lead');
    assert.deepEqual(JSON.parse(String(init?.body)), { p_org_name: 'Okul', p_contact: '1234567', p_source_feature: 'canvas', p_billing_period: 'education_term', p_student_tier: 'up_to_15' });
    assert.equal((init?.headers as Record<string, string>).Authorization, 'Bearer token-1');
    return new Response('true', { status: 200 });
  };
  try {
    assert.equal((await submitInstitutionalLead('A', '1234567', 'profile')).ok, false);
    assert.equal((await submitInstitutionalLead('Okul', '123', 'profile')).ok, false);
    assert.equal(called, false);
    assert.deepEqual(await submitInstitutionalLead(' Okul ', ' 1234567 ', 'canvas', SESSION, { billingPeriod: 'education_term', studentTier: 'up_to_15' }), { ok: true, error: null });
    globalThis.fetch = async () => new Response('false', { status: 200 });
    assert.equal((await submitInstitutionalLead('Okul', '1234567', 'profile')).ok, false);
  } finally { globalThis.fetch = originalFetch; setSupabaseConfigOverride(null); }
});
