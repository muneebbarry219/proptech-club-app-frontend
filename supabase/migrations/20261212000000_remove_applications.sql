-- ═════════════════════════════════════════════════════════════════════════════
-- Admin: remove a broker or developer application
--
-- Run AFTER 20261211000000_one_role_per_account.sql.
--
-- Lets a LandTrack admin delete an application that was made by mistake (for
-- example a developer who applied as a broker), so that account can register
-- again in the right role.
--
-- Safety rules, checked in the database:
-- • Admins only.
-- • Only applications that are 'pending' or 'rejected'. Approved and suspended
--   accounts are suspended instead, never deleted.
-- • Never when business history exists (leads, reservations, sales,
--   commission for a broker; projects for a developer).
-- • Every removal is written to the activity feed.
-- ═════════════════════════════════════════════════════════════════════════════

begin;

create function public.dist_remove_broker_application(p_broker_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_broker dist_brokers;
begin
  if not dist_is_admin() then raise exception 'Only LandTrack admins can remove applications.'; end if;
  select * into v_broker from dist_brokers where id = p_broker_id for update;
  if v_broker.id is null then raise exception 'Broker application not found.'; end if;
  if v_broker.status not in ('pending', 'rejected') then
    raise exception 'Only pending or rejected applications can be removed. Suspend an approved broker instead.';
  end if;
  if exists (select 1 from dist_leads where broker_id = p_broker_id)
     or exists (select 1 from dist_reservations where broker_id = p_broker_id)
     or exists (select 1 from dist_sales where broker_id = p_broker_id)
     or exists (select 1 from dist_commissions where broker_id = p_broker_id) then
    raise exception 'This broker has leads or deals on record, so the application cannot be removed.';
  end if;

  delete from dist_brokers where id = p_broker_id;
  perform dist_log('broker', format('Broker application from %s was removed by LandTrack.', v_broker.agency));
end $$;

create function public.dist_remove_developer_application(p_developer_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_dev dist_developers;
begin
  if not dist_is_admin() then raise exception 'Only LandTrack admins can remove applications.'; end if;
  select * into v_dev from dist_developers where id = p_developer_id for update;
  if v_dev.id is null then raise exception 'Developer application not found.'; end if;
  if v_dev.status not in ('pending', 'rejected') then
    raise exception 'Only pending or rejected applications can be removed. Suspend an approved developer instead.';
  end if;
  if exists (select 1 from dist_projects where developer_id = p_developer_id) then
    raise exception 'This developer has projects on record, so the application cannot be removed.';
  end if;

  -- Members and private verification details are removed with the company (on delete cascade).
  delete from dist_developers where id = p_developer_id;
  perform dist_log('developer', format('Developer application from %s was removed by LandTrack.', v_dev.name));
end $$;

revoke execute on function
  public.dist_remove_broker_application(uuid), public.dist_remove_developer_application(uuid)
from public, anon;
grant execute on function
  public.dist_remove_broker_application(uuid), public.dist_remove_developer_application(uuid)
to authenticated;

commit;
