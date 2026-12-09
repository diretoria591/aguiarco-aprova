-- Rotina da Duda: seg, qua e sex (dia sim, dia não, só dias úteis), prazo até as 15h: mapear no Drive do Espaço Hi Beleza
-- os conteúdos sazonais (eventos, datas, o que é bom postar logo) ainda não publicados, escrever as legendas e mandar para a Ellen aprovar.
-- Sem vídeos novos: botão "Sem vídeos novos" conclui a demanda (fica registrado em tarefas.nota).
alter table public.rotinas drop constraint if exists rotinas_tipo_check;
alter table public.rotinas add constraint rotinas_tipo_check check (tipo in ('repost', 'overview', 'destaques', 'drive', 'sazonais'));
alter table public.tarefas add column if not exists nota text not null default '';
insert into public.rotinas (tipo, profile_id, freq, dia_semana, dias, hora, client_ids, por_cliente, pausa_ini, pausa_fim, pausas) values
  ('sazonais', '2df7901e-7a02-4647-a661-f4f264f35e42', 'diaria', 1, '{1,3,5}', '11:00',
   '{b581d1fb-b26e-45d0-958f-b2c7f97c1c53}', false,
   '2027-01-01', '2027-01-07', '[{"ini": "2026-12-24", "fim": "2026-12-25"}]')
on conflict (tipo, profile_id) do nothing;
