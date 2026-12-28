-- Student race is read only by the server, which checks the portal role and school scope.
revoke select on public.students from public, anon, authenticated;
revoke select (race) on public.students from public, anon, authenticated;
grant select (
  id, school_id, instructor_id, first_name, last_name, date_of_birth,
  gender, belt_rank, membership_status, created_at, updated_at
) on public.students to authenticated;

drop policy if exists "Role scoped student visibility" on public.students;
create policy "Role scoped student visibility"
on public.students for select
to authenticated
using (
  public.is_national_admin()
  or (public.current_profile_role() = 'school_owner' and school_id = public.current_profile_school_id())
  or (public.current_profile_role() = 'provincial_admin' and exists (
    select 1 from public.schools s
    where s.id = students.school_id and s.province_id = public.current_profile_province_id()
  ))
);
