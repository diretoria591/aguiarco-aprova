-- Radar mensal com dia fixo do mês (1 a 31): ao marcar como feito, volta nesse dia do mês seguinte
-- (em mês mais curto, no último dia). Ex.: pagamento da equipe, nota fiscal.
alter table public.radar add column if not exists repetir_mes_dia smallint check (repetir_mes_dia is null or repetir_mes_dia between 1 and 31);
