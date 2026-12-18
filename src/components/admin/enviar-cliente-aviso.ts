'use client';

import type { useUI } from '@/components/ui';

/** Depois de concluir: cliente em que quem faz envia direto ("Está concluído? Então envie para o cliente aprovar."). */
export async function avisoEnviarCliente(confirm: ReturnType<typeof useUI>['confirm'], cliente?: string) {
  if (!cliente) return;
  await confirm({
    title: 'Está concluído? Então envie para o cliente aprovar',
    text: `Você mesma envia para ${cliente} aprovar, direto com ela (WhatsApp ou o canal de sempre). Não precisa esperar a Kim ou o João.`,
    okLabel: 'Ok, vou enviar agora',
  });
}
