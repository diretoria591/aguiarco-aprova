-- Feedback mensal: a Kim escreve um ponto para alguém melhorar (ex.: tratar as fotos da Bela Escala).
-- A pessoa vê no topo do Aprova até marcar "Entendi, vou ajustar". Na data de revisão (um mês depois),
-- a Kim é lembrada de conferir: "Melhorou" fecha; "Ainda não" manda de novo e revisa no mês seguinte.
create table if not exists public.feedback_mensal (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  titulo text not null,
  detalhe text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  ciente_em timestamptz,
  revisar_em date not null,
  status text not null default 'acompanhando' check (status in ('acompanhando', 'melhorou', 'encerrado')),
  rodada int not null default 1,
  -- [{ em, resultado: 'melhorou' | 'ainda_nao' | 'encerrado', nota }]
  historico jsonb not null default '[]'::jsonb
);
create index if not exists feedback_mensal_profile on public.feedback_mensal (profile_id, status);

alter table public.feedback_mensal enable row level security;
drop policy if exists "feedback_mensal read" on public.feedback_mensal;
create policy "feedback_mensal read" on public.feedback_mensal for select to authenticated
  using (profile_id = auth.uid() or can_feedback());
drop policy if exists "feedback_mensal write" on public.feedback_mensal;
create policy "feedback_mensal write" on public.feedback_mensal for all to authenticated
  using (can_feedback()) with check (can_feedback());

-- A pessoa marca que leu (só o próprio feedback, só o "ciente").
create or replace function public.feedback_mensal_ciente(p_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.feedback_mensal set ciente_em = now() where id = p_id and profile_id = auth.uid();
$$;
revoke all on function public.feedback_mensal_ciente(uuid) from public;
grant execute on function public.feedback_mensal_ciente(uuid) to authenticated;
