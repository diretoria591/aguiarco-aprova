-- Sazonais: o Aprova confere a pasta do Drive do cliente e guarda os vídeos que já viu.
-- Nos dias da rotina, a demanda chega com a lista só dos vídeos novos; sem vídeo novo, já nasce concluída ("Sem vídeos novos").
create table if not exists public.drive_vistos (
  rotina_id uuid not null references public.rotinas(id) on delete cascade,
  file_id text not null,
  nome text not null default '',
  caminho text not null default '',
  visto_em timestamptz not null default now(),
  primary key (rotina_id, file_id)
);
alter table public.drive_vistos enable row level security;
drop policy if exists "team reads drive_vistos" on public.drive_vistos;
create policy "team reads drive_vistos" on public.drive_vistos for select to authenticated using (public.is_team());
