-- Repost: demanda fixa o dia todo (criada às 6h); 30 min antes do fim do expediente, lembrete por e-mail se ainda não estiver feita.
alter table public.rotinas add column if not exists aviso text check (aviso is null or aviso ~ '^[0-2][0-9]:[0-5][0-9]$');
alter table public.tarefas add column if not exists aviso_em timestamptz;
update public.rotinas set aviso = hora, hora = '06:00' where tipo = 'repost' and aviso is null;
-- a demanda de hoje que já existe não precisa de lembrete
update public.tarefas set aviso_em = now() where rotina_id in (select id from public.rotinas where tipo = 'repost') and aviso_em is null;
