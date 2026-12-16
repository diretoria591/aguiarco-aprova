-- Aguiar&Co Aprova · Letícia: captações de conteúdo no mês (gravações que ela fez), com o valor que ela informa e a pasta da entrega.
-- Ficam em editora_entregas (tipo 'captacao') e somam no total do mês dela.
alter table public.editora_entregas add column if not exists tipo text not null default 'edicao';
alter table public.editora_entregas drop constraint if exists editora_entregas_tipo_check;
alter table public.editora_entregas add constraint editora_entregas_tipo_check check (tipo in ('edicao', 'captacao'));
alter table public.editoras add column if not exists valor_captacao numeric check (valor_captacao >= 0);

create or replace function public.editora_get(p_token text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare e public.editoras;
begin
  e := public._editora(p_token);
  return jsonb_build_object(
    'nome', e.nome,
    'valor', e.valor_edicao,
    'valor_captacao', e.valor_captacao,
    'envio_direto', to_jsonb(coalesce(e.envio_direto, '{}')),
    'clientes', coalesce((select jsonb_agg(c.name order by c.name) from public.clients c
                          where coalesce(c.situacao, 'ativo') = 'ativo'), '[]'::jsonb),
    'entregas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', x.id, 'cliente', x.cliente, 'video', x.video, 'link', x.link, 'tipo', x.tipo,
        'valor', x.valor, 'entregue_em', x.entregue_em, 'created_at', x.created_at)
        order by x.entregue_em desc, x.created_at desc)
      from public.editora_entregas x where x.editora_id = e.id), '[]'::jsonb),
    'pedidos', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'cliente', p.cliente, 'titulo', p.titulo, 'briefing', p.briefing,
        'material_link', p.material_link, 'prazo', p.prazo, 'status', p.status,
        'entrega_link', p.entrega_link, 'criado_por_nome', p.criado_por_nome,
        'created_at', p.created_at, 'entregue_em', p.entregue_em,
        'alteracao_pedido', p.alteracao_pedido, 'alteracao_em', p.alteracao_em, 'alteracao_n', p.alteracao_n, 'alteracao_por', p.alteracao_por,
        'pergunta', p.pergunta, 'pergunta_mes', p.pergunta_mes, 'resposta', p.resposta, 'respondido_em', p.respondido_em,
        'autoria', p.autoria)
        order by (p.status = 'entregue'), (p.alteracao_em is null), p.prazo nulls last, p.created_at)
      from public.editora_pedidos p
      where p.editora_id = e.id and (p.status <> 'entregue' or p.entregue_em > now() - interval '60 days')), '[]'::jsonb)
  );
end;
$function$;

-- Registrar uma captação: cliente, o que gravou, data, link da pasta e o valor (ela mesma informa).
drop function if exists public.editora_captacao_add(text, text, text, text, date);
create or replace function public.editora_captacao_add(p_token text, p_cliente text, p_descricao text, p_pasta text, p_data date, p_valor numeric)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  e public.editoras;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  e := public._editora(p_token);
  if coalesce(trim(p_cliente), '') = '' then raise exception 'Escolha o cliente.'; end if;
  if coalesce(trim(p_pasta), '') !~* '^https?://' then raise exception 'Cole o link da pasta (começa com https://).'; end if;
  if p_valor is null or p_valor <= 0 or p_valor > 10000 then raise exception 'Confira o valor da captação.'; end if;
  if p_data is not null and (p_data > hoje or p_data < hoje - 120) then raise exception 'Confira a data da captação.'; end if;
  insert into public.editora_entregas (editora_id, cliente, video, link, valor, entregue_em, tipo)
  values (e.id, left(trim(p_cliente), 120), left(trim(coalesce(p_descricao, '')), 200), left(trim(p_pasta), 1000),
          round(p_valor, 2), coalesce(p_data, hoje), 'captacao');
end;
$function$;

grant execute on function public.editora_get(text) to anon, authenticated;
grant execute on function public.editora_captacao_add(text, text, text, text, date, numeric) to anon, authenticated;
