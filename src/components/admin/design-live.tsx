'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { liveRefresh } from '@/lib/live-refresh';

/** Atualiza a tela quando alguém cria, entrega ou confere uma arte. */
export function DesignLive() {
  const router = useRouter();
  useEffect(() => {
    const supabase = createClient();
    const { refresh, parar } = liveRefresh(() => router.refresh());
    const channel = supabase
      .channel('live-design')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'design_pedidos' }, refresh)
      .subscribe();
    return () => {
      parar();
      supabase.removeChannel(channel);
    };
  }, [router]);

  return null;
}
