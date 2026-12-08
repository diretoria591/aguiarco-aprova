'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/icon';
import { useUI } from '@/components/ui';
import { Linkify } from '@/components/linkify';
import { Conversa } from '@/components/admin/conversa';
import { DemandaCompacta } from '@/components/admin/demanda-compacta';
import { dayLabel } from '@/lib/alteracoes';
import type { CoresClientes } from '@/lib/cliente-cor';
import { concluirTarefa } from '@/app/dashboard/demandas/tarefas-actions';

export type Tarefa = {
  id: string; titulo: string; descricao: string; due_date: string | null; status: string; origem: string;
  created_by_name: string; clients?: { name: string } | null;
};

/** Tarefa em "Para eu fazer": o que fazer, prazo, quem pediu, conversa e o botão Feito. */
export function TarefaItem({ t, today, cores }: { t: Tarefa; today: string; cores?: CoresClientes }) {
  const router = useRouter();
  const { toast } = useUI();
  const [busy, setBusy] = useState(false);
  const late = !!t.due_date && t.due_date < today;
  async function feito() {
    setBusy(true);
    const r = await concluirTarefa(t.id);
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast('Tarefa concluída.');
    router.refresh();
  }
  return (
    <DemandaCompacta alvo={`tarefa:${t.id}`} cliente={t.clients?.name ?? 'Interno'} tipo={t.origem === 'reuniao' ? 'Tarefa · reunião' : 'Tarefa'} titulo={t.titulo} cores={cores}
      status={<span className={`status ${late ? 'atraso' : 'ajustes'}`}>{t.due_date ? (late ? `Atrasada · era ${dayLabel(t.due_date)}` : t.due_date === today ? 'Hoje' : dayLabel(t.due_date)) : 'Sem prazo'}</span>}>
      <div className="card" style={{ padding: '14px 16px', display: 'grid', gap: 8 }}>
        <b>{t.titulo}</b>
        {t.descricao && <p className="small" style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><Linkify text={t.descricao} /></p>}
        <span className="small muted">Pedido por {t.created_by_name || 'Kim/João'}{t.due_date ? ` · prazo ${dayLabel(t.due_date, true)}` : ''}</span>
        <div><button className="btn sm" disabled={busy} onClick={feito}><Icon name="check" />{busy ? 'Salvando…' : 'Feito'}</button></div>
        <Conversa kind="tarefa" id={t.id} />
      </div>
    </DemandaCompacta>
  );
}
