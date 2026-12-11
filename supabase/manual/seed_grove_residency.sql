-- Adds Dolmen Group and its project Grove Residency to Property Distribution.
--
-- Source: https://landtrack.global/projects/grove (read 2026-12-11). Only facts
-- stated on that page are used. The page gives no prices, payment plans, unit
-- list, handover date, commission or developer contact, so those are left empty:
-- add them in the app (project page → Edit details, Payment plans, Upload Excel/CSV).
--
-- The company is created approved (added by LandTrack). Nobody manages it until
-- an app account is linked: Admin → Developers → Dolmen Group → Link an account.
-- The project starts as a Draft, so brokers can't see it until it's published.
--
-- Safe to run more than once: it does nothing if the company already exists.

begin;

do $$
declare
  v_admin uuid := '59a93ce0-0570-4f71-897a-162b72decf7e';
  v_dev   uuid;
  v_proj  uuid;
begin
  if exists (select 1 from public.dist_developers where lower(name) in ('dolmen group', 'dolmen developers')) then
    raise notice 'Dolmen is already in Property Distribution; nothing added.';
    return;
  end if;

  insert into public.dist_developers
    (name, country, city, tagline, website, status, documents_verified, approved_by)
  values
    ('Dolmen Group', 'Pakistan', 'Karachi', 'Developer of Grove Residency, Karachi', '',
     'approved', true, v_admin)
  returning id into v_dev;

  insert into public.dist_projects
    (developer_id, name, city, country, district, description, handover, commission_rate, status, amenities)
  values (
    v_dev,
    'Grove Residency',
    'Karachi',
    'Pakistan',
    'Adjacent to KPT Interchange',
    'Grove Residency by Dolmen Group offers all-corner three-bedroom apartments in Karachi, adjacent to KPT Interchange. '
      || 'Towers A, B and C feature apartments of approximately 2,250–2,600 sq ft. '
      || 'The project presentation describes a nearly 30,000 sq ft elevated landscaped garden and a 250-metre walking track. '
      || 'Confirm apartment measurements and purchase terms before booking.',
    '',
    0,
    'draft',
    array[
      'All-corner apartments',
      '3-bedroom apartments, approx. 2,250–2,600 sq ft',
      'Towers A, B and C',
      'Elevated landscaped garden, nearly 30,000 sq ft',
      '250-metre walking track',
      'Adjacent to KPT Interchange'
    ]
  )
  returning id into v_proj;

  insert into public.dist_collateral (project_id, title, kind, url)
  values (v_proj, 'Grove Residency on Landtrack Global', 'other', 'https://landtrack.global/projects/grove');

  insert into public.dist_activity (kind, actor_id, project_id, message)
  values ('project', v_admin, v_proj, 'Added Dolmen Group and Grove Residency from the Landtrack Global listing.');

  raise notice 'Added Dolmen Group (%) and Grove Residency (%).', v_dev, v_proj;
end $$;

commit;
