-- Recado da equipe que aparece em destaque no card do post, no link do cliente (sem precisar abrir a conversa).
alter table public.posts add column if not exists recado_cliente text;
