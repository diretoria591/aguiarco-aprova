'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { liveRefresh } from '@/lib/live-refresh';

/**
 * Escuta o Supabase Realtime e atualiza a página quando um cliente acessa,
 * aprova, pede ajuste ou comenta — o "Movimento dos clientes" ao vivo.
 */
export function LiveRefresh({ clientId }: { clientId?: string }) {
  const router = useRouter();
  useEffect(() => {
    const supabase = createClient();
    const { refresh, parar } = liveRefresh(() => router.refresh());
    const filter = clientId ? `client_id=eq.${clientId}` : undefined;
    const channel = supabase
      .channel(`live-${clientId ?? 'all'}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activity_logs', ...(filter ? { filter } : {}) }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'posts', ...(filter ? { filter } : {}) }, refresh)
      .subscribe();
    return () => {
      parar();
      supabase.removeChannel(channel);
    };
  }, [clientId, router]);

  return null;
}
