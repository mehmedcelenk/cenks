begin;
set local lock_timeout = '2s';
alter table public.classroom_rooms add column monitor_settings jsonb not null default '{}';
alter table public.classroom_members add column video_until timestamptz,
  add column spam_until timestamptz, add column idle_since timestamptz;

create or replace function public.publish_room_announcement(p_room_id uuid,p_connection_id uuid,p_text text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not classroom_private.is_room_host(p_room_id,auth.uid()) then raise exception 'FORBIDDEN'; end if;
  if p_connection_id is not null then perform classroom_private.assert_member(p_room_id,p_connection_id); end if;
  if p_text is null or char_length(btrim(p_text)) not between 1 and 280 then raise exception 'INVALID_INPUT'; end if;
  update public.classroom_rooms set announcement=btrim(p_text),announcement_id=announcement_id+1
    where id=p_room_id and closed_at is null;
  if not found then raise exception 'ROOM_CLOSED'; end if;
end; $$;

create function public.report_room_activity(p_room_id uuid,p_video boolean,p_spam boolean,p_idle_ms integer)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.classroom_members set
    video_until=case when p_video then now()+interval '35 seconds' end,
    spam_until=case when p_spam then now()+interval '3 minutes' else spam_until end,
    idle_since=case when p_idle_ms>0 then now()-least(p_idle_ms,86400000)*interval '1 millisecond' end
  where room_id=p_room_id and user_id=auth.uid() and left_at is null and online
    and exists(select from public.classroom_rooms where id=p_room_id and closed_at is null);
  if not found then raise exception 'NOT_ACTIVE'; end if;
end; $$;

create function public.update_room_monitor(p_room_id uuid,p_patch jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not classroom_private.is_room_host(p_room_id,auth.uid()) then raise exception 'FORBIDDEN'; end if;
  if jsonb_typeof(p_patch) is distinct from 'object' or length(p_patch::text)>64000
    or p_patch - array['breakIntervals','lessonSlots','allowanceMin','reportResetAt','breakUntil','exitRules'] <> '{}'
    then raise exception 'INVALID_INPUT'; end if;
  if jsonb_typeof(p_patch->'allowanceMin') <> 'number'
    or jsonb_typeof(p_patch->'reportResetAt') <> 'number'
    or jsonb_typeof(p_patch->'breakUntil') not in ('number','null')
    or exists(select from jsonb_array_elements(p_patch->'lessonSlots') s
      where jsonb_typeof(s->'from') is distinct from 'string' or jsonb_typeof(s->'to') is distinct from 'string')
    or exists(select from jsonb_array_elements(p_patch->'breakIntervals') b
      where jsonb_typeof(b->'from') is distinct from 'number' or not (b ? 'to') or jsonb_typeof(b->'to') not in ('number','null'))
    or exists(select from jsonb_each(p_patch->'exitRules') r
      where jsonb_typeof(r.value) <> 'object' or jsonb_typeof(r.value->'allowed') <> 'array'
        or jsonb_typeof(r.value->'resetAt') <> 'number')
    then raise exception 'INVALID_INPUT'; end if;
  update public.classroom_rooms set monitor_settings=monitor_settings||p_patch
    where id=p_room_id and closed_at is null;
  if not found then raise exception 'ROOM_CLOSED'; end if;
end; $$;

create function public.read_room_monitor(p_room_ids uuid[])
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(r.id,jsonb_build_object(
   'now',floor(extract(epoch from now())*1000),'settings',r.monitor_settings,
   'members',(select jsonb_object_agg(m.user_id,jsonb_build_object(
     'video',m.online and m.left_at is null and m.video_until>now(),'spam',m.spam_until>now(),
     'joined',floor(extract(epoch from m.joined_at)*1000),
     'idle',case when m.online and m.idle_since>=m.joined_at then extract(epoch from now()-m.idle_since)*1000 else 0 end))
     from public.classroom_members m where m.room_id=r.id),
   'events',(select coalesce(jsonb_agg(jsonb_build_object('id',e.id::text,'timestamp',floor(extract(epoch from e.happened_at)*1000),
     'studentId',e.user_id,'studentName',e.name,'type',e.kind) order by e.id),'[]')
     from public.classroom_events e where e.room_id=r.id and e.kind in ('JOIN','LEAVE','AWAY','RETURN','OFFLINE','ONLINE'))
  )),'{}') from public.classroom_rooms r where r.id=any(p_room_ids) and r.closed_at is null
    and classroom_private.is_room_host(r.id,auth.uid());
$$;
revoke all on function public.report_room_activity(uuid,boolean,boolean,integer), public.update_room_monitor(uuid,jsonb), public.read_room_monitor(uuid[]) from public,anon;
grant execute on function public.report_room_activity(uuid,boolean,boolean,integer), public.update_room_monitor(uuid,jsonb), public.read_room_monitor(uuid[]) to authenticated;
commit;
