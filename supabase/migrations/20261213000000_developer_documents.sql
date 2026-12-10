-- ═════════════════════════════════════════════════════════════════════════════
-- Developer verification documents: NTN and CNIC file upload
--
-- Run AFTER 20261212000000_remove_applications.sql.
--
-- • Private storage bucket "dist-kyc" (not public). Files: PDF, JPG, PNG, WEBP, max 10 MB.
-- • A user can upload only into their own folder: <user id>/…
-- • A file can be read only by the user who uploaded it and LandTrack admins.
-- • The company's NTN and CNIC file paths are saved on its private details row.
-- ═════════════════════════════════════════════════════════════════════════════

begin;

alter table public.dist_developer_kyc
  add column ntn_path  text not null default '',
  add column cnic_path text not null default '';

-- ─── Storage bucket and access rules ────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dist-kyc', 'dist-kyc', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy dist_kyc_upload_own on storage.objects for insert to authenticated
  with check (bucket_id = 'dist-kyc' and (storage.foldername(name))[1] = auth.uid()::text);

create policy dist_kyc_read_own_or_admin on storage.objects for select to authenticated
  using (bucket_id = 'dist-kyc' and ((storage.foldername(name))[1] = auth.uid()::text or public.dist_is_admin()));

-- ─── Save the uploaded file paths on the caller's own application ───────────
create function public.dist_set_developer_documents(p_ntn_path text, p_cnic_path text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_dev dist_developers;
  v_prefix text := auth.uid()::text || '/';
begin
  if v_uid is null then raise exception 'Please sign in first.'; end if;
  select * into v_dev from dist_developers where created_by = v_uid;
  if v_dev.id is null then raise exception 'Register your company first.'; end if;
  if v_dev.status not in ('pending', 'rejected') then
    raise exception 'Your company is already %. Contact LandTrack to change its documents.', v_dev.status;
  end if;
  if coalesce(p_ntn_path, '') = '' or coalesce(p_cnic_path, '') = '' then
    raise exception 'Upload both the NTN certificate and the CNIC.';
  end if;
  if left(p_ntn_path, length(v_prefix)) <> v_prefix or left(p_cnic_path, length(v_prefix)) <> v_prefix then
    raise exception 'Invalid document.';
  end if;

  update dist_developer_kyc set ntn_path = p_ntn_path, cnic_path = p_cnic_path where developer_id = v_dev.id;
end $$;

revoke execute on function public.dist_set_developer_documents(text, text) from public, anon;
grant execute on function public.dist_set_developer_documents(text, text) to authenticated;

commit;

notify pgrst, 'reload schema';
