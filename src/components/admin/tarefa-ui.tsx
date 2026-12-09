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
import { concluirTarefa, tarefaEnviadaCliente } from '@/app/dashboard/demandas/tarefas-actions';
import { PedirEdicao, type Editora } from '@/components/admin/edicoes-ui';
import { EnviarDesign } from '@/components/admin/design-ui';
import { UploadForm } from '@/components/admin/upload-form';
import type { Designer } from '@/lib/design';
import type { Client } from '@/lib/types';

/** O que as tarefas com ação precisam na tela (pedir edição, enviar ao cliente). */
export type TarefaCtx = { editora: Editora | null; clients: { id: string; name: string }[]; designers: Designer[]; clientsFull: Client[] };

export type Tarefa = {
  id: string; titulo: string; descricao: string; due_date: string | null; status: string; origem: string;
  created_by_name: string; clients?: { name: string; whatsapp?: string | null } | null;
  /** mensagem para avisar o cliente quando terminar (ex.: destaques atualizados) */
  msg_cliente?: string | null;
  /** rotina que criou a tarefa (sazonais: botão "Sem vídeos novos") */
  rotinas?: { tipo: string } | null;
  client_id?: string | null;
  /** 'direcionar_edicao': botões para pedir a edição; 'enviar_cliente': enviar o vídeo para o cliente aprovar */
  acao?: string | null;
  link?: string | null;
};
const SEM_NOVOS = 'Sem vídeos novos';

/** Tarefa aberta pelo quadro: o que fazer, prazo, quem pediu, conversa e o botão Feito. */
export function TarefaItem({ t, today, cores, ctx }: { t: Tarefa; today: string; cores?: CoresClientes; ctx?: TarefaCtx | null }) {
  const router = useRouter();
  const { toast } = useUI();
  const [busy, setBusy] = useState(false);
  const late = !!t.due_date && t.due_date < today;
  const [avisar, setAvisar] = useState(false);
  const [msg, setMsg] = useState(t.msg_cliente ?? '');
  const sazonais = t.rotinas?.tipo === 'sazonais';
  /** material da semana: a mensagem vem antes (manda e depois clica em Feito) */
  const material = t.rotinas?.tipo === 'material' && !!t.msg_cliente;
  /** sazonais: ao clicar em Feito, pede o link do documento (opcional) */
  const [entrega, setEntrega] = useState<string | null>(null);
  const [pedir, setPedir] = useState<'leticia' | 'brenda' | null>(null);
  const [enviar, setEnviar] = useState(false);
  const cliente = t.client_id ? ctx?.clients.find((c) => c.id === t.client_id) ?? null : null;
  const clienteFull = t.client_id ? ctx?.clientsFull.find((c) => c.id === t.client_id) ?? null : null;
  const brenda = ctx?.designers.find((d) => /brenda/i.test(d.name)) ?? null;
  async function feito(nota = '', link = '') {
    setBusy(true);
    const r = await concluirTarefa(t.id, true, nota, link);
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(nota ? `Concluída: ${nota.toLowerCase()}.` : 'Tarefa concluída.');
    if (nota) return router.refresh();
    // destaques: na hora, a mensagem pronta para o cliente
    if (t.msg_cliente && !material) return setAvisar(true);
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
        {material && (
          <div className="alt-ask" style={{ display: 'grid', gap: 8 }}>
            <span className="small"><b>Mensagem para {t.clients?.name ?? 'o cliente'}</b> (dá para mudar antes):</span>
            <textarea className="textarea" rows={6} value={msg} onChange={(e) => setMsg(e.target.value)} />
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button className="btn sm" onClick={() => { window.open(`https://wa.me/${fone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener'); }}><Icon name="send" />Enviar no WhatsApp</button>
              <button className="btn sm line" onClick={async () => { await navigator.clipboard.writeText(msg).catch(() => null); toast('Mensagem copiada.'); }}><Icon name="copy" />Copiar</button>
            </div>
            {!fone && <span className="small muted">O WhatsApp abre para você escolher o grupo ou a conversa do cliente.</span>}
          </div>
        )}
        {t.acao === 'direcionar_edicao' && (
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {ctx?.editora && <button className="btn sm" onClick={() => setPedir('leticia')}><Icon name="play" />Pedir vídeo para a {ctx.editora.nome.split(' ')[0]}</button>}
            {!!ctx?.designers.length && <button className="btn sm" onClick={() => setPedir('brenda')}><Icon name="pen" />Pedir edição para {brenda ? brenda.nickname || brenda.name : 'a designer'}</button>}
          </div>
        )}
        {t.acao === 'enviar_cliente' && (
          clienteFull
            ? <div><button className="btn sm" onClick={() => setEnviar(true)}><Icon name="upload" />Enviar para o cliente aprovar</button></div>
            : <span className="small muted">Este vídeo não está ligado a um cliente do Aprova: envie pela página do cliente e depois clique em Feito.</span>
        )}
        {entrega !== null ? (
          <div className="alt-ask" style={{ display: 'grid', gap: 8 }}>
            <label className="small" htmlFor={`doc-${t.id}`}><b>Link do documento</b> com os conteúdos e as legendas <span className="muted">(opcional)</span></label>
            <input id={`doc-${t.id}`} className="input" type="url" inputMode="url" value={entrega} autoFocus onChange={(e) => setEntrega(e.target.value)} placeholder="https://docs.google.com/…" />
            <span className="small muted">Vai para a Renata direcionar a edição (Letícia ou Brenda).</span>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn sm" disabled={busy} onClick={() => feito('', entrega)}><Icon name="send" />{busy ? 'Salvando…' : 'Concluir e mandar para a Renata'}</button>
              <button className="btn sm ghost" disabled={busy} onClick={() => setEntrega(null)}>Voltar</button>
            </div>
          </div>
        ) : (
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button className="btn sm" disabled={busy} onClick={() => (sazonais ? setEntrega('') : feito())}><Icon name="check" />{busy ? 'Salvando…' : 'Feito'}</button>
            {sazonais && <button className="btn sm line" disabled={busy} onClick={() => feito(SEM_NOVOS)}>{SEM_NOVOS}</button>}
          </div>
        )}
        <Conversa kind="tarefa" id={t.id} />
      </div>
      {pedir === 'leticia' && ctx?.editora && (
        <Modal wide title={<>Pedir vídeo para a <b>{ctx.editora.nome.split(' ')[0]}</b></>} onClose={() => setPedir(null)}>
          <PedirEdicao editora={ctx.editora} clients={ctx.clients} today={today} onDone={() => setPedir(null)}
            preset={{ cliente: cliente?.name ?? '', material: t.link ?? '', briefing: t.link ? `Conteúdo sazonal (documento com a legenda: ${t.link})` : '' }} />
        </Modal>
      )}
      {pedir === 'brenda' && ctx && (
        <Modal wide title={<>Pedir edição de vídeo</>} onClose={() => setPedir(null)}>
          <EnviarDesign clients={ctx.clients} designers={ctx.designers} today={today} onDone={() => setPedir(null)}
            video={{ clientId: t.client_id ?? null, material: t.link ?? '', designerId: brenda?.id ?? null }} />
        </Modal>
      )}
      {enviar && clienteFull && (
        <UploadForm client={clienteFull} onClose={() => setEnviar(false)} onDone={() => router.refresh()}
          preset={{ title: t.titulo.replace(/^Enviar para o cliente aprovar · /, '').slice(0, 200), format: 'reels', scheduled: null, artUrl: t.link ?? '',
            onCreated: (postId) => tarefaEnviadaCliente(t.id, postId) }} />
      )}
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
