-- Rotinas do TikTok (Duda), a cada 10 dias úteis (dias de pausa não contam):
-- • tiktok: subir no TikTok os posts do feed que combinam (Hi Beleza, Hi Saúde, Ellen)
-- • tiktok_drive (dia útil seguinte): mapear no Drive vídeos para editar no formato do TikTok e mandar para a Brenda
-- Sem nada: botão "Nada novo para o TikTok" conclui a demanda.
alter table public.rotinas add column if not exists inicio date;
alter table public.rotinas add column if not exists intervalo int;
alter table public.rotinas drop constraint if exists rotinas_freq_check;
alter table public.rotinas add constraint rotinas_freq_check check (freq in ('diaria','semanal','quinzenal','dias_uteis'));
alter table public.rotinas drop constraint if exists rotinas_tipo_check;
alter table public.rotinas add constraint rotinas_tipo_check check (tipo in ('repost','overview','destaques','drive','sazonais','material','tiktok','tiktok_drive'));
-- (o cadastro das rotinas da Eduarda é feito direto no banco, depois de publicar o código)
