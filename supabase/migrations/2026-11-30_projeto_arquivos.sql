-- Aguiar&Co Aprova · Projetos: "Feito + arquivo"
-- Quem termina uma tarefa anexa o que produziu (ex.: concorrentes analisados) para a
-- próxima pessoa da sequência (ex.: estrategista) usar. Os arquivos ficam no bucket
-- approvals-media, na pasta projetos/<projeto>/<tarefa>/.
-- Rode uma vez no Supabase (SQL Editor). Pode rodar de novo.

create table if not exists public.projeto_arquivos (
  id           uuid primary key default gen_random_uuid(),
  tarefa_id    uuid not null references public.projeto_tarefas (id) on delete cascade,
  file_name    text not null check (char_length(file_name) between 1 and 300),
  file_url     text not null,
  storage_path text,
  file_type    text not null default '',
  size_bytes   bigint not null default 0,
  author_name  text not null default '',
  created_at   timestamptz not null default now()
);
create index if not exists projeto_arquivos_tarefa_idx on public.projeto_arquivos (tarefa_id, created_at);

alter table public.projeto_arquivos enable row level security;
drop policy if exists "projeto_arquivos access" on public.projeto_arquivos;
create policy "projeto_arquivos access" on public.projeto_arquivos
  for all to authenticated using (public.can_projetos()) with check (public.can_projetos());

-- quem tem a aba Projetos envia e apaga arquivos só da pasta projetos/
drop policy if exists "projetos uploads files" on storage.objects;
create policy "projetos uploads files" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'approvals-media' and name like 'projetos/%' and public.can_projetos());
drop policy if exists "projetos deletes files" on storage.objects;
create policy "projetos deletes files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'approvals-media' and name like 'projetos/%' and public.can_projetos());
