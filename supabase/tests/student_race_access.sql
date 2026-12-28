-- Run after 039 inside a transaction that is rolled back.
do $test$
declare
  province_a uuid;
  province_b uuid;
  school_a uuid := gen_random_uuid();
  school_b uuid := gen_random_uuid();
  subject uuid;
  scenario record;
  actual integer;
begin
  select id into province_a from public.provinces order by id limit 1;
  select id into province_b from public.provinces where id <> province_a order by id limit 1;
  insert into public.schools (id, province_id, name)
  values (school_a, province_a, 'Fixture ' || school_a), (school_b, province_b, 'Fixture ' || school_b);
  insert into public.students (school_id, first_name, last_name, race, membership_status)
  values (school_a, 'Fictional', 'Student A', 'Asian', 'active'),
         (school_b, 'Fictional', 'Student B', 'Black', 'active');

  for scenario in select * from (values
    ('super_admin', 'approved', 2), ('national_admin', 'approved', 2),
    ('hq_viewer', 'approved', 2), ('provincial_admin', 'approved', 1),
    ('school_owner', 'approved', 1), ('instructor', 'approved', 0),
    ('school_owner', 'pending', 0), ('school_owner', 'rejected', 0)
  ) as checks(portal_role, approval, expected)
  loop
    subject := gen_random_uuid();
    insert into auth.users (id, email) values (subject, subject || '@example.invalid');
    insert into public.profiles (id, email, full_name, requested_role, role, approval_status, school_id, province_id)
    values (subject, subject || '@example.invalid', 'Fictional Role Test', scenario.portal_role::public.user_role,
            scenario.portal_role::public.user_role, scenario.approval::public.approval_status, school_a, province_a);
    perform set_config('request.jwt.claim.sub', subject::text, true);
    execute 'set local role authenticated';
    select count(*) into actual from public.students where school_id in (school_a, school_b);
    if actual <> scenario.expected then
      raise exception 'Unexpected student count for %/%: expected %, got %',
        scenario.portal_role, scenario.approval, scenario.expected, actual;
    end if;
    begin
      perform race from public.students where school_id in (school_a, school_b);
      raise exception 'Direct race access unexpectedly granted for %/%', scenario.portal_role, scenario.approval;
    exception when insufficient_privilege then
      null;
    end;
    execute 'reset role';
  end loop;

  execute 'set local role service_role';
  select count(*) into actual from public.students where school_id in (school_a, school_b) and race is not null;
  if actual <> 2 then raise exception 'Statistics service cannot read both fictional race values'; end if;
  execute 'reset role';
end;
$test$;
