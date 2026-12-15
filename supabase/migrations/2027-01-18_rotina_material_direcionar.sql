-- Rotina "direcionar o material da semana" (terça, Duda): o que os clientes mandaram na segunda (rotina "material")
-- vira conteúdo: ela monta o que consegue, ou direciona para a Renata (ou para a Carol, se a Renata estiver cheia).
alter table public.rotinas drop constraint if exists rotinas_tipo_check;
alter table public.rotinas add constraint rotinas_tipo_check check (tipo in ('repost','overview','destaques','drive','sazonais','material','material_direcionar','tiktok','tiktok_drive','comentarios','comentarios_2','marcacoes'));
-- (o cadastro da rotina da Eduarda foi feito direto no banco)
