-- Foto de cada pessoa da equipe (aparece nos cartões das demandas e no topo)
alter table public.profiles add column if not exists avatar_url text;

-- cada pessoa da equipe pode subir a própria foto (pasta equipe/<id>/)
drop policy if exists "team uploads own photo" on storage.objects;
create policy "team uploads own photo" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'approvals-media' and public.is_team() and name like 'equipe/' || auth.uid()::text || '/%');
