-- legenda e capa: a social vê também o material bruto (o que foi para a Letícia) para escolher a capa
alter table public.tarefas add column if not exists material_url text;
