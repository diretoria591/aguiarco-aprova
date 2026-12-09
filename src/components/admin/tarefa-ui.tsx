'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/icon';
import { Modal, useUI } from '@/components/ui';
import { Linkify } from '@/components/linkify';
import { Conversa } from '@/components/admin/conversa';
import { DemandaCompacta } from '@/components/admin/demanda-compacta';
import { dayLabel } from '@/lib/alteracoes';
import type { CoresClientes } from '@/lib/cliente-cor';
import { concluirTarefa } from '@/app/dashboard/demandas/tarefas-actions';

export type Tarefa = {
  id: string; titulo: string; descricao: string; due_date: string | null; status: string; origem: string;
  created_by_name: string; clients?: { name: string; whatsapp?: string | null } | null;
  /** mensagem para avisar o cliente quando terminar (ex.: destaques atualizados) */
  msg_cliente?: string | null;
  /** rotina que criou a tarefa (sazonais: botão "Sem vídeos novos") */
  rotinas?: { tipo: string } | null;
};
const SEM_NOVOS = 'Sem vídeos novos';

/** Tarefa aberta pelo quadro: o que fazer, prazo, quem pediu, conversa e o botão Feito. */
export function TarefaItem({ t, today, cores }: { t: Tarefa; today: string; cores?: CoresClientes }) {
  const router = useRouter();
  const { toast } = useUI();
  const [busy, setBusy] = useState(false);
  const late = !!t.due_date && t.due_date < today;
  const [avisar, setAvisar] = useState(false);
  const [msg, setMsg] = useState(t.msg_cliente ?? '');
  async function feito(nota = '') {
    setBusy(true);
    const r = await concluirTarefa(t.id, true, nota);
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(nota ? `Concluída: ${nota.toLowerCase()}.` : 'Tarefa concluída.');
    if (nota) return router.refresh();
    // destaques: na hora, a mensagem pronta para o cliente
    if (t.msg_cliente) return setAvisar(true);
    router.refresh();
  }
  const fone = (t.clients?.whatsapp ?? '').replace(/\D/g, '');
  const fechar = () => { setAvisar(false); router.refresh(); };
  return (
    <DemandaCompacta alvo={`tarefa:${t.id}`} cliente={t.clients?.name ?? 'Interno'} tipo={t.origem === 'reuniao' ? 'Tarefa · reunião' : t.origem === 'rotina' ? 'Rotina' : 'Tarefa'} titulo={t.titulo} cores={cores}
      status={<span className={`status ${late ? 'atraso' : 'ajustes'}`}>{t.due_date ? (late ? `Atrasada · era ${dayLabel(t.due_date)}` : t.due_date === today ? 'Hoje' : dayLabel(t.due_date)) : 'Sem prazo'}</span>}>
      <div className="card" style={{ padding: '14px 16px', display: 'grid', gap: 8 }}>
        <b>{t.titulo}</b>
        {t.descricao && <p className="small" style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><Linkify text={t.descricao} /></p>}
        <span className="small muted">Pedido por {t.created_by_name || 'Kim/João'}{t.due_date ? ` · prazo ${dayLabel(t.due_date, true)}` : ''}</span>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn sm" disabled={busy} onClick={() => feito()}><Icon name="check" />{busy ? 'Salvando…' : 'Feito'}</button>
          {t.rotinas?.tipo === 'sazonais' && <button className="btn sm line" disabled={busy} onClick={() => feito(SEM_NOVOS)}>{SEM_NOVOS}</button>}
        </div>
        <Conversa kind="tarefa" id={t.id} />
      </div>
      {avisar && (
        <Modal title={<>Avisar <b>{t.clients?.name ?? 'o cliente'}</b></>} onClose={fechar}>
          <p className="small" style={{ margin: '0 0 8px' }}>Feito! Agora mande esta mensagem para o cliente (dá para mudar antes):</p>
          <textarea className="textarea" rows={4} value={msg} onChange={(e) => setMsg(e.target.value)} />
          <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
            <button className="btn" onClick={() => { window.open(`https://wa.me/${fone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener'); }}><Icon name="send" />Enviar no WhatsApp</button>
            <button className="btn line" onClick={async () => { await navigator.clipboard.writeText(msg).catch(() => null); toast('Mensagem copiada.'); }}><Icon name="copy" />Copiar</button>
            <button className="btn ghost" onClick={fechar}>Fechar</button>
          </div>
          {!fone && <p className="small muted" style={{ margin: '8px 0 0' }}>O WhatsApp abre para você escolher o grupo ou a conversa do cliente.</p>}
        </Modal>
      )}
    </DemandaCompacta>
  );
}
