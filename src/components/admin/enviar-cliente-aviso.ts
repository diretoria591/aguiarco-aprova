'use client';

import type { useUI } from '@/components/ui';

/** Depois de concluir: cliente em que quem faz envia direto ("Está concluído? Então envie para o cliente aprovar."). */
export async function avisoEnviarCliente(confirm: ReturnType<typeof useUI>['confirm'], cliente?: string, entrega?: string) {
  if (!cliente) return;
  await confirm({
    title: 'Está concluído? Então envie para o cliente aprovar',
    text: `Você mesma envia para ${cliente} aprovar, direto com o cliente (WhatsApp ou o canal de sempre). Não precisa esperar a Kim ou o João. Se você não enviar para o cliente aprovar, a demanda não é considerada concluída.${entrega ? ` Como entregar para ${cliente}: ${entrega}` : ''}`,
    okLabel: 'Ok, vou enviar agora',
  });
}
