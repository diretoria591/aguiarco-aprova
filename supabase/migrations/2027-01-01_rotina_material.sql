-- Rotina "material da semana" (segunda, 11h, Duda): perguntar ao cliente se tem vídeo ou foto nova.
alter table public.rotinas drop constraint if exists rotinas_tipo_check;
alter table public.rotinas add constraint rotinas_tipo_check check (tipo in ('repost','overview','destaques','drive','sazonais','material'));
-- (o cadastro da rotina da Eduarda foi feito direto no banco)
