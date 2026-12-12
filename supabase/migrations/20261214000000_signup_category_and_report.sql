-- Signup category and admin signup report.
--
-- 1. profiles.role only holds five coarse values, so "Banker / Financial
--    Institution" was stored as investor and "Academia" as tech. The new
--    profiles.category column keeps the exact category picked at signup.
--    Older rows keep category null; the report falls back to role for them.
-- 2. admin_signup_report() lists every account (including people who signed up
--    but never finished their profile) for LandTrack admins only, with email
--    from auth.users and their Property Distribution verification status.
--
-- Safe to run more than once.

begin;

alter table public.profiles add column if not exists category text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_category_check') then
    alter table public.profiles
      add constraint profiles_category_check check (
        category is null or category in (
          'real_estate_developer', 'investor', 'banker_financial_institution',
          'proptech_technology', 'broker_consultant', 'architect_designer', 'academia'
        )
      );
  end if;
end $$;

drop function if exists public.admin_signup_report();

create function public.admin_signup_report()
returns table (
  user_id         uuid,
  full_name       text,
  email           text,
  company         text,
  category        text,
  location        text,
  whatsapp        text,
  signed_up_at    timestamptz,
  last_sign_in_at timestamptz,
  email_confirmed boolean,
  verification    text
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.dist_is_admin() then
    raise exception 'Only LandTrack admins can view signups.';
  end if;

  return query
  select
    u.id,
    coalesce(p.full_name, '')::text,
    coalesce(u.email, '')::text,
    coalesce(p.company, '')::text,
    case
      when p.id is null then 'incomplete'
      when p.category is not null then p.category
      else case p.role::text
        when 'developer' then 'real_estate_developer'
        when 'broker'    then 'broker_consultant'
        when 'architect' then 'architect_designer'
        when 'tech'      then 'proptech_technology'
        when 'investor'  then 'investor'
        else coalesce(p.role::text, 'incomplete')
      end
    end::text,
    coalesce(p.location::text, '')::text,
    coalesce(p.whatsapp, '')::text,
    u.created_at,
    u.last_sign_in_at,
    u.email_confirmed_at is not null,
    coalesce(
      (select 'developer:' || d.status
         from public.dist_developer_members m
         join public.dist_developers d on d.id = m.developer_id
        where m.user_id = u.id
        order by d.created_at
        limit 1),
      (select 'broker:' || b.status from public.dist_brokers b where b.user_id = u.id limit 1),
      ''
    )::text
  from auth.users u
  left join public.profiles p on p.id = u.id
  order by u.created_at desc;
end $$;

revoke all on function public.admin_signup_report() from public, anon;
grant execute on function public.admin_signup_report() to authenticated;

notify pgrst, 'reload schema';

commit;
