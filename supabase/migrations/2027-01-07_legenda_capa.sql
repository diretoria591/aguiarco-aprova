-- Vídeo da Letícia entregue → Kim passa para uma social (Duda/Carol) fazer a legenda e escolher a capa;
-- a social entrega e volta para a Kim enviar ao cliente com tudo preenchido.
alter table public.tarefas add column if not exists legenda text;
alter table public.tarefas add column if not exists capa_url text;
alter table public.tarefas add column if not exists parent_id uuid references public.tarefas(id) on delete set null;
create index if not exists tarefas_parent_idx on public.tarefas(parent_id) where parent_id is not null;

-- pedido de edição sem client_id: liga ao cliente do Aprova pelo nome
create or replace function public.editora_pedido_cliente() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.client_id is null and coalesce(trim(new.cliente), '') <> '' then
    select c.id into new.client_id from public.clients c where lower(trim(c.name)) = lower(trim(new.cliente)) limit 1;
  end if;
  return new;
end $$;
drop trigger if exists on_editora_pedido_cliente on public.editora_pedidos;
create trigger on_editora_pedido_cliente before insert or update of cliente, client_id on public.editora_pedidos
  for each row execute function public.editora_pedido_cliente();

-- tarefa ligada a um pedido de edição sem cliente: herda o cliente do pedido
create or replace function public.tarefa_cliente_pedido() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.client_id is null and new.editora_pedido_id is not null then
    select p.client_id into new.client_id from public.editora_pedidos p where p.id = new.editora_pedido_id;
  end if;
  return new;
end $$;
drop trigger if exists on_tarefa_cliente_pedido on public.tarefas;
create trigger on_tarefa_cliente_pedido before insert on public.tarefas
  for each row execute function public.tarefa_cliente_pedido();

-- os que já existem
update public.editora_pedidos p set client_id = c.id from public.clients c
  where p.client_id is null and lower(trim(c.name)) = lower(trim(p.cliente));
update public.tarefas t set client_id = p.client_id from public.editora_pedidos p
  where t.client_id is null and t.editora_pedido_id = p.id and p.client_id is not null;
