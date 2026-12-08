'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

const TABELAS = ['roteiro_pedidos', 'design_pedidos', 'alteracao_etapas', 'perfil_pedidos', 'planejamentos', 'tarefas', 'relatorios', 'ranking_manuais'];

/** Ranking ao vivo: quando qualquer demanda muda (entregue, concluída…), a página recalcula. Também a cada minuto e ao voltar para a aba. */
export function RankingLive() {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const supabase = createClient();
    const refresh = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), 800);
    };
    let ch = supabase.channel('ranking-live');
    for (const t of TABELAS) ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, refresh);
    ch.subscribe();
    const iv = setInterval(refresh, 60_000);
    window.addEventListener('focus', refresh);
    return () => {
      clearInterval(iv);
      window.removeEventListener('focus', refresh);
      if (timer.current) clearTimeout(timer.current);
      supabase.removeChannel(ch);
    };
  }, [router]);
  return null;
}
