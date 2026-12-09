-- A conferida do Drive do Espaço Hi (a cada 2 dias) é da Duda, na rotina dos sazonais, com as duas pastas (Hi Beleza e Hi Saúde).
-- A rotina de vídeos do Drive da Renata sai (fica guardada, desligada: ela ainda diz quem direciona a edição depois da Duda).
alter table public.drive_vistos add column if not exists pasta text not null default '';
alter table public.drive_vistos drop constraint if exists drive_vistos_pkey;
alter table public.drive_vistos add primary key (rotina_id, pasta, file_id);
update public.rotinas set client_ids = '{b581d1fb-b26e-45d0-958f-b2c7f97c1c53,bcc36ee3-7df3-47c1-bd1a-43d67cb97baa}' where tipo = 'sazonais';
update public.rotinas set ativo = false where tipo = 'drive';
update public.tarefas set status = 'cancelado', updated_at = now()
 where status = 'fazendo' and rotina_id in (select id from public.rotinas where tipo = 'drive');
