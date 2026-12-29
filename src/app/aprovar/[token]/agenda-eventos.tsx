'use client';

import { useState } from 'react';
import { portalSupabase, rpcError } from '@/lib/portal';
import { Icon } from '@/components/icon';
import { useUI } from '@/components/ui';

/**
 * Agenda de eventos que a equipe está trabalhando no mês (texto da equipe: 1ª linha = mês, depois um evento por linha).
 * Embaixo, o cliente conta o que entrou e não está na lista (vai para a equipe como recado).
 */
export function AgendaEventos({ texto, token, supabase, askName }: {
  texto: string; token: string; supabase: ReturnType<typeof portalSupabase>; askName: () => Promise<string | null>;
}) {
  const { toast } = useUI();
  const [novo, setNovo] = useState('');
  const [busy, setBusy] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [mes, ...eventos] = texto.split('\n').map((l) => l.trim()).filter(Boolean);
  const mesMin = (mes ?? '').toLowerCase();

  async function enviar() {
    const body = novo.trim();
    if (!body) return toast('Escreva o que entrou na sua agenda.', 'err');
    const who = await askName();
    if (!who) return;
    setBusy(true);
    const { error } = await supabase.rpc('portal_feedback', { p_token: token, p_name: who, p_body: `📅 Agenda de ${mesMin}: entrou algo que não estava na lista\n\n${body}` });
    setBusy(false);
    if (error) return toast(rpcError(error), 'err');
    setNovo(''); setEnviado(true);
  }

  return (
    <section className="card pagenda">
      <p className="eyebrow">Sua agenda</p>
      <h3>Agora estamos trabalhando <b>estes eventos</b></h3>
      <div className="mes">{mes}</div>
      <ul>{eventos.map((e, i) => <li key={i}>{e}</li>)}</ul>
      <div className="pergunta">
        <b>Entrou algo em {mesMin} que não está aqui?</b>
        <span>Ex.: viagem para São Paulo, entrevista, evento novo. Conte para a gente incluir no conteúdo.</span>
        {enviado ? (
          <p className="ok"><Icon name="check" />Recebemos! A equipe já vai incluir.</p>
        ) : (
          <>
            <textarea rows={3} value={novo} onChange={(e) => setNovo(e.target.value)} placeholder="Ex.: 20/01 viagem para São Paulo, encontro com pacientes" />
            <button type="button" className="btn sm" disabled={busy} onClick={enviar}>{busy ? 'Enviando…' : 'Enviar para a equipe'}</button>
          </>
        )}
      </div>
    </section>
  );
}
