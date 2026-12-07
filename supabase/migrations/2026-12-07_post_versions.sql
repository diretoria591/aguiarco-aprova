-- Histórico de versões de cada conteúdo: antes de a equipe trocar o material (arquivos ou legenda)
-- de uma versão que o cliente já viu e respondeu, guarda uma cópia dela. Na área de aprovação o
-- cliente vê a versão nova primeiro e arrasta para o lado para ver as anteriores.

create table if not exists public.post_versions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  version int not null,
  caption text not null default '',
  -- [{file_url, file_type, file_name, order_index, storage_path}]
  media jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (post_id, version)
);

alter table public.post_versions enable row level security;

drop policy if exists "client reads own versions" on public.post_versions;
create policy "client reads own versions" on public.post_versions for select to anon
  using (exists (select 1 from public.posts p where p.id = post_versions.post_id and p.client_id = public.request_client_id()));

drop policy if exists "team reads versions" on public.post_versions;
create policy "team reads versions" on public.post_versions for select to authenticated
  using (public.is_team());

/** Guarda a versão como está agora (uma vez por versão; as próximas chamadas não fazem nada). */
create or replace function public.snapshot_post_version(p_post uuid, p_version int, p_caption text)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.post_versions (post_id, version, caption, media)
  select p_post, p_version, coalesce(p_caption, ''),
         coalesce(jsonb_agg(jsonb_build_object(
           'file_url', m.file_url, 'file_type', m.file_type, 'file_name', m.file_name,
           'order_index', m.order_index, 'storage_path', m.storage_path) order by m.order_index), '[]'::jsonb)
    from public.post_media m where m.post_id = p_post
  on conflict (post_id, version) do nothing;
end;
$$;

-- só vale guardar o que o cliente já viu e respondeu (pediu alteração, reprovou ou aprovou)
create or replace function public.on_post_media_snapshot()
returns trigger language plpgsql security definer set search_path = public as $$
declare p record;
begin
  select id, version, caption, status into p from public.posts where id = coalesce(new.post_id, old.post_id);
  if found and p.status in ('adjustment_requested', 'rejected', 'approved') then
    perform public.snapshot_post_version(p.id, p.version, p.caption);
  end if;
  return coalesce(new, old);
exception when others then
  return coalesce(new, old); -- o histórico nunca bloqueia a troca do material
end;
$$;

drop trigger if exists post_media_snapshot on public.post_media;
create trigger post_media_snapshot before insert or update or delete on public.post_media
  for each row execute function public.on_post_media_snapshot();

create or replace function public.on_post_version_snapshot()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.version is distinct from old.version or new.caption is distinct from old.caption)
     and old.status in ('adjustment_requested', 'rejected', 'approved') then
    perform public.snapshot_post_version(old.id, old.version, old.caption);
  end if;
  return new;
exception when others then
  return new;
end;
$$;

drop trigger if exists posts_version_snapshot on public.posts;
create trigger posts_version_snapshot before update of version, caption on public.posts
  for each row execute function public.on_post_version_snapshot();
