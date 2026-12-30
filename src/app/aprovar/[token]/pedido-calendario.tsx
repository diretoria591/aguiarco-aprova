'use client';

import { useState } from 'react';
import { portalSupabase, rpcError } from '@/lib/portal';
import { Icon } from '@/components/icon';
import { useUI } from '@/components/ui';

/**
 * Para todos os clientes (pedido da Kim): o cliente manda por aqui datas, eventos e avisos para o calendário de conteúdo.
 * Chega para a equipe como recado (cliente_feedbacks) e já entra em produção, sem depender do WhatsApp.
 */
export function PedidoCalendario({ token, supabase, askName }: {
  token: string; supabase: ReturnType<typeof portalSupabase>; askName: () => Promise<string | null>;
}) {
  const { toast } = useUI();
  const [texto, setTexto] = useState('');
  const [busy, setBusy] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [aberto, setAberto] = useState(false);

  async function enviar() {
    const body = texto.trim();
    if (!body) return toast('Escreva a data ou o aviso para a equipe.', 'err');
    const who = await askName();
    if (!who) return;
    setBusy(true);
    const { error } = await supabase.rpc('portal_feedback', { p_token: token, p_name: who, p_body: `📅 Para o calendário de conteúdo (pedido pelo Aprova)\n\n${body}` });
    setBusy(false);
    if (error) return toast(rpcError(error), 'err');
    setTexto(''); setEnviado(true);
  }

  return (
    <details className="card ppedido" open={aberto} onToggle={(e) => setAberto((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>
        <span className="ic"><Icon name="calendar" /></span>
        <span className="txt"><b>Tem alguma data ou aviso para o calendário?</b><span>Mande por aqui, já entra em produção.</span></span>
        <span className="abrir">{aberto ? 'Fechar' : 'Enviar'}</span>
      </summary>
      {enviado ? (
        <div className="ok">
          <p><Icon name="check" />Recebemos! A equipe já vai incluir.</p>
          <button type="button" className="btn line sm" onClick={() => setEnviado(false)}>Mandar outro</button>
        </div>
      ) : (
        <div className="form">
          <textarea rows={2} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: 15/01 é meu aniversário, queria um post sobre isso" />
          <button type="button" className="btn sm" disabled={busy} onClick={enviar}>{busy ? 'Enviando…' : 'Enviar para a equipe'}</button>
        </div>
      )}
    </details>
  );
}
