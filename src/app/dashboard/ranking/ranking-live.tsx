'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { liveRefresh } from '@/lib/live-refresh';

const TABELAS = ['roteiro_pedidos', 'design_pedidos', 'alteracao_etapas', 'perfil_pedidos', 'planejamentos', 'tarefas', 'relatorios', 'ranking_manuais'];

/** Ranking ao vivo: quando qualquer demanda muda (entregue, concluída…), a página recalcula. Também a cada minuto e ao voltar para a aba. */
export function RankingLive() {
  const router = useRouter();
  useEffect(() => {
    const supabase = createClient();
    // sem o "a cada minuto": só quando alguma demanda muda (e com a aba aberta)
    const { refresh, parar } = liveRefresh(() => router.refresh(), 3000);
    let ch = supabase.channel('ranking-live');
    for (const t of TABELAS) ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, refresh);
    ch.subscribe();
    return () => {
      parar();
      supabase.removeChannel(ch);
    };
  }, [router]);
  return null;
}
