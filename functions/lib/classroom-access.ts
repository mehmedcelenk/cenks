export interface Backend {
  url: string;
  headers: Record<string, string>;
}

export async function rows<T>(db: Backend, path: string): Promise<T[]> {
  const res = await fetch(db.url + '/rest/v1/' + path, {
    headers: db.headers, signal: AbortSignal.timeout(6500),
  });
  if (!res.ok) throw new Error('Sunucu sorgusu başarısız.');
  const result: unknown = await res.json();
  if (!Array.isArray(result)) throw new Error('Geçersiz sunucu yanıtı.');
  return result;
}

export async function isStaff(db: Backend, uid: string, org: string): Promise<boolean> {
  const list = await rows<{ organizations: { plan_expires_at: string | null } }>(db,
    'organization_members?select=organizations!inner(plan_expires_at)&organizations.plan=eq.institutional'
    + '&role=in.(teacher,owner)&user_id=eq.' + encodeURIComponent(uid) + '&organization_id=eq.' + encodeURIComponent(org));
  return list.some(({ organizations: o }) => o && (o.plan_expires_at === null || Date.parse(o.plan_expires_at) > Date.now()));
}

export async function mayBroadcast(db: Backend, uid: string, roomId: string, orgId: string): Promise<boolean> {
  if (Boolean(roomId) === Boolean(orgId) || !/^[a-f0-9-]{36}$/i.test(roomId || orgId)) return false;
  if (orgId) return isStaff(db, uid, orgId);
  const [room] = await rows<{ host_id: string; organization_id: string | null }>(db,
    'classroom_rooms?select=host_id,organization_id&closed_at=is.null&id=eq.' + roomId);
  if (!room) return false;
  if (room.host_id === uid) return true;
  if (room.organization_id && await isStaff(db, uid, room.organization_id)) return true;
  const hosts = await rows(db, 'classroom_members?select=user_id&left_at=is.null&is_host=eq.true&room_id=eq.'
    + roomId + '&user_id=eq.' + encodeURIComponent(uid));
  return hosts.length === 1;
}
