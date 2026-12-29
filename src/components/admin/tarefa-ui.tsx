'use client';
import { sujeitoMulta } from '@/lib/recesso';

import { avisoEnviarCliente } from '@/components/admin/enviar-cliente-aviso';
import { useMe } from '@/components/admin/me';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/icon';
import { Modal, useUI } from '@/components/ui';
import { Linkify } from '@/components/linkify';
import { Conversa } from '@/components/admin/conversa';
import { DemandaCompacta } from '@/components/admin/demanda-compacta';
import { dayLabel } from '@/lib/alteracoes';
import type { CoresClientes } from '@/lib/cliente-cor';
import { concluirTarefa, devolverTarefa, entregarLegendaCapa, ligarClienteTarefa, mostrarClienteTarefa, passarLegendaCapa, tarefaEnviadaCliente } from '@/app/dashboard/demandas/tarefas-actions';
import { safePath, uploadFile } from '@/lib/upload';
import { diasUteis } from '@/lib/rotinas';
import { MAX_UPLOAD_MB } from '@/lib/constants';
import { PedirEdicao, type Editora } from '@/components/admin/edicoes-ui';
import { negarEdicao, pedirAlteracaoEdicao, validarEdicao } from '@/app/dashboard/demandas/edicoes-actions';
import { EnviarDesign } from '@/components/admin/design-ui';
import { UploadForm } from '@/components/admin/upload-form';
import type { Designer } from '@/lib/design';
import type { Client } from '@/lib/types';

/** O que as tarefas com ação precisam na tela (pedir edição, enviar ao cliente). */
export type TarefaCtx = { editora: Editora | null; clients: { id: string; name: string }[]; designers: Designer[]; clientsFull: Client[]; socials?: { id: string; name: string }[] };

export type Tarefa = {
  id: string; titulo: string; descricao: string; due_date: string | null; status: string; origem: string;
  created_by_name: string; clients?: { name: string; whatsapp?: string | null } | null;
  /** mensagem para avisar o cliente quando terminar (ex.: destaques atualizados) */
  msg_cliente?: string | null;
  /** rotina que criou a tarefa (sazonais: botão "Sem vídeos novos") */
  rotinas?: { tipo: string } | null;
  client_id?: string | null;
  /** aparece no "Em andamento" da área de aprovação do cliente */
  mostrar_cliente?: boolean | null;
  /** 'direcionar_edicao': botões para pedir a edição; 'enviar_cliente': enviar o vídeo para o cliente aprovar */
  acao?: string | null;
  link?: string | null;
  /** vídeo que veio de um pedido de edição (Letícia): dá para pedir alteração para ela */
  editora_pedido_id?: string | null;
  /** o que foi feito (escrito ao concluir) */
  resultado?: string | null;
  /** legenda e capa feitas pela social (vídeo para enviar ao cliente) */
  legenda?: string | null;
  capa_url?: string | null;
  parent_id?: string | null;
  /** legenda e capa: material bruto (o que foi para a edição), para escolher a capa */
  material_url?: string | null;
  /** enviar ao cliente: a social que está (ou esteve) com a legenda e a capa */
  social?: { nome: string; due_date: string | null; feito: boolean } | null;
};
const SEM_NOVOS = 'Sem vídeos novos';
const NADA_TIKTOK = 'Nada novo para o TikTok';
const OBS_TIKTOK = 'Edição bem simples, no formato do TikTok: texto na tela (ex.: escrito "Mooca"). Os vídeos e o direcionamento estão no documento.';

