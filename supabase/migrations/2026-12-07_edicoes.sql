-- Área da editora de vídeos (só com link, sem login): ela registra cada edição entregue
-- (cliente, vídeo e link) e vê tudo separado por mês, com a quantidade e o valor a receber.

create table if not exists public.editoras (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  valor_edicao numeric(10,2) not null default 45,
  created_at timestamptz not null default now()
);

create table if not exists public.editora_entregas (
  id uuid primary key default gen_random_uuid(),
  editora_id uuid not null references public.editoras(id) on delete cascade,
  cliente text not null,
  video text not null default '',
  link text not null,
  -- valor da edição no dia da entrega (mudar o preço depois não altera o que já foi entregue)
  valor numeric(10,2) not null,
  entregue_em date not null default (now() at time zone 'America/Sao_Paulo')::date,
  created_at timestamptz not null default now()
);
create index if not exists editora_entregas_editora_idx on public.editora_entregas (editora_id, entregue_em desc);

alter table public.editoras enable row level security;
alter table public.editora_entregas enable row level security;

drop policy if exists "team reads editoras" on public.editoras;
create policy "team reads editoras" on public.editoras for select to authenticated using (public.is_team());
drop policy if exists "team reads editora_entregas" on public.editora_entregas;
create policy "team reads editora_entregas" on public.editora_entregas for select to authenticated using (public.is_team());

create or replace function public._editora(p_token text)
returns public.editoras language plpgsql stable security definer set search_path = public as $$
declare e public.editoras;
begin
  select * into e from public.editoras where token = p_token;
  if not found then raise exception 'Link inválido.'; end if;
  return e;
end;
$$;
revoke all on function public._editora(text) from public, anon, authenticated;

create or replace function public.editora_get(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare e public.editoras;
begin
  e := public._editora(p_token);
  return jsonb_build_object(
    'nome', e.nome,
    'valor', e.valor_edicao,
    'clientes', coalesce((select jsonb_agg(c.name order by c.name) from public.clients c
                          where coalesce(c.situacao, 'ativo') = 'ativo'), '[]'::jsonb),
    'entregas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', x.id, 'cliente', x.cliente, 'video', x.video, 'link', x.link,
        'valor', x.valor, 'entregue_em', x.entregue_em, 'created_at', x.created_at)
        order by x.entregue_em desc, x.created_at desc)
      from public.editora_entregas x where x.editora_id = e.id), '[]'::jsonb)
  );
end;
$$;

create or replace function public.editora_add(p_token text, p_cliente text, p_video text, p_link text, p_data date)
returns void language plpgsql security definer set search_path = public as $$
declare
  e public.editoras;
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  e := public._editora(p_token);
  if coalesce(trim(p_cliente), '') = '' then raise exception 'Escolha o cliente.'; end if;
  if coalesce(trim(p_link), '') !~* '^https?://' then raise exception 'Cole o link do vídeo (começa com https://).'; end if;
  if p_data is not null and (p_data > hoje or p_data < hoje - 120) then raise exception 'Confira a data da entrega.'; end if;
  insert into public.editora_entregas (editora_id, cliente, video, link, valor, entregue_em)
  values (e.id, left(trim(p_cliente), 120), left(trim(coalesce(p_video, '')), 200), left(trim(p_link), 1000),
          e.valor_edicao, coalesce(p_data, hoje));
end;
$$;

-- apagar só o que foi lançado nos últimos 7 dias (para corrigir um engano)
create or replace function public.editora_del(p_token text, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare e public.editoras;
begin
  e := public._editora(p_token);
  delete from public.editora_entregas
   where id = p_id and editora_id = e.id and created_at > now() - interval '7 days';
  if not found then raise exception 'Esta entrega não pode mais ser apagada. Fale com a Kimberly.'; end if;
end;
$$;

grant execute on function public.editora_get(text) to anon, authenticated;
grant execute on function public.editora_add(text, text, text, text, date) to anon, authenticated;
grant execute on function public.editora_del(text, uuid) to anon, authenticated;

insert into public.editoras (nome)
select 'Letícia Amadeu' where not exists (select 1 from public.editoras where nome = 'Letícia Amadeu');
