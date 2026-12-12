-- Per-project currency for Property Distribution.
--
-- Projects can now be priced in USD (default) or PKR. Every money column of a
-- project (dist_units.price_usd, dist_sales.price_usd, dist_commissions.amount_usd)
-- holds an amount in that project's currency; the columns keep their old names so
-- the app, CSV imports and API sync keep working. Lead budgets stay in USD.
--
-- The three functions below are unchanged except that their activity log
-- messages name the project's currency instead of always saying USD.

alter table public.dist_projects
  add column if not exists currency text not null default 'USD';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'dist_projects_currency_check') then
    alter table public.dist_projects
      add constraint dist_projects_currency_check check (currency in ('USD', 'PKR'));
  end if;
end $$;

create or replace function public.dist_request_reservation(
  p_unit_id uuid,
  p_lead_id uuid,
  p_payment_plan_id uuid default null,
  p_note text default ''
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_broker uuid := dist_my_broker_id();
  v_unit   dist_units%rowtype;
  v_lead   dist_leads%rowtype;
  v_id     uuid;
  v_hold   timestamptz := now() + interval '72 hours';
begin
  if v_broker is null then raise exception 'Only approved brokers can request reservations.'; end if;
  perform dist_expire_holds();

  -- Row lock: a second broker requesting the same unit waits here, then sees it blocked.
  select * into v_unit from dist_units where id = p_unit_id for update;
  if not found then raise exception 'Unit not found.'; end if;
  if not dist_broker_can_see_project(v_unit.project_id)
     or (v_unit.allocated_broker_id is not null and v_unit.allocated_broker_id <> v_broker) then
    raise exception 'You do not have access to this unit.';
  end if;
  if v_unit.status <> 'available' then
    raise exception '% is % and cannot be reserved.', v_unit.code, v_unit.status;
  end if;

  select * into v_lead from dist_leads where id = p_lead_id for update;
  if not found or v_lead.broker_id is distinct from v_broker then raise exception 'Select one of your registered buyers.'; end if;
  if v_lead.status in ('lost','won') then raise exception '% is marked %.', v_lead.full_name, v_lead.status; end if;
  if exists (select 1 from dist_reservations where lead_id = v_lead.id and status = 'requested') then
    raise exception '% already has a reservation awaiting the developer''s decision.', v_lead.full_name;
  end if;
  if p_payment_plan_id is not null
     and not exists (select 1 from dist_payment_plans where id = p_payment_plan_id and project_id = v_unit.project_id) then
    raise exception 'Choose a valid payment plan.';
  end if;

  perform set_config('dist.rpc', 'on', true);
  insert into dist_reservations (unit_id, lead_id, broker_id, payment_plan_id, status, note, hold_expires_at)
  values (v_unit.id, v_lead.id, v_broker, p_payment_plan_id, 'requested', trim(coalesce(p_note, '')), v_hold)
  returning id into v_id;
  update dist_units set status = 'blocked', hold_expires_at = v_hold where id = v_unit.id;
  update dist_leads set status = 'reserved' where id = v_lead.id;
  perform dist_log('reservation',
    format('Requested reservation of %s (%s %s) for %s. Unit blocked for 72h.', v_unit.code,
           (select currency from dist_projects where id = v_unit.project_id), v_unit.price_usd, v_lead.full_name),
    v_unit.project_id);
  return v_id;
end $$;

create or replace function public.dist_decide_reservation(p_reservation_id uuid, p_approve boolean, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
declare
  r        dist_reservations%rowtype;
  v_unit   dist_units%rowtype;
  v_proj   dist_projects%rowtype;
  v_lead   dist_leads%rowtype;
  v_sale   uuid;
  v_amount numeric;
begin
  perform dist_expire_holds();
  select * into r from dist_reservations where id = p_reservation_id for update;
  if not found then raise exception 'Reservation not found.'; end if;
  select * into v_unit from dist_units where id = r.unit_id for update;
  if not dist_can_manage_project(v_unit.project_id) then raise exception 'Not allowed.'; end if;
  if r.status <> 'requested' then raise exception 'This request is already %.', r.status; end if;
  select * into v_proj from dist_projects where id = v_unit.project_id;
  select * into v_lead from dist_leads where id = r.lead_id for update;

  perform set_config('dist.rpc', 'on', true);
  update dist_reservations
     set status = case when p_approve then 'approved' else 'rejected' end,
         decided_at = now(), decided_by = auth.uid(),
         decision_note = trim(coalesce(p_note, '')), hold_expires_at = null
   where id = r.id;

  if not p_approve then
    update dist_units set status = 'available', hold_expires_at = null where id = v_unit.id;
    update dist_leads set status = 'qualified' where id = v_lead.id;
    perform dist_log('reservation', format('Rejected reservation of %s for %s. Unit released.', v_unit.code, v_lead.full_name), v_proj.id);
    return;
  end if;

  v_amount := round(v_unit.price_usd * v_proj.commission_rate / 100);
  update dist_units set status = 'reserved', hold_expires_at = null where id = v_unit.id;
  insert into dist_sales (reservation_id, unit_id, project_id, lead_id, broker_id, price_usd, stage)
  values (r.id, v_unit.id, v_proj.id, v_lead.id, r.broker_id, v_unit.price_usd, 'booked')
  returning id into v_sale;
  insert into dist_commissions (sale_id, broker_id, rate_pct, amount_usd, status)
  values (v_sale, r.broker_id, v_proj.commission_rate, v_amount, 'pending');
  perform dist_log('reservation',
    format('Approved reservation of %s for %s. Booking of %s %s and %s %s commission (%s%%) recorded.',
           v_unit.code, v_lead.full_name, v_proj.currency, v_unit.price_usd, v_proj.currency, v_amount, v_proj.commission_rate),
    v_proj.id);
end $$;

create or replace function public.dist_mark_commission_paid(p_commission_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  c dist_commissions%rowtype;
begin
  if not dist_is_admin() then raise exception 'Only LandTrack admins can mark commission paid.'; end if;
  select * into c from dist_commissions where id = p_commission_id for update;
  if not found then raise exception 'Commission not found.'; end if;
  if c.status <> 'earned' then raise exception 'Only earned commissions (sale confirmed) can be paid out.'; end if;
  update dist_commissions set status = 'paid', paid_at = now(), paid_by = auth.uid() where id = c.id;
  perform dist_log('commission', format('Paid %s %s commission.',
    (select p.currency from dist_sales s join dist_projects p on p.id = s.project_id where s.id = c.sale_id), c.amount_usd), null);
end $$;
