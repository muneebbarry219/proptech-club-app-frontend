-- Event entry pass.
-- An admin turns the pass on for an event and uploads a 1280x1600 background
-- design. A signed-in user fills in photo, name, designation and company, and
-- the app draws the pass image on the device. Saving a pass also registers the
-- user as a confirmed attendee of the event.

alter table public.events
  add column if not exists pass_enabled boolean not null default false,
  add column if not exists pass_template_url text;

comment on column public.events.pass_enabled is
  'Shows the entry pass card on the event page instead of the Register button.';
comment on column public.events.pass_template_url is
  'Public URL of the 1280x1600 pass background. Null uses the design bundled in the app.';

create table if not exists public.event_passes (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) between 1 and 80),
  designation text not null check (char_length(trim(designation)) between 1 and 80),
  company text not null check (char_length(trim(company)) between 1 and 80),
  photo_url text not null check (photo_url ~ '^https://' and char_length(photo_url) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, user_id)
);

create index if not exists event_passes_event_idx on public.event_passes (event_id, created_at desc);

alter table public.event_passes enable row level security;

-- Users read their own pass; the admin reads every pass.
drop policy if exists "Users read own event pass" on public.event_passes;
create policy "Users read own event pass"
on public.event_passes for select
to authenticated
using (
  auth.uid() = user_id
  or auth.uid() = '59a93ce0-0570-4f71-897a-162b72decf7e'::uuid
);

-- Writes go only through save_event_pass(), which checks the event.
revoke insert, update, delete on public.event_passes from anon, authenticated;
grant select on public.event_passes to authenticated;

create or replace function public.save_event_pass(
  p_event_id uuid,
  p_full_name text,
  p_designation text,
  p_company text,
  p_photo_url text
)
returns public.event_passes
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_is_admin boolean := auth.uid() = '59a93ce0-0570-4f71-897a-162b72decf7e'::uuid;
  v_pass public.event_passes;
begin
  if v_user_id is null then
    raise exception 'Please sign in to create your pass';
  end if;

  if not exists (
    select 1 from public.events e
    where e.id = p_event_id
      and e.pass_enabled = true
      and (e.is_published = true or v_is_admin)
      and coalesce(e.end_date, e.event_date + interval '1 day') > now()
  ) then
    raise exception 'Passes are not available for this event';
  end if;

  insert into public.event_passes (event_id, user_id, full_name, designation, company, photo_url)
  values (p_event_id, v_user_id, trim(p_full_name), trim(p_designation), trim(p_company), trim(p_photo_url))
  on conflict (event_id, user_id) do update set
    full_name = excluded.full_name,
    designation = excluded.designation,
    company = excluded.company,
    photo_url = excluded.photo_url,
    updated_at = now()
  returning * into v_pass;

  insert into public.event_attendees (event_id, user_id, status, message)
  values (p_event_id, v_user_id, 'confirmed', null)
  on conflict (event_id, user_id) do update set status = 'confirmed', message = null, updated_at = now();

  return v_pass;
end;
$$;

revoke all on function public.save_event_pass(uuid, text, text, text, text) from public;
grant execute on function public.save_event_pass(uuid, text, text, text, text) to authenticated;

-- Admin list of everyone who made a pass, for the Excel export.
create or replace function public.event_pass_report(p_event_id uuid)
returns table (
  full_name text,
  designation text,
  company text,
  email text,
  whatsapp text,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if auth.uid() is distinct from '59a93ce0-0570-4f71-897a-162b72decf7e'::uuid then
    raise exception 'Only the admin can export passes';
  end if;

  return query
  select p.full_name, p.designation, p.company, u.email::text, pr.whatsapp, p.created_at, p.updated_at
  from public.event_passes p
  join auth.users u on u.id = p.user_id
  left join public.profiles pr on pr.id = p.user_id
  where p.event_id = p_event_id
  order by p.created_at desc;
end;
$$;

revoke all on function public.event_pass_report(uuid) from public;
grant execute on function public.event_pass_report(uuid) to authenticated;

-- Pass photos: public files, one folder per user (<user_id>/<event_id>.<ext>).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-passes', 'event-passes', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users read own pass photos" on storage.objects;
create policy "Users read own pass photos"
on storage.objects for select
to authenticated
using (bucket_id = 'event-passes' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users upload own pass photos" on storage.objects;
create policy "Users upload own pass photos"
on storage.objects for insert
to authenticated
with check (bucket_id = 'event-passes' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users replace own pass photos" on storage.objects;
create policy "Users replace own pass photos"
on storage.objects for update
to authenticated
using (bucket_id = 'event-passes' and (storage.foldername(name))[1] = auth.uid()::text)
with check (bucket_id = 'event-passes' and (storage.foldername(name))[1] = auth.uid()::text);
