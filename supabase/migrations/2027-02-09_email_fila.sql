-- Fila dos e-mails da equipe: e-mails seguidos para a mesma pessoa viram um só (ver src/lib/email-fila.ts).
create table if not exists public.email_fila (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.profiles(id) on delete set null,
  para text not null,
  tag text not null default '',
  assunto text not null,
  html text not null,
  texto text not null default '',
  chave text not null unique,
  created_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending','sending','sent','failed')),
  tentativas int not null default 0,
  erro text,
  enviado_em timestamptz
);
create index if not exists email_fila_pend on public.email_fila (status, created_at) where status <> 'sent';
create index if not exists email_fila_perfil on public.email_fila (profile_id, tag, created_at);
alter table public.email_fila enable row level security;
revoke all on public.email_fila from anon, authenticated;

create or replace function public._dispatch_if_pending()
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if exists (select 1 from notification_outbox where status in ('pending', 'failed') and attempts < 3)
     or exists (select 1 from email_fila where status in ('pending', 'failed') and tentativas < 3) then
    perform public._dispatch_notifications();
  end if;
end;
$$;
