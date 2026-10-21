alter table public.events
add column if not exists fee_per_attendee numeric(12,2)
check (fee_per_attendee >= 0);

create or replace function public.event_school_booking_totals()
returns table(event_id uuid, school_id uuid, attendee_count bigint, billable_count bigint)
language sql stable security invoker set search_path = public
as $$
  select event_id, school_id, count(*),
    count(*) filter (where status not in ('cancelled', 'rejected'))
  from public.event_bookings
  group by event_id, school_id;
$$;

revoke all on function public.event_school_booking_totals() from public, anon, authenticated;
grant execute on function public.event_school_booking_totals() to service_role;
