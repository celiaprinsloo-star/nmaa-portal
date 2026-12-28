create table if not exists public.warinhari_student_sync_config (
  singleton boolean primary key default true check (singleton),
  school_id uuid not null references public.schools(id) on delete restrict
);
alter table public.warinhari_student_sync_config enable row level security;
revoke all on public.warinhari_student_sync_config from public, anon, authenticated;
grant select, update on public.warinhari_student_sync_config to service_role;

alter table public.students add column if not exists warinhari_updated_at timestamptz;

create or replace function public.sync_warinhari_students(
  p_students jsonb, p_apply boolean default false, p_new_ids text[] default '{}'
) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  target_school uuid;
  incoming record;
  existing public.students%rowtype;
  action text;
  outcomes jsonb := '[]'::jsonb;
begin
  select school_id into target_school from public.warinhari_student_sync_config where singleton for update;
  if not found then raise exception 'WarinHari school has not been configured.'; end if;
  if p_apply then
    -- Coordinate with ordinary student edits as well as other WarinHari runs.
    lock table public.students in share row exclusive mode;
  end if;

  for incoming in select * from jsonb_to_recordset(p_students) as feed(
    id text, first_name text, last_name text, date_of_birth date, gender text,
    race text, belt_rank text, status text, updated_at timestamptz
  ) loop
    if coalesce(incoming.id, '') = '' or coalesce(incoming.first_name, '') = ''
      or coalesce(incoming.last_name, '') = '' or incoming.updated_at is null
      or coalesce(incoming.status, '') not in ('active', 'inactive', 'cancelled') then
      raise exception 'Invalid WarinHari student.';
    end if;

    select * into existing from public.students
    where external_source = 'warinhari' and external_student_id = incoming.id;
    if found then
      if existing.school_id <> target_school then
        action := 'school_conflict';
      elsif existing.warinhari_updated_at >= incoming.updated_at then
        action := 'unchanged';
      else
        action := 'update';
        if p_apply then
          update public.students set first_name = incoming.first_name, last_name = incoming.last_name,
            date_of_birth = incoming.date_of_birth, gender = incoming.gender, race = incoming.race,
            belt_rank = incoming.belt_rank, membership_status = incoming.status,
            warinhari_updated_at = incoming.updated_at, updated_at = now()
          where id = existing.id and school_id = target_school;
        end if;
      end if;
    elsif exists (
      select 1 from public.students s where s.school_id = target_school
        and lower(regexp_replace(trim(s.first_name), '\s+', ' ', 'g')) =
            lower(regexp_replace(trim(incoming.first_name), '\s+', ' ', 'g'))
        and lower(regexp_replace(trim(s.last_name), '\s+', ' ', 'g')) =
            lower(regexp_replace(trim(incoming.last_name), '\s+', ' ', 'g'))
    ) then
      action := 'review_match';
    elsif incoming.status <> 'active' then
      action := 'skip_inactive';
    elsif p_apply and incoming.id = any(p_new_ids) then
      insert into public.students (school_id, first_name, last_name, date_of_birth, gender, race,
        belt_rank, membership_status, external_source, external_student_id, warinhari_updated_at)
      values (target_school, incoming.first_name, incoming.last_name, incoming.date_of_birth,
        incoming.gender, incoming.race, incoming.belt_rank, incoming.status, 'warinhari',
        incoming.id, incoming.updated_at);
      action := 'inserted';
    else
      action := 'new';
    end if;
    outcomes := outcomes || jsonb_build_array(jsonb_build_object(
      'id', incoming.id, 'name', incoming.first_name || ' ' || incoming.last_name, 'action', action
    ));
  end loop;
  return outcomes;
end;
$$;

revoke all on function public.sync_warinhari_students(jsonb, boolean, text[]) from public, anon, authenticated;
grant execute on function public.sync_warinhari_students(jsonb, boolean, text[]) to service_role;
