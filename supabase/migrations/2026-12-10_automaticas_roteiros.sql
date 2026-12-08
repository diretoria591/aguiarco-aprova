-- Demandas automáticas: roteiros com datas próprias (do mês seguinte, até o dia 20) e em partes de até 5.
alter table public.auto_ciclos add column if not exists sobe_em date;
alter table public.auto_ciclos add column if not exists roteiro_fim date;
alter table public.auto_ciclos add column if not exists recado text not null default '';
update public.auto_ciclos set sobe_em = texto_ini where sobe_em is null;
update public.auto_ciclos set roteiro_fim = arte_fim where roteiro_fim is null;
alter table public.auto_ciclos alter column sobe_em set not null;
alter table public.auto_ciclos alter column roteiro_fim set not null;

alter table public.auto_demandas add column if not exists nome text not null default '';

alter table public.roteiro_pedidos add column if not exists parte int not null default 0;
drop index if exists public.roteiro_pedidos_auto_ciclo_uq;
create unique index if not exists roteiro_pedidos_auto_ciclo_parte_uq on public.roteiro_pedidos (auto_id, ciclo_id, parte);

-- janeiro: sobe já (roteiros até 18/12; calendários em janeiro). Fevereiro: sobe na volta, 08/01 (roteiros até 20/01).
update public.auto_ciclos set sobe_em = '2026-12-08', roteiro_fim = '2026-12-18',
  recado = 'Renata, os calendários são só para entregar em janeiro, mas já estamos subindo agora caso você queira adiantar e ter um recesso tranquilo quando voltar.'
 where ref_month = '2027-01' and periodo_ini = '2027-01-16';
update public.auto_ciclos set sobe_em = '2027-01-08', roteiro_fim = '2027-01-20'
 where ref_month = '2027-02' and periodo_ini = '2027-02-01';
-- de março em diante (regra padrão): sobe dia 5, roteiros até dia 20
update public.auto_ciclos set roteiro_fim = (substr(texto_ini::text, 1, 8) || '20')::date where ref_month >= '2027-03';

-- roteiros por cliente (por mês)
do $$
declare renata uuid := '2d347bd6-9ae2-44c3-ba02-d1126c7750d1'; duda uuid := '2df7901e-7a02-4647-a661-f4f264f35e42'; carol uuid := '729653d1-5e2a-472e-acf2-49bcda53c4b4';
begin
  update public.auto_demandas set ativo = false where tipo = 'roteiros';
  insert into public.auto_demandas (client_id, tipo, profile_id, quantidade, nome, ativo)
  select c.id, 'roteiros', x.p, x.q, x.nome, true
    from (values
      ('ESPAÇO HI BELEZA', renata, 20, ''),
      ('Espaço Hi Saude', renata, 20, ''),
      ('Oper Lead', renata, 10, ''),
      ('Ellen Amadi', renata, 10, ''),
      ('VIVIANE NEU', renata, 15, 'VN Concept, Mega Hair, Viviane Neu e Neu Professional (um documento só)'),
      ('Priscila Alves', renata, 6, ''),
      ('Bela Escala', duda, 5, ''),
      ('Teresa Mello', carol, 5, '')
    ) as x(cli, p, q, nome)
    join public.clients c on c.name = x.cli
  on conflict (client_id, tipo) do update set profile_id = excluded.profile_id, quantidade = excluded.quantidade, nome = excluded.nome, ativo = true;
end $$;

-- ciclo que só sobe depois que a Kim/João revisarem (botão "Subir agora")
alter table public.auto_ciclos add column if not exists esperar_ok boolean not null default false;
update public.auto_ciclos set esperar_ok = true where ref_month = '2027-01';

-- Neu Professional e Mega Hair com a Duda; VN Concept e Viviane Neu continuam com a Renata
update public.auto_demandas set quantidade = 8, nome = 'VN Concept e Viviane Neu (um documento só · Neu Professional e Mega Hair agora são com a Duda)'
 where tipo = 'roteiros' and client_id = (select id from public.clients where name = 'VIVIANE NEU');
insert into public.auto_demandas (client_id, tipo, profile_id, quantidade, nome, ativo)
select id, 'roteiros', '2df7901e-7a02-4647-a661-f4f264f35e42', 7, 'Neu Professional e Mega Hair Invisível (um documento só)', true from public.clients where name = 'Neu Professional'
on conflict (client_id, tipo) do update set profile_id = excluded.profile_id, quantidade = excluded.quantidade, nome = excluded.nome, ativo = true;

-- recado extra no briefing de cada cliente
alter table public.auto_demandas add column if not exists obs text not null default '';
update public.auto_demandas set nome = 'VN Concept e Viviane Neu', obs = 'Os roteiros da Neu Professional e do Mega Hair Invisível agora são com a Duda. Os da VN Concept e da Viviane Neu continuam com você, num documento só.'
 where tipo = 'roteiros' and client_id = (select id from public.clients where name = 'VIVIANE NEU');
update public.auto_demandas set nome = 'Neu Professional e Mega Hair Invisível', obs = 'Antes eram com a Renata; agora ficam com você. Os dois clientes vão num documento só.'
 where tipo = 'roteiros' and client_id = (select id from public.clients where name = 'Neu Professional');

-- Valéria: 8 roteiros por mês com a Renata
insert into public.auto_demandas (client_id, tipo, profile_id, quantidade, ativo)
select id, 'roteiros', '2d347bd6-9ae2-44c3-ba02-d1126c7750d1', 8, true from public.clients where name = 'Valéria bichara'
on conflict (client_id, tipo) do update set profile_id = excluded.profile_id, quantidade = 8, ativo = true;

-- texto da quantidade no calendário (sem TikTok e artes pontuais, que são outras demandas)
alter table public.auto_demandas add column if not exists meta_texto text not null default '';
update public.auto_demandas a set meta_texto = x.t from (values
  ('Oper Lead', '4 conteúdos por semana no feed'),
  ('Ellen Amadi', '3 conteúdos por semana no feed'),
  ('VIVIANE NEU', '3 a 4 posts por semana'),
  ('VN CONCEPT', '3 a 4 publicações por semana'),
  ('Valéria bichara', '15 posts de feed por mês (os 10 vídeos editados já entram nesses 15)')
) as x(cli, t), public.clients c
where c.name = x.cli and a.client_id = c.id and a.tipo = 'calendario';
