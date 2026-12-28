create sequence if not exists public.student_membership_number_seq;

alter table public.students
  add column if not exists membership_number bigint;

alter table public.students
  alter column membership_number set default nextval('public.student_membership_number_seq');

update public.students
set membership_number = default
where membership_number is null;

alter table public.students alter column membership_number set not null;
create unique index if not exists students_membership_number_unique
  on public.students(membership_number);

grant usage on sequence public.student_membership_number_seq to service_role;

create or replace function public.keep_student_membership_number()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.membership_number is distinct from old.membership_number then
    raise exception 'A student membership number cannot be changed.';
  end if;
  return new;
end;
$$;

drop trigger if exists keep_student_membership_number on public.students;
create trigger keep_student_membership_number before update of membership_number on public.students
for each row execute function public.keep_student_membership_number();
