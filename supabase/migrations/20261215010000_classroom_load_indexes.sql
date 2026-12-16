-- Performance indexes for 60+ concurrent classroom sessions
-- Reduces sequential scans on classroom_rooms, classroom_members, classroom_events, and organization_members.

CREATE INDEX IF NOT EXISTS idx_classroom_rooms_open_org
  ON public.classroom_rooms (organization_id, created_at DESC)
  WHERE closed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_classroom_members_room_user
  ON public.classroom_members (room_id, user_id);

CREATE INDEX IF NOT EXISTS idx_classroom_events_room_id_desc
  ON public.classroom_events (room_id, id DESC);

CREATE INDEX IF NOT EXISTS idx_organization_members_user_org
  ON public.organization_members (user_id, organization_id);
