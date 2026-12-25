'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { liveRefresh } from '@/lib/live-refresh';

/** Atualiza a seção Roteiros quando alguém cadastra, entrega ou muda um roteiro (ou um pedido de roteiro). */
export function RoteirosLive() {
  const router = useRouter();
  useEffect(() => {
    const supabase = createClient();
    const { refresh, parar } = liveRefresh(() => router.refresh());
    const channel = supabase
      .channel('live-roteiros')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'roteiros' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'roteiro_pedidos' }, refresh)
      .subscribe();
    return () => {
      parar();
      supabase.removeChannel(channel);
    };
  }, [router]);

  return null;
}
