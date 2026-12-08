-- Roteiros vêm antes do calendário: o cliente grava o vídeo, manda, e a Renata coloca no calendário.
-- Cada ciclo pode subir os dois, só os calendários ou só os roteiros (roteiros do mês M: um mês antes do calendário).
alter table public.auto_ciclos add column if not exists so text not null default 'ambos'
  check (so in ('ambos', 'calendario', 'roteiros'));
alter table public.auto_ciclos drop constraint if exists auto_ciclos_ref_month_periodo_ini_key;
alter table public.auto_ciclos drop constraint if exists auto_ciclos_ref_month_periodo_ini_so_key;
alter table public.auto_ciclos add constraint auto_ciclos_ref_month_periodo_ini_so_key unique (ref_month, periodo_ini, so);

-- fevereiro: roteiros de 08 a 14/01 (uma semana para gravar), calendários de 20 a 25/01
update public.auto_ciclos set roteiro_fim = '2027-01-14'
 where ref_month = '2027-02' and periodo_ini = '2027-02-01' and so = 'ambos' and criado_em is null;

-- março: o ciclo de 05/02 sobe só os calendários; os roteiros de março sobem em janeiro (até 20/01)
update public.auto_ciclos set so = 'calendario'
 where ref_month = '2027-03' and periodo_ini = '2027-03-01' and so = 'ambos' and criado_em is null;
insert into public.auto_ciclos (ref_month, periodo_ini, periodo_fim, sobe_em, texto_ini, texto_fim, arte_fim, roteiro_fim, fracao, so)
values ('2027-03', '2027-03-01', '2027-03-31', '2027-01-08', '2027-01-08', '2027-01-20', '2027-01-20', '2027-01-20', 1, 'roteiros')
on conflict (ref_month, periodo_ini, so) do nothing;
