-- Bring every app member who signed up as "Broker / Consultant" into the
-- Property Distribution broker network, so the broker count is the real one.
--
-- 1. dist_sync_broker_from_profile(): creates a PENDING broker for a member
--    whose profile says broker, unless they already have a broker record or
--    belong to a developer company (one role per account).
-- 2. A trigger on profiles runs it for every new broker signup, and when a
--    member changes their category to broker.
-- 3. A one-time backfill imports the brokers who signed up before today.
-- 4. dist_update_my_broker_application(): a broker edits their own pending or
--    rejected application (the auto-created record starts with profile data).
-- 5. dist_approve_pending_brokers(): admin verifies and approves pending
--    brokers in bulk (all of them, or a chosen list).
--
-- Safe to run more than once.

begin;

-- ── 1. Create a pending broker from a profile ───────────────────────────────

create or replace function public.dist_sync_broker_from_profile(p_user_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  p       public.profiles%rowtype;
  v_email text;
  v_id    uuid;
begin
  select * into p from public.profiles where id = p_user_id;
  if not found then return null; end if;

  -- Only members who chose Broker / Consultant.
  if not (coalesce(p.role::text, '') = 'broker' or coalesce(p.category, '') = 'broker_consultant') then
    return null;
  end if;

  -- Already in the broker network.
  select id into v_id from dist_brokers where user_id = p_user_id;
  if found then return v_id; end if;

  -- One role per account: developers are never turned into brokers.
  if exists (select 1 from dist_developer_members where user_id = p_user_id)
     or exists (select 1 from dist_developers where created_by = p_user_id) then
    return null;
  end if;

  select email into v_email from auth.users where id = p_user_id;

  insert into dist_brokers (user_id, agency, contact_name, phone, email, city, status, documents_verified)
  values (
    p_user_id,
    coalesce(nullif(trim(p.company), ''), nullif(trim(p.full_name), ''), 'Independent broker'),
    coalesce(trim(p.full_name), ''),
    coalesce(trim(p.whatsapp), ''),
    coalesce(v_email, ''),
    case p.location::text
      when 'karachi'   then 'Karachi'
      when 'lahore'    then 'Lahore'
      when 'islamabad' then 'Islamabad'
      else ''
    end,
    'pending',
    false
  )
  on conflict (user_id) do nothing
  returning id into v_id;

  return v_id;
end $$;

revoke all on function public.dist_sync_broker_from_profile(uuid) from public, anon, authenticated;

-- ── 2. Every new broker signup joins automatically ───────────────────────────

create or replace function public.dist_profiles_sync_broker()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.dist_sync_broker_from_profile(new.id);
  return new;
end $$;

revoke all on function public.dist_profiles_sync_broker() from public, anon, authenticated;

drop trigger if exists dist_profiles_sync_broker on public.profiles;
create trigger dist_profiles_sync_broker
after insert or update of role, category on public.profiles
for each row execute function public.dist_profiles_sync_broker();

-- ── 3. One-time import of existing brokers ───────────────────────────────────

do $$
declare
  r record;
  n int := 0;
begin
  for r in
    select id from public.profiles
    where coalesce(role::text, '') = 'broker' or coalesce(category, '') = 'broker_consultant'
  loop
    if public.dist_sync_broker_from_profile(r.id) is not null then n := n + 1; end if;
  end loop;
  raise notice 'Broker sync: % app brokers are in the broker network.', n;
end $$;

-- ── 4. Broker edits their own application ────────────────────────────────────

create or replace function public.dist_update_my_broker_application(
  p_agency text, p_contact_name text, p_phone text, p_email text, p_city text, p_license_no text
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  b dist_brokers%rowtype;
begin
  select * into b from dist_brokers where user_id = auth.uid() for update;
  if not found then raise exception 'No broker application found for this account.'; end if;
  if b.status not in ('pending', 'rejected') then
    raise exception 'Your broker account is already %. Contact LandTrack to change its details.', b.status;
  end if;
  if length(trim(coalesce(p_agency, ''))) = 0 then raise exception 'Enter your agency or company name.'; end if;

  update dist_brokers set
    agency       = trim(p_agency),
    contact_name = trim(coalesce(p_contact_name, '')),
    phone        = trim(coalesce(p_phone, '')),
    email        = trim(coalesce(p_email, '')),
    city         = trim(coalesce(p_city, '')),
    license_no   = trim(coalesce(p_license_no, '')),
    status       = 'pending',
    applied_at   = case when b.status = 'rejected' then now() else b.applied_at end
  where id = b.id;

  perform dist_log('broker', format('%s updated their broker application.', trim(p_agency)), null);
  return b.id;
end $$;

revoke all on function public.dist_update_my_broker_application(text, text, text, text, text, text) from public, anon;
grant execute on function public.dist_update_my_broker_application(text, text, text, text, text, text) to authenticated;

-- ── 5. Admin: verify and approve pending brokers in bulk ─────────────────────

create or replace function public.dist_approve_pending_brokers(p_broker_ids uuid[] default null)
returns integer language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  if not public.dist_is_admin() then
    raise exception 'Only LandTrack admins can approve brokers.';
  end if;

  update dist_brokers
     set documents_verified = true,
         status = 'approved'
   where status = 'pending'
     and (p_broker_ids is null or id = any(p_broker_ids));
  get diagnostics n = row_count;

  if n > 0 then
    perform dist_log('broker', format('Verified and approved %s pending brokers in bulk.', n), null);
  end if;
  return n;
end $$;

revoke all on function public.dist_approve_pending_brokers(uuid[]) from public, anon;
grant execute on function public.dist_approve_pending_brokers(uuid[]) to authenticated;

notify pgrst, 'reload schema';

commit;
