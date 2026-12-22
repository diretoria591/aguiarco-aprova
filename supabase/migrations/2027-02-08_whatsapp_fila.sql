-- Fila do WhatsApp: cada pessoa da equipe recebe no máximo 1 mensagem a cada 2 horas (urgente e ajuste saem na hora).
-- enviado_em: quando a mensagem saiu de fato (a de fila sai bem depois do created_at).
alter table public.whatsapp_envios add column if not exists enviado_em timestamptz;
update public.whatsapp_envios set enviado_em = created_at where enviado_em is null and status in ('enviado', 'teste');
create index if not exists whatsapp_envios_pessoa_idx on public.whatsapp_envios (profile_id, enviado_em desc) where enviado_em is not null;
