-- Remove old 6-argument overload of update_room_member so PostgREST unambiguously resolves the 7-argument version.
DROP FUNCTION IF EXISTS public.update_room_member(uuid, uuid, boolean, jsonb, bigint, bigint);
