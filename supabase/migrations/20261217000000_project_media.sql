-- Project photos, floor plans and location maps for Property Distribution.
--
-- • Public storage bucket "dist-media" (JPG, PNG, WEBP, max 10 MB). Files live in
--   projects/<project id>/…; anyone with the link can view them (marketing images),
--   only the project's developer team or a LandTrack admin can upload or delete.
-- • Table dist_project_media lists each image with its kind, caption and order.
--   The first photo (lowest sort) is the project's cover image.
--   Visible to the project's managers and to brokers with access, like collateral.
--
-- Safe to run more than once.

-- ─── Table ──────────────────────────────────────────────────────────────────
create table if not exists public.dist_project_media (
  id         uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.dist_projects(id) on delete cascade,
  kind       text not null default 'photo' check (kind in ('photo', 'floor_plan', 'map')),
  caption    text not null default '',
  path       text not null check (path ~ '^projects/[0-9a-f-]{36}/[^/]+$'),
  sort       integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists dist_project_media_project_idx on public.dist_project_media(project_id, kind, sort);

alter table public.dist_project_media enable row level security;

drop policy if exists dist_project_media_select on public.dist_project_media;
create policy dist_project_media_select on public.dist_project_media for select to authenticated
  using (public.dist_can_manage_project(project_id) or public.dist_broker_can_see_project(project_id));

drop policy if exists dist_project_media_write on public.dist_project_media;
create policy dist_project_media_write on public.dist_project_media for all to authenticated
  using (public.dist_can_manage_project(project_id))
  with check (public.dist_can_manage_project(project_id) and path like 'projects/' || project_id::text || '/%');

grant select, insert, update, delete on public.dist_project_media to authenticated;

-- ─── Storage bucket and access rules ────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dist-media', 'dist-media', true, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- The project id is the second folder: projects/<project id>/<file>.
create or replace function public.dist_can_manage_media_path(p_name text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  v_parts text[] := storage.foldername(p_name);
begin
  if coalesce(array_length(v_parts, 1), 0) <> 2 or v_parts[1] <> 'projects'
     or v_parts[2] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return public.dist_can_manage_project(v_parts[2]::uuid);
end $$;
grant execute on function public.dist_can_manage_media_path(text) to authenticated;

-- Public links need no policy; this one lets managers list and delete through the API.
drop policy if exists dist_media_read on storage.objects;
create policy dist_media_read on storage.objects for select to authenticated
  using (bucket_id = 'dist-media' and public.dist_can_manage_media_path(name));

drop policy if exists dist_media_upload on storage.objects;
create policy dist_media_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'dist-media' and public.dist_can_manage_media_path(name));

drop policy if exists dist_media_update on storage.objects;
create policy dist_media_update on storage.objects for update to authenticated
  using (bucket_id = 'dist-media' and public.dist_can_manage_media_path(name));

drop policy if exists dist_media_delete on storage.objects;
create policy dist_media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'dist-media' and public.dist_can_manage_media_path(name));
