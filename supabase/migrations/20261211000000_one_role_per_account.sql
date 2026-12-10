-- ═════════════════════════════════════════════════════════════════════════════
-- One distribution role per account: developer OR broker, never both.
--
-- Run AFTER 20261210000000_developer_verification.sql.
--
-- • An account linked to a developer company cannot apply as a broker.
-- • An account with a broker application (any status) cannot register or be
--   linked to a developer company.
-- • Enforced by triggers, so it holds for the app, the RPCs and admin actions.
-- • Existing data is not changed. The check at the end of this file lists any
--   account that already has both roles, so LandTrack can clean it up.
-- • Runs as one transaction: if any statement fails, nothing changes.
-- ═════════════════════════════════════════════════════════════════════════════

begin;

create function public.dist_brokers_one_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is not null
     and (tg_op = 'INSERT' or new.user_id is distinct from old.user_id)
     and exists (select 1 from dist_developer_members where user_id = new.user_id) then
    raise exception 'This account is registered as a developer, so it cannot apply as a broker.';
  end if;
  return new;
end $$;

create trigger dist_brokers_one_role before insert or update of user_id on public.dist_brokers
for each row execute function public.dist_brokers_one_role();

create function public.dist_developer_members_one_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from dist_brokers where user_id = new.user_id) then
    raise exception 'This account is registered as a broker, so it cannot be a developer.';
  end if;
  return new;
end $$;

create trigger dist_developer_members_one_role before insert or update of user_id on public.dist_developer_members
for each row execute function public.dist_developer_members_one_role();

-- Give dist_register_developer a clear message before it creates the company row.
create function public.dist_developers_one_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.created_by is not null and exists (select 1 from dist_brokers where user_id = new.created_by) then
    raise exception 'This account is registered as a broker, so it cannot register a developer company.';
  end if;
  return new;
end $$;

create trigger dist_developers_one_role before insert on public.dist_developers
for each row execute function public.dist_developers_one_role();

revoke execute on function
  public.dist_brokers_one_role(), public.dist_developer_members_one_role(), public.dist_developers_one_role()
from public, anon, authenticated;

commit;

-- After running, this should return no rows. Any row is an account that was
-- already both a broker and a developer before this rule existed.
-- select b.user_id, b.agency, d.name as developer
-- from dist_brokers b
-- join dist_developer_members m on m.user_id = b.user_id
-- join dist_developers d on d.id = m.developer_id;
