-- Rotina de responder comentários (Duda), dia sim, dia não, alternando os clientes:
-- • comentarios: Espaço Hi Saude (a partir de 14/12)
-- • comentarios_2: Ellen Amadi e Oper Lead (a partir de 15/12)
alter table public.rotinas drop constraint if exists rotinas_tipo_check;
alter table public.rotinas add constraint rotinas_tipo_check check (tipo in ('repost','overview','destaques','drive','sazonais','material','tiktok','tiktok_drive','comentarios','comentarios_2'));
-- mesmas pausas do repost da Duda (Natal 24–25/12 e recesso 01–11/01)
insert into public.rotinas (tipo, profile_id, freq, dia_semana, hora, client_ids, por_cliente, inicio, intervalo, pausa_ini, pausa_fim, pausas) values
  ('comentarios', '2df7901e-7a02-4647-a661-f4f264f35e42', 'dias_uteis', 1, '11:00', '{bcc36ee3-7df3-47c1-bd1a-43d67cb97baa}', false, '2026-12-14', 2, '2027-01-01', '2027-01-11', '[{"ini":"2026-12-24","fim":"2026-12-25"}]'),
  ('comentarios_2', '2df7901e-7a02-4647-a661-f4f264f35e42', 'dias_uteis', 1, '11:00', '{249980dc-22b8-4111-9a5b-0ce44dd66474,4286f1d0-ad87-4ed4-9774-bd183f2602ce}', false, '2026-12-15', 2, '2027-01-01', '2027-01-11', '[{"ini":"2026-12-24","fim":"2026-12-25"}]')
on conflict (tipo, profile_id) do nothing;
