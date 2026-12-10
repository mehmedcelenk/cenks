-- Kurum bazlı YouTube kanal listesi (sadece kurucu/öğretmen düzenler, tüm kurum üyeleri okur)
alter table public.organizations
  add column if not exists video_channels text[] not null default '{}';

create or replace function public.get_my_org_video_channels()
returns text[]
language sql
security definer
set search_path = public
as $$
  select coalesce(o.video_channels, '{}')
  from public.organization_members m
  join public.organizations o on o.id = m.organization_id
  where m.user_id = auth.uid()
  limit 1;
$$;

create or replace function public.set_my_org_video_channels(p_channels text[])
returns text[]
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
begin
  select m.organization_id into v_org_id
  from public.organization_members m
  where m.user_id = auth.uid()
    and m.role in ('owner', 'teacher')
  limit 1;

  if v_org_id is null then
    raise exception 'Yetkiniz yok';
  end if;

  update public.organizations
  set video_channels = coalesce(p_channels, '{}')
  where id = v_org_id;

  return coalesce(p_channels, '{}');
end;
$$;

grant execute on function public.get_my_org_video_channels() to authenticated;
grant execute on function public.set_my_org_video_channels(text[]) to authenticated;