/** Tarefa aberta pelo quadro: o que fazer, prazo, quem pediu, conversa e o botão Feito. */
export function TarefaItem({ t, today, cores, ctx }: { t: Tarefa; today: string; cores?: CoresClientes; ctx?: TarefaCtx | null }) {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const [busy, setBusy] = useState(false);
  const late = !!t.due_date && t.due_date < today;
  const [avisar, setAvisar] = useState(false);
  const [msg, setMsg] = useState(t.msg_cliente ?? '');
  const sazonais = t.rotinas?.tipo === 'sazonais';
  const tiktok = t.rotinas?.tipo === 'tiktok' || t.rotinas?.tipo === 'tiktok_drive';
  /** material da semana: a mensagem vem antes (manda e depois clica em Feito) */
  const material = t.rotinas?.tipo === 'material' && !!t.msg_cliente;
  /** sazonais: ao clicar em Feito, pede o link do documento (opcional) */
  const [entrega, setEntrega] = useState<string | null>(null);
  const [pedir, setPedir] = useState<'leticia' | 'brenda' | null>(null);
  /** validar edição: motivo para negar (null = fechado) */
  const [negar, setNegar] = useState<string | null>(null);
  const [enviar, setEnviar] = useState(false);
  const cliente = t.client_id ? ctx?.clients.find((c) => c.id === t.client_id) ?? null : null;
  const clienteFull = t.client_id ? ctx?.clientsFull.find((c) => c.id === t.client_id) ?? null : null;
  const brenda = ctx?.designers.find((d) => /brenda/i.test(d.name)) ?? null;
  /** rotina e tarefas comuns: ao clicar em Feito, abre "O que foi feito" (a entrega fica na demanda, não no bate-papo) */
  const [resultado, setResultado] = useState<string | null>(null);
  /** Kim e João: tarefa concluída volta para quem fez, com o recado do ajuste */
  const me = useMe();
  const revisa = !!me.owner || !!me.sections?.includes('alteracoes');
  const [volta, setVolta] = useState<string | null>(null);
  async function devolver() {
    if (!volta?.trim()) return toast('Escreva o que precisa ajustar.', 'err');
    setBusy(true);
    const r = await devolverTarefa(t.id, volta);
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(`Voltou para quem fez ajustar.`);
    setVolta(null);
    router.refresh();
  }
  async function feito(nota = '', link = '', res = '') {
    setBusy(true);
    const r = await concluirTarefa(t.id, true, nota, link, res);
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(nota ? `Concluída: ${nota.toLowerCase()}.` : 'Tarefa concluída.');
    if (nota) return router.refresh();
    // destaques: na hora, a mensagem pronta para o cliente
    if (t.msg_cliente && !material) return setAvisar(true);
    router.refresh();
    await avisoEnviarCliente(confirm, r.enviarCliente);
  }
  const fone = (t.clients?.whatsapp ?? '').replace(/\D/g, '');
  const fechar = () => { setAvisar(false); router.refresh(); };
  return (
    <DemandaCompacta alvo={`tarefa:${t.id}`} cliente={t.clients?.name ?? 'Interno'} tipo={t.origem === 'reuniao' ? 'Tarefa · reunião' : t.origem === 'rotina' ? 'Rotina' : 'Tarefa'} titulo={t.titulo} cores={cores} multa={t.status === 'fazendo' && sujeitoMulta(t.due_date, today)}
      status={<span className={`status ${late ? 'atraso' : 'ajustes'}`}>{t.due_date ? (late ? `Atrasada · era ${dayLabel(t.due_date)}` : t.due_date === today ? 'Hoje' : dayLabel(t.due_date)) : 'Sem prazo'}</span>}>
      <div className="card" style={{ padding: '14px 16px', display: 'grid', gap: 8 }}>
        <b>{t.titulo}</b>
        {t.descricao && <p className="small" style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><Linkify text={t.descricao} /></p>}
        {/* o link salvo na demanda (pasta do Drive, documento…) aparece sempre, a não ser quando a ação já mostra o dela */}
        {t.link && t.acao !== 'legenda_capa' && !(t.descricao ?? '').includes(t.link) && (
          <div><a className="btn sm line" href={t.link} target="_blank" rel="noopener noreferrer"><Icon name="link" />{/drive\.google\.com\/drive\/folders/.test(t.link) ? 'Abrir a pasta do Drive' : 'Abrir o link'}</a></div>
        )}
        {!!t.resultado && <div className="alt-ask small" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><b>O que foi feito:</b> <Linkify text={t.resultado} /></div>}
        <span className="small muted">Pedido por {t.created_by_name || 'Kim/João'}{t.due_date ? ` · prazo ${dayLabel(t.due_date, true)}` : ''}</span>
        {t.client_id && t.origem !== 'rotina' && t.status === 'fazendo' && <MostrarCliente t={t} />}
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
        {t.acao === 'direcionar_brenda' && !!ctx?.designers.length && (
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button className="btn sm" onClick={() => setPedir('brenda')}><Icon name="pen" />Pedir edição para {brenda ? brenda.nickname || brenda.name : 'a designer'}</button>
          </div>
        )}
        {t.acao === 'validar_edicao' && t.status === 'fazendo' && t.editora_pedido_id && (
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button className="btn sm" disabled={busy} onClick={async () => {
              setBusy(true);
              const r = await validarEdicao(t.editora_pedido_id!);
              setBusy(false);
              if (!r.ok) return toast(r.error, 'err');
              toast('Validado. Foi para a fila da editora.');
              router.refresh();
            }}><Icon name="check" />Validar e mandar para a editora</button>
            {!!ctx?.designers.length && <button className="btn sm line" disabled={busy} onClick={() => setPedir('brenda')}><Icon name="pen" />Passar para {brenda ? brenda.nickname || brenda.name : 'a designer'}</button>}
            <button className="btn sm line" disabled={busy} onClick={() => setNegar('')}><Icon name="x" />Negar</button>
          </div>
        )}
        {t.acao === 'validar_edicao' && t.status === 'fazendo' && t.editora_pedido_id && negar !== null && (
          <div className="alt-ask" style={{ display: 'grid', gap: 8 }}>
            <label className="small" htmlFor={`neg-${t.id}`}><b>Por que não vai para a editora?</b> <span className="muted">(opcional, vai para {t.created_by_name.split(' ')[0] || 'quem pediu'})</span></label>
            <textarea id={`neg-${t.id}`} className="textarea" rows={2} value={negar} autoFocus onChange={(e) => setNegar(e.target.value)} placeholder="Ex.: esse vídeo não precisa de edição agora." />
            <div className="row" style={{ gap: 8 }}>
              <button className="btn sm" disabled={busy} onClick={async () => {
                setBusy(true);
                const r = await negarEdicao(t.editora_pedido_id!, negar ?? '');
                setBusy(false);
                if (!r.ok) return toast(r.error, 'err');
                toast('Pedido negado. Não foi para a editora.');
                setNegar(null);
                router.refresh();
              }}><Icon name="x" />{busy ? 'Salvando…' : 'Negar pedido'}</button>
              <button className="btn sm ghost" disabled={busy} onClick={() => setNegar(null)}>Cancelar</button>
            </div>
          </div>
        )}
        {t.acao === 'enviar_cliente' && <EnviarCliente t={t} ctx={ctx} today={today} temCliente={!!clienteFull} onEnviar={() => setEnviar(true)} />}
        {t.acao === 'legenda_capa' && (t.status === 'concluido'
          ? <div className="alt-ask small">Legenda e capa já entregues. O envio para o cliente aprovar fica na demanda <b>“Enviar para o cliente aprovar”</b> de {t.created_by_name.split(' ')[0] || 'quem pediu'}.</div>
          : <LegendaCapa t={t} />)}
        {/* legenda e capa: entrega pelo botão próprio; enviar ao cliente: só conclui quando o vídeo vai para o cliente
            (um "Feito" aqui fechava a demanda e a entrega da social não tinha para onde voltar) */}
        {t.status === 'concluido' && revisa ? (volta === null ? (
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button className="btn sm line" disabled={busy} onClick={() => setVolta('')}><Icon name="left" />Voltar para ajuste</button>
          </div>
        ) : (
          <div className="alt-ask" style={{ display: 'grid', gap: 8 }}>
            <label className="small" htmlFor={`volta-${t.id}`}><b>O que precisa ajustar?</b></label>
            <textarea id={`volta-${t.id}`} className="textarea" rows={3} value={volta} autoFocus onChange={(e) => setVolta(e.target.value)}
              placeholder="Ex.: Não é “a Hi”, é “o Hi”. Desfoque o fundo: está com muita informação." />
            <span className="small muted">A tarefa volta para quem fez com esse recado (no bate-papo e por e-mail).</span>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn sm" disabled={busy} onClick={devolver}><Icon name="send" />{busy ? 'Enviando…' : 'Voltar para ajuste'}</button>
              <button className="btn sm ghost" disabled={busy} onClick={() => setVolta(null)}>Cancelar</button>
            </div>
          </div>
        )) : t.status === 'concluido' ? null : t.acao === 'legenda_capa' || t.acao === 'enviar_cliente' || t.acao === 'validar_edicao' ? null : entrega !== null ? (
          <div className="alt-ask" style={{ display: 'grid', gap: 8 }}>
            <label className="small" htmlFor={`doc-${t.id}`}><b>Link do documento</b> com os conteúdos e as legendas <span className="muted">(opcional)</span></label>
            <input id={`doc-${t.id}`} className="input" type="url" inputMode="url" value={entrega} autoFocus onChange={(e) => setEntrega(e.target.value)} placeholder="https://docs.google.com/…" />
            <span className="small muted">Vai para a Renata direcionar a edição (Letícia ou Brenda).</span>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn sm" disabled={busy} onClick={() => feito('', entrega)}><Icon name="send" />{busy ? 'Salvando…' : 'Concluir e mandar para a Renata'}</button>
              <button className="btn sm ghost" disabled={busy} onClick={() => setEntrega(null)}>Voltar</button>
            </div>
          </div>
        ) : resultado !== null ? (
          <div className="alt-ask" style={{ display: 'grid', gap: 8 }}>
            <label className="small" htmlFor={`res-${t.id}`}>{t.acao === 'perguntas_planejamento'
              ? <><b>Perguntas e respostas do cliente</b> <span className="muted">(cole tudo aqui; fica salvo no planejamento e na página do cliente)</span></>
              : <><b>O que foi feito?</b> <span className="muted">(opcional, mas ajuda quem pediu)</span></>}</label>
            <textarea id={`res-${t.id}`} className="textarea" rows={3} value={resultado} autoFocus onChange={(e) => setResultado(e.target.value)}
              placeholder="Ex.: respondi 12 comentários · sem acesso à conta da Teresa · nada novo hoje" />
            <span className="small muted">Fica registrado na demanda para a Kim e o João verem. Não precisa escrever no bate-papo.</span>
            <div className="row" style={{ gap: 8 }}>
              <button className="btn sm" disabled={busy} onClick={() => feito('', '', resultado)}><Icon name="check" />{busy ? 'Salvando…' : 'Concluir'}</button>
              <button className="btn sm ghost" disabled={busy} onClick={() => setResultado(null)}>Voltar</button>
            </div>
          </div>
        ) : (
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {t.acao === 'ciente'
              ? <button className="btn sm" disabled={busy} onClick={() => feito('Li e estou ciente')}><Icon name="check" />{busy ? 'Salvando…' : 'Li e estou ciente'}</button>
              : <button className="btn sm" disabled={busy} onClick={() => (sazonais ? setEntrega('') : t.status === 'fazendo' && !t.msg_cliente ? setResultado('') : feito())}><Icon name="check" />{busy ? 'Salvando…' : 'Feito'}</button>}
            {sazonais && <button className="btn sm line" disabled={busy} onClick={() => feito(SEM_NOVOS)}>{SEM_NOVOS}</button>}
            {tiktok && <button className="btn sm line" disabled={busy} onClick={() => feito(NADA_TIKTOK)}>{NADA_TIKTOK}</button>}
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
          <EnviarDesign clients={ctx.clients} designers={ctx.designers} today={today}
            onDone={async () => {
              setPedir(null);
              // validar edição: a Brenda faz no lugar da editora (o pedido da editora sai e quem pediu é avisado)
              if (t.acao === 'validar_edicao' && t.editora_pedido_id) {
                const r = await negarEdicao(t.editora_pedido_id, '', brenda ? brenda.nickname || brenda.name : 'a designer');
                if (!r.ok) toast(r.error, 'err');
                router.refresh();
              }
            }}
            video={{ clientId: t.client_id ?? null, material: t.link ?? '', designerId: brenda?.id ?? null,
              ...(t.acao === 'direcionar_brenda' ? { nome: 'Vídeos para o TikTok', obs: OBS_TIKTOK } : {}),
              ...(t.acao === 'validar_edicao' ? { nome: t.titulo.replace(/^Validar edição · /, '').slice(0, 200), obs: t.descricao.split('\n\n').slice(2).join('\n\n') } : {}) }} />
        </Modal>
      )}
      {enviar && clienteFull && (
        <UploadForm client={clienteFull} onClose={() => setEnviar(false)} onDone={() => router.refresh()}
          preset={{ title: t.titulo.replace(/^Enviar para o cliente aprovar · /, '').slice(0, 200), format: 'reels', scheduled: null, artUrl: t.link ?? '',
            caption: t.legenda ?? undefined, coverUrl: t.capa_url ?? undefined,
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

/** Vídeo pronto para o cliente: escolher o cliente, passar para a social (legenda e capa) e enviar. */
function EnviarCliente({ t, ctx, today, temCliente, onEnviar }: { t: Tarefa; ctx?: TarefaCtx | null; today: string; temCliente: boolean; onEnviar: () => void }) {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const socials = ctx?.socials ?? [];
  const [busy, setBusy] = useState(false);
  const [trocar, setTrocar] = useState(false);
  const [passar, setPassar] = useState(false);
  const [quem, setQuem] = useState(socials[0]?.id ?? '');
  const [prazo, setPrazo] = useState(diasUteis(today, 1));
  const [obs, setObs] = useState('');
  // pedir alteração para a editora: o pedido volta para o painel dela e esta demanda sai (vem outra quando ela reentregar)
  const editora = ctx?.editora ? ctx.editora.nome.split(' ')[0] : 'editora';
  const [alt, setAlt] = useState(false);
  const [altTexto, setAltTexto] = useState('');
  const [altPrazo, setAltPrazo] = useState(diasUteis(today, 1));
  async function pedirAlt() {
    if (!t.editora_pedido_id) return;
    if (!altTexto.trim()) return toast('Escreva o que precisa alterar.', 'err');
    setBusy(true);
    const r = await pedirAlteracaoEdicao(t.editora_pedido_id, altTexto, altPrazo);
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(`Alteração pedida. Voltou para a ${editora} editar; quando ela reentregar, você recebe de novo.`);
    setAlt(false); setAltTexto('');
    router.refresh();
  }
  async function ligar(id: string) {
    if (!id) return;
    setBusy(true);
    const r = await ligarClienteTarefa(t.id, id);
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    setTrocar(false);
    router.refresh();
  }
  async function mandar() {
    if (!quem) return toast('Escolha quem faz.', 'err');
    setBusy(true);
    const r = await passarLegendaCapa(t.id, quem, prazo, obs);
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast(`Enviado para ${socials.find((s) => s.id === quem)?.name ?? 'a social'}. Volta para você quando ela entregar.`);
    setPassar(false);
    router.refresh();
  }
  async function semEnviar() {
    const ok = await confirm({ title: 'Concluir sem enviar para o cliente?', text: 'Use só se este vídeo não vai para o cliente aprovar.', okLabel: 'Concluir' });
    if (!ok) return;
    setBusy(true);
    const r = await concluirTarefa(t.id, true, 'Não foi para o cliente');
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    router.refresh();
  }
  async function jaEnviei() {
    const ok = await confirm({ title: 'Já enviou para o cliente aprovar?', text: 'Marque se você mandou o vídeo para o cliente por fora do Aprova (WhatsApp, Drive…). A demanda fica concluída.', okLabel: 'Sim, já enviei' });
    if (!ok) return;
    setBusy(true);
    const r = await concluirTarefa(t.id, true, 'Enviado para o cliente aprovar manualmente (fora do Aprova)');
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast('Concluída: enviado manualmente para o cliente.');
    router.refresh();
  }
  const tem = !!(t.legenda || t.capa_url);
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {(!temCliente || trocar) ? (
        <div className="alt-ask" style={{ display: 'grid', gap: 6 }}>
          <span className="small">{temCliente ? 'Trocar o cliente deste vídeo:' : <>Este vídeo não está ligado a um cliente do Aprova. <b>De qual cliente é?</b></>}</span>
          <select className="input" disabled={busy} defaultValue="" onChange={(e) => ligar(e.target.value)}>
            <option value="" disabled>Escolha o cliente…</option>
            {(ctx?.clients ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {temCliente && <div><button className="btn sm ghost" onClick={() => setTrocar(false)}>Voltar</button></div>}
        </div>
      ) : (
        <span className="small muted">Cliente: <b>{t.clients?.name}</b> · <button className="linkbtn" onClick={() => setTrocar(true)}>trocar</button></span>
      )}
      {t.social && !t.social.feito && (
        <div className="alt-ask small">Com a <b>{t.social.nome}</b> fazendo a legenda e a capa{t.social.due_date ? ` · prazo ${dayLabel(t.social.due_date, true)}` : ''}. Volta para você quando ela entregar.</div>
      )}
      {tem && (
        <div className="alt-ask" style={{ display: 'grid', gap: 8 }}>
          <span className="small"><b>{t.social?.nome ? `${t.social.nome} entregou` : 'Entregue'}:</b> já vai preenchido no envio (dá para mudar).</span>
          {t.capa_url && <img src={t.capa_url} alt="Capa" style={{ width: 120, borderRadius: 8, border: '1px solid var(--line, #E8E4E0)' }} />}
          {t.legenda && <p className="small" style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{t.legenda}</p>}
        </div>
      )}
      {alt ? (
        <div className="alt-ask" style={{ display: 'grid', gap: 8 }}>
          <b className="small">Pedir alteração para a {editora}</b>
          <textarea className="textarea" rows={3} value={altTexto} autoFocus onChange={(e) => setAltTexto(e.target.value)} placeholder="O que precisa mudar no vídeo? Ex.: cortar o começo, trocar a música…" />
          <label className="small">Prazo <input className="input" type="date" value={altPrazo} min={today} onChange={(e) => setAltPrazo(e.target.value)} /></label>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn sm" disabled={busy} onClick={pedirAlt}><Icon name="send" />{busy ? 'Enviando…' : `Pedir para a ${editora}`}</button>
            <button className="btn sm ghost" disabled={busy} onClick={() => setAlt(false)}>Voltar</button>
          </div>
          <span className="small muted">O vídeo volta para o painel dela com a tarja “Foi pedida alteração”. A alteração não conta como edição nova.</span>
        </div>
      ) : passar ? (
        <div className="alt-ask" style={{ display: 'grid', gap: 8 }}>
          <b className="small">Passar para a social fazer a legenda e a capa</b>
          {socials.length ? (
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              {socials.map((s) => <button key={s.id} type="button" className={`btn sm ${quem === s.id ? '' : 'line'}`} onClick={() => setQuem(s.id)}>{s.name}</button>)}
            </div>
          ) : <span className="small muted">Ninguém da equipe está marcado como quem agenda.</span>}
          <label className="small">Prazo <input className="input" type="date" value={prazo} min={today} onChange={(e) => setPrazo(e.target.value)} /></label>
          <textarea className="textarea" rows={3} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Observação (opcional): tom da legenda, momento para a capa…" />
          <div className="row" style={{ gap: 8 }}>
            <button className="btn sm" disabled={busy || !quem} onClick={mandar}><Icon name="send" />{busy ? 'Enviando…' : 'Passar'}</button>
            <button className="btn sm ghost" disabled={busy} onClick={() => setPassar(false)}>Voltar</button>
          </div>
        </div>
      ) : (
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {temCliente && <button className="btn sm" onClick={onEnviar}><Icon name="upload" />Enviar para o cliente aprovar</button>}
          <button className="btn sm line" disabled={busy} onClick={jaEnviei}><Icon name="check" />Já enviei para aprovação manualmente</button>
          {t.editora_pedido_id && <button className="btn sm line" onClick={() => setAlt(true)}><Icon name="pen" />Pedir alteração para a {editora}</button>}
          {!!socials.length && <button className="btn sm line" onClick={() => setPassar(true)}><Icon name="pen" />{t.social ? 'Pedir de novo legenda e capa' : 'Passar para a social (legenda e capa)'}</button>}
          {!(t.social && !t.social.feito) && <button className="btn sm ghost" disabled={busy} onClick={semEnviar}>Concluir sem enviar</button>}
        </div>
      )}
    </div>
  );
}

/** Social: escreve a legenda, sobe a capa e entrega (volta para quem vai enviar ao cliente). */
function LegendaCapa({ t }: { t: Tarefa }) {
  const router = useRouter();
  const { toast } = useUI();
  const [legenda, setLegenda] = useState(t.legenda ?? '');
  const [capa, setCapa] = useState(t.capa_url ?? '');
  const [subindo, setSubindo] = useState(false);
  const [busy, setBusy] = useState(false);
  async function subir(f: File | undefined) {
    if (!f) return;
    if (!f.type.startsWith('image/')) return toast('A capa precisa ser uma imagem (JPG ou PNG).', 'err');
    if (f.size > MAX_UPLOAD_MB * 1024 * 1024) return toast(`A capa passa de ${MAX_UPLOAD_MB} MB.`, 'err');
    setSubindo(true);
    try { setCapa(await uploadFile(safePath(`capas/${t.id}`, f), f)); }
    catch (e) { toast(e instanceof Error ? e.message : 'Não deu para subir a capa.', 'err'); }
    setSubindo(false);
  }
  async function entregar() {
    setBusy(true);
    const r = await entregarLegendaCapa(t.id, legenda, capa);
    setBusy(false);
    if (!r.ok) return toast(r.error, 'err');
    toast('Entregue! Voltou para enviar ao cliente.');
    router.refresh();
  }
  return (
    <div className="alt-ask" style={{ display: 'grid', gap: 8 }}>
      <div style={{ display: 'grid', gap: 6 }}>
        <span className="small"><b>Vídeo editado:</b>{' '}
          {t.link ? <a className="alt-link" href={t.link} target="_blank" rel="noopener noreferrer">Abrir o vídeo editado</a> : <span className="muted">sem link</span>}</span>
        <span className="small" style={{ overflowWrap: 'anywhere' }}><b>Material bruto</b> (para escolher a capa, se precisar):{' '}
          {t.material_url
            ? /^https?:\/\/\S+$/.test(t.material_url)
              ? <a className="alt-link" href={t.material_url} target="_blank" rel="noopener noreferrer">Abrir o material bruto</a>
              : <span style={{ whiteSpace: 'pre-wrap' }}><Linkify text={t.material_url} /></span>
            : <span className="muted">não veio junto: peça no bate-papo.</span>}</span>
      </div>
      <label className="small" htmlFor={`leg-${t.id}`}><b>Legenda</b></label>
      <textarea id={`leg-${t.id}`} className="textarea" rows={8} value={legenda} onChange={(e) => setLegenda(e.target.value)} placeholder="Escreva aqui a legenda do post." />
      <span className="small"><b>Capa</b> <span className="muted">(imagem; tire um print do melhor momento do vídeo ou faça no Canva)</span></span>
      <div className="row" style={{ gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        {capa && <img src={capa} alt="Capa" style={{ width: 90, borderRadius: 8 }} />}
        <label className="btn sm line" style={{ cursor: 'pointer' }}>
          <Icon name="upload" />{subindo ? 'Subindo…' : capa ? 'Trocar capa' : 'Escolher capa'}
          <input type="file" accept="image/*" hidden disabled={subindo} onChange={(e) => { subir(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        {capa && <button className="btn sm ghost" onClick={() => setCapa('')}>Tirar capa</button>}
      </div>
      <div><button className="btn sm" disabled={busy || subindo || !legenda.trim()} onClick={entregar}><Icon name="send" />{busy ? 'Entregando…' : `Entregar para ${t.created_by_name.split(' ')[0] || 'a Kim'}`}</button></div>
    </div>
  );
}

/** "Mostrar para o cliente": a tarefa entra no "Em andamento" da área de aprovação, com o prazo + 3 dias úteis. */
function MostrarCliente({ t }: { t: Tarefa }) {
  const router = useRouter();
  const { toast } = useUI();
  const [on, setOn] = useState(!!t.mostrar_cliente);
  const [busy, setBusy] = useState(false);
  async function trocar(v: boolean) {
    setBusy(true); setOn(v);
    const r = await mostrarClienteTarefa(t.id, v);
    setBusy(false);
    if (!r.ok) { setOn(!v); return toast(r.error, 'err'); }
    toast(v ? 'Aparece para o cliente em "Em andamento".' : 'Não aparece mais para o cliente.');
    router.refresh();
  }
  return (
    <label className="small" style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
      <input type="checkbox" checked={on} disabled={busy} onChange={(e) => trocar(e.target.checked)} />
      Mostrar para o cliente <span className="muted">(aparece em “Em andamento” no link dele, com o prazo + 3 dias úteis)</span>
    </label>
  );
}
