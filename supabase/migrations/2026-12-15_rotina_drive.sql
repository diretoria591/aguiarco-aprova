-- Rotina da Renata: seg, qua e sex, conferir os vídeos brutos que o Felipe sobe no Drive do Espaço Hi e separar os prioritários.
alter table public.rotinas add column if not exists dias int[] not null default '{}';
alter table public.rotinas drop constraint if exists rotinas_tipo_check;
alter table public.rotinas add constraint rotinas_tipo_check check (tipo in ('repost', 'overview', 'destaques', 'drive'));
insert into public.rotinas (tipo, profile_id, freq, dia_semana, dias, hora, client_ids, por_cliente, pausa_ini, pausa_fim, pausas) values
  ('drive', '2d347bd6-9ae2-44c3-ba02-d1126c7750d1', 'diaria', 1, '{1,3,5}', '08:00',
   '{b581d1fb-b26e-45d0-958f-b2c7f97c1c53,bcc36ee3-7df3-47c1-bd1a-43d67cb97baa}', false,
   '2027-01-01', '2027-01-07', '[{"ini": "2026-12-24", "fim": "2026-12-25"}]')
on conflict (tipo, profile_id) do nothing;

-- calendários: Bela Escala com a Duda; Teresa com a Carol (texto e arte); artes da Priscila com a Carol (já aplicado no banco)
update public.auto_demandas set profile_id = '2df7901e-7a02-4647-a661-f4f264f35e42' where client_id = 'b87bcfff-b6bb-4cda-8d7c-0b9a9daa59d4' and tipo = 'calendario';
update public.auto_demandas set profile_id = '729653d1-5e2a-472e-acf2-49bcda53c4b4', designer_id = '729653d1-5e2a-472e-acf2-49bcda53c4b4' where client_id = '6be60c4a-083e-4b07-92bb-45d104de75d5' and tipo = 'calendario';
update public.auto_demandas set designer_id = '729653d1-5e2a-472e-acf2-49bcda53c4b4' where client_id = 'e41be97e-fe5a-40b2-b16c-3108f332f1e9' and tipo = 'calendario';
