-- Rotina diária: repostar nos stories os stories que marcam o perfil.
-- • Carol: Espaço Hi Beleza e Espaço Hi Saude
-- • Duda: Ellen Amadi e VN Concept
-- Sem horário de prazo (cria no começo do dia); mesmas pausas do repost de cada uma.
alter table public.rotinas drop constraint if exists rotinas_tipo_check;
alter table public.rotinas add constraint rotinas_tipo_check check (tipo in ('repost','overview','destaques','drive','sazonais','material','tiktok','tiktok_drive','comentarios','comentarios_2','marcacoes'));
insert into public.rotinas (tipo, profile_id, freq, dia_semana, hora, client_ids, por_cliente, pausa_ini, pausa_fim, pausas)
select 'marcacoes', v.profile_id, 'diaria', 1, '08:00', v.client_ids, false, r.pausa_ini, r.pausa_fim, r.pausas
from (values
  ('729653d1-5e2a-472e-acf2-49bcda53c4b4'::uuid, '{b581d1fb-b26e-45d0-958f-b2c7f97c1c53,bcc36ee3-7df3-47c1-bd1a-43d67cb97baa}'::uuid[]),
  ('2df7901e-7a02-4647-a661-f4f264f35e42'::uuid, '{249980dc-22b8-4111-9a5b-0ce44dd66474,82b258b2-fde5-4793-a9ad-22e143361d38}'::uuid[])
) as v(profile_id, client_ids)
left join public.rotinas r on r.tipo = 'repost' and r.profile_id = v.profile_id
on conflict (tipo, profile_id) do nothing;
