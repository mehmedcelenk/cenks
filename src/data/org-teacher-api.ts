export async function postOrgTeacherLogin<T>(
  body: Record<string, unknown>,
  timeoutMs = 10_000,
): Promise<T & { error?: string }> {
  const res = await fetch('/api/org-teacher-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok && !data.error) data.error = 'İşlem tamamlanamadı.';
  return data;
}
