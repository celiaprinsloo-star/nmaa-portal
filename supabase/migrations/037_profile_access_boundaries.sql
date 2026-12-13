-- Profile assignments are managed through the authorised server approval route.
drop policy if exists "Profiles can update self basic fields" on public.profiles;
drop policy if exists "National admins can manage profiles" on public.profiles;
revoke insert, update, delete on public.profiles from anon, authenticated;

create or replace function public.current_profile_role()
returns public.user_role language sql stable security definer set search_path = public
as $$
  select role from public.profiles where id = auth.uid() and approval_status = 'approved'
$$;

create or replace function public.current_profile_school_id()
returns uuid language sql stable security definer set search_path = public
as $$
  select school_id from public.profiles where id = auth.uid() and approval_status = 'approved'
$$;

create or replace function public.current_profile_province_id()
returns uuid language sql stable security definer set search_path = public
as $$
  select province_id from public.profiles where id = auth.uid() and approval_status = 'approved'
$$;

-- Prices and payment status are assigned by the server when an order is placed.
drop policy if exists "School owners can create own orders" on public.school_orders;
drop policy if exists "School owners can create own order items" on public.school_order_items;
