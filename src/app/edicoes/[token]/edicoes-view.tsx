'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { addMonths, currentMonth, firstName, monthLabel, todayYMD } from '@/lib/format';
import { EDICAO_STATUS, EDICOES_TOKEN_RE, brl, edicoesSupabase, type EdicoesData, type EdicaoEntrega, type EdicaoPedido } from '@/lib/edicoes';
import { Icon } from '@/components/icon';
import { Linkify } from '@/components/linkify';
import { Wordmark, useUI } from '@/components/ui';
import { errMsg } from '@/components/admin/client-form';

const fmtDia = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;
const SETE_DIAS = 7 * 24 * 3600 * 1000;
const fmtQuando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

export function EdicoesView({ token, initial }: { token: string; initial: EdicoesData }) {
  const { toast, confirm } = useUI();
  const [data, setData] = useState(initial);
  const [cliente, setCliente] = useState('');
  const [outro, setOutro] = useState('');
  const OUTRO = '__outro__';
  const nomeCliente = cliente === OUTRO ? outro.trim() : cliente.trim();
  const [video, setVideo] = useState('');
  const [link, setLink] = useState('');
  const [dia, setDia] = useState(todayYMD());
  const [busy, setBusy] = useState(false);
  // captação de conteúdo (gravação): cliente, o que gravou, data e pasta da entrega
  const [capCliente, setCapCliente] = useState('');
  const [capOutro, setCapOutro] = useState('');
  const [capDesc, setCapDesc] = useState('');
  const [capPasta, setCapPasta] = useState('');
  const [capDia, setCapDia] = useState(todayYMD());
  const [capValor, setCapValor] = useState('');
  const capNome = capCliente === OUTRO ? capOutro.trim() : capCliente.trim();

  async function reload() {
    if (!EDICOES_TOKEN_RE.test(token)) return;
    const { data: d } = await edicoesSupabase().rpc('editora_get', { p_token: token });
    if (d) setData(d as EdicoesData);
  }

  async function enviar() {
    if (!nomeCliente) return toast(cliente === OUTRO ? 'Escreva o nome do cliente.' : 'Escolha o cliente.', 'err');
    if (!/^https?:\/\//i.test(link.trim())) return toast('Cole o link do vídeo (começa com https://).', 'err');
    setBusy(true);
    const { error } = await edicoesSupabase().rpc('editora_add', {
      p_token: token, p_cliente: nomeCliente, p_video: video.trim(), p_link: link.trim(), p_data: dia || null,
    });
    setBusy(false);
    if (error) return toast(errMsg(error), 'err');
    setVideo(''); setLink(''); setDia(todayYMD());
    toast('Edição registrada. Obrigada!');
    await reload();
  }

  async function registrarCaptacao() {
    if (!capNome) return toast(capCliente === OUTRO ? 'Escreva o nome do cliente.' : 'Escolha o cliente.', 'err');
    if (!/^https?:\/\//i.test(capPasta.trim())) return toast('Cole o link da pasta (começa com https://).', 'err');
    const valor = Number(capValor.includes(',') ? capValor.replace(/\./g, '').replace(',', '.') : capValor);
    if (!(valor > 0)) return toast('Coloque o valor da captação.', 'err');
    setBusy(true);
    const { error } = await edicoesSupabase().rpc('editora_captacao_add', {
      p_token: token, p_cliente: capNome, p_descricao: capDesc.trim(), p_pasta: capPasta.trim(), p_data: capDia || null, p_valor: valor,
    });
    setBusy(false);
    if (error) return toast(errMsg(error), 'err');
    setCapDesc(''); setCapPasta(''); setCapDia(todayYMD()); setCapValor('');
    toast('Captação registrada. Obrigada!');
    await reload();
  }

  async function apagar(e: EdicaoEntrega) {
    const ok = await confirm({
      title: <>Apagar <b>{e.tipo === 'captacao' ? 'esta captação' : 'esta edição'}</b>?</>,
      text: `${e.cliente}${e.video ? ` · ${e.video}` : ''} (${fmtDia(e.entregue_em)})`,
      okLabel: 'Apagar', danger: true,
    });
    if (!ok) return;
    const { error } = await edicoesSupabase().rpc('editora_del', { p_token: token, p_id: e.id });
    if (error) return toast(errMsg(error), 'err');
    toast(e.tipo === 'captacao' ? 'Captação apagada.' : 'Edição apagada.');
    await reload();
  }

  // pedidos de edição da equipe: ela marca "Editando" e entrega colando o link
  const [entregar, setEntregar] = useState<string | null>(null);
  const [linkPedido, setLinkPedido] = useState('');
  const [verEntregues, setVerEntregues] = useState(false);
  const pedidos = data.pedidos ?? [];
  // para fazer: por urgência (prazo mais próximo primeiro; atrasados no topo; sem prazo no fim)
  const abertos = pedidos.filter((p) => p.status !== 'entregue')
    .sort((a, b) => (a.prazo ?? '9999').localeCompare(b.prazo ?? '9999') || a.created_at.localeCompare(b.created_at));
  // entregues: o mais recente primeiro
  const feitos = pedidos.filter((p) => p.status === 'entregue').sort((a, b) => (b.entregue_em ?? '').localeCompare(a.entregue_em ?? ''));
  const hoje = todayYMD();
  // clientes que ela mesma envia para aprovar (tem contato direto)
  const direto = (cli: string) => (data.envio_direto ?? []).some((d) => d.trim().toLowerCase() === cli.trim().toLowerCase());
  const [enviarDireto, setEnviarDireto] = useState<{ cliente: string; titulo: string; link: string } | null>(null);

  async function mudar(p: EdicaoPedido, status: 'editando' | 'entregue', l = '') {
    if (status === 'entregue' && !/^https?:\/\//i.test(l.trim())) return toast('Cole o link do vídeo editado (começa com https://).', 'err');
    setBusy(true);
    const { error } = await edicoesSupabase().rpc('editora_pedido_status', { p_token: token, p_id: p.id, p_status: status, p_link: l.trim() });
    setBusy(false);
    if (error) return toast(errMsg(error), 'err');
    if (status === 'entregue') {
      // avisa por e-mail quem vai enviar o vídeo ao cliente
      void fetch('/api/edicoes/entregue', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, pedidoId: p.id }) }).catch(() => null);
      setEntregar(null); setLinkPedido('');
      if (direto(p.cliente)) setEnviarDireto({ cliente: p.cliente, titulo: p.titulo, link: l.trim() });
      else toast('Entregue! Já entrou nas suas entregas do mês.');
    }
    else toast(p.status === 'entregue' ? 'Entrega desfeita. O pedido voltou para Editando.' : 'Marcado como Editando.');
    await reload();
  }

  // pergunta da equipe no pedido: ela responde aqui (no "de que mês foi", a entrega vai para o mês escolhido)
  const [mudarResp, setMudarResp] = useState<string | null>(null);
  const [respTexto, setRespTexto] = useState('');
  async function responder(p: EdicaoPedido, r: string) {
    if (!r.trim()) return toast(p.pergunta_mes ? 'Escolha o mês.' : 'Escreva a resposta.', 'err');
    setBusy(true);
    const { error } = await edicoesSupabase().rpc('editora_pedido_responder', { p_token: token, p_id: p.id, p_resposta: r.trim() });
    setBusy(false);
    if (error) return toast(errMsg(error), 'err');
    setMudarResp(null); setRespTexto('');
    toast(p.pergunta_mes ? `Pronto! A edição ficou em ${monthLabel(r).split(' ')[0].toLowerCase()}.` : 'Resposta enviada. Obrigada!');
    await reload();
  }
  // alteração de um post: ela confirma se editou o vídeo (se não, volta para a equipe escolher outra pessoa)
  async function autoria(p: EdicaoPedido, sim: boolean) {
    if (!sim && !(await confirm({ title: 'Não foi você que editou?', text: `A alteração de “${p.titulo.replace(/^Alteração · /, '')}” sai da sua lista e volta para a equipe escolher outra pessoa.`, okLabel: 'Não editei este vídeo' }))) return;
    setBusy(true);
    const { error } = await edicoesSupabase().rpc('editora_pedido_autoria', { p_token: token, p_id: p.id, p_sim: sim });
    setBusy(false);
    if (error) return toast(errMsg(error), 'err');
    toast(sim ? 'Combinado! Pode fazer a alteração.' : 'Pronto, avisamos a equipe.');
    await reload();
  }
  // bate-papo de cada pedido com a equipe
  type Msg = { id: string; pedido_id: string; de: 'editora' | 'equipe'; autor_nome: string; body: string; lida: boolean; created_at: string };
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [chatAberto, setChatAberto] = useState<string | null>(null);
  const [chatTexto, setChatTexto] = useState('');
  async function carregarChat() {
    if (!EDICOES_TOKEN_RE.test(token)) return;
    const { data: d } = await edicoesSupabase().rpc('editora_chat', { p_token: token });
    if (Array.isArray(d)) setMsgs(d as Msg[]);
  }
  useEffect(() => {
    void carregarChat();
    // confere de tempos em tempos (a equipe pode responder com a página aberta)
    const t = setInterval(() => { if (document.visibilityState === 'visible') void carregarChat(); }, 60000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);
  const novasDe = (id: string) => msgs.filter((m) => m.pedido_id === id && m.de === 'equipe' && !m.lida).length;
  const novasTotal = msgs.filter((m) => m.de === 'equipe' && !m.lida).length;
  async function abrirChat(p: EdicaoPedido) {
    if (chatAberto === p.id) return setChatAberto(null);
    setChatAberto(p.id); setChatTexto('');
    if (novasDe(p.id)) {
      await edicoesSupabase().rpc('editora_chat_lida', { p_token: token, p_pedido: p.id });
      setMsgs((all) => all.map((m) => (m.pedido_id === p.id && m.de === 'equipe' ? { ...m, lida: true } : m)));
    }
  }
  async function enviarMsg(p: EdicaoPedido) {
    if (!chatTexto.trim()) return;
    setBusy(true);
    const { error } = await edicoesSupabase().rpc('editora_chat_enviar', { p_token: token, p_pedido: p.id, p_body: chatTexto.trim() });
    setBusy(false);
    if (error) return toast(errMsg(error), 'err');
    setChatTexto('');
    toast('Mensagem enviada para a equipe.');
    // avisa por e-mail quem pediu a edição
    void fetch('/api/edicoes/mensagem', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, pedidoId: p.id }) }).catch(() => null);
    await carregarChat();
  }
  const fimChat = useRef<HTMLDivElement>(null);
  useEffect(() => { fimChat.current?.scrollIntoView({ block: 'nearest' }); }, [msgs, chatAberto]);
  const respostaLabel = (p: EdicaoPedido) => (p.pergunta_mes && /^\d{4}-\d{2}$/.test(p.resposta ?? '') ? monthLabel(p.resposta!) : p.resposta ?? '');

  async function desfazer(p: EdicaoPedido) {
    const ok = await confirm({ title: <>Desfazer <b>esta entrega</b>?</>, text: `${p.cliente} · ${p.titulo}. Ela sai das suas entregas do mês.`, okLabel: 'Desfazer' });
    if (ok) await mudar(p, 'editando');
  }

  // separado por mês (mais recente primeiro)
  const meses = useMemo(() => {
    const m = new Map<string, EdicaoEntrega[]>();
    for (const e of data.entregas) {
      const k = e.entregue_em.slice(0, 7);
      m.set(k, [...(m.get(k) ?? []), e]);
    }
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [data.entregas]);

  const agora = currentMonth();
  const doMes = meses.find(([k]) => k === agora)?.[1] ?? [];
  const totalMes = doMes.reduce((s, e) => s + Number(e.valor), 0);
  const edMes = doMes.filter((e) => e.tipo !== 'captacao').length;
  const capMes = doMes.length - edMes;

  return (
    <>
      <header className="ptop">
        <div className="in">
          <span className="brand"><Wordmark /></span>
          <div className="client">Minhas edições<b>{data.nome}</b></div>
        </div>
      </header>
      <main className="pmain">
        <div className="rt-hero">
          <div className="s">Oi, {firstName(data.nome)}! Em {monthLabel(agora).split(' ')[0].toLowerCase()} você já entregou</div>
          <div className="big">{edMes}</div>
          <div className="s">{edMes === 1 ? 'edição' : 'edições'}{capMes ? <> + {capMes} {capMes === 1 ? 'captação' : 'captações'}</> : null} · <b>{brl(totalMes)}</b> a receber</div>
        </div>

        <h2 className="rt-h2">Pedidos para <b>editar</b></h2>
        {novasTotal > 0 && (
          <div className="msg-banner" role="alert">
            <div className="msg-banner-head"><Icon name="chat" /><b>{novasTotal === 1 ? 'Você tem 1 mensagem nova da equipe' : `Você tem ${novasTotal} mensagens novas da equipe`}</b></div>
            <p className="small" style={{ margin: 0 }}>Abra o <b>Bate-papo</b> do pedido (marcado em vermelho) para ler e responder.</p>
          </div>
        )}
        {enviarDireto && (
          <div className="ed-direto ed-direto-big" role="alert">
            <b>Entregue! ✅ Agora envie o vídeo para {enviarDireto.cliente} aprovar.</b>
            <div className="small" style={{ margin: '4px 0 10px' }}>Você tem contato direto com ela. Mande o link do vídeo editado{enviarDireto.titulo ? ` (${enviarDireto.titulo})` : ''}:</div>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button className="btn sm" onClick={async () => { await navigator.clipboard.writeText(enviarDireto.link).catch(() => null); toast('Link copiado.'); }}><Icon name="copy" />Copiar link do vídeo</button>
              <a className="btn sm line" href={`https://wa.me/?text=${encodeURIComponent(`Oi, ${firstName(enviarDireto.cliente)}! Segue o vídeo editado${enviarDireto.titulo ? ` (${enviarDireto.titulo})` : ''} para você aprovar: ${enviarDireto.link}`)}`} target="_blank" rel="noreferrer"><Icon name="send" />Enviar no WhatsApp</a>
              <button className="btn sm ghost" onClick={() => setEnviarDireto(null)}>Já enviei</button>
            </div>
          </div>
        )}

        <div className="chips" style={{ marginBottom: 12 }} role="group" aria-label="Pedidos">
          <button type="button" className={`chip-opt${!verEntregues ? ' on' : ''}`} onClick={() => setVerEntregues(false)}>Para fazer <span className="n">{abertos.length}</span></button>
          <button type="button" className={`chip-opt${verEntregues ? ' on' : ''}`} onClick={() => setVerEntregues(true)}>Entregues <span className="n">{feitos.length}</span></button>
        </div>
        {!(verEntregues ? feitos : abertos).length && (
          <div className="card empty"><p style={{ margin: 0 }}>{verEntregues ? 'Nenhum pedido entregue nos últimos 60 dias.' : 'Nenhum pedido novo agora. Quando a equipe pedir uma edição, ela aparece aqui.'}</p></div>
        )}
        <div className="rt-stack">
          {(verEntregues ? feitos : abertos).map((p) => {
            const late = p.status !== 'entregue' && !!p.prazo && p.prazo < hoje;
            const st = EDICAO_STATUS[p.status];
            return (
              <div key={p.id} className="card rt-pad">
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0 }}>
                    <b>{p.cliente}</b>
                    <div>{p.titulo}</div>
                    <div className="muted small">
                      {p.prazo ? <>Prazo: <b style={late ? { color: 'var(--late)' } : undefined}>{fmtDia(p.prazo)}{p.prazo === hoje ? ' (hoje)' : ''}</b></> : 'Sem prazo'}
                      {p.criado_por_nome ? ` · pedido por ${firstName(p.criado_por_nome)}` : ''}
                    </div>
                  </div>
                  <span className={`status ${late ? 'atraso' : p.status !== 'entregue' && p.alteracao_em ? 'reprovado' : st.cls}`}>{late ? 'Atrasado' : p.status !== 'entregue' && p.alteracao_em ? 'Alteração' : st.label}</span>
                </div>
                {p.status !== 'entregue' && direto(p.cliente) && (
                  <div className="ed-direto" style={{ marginTop: 10 }}><b>📲 Você envia este vídeo direto para {p.cliente} aprovar.</b> Ao entregar, mande o link para ela.</div>
                )}
                {p.status !== 'entregue' && p.alteracao_em && (
                  <div className="ed-alt" style={{ marginTop: 10 }}>
                    <b>⚠ Foi pedida alteração{(p.alteracao_n ?? 0) > 1 ? ` (${p.alteracao_n}ª vez)` : ''}{p.alteracao_por ? ` por ${firstName(p.alteracao_por)}` : ''}:</b>
                    <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', marginTop: 4 }}><Linkify text={p.alteracao_pedido ?? ''} /></div>
                    {p.entrega_link && <a className="rt-link" href={p.entrega_link} target="_blank" rel="noreferrer">Ver a versão que você entregou</a>}
                    <div className="small" style={{ marginTop: 4 }}>Ao reentregar, cole o link do vídeo novo. A alteração não conta como edição nova.</div>
                  </div>
                )}
                {p.pergunta && (
                  <div className={`ed-perg${p.resposta && mudarResp !== p.id ? ' ok' : ''}`} style={{ marginTop: 10 }}>
                    <b>❓ {p.pergunta}</b>
                    {p.resposta && mudarResp !== p.id ? (
                      <div style={{ marginTop: 4 }}>
                        Sua resposta: <b>{respostaLabel(p)}</b>{' '}
                        <button type="button" className="rt-link" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer' }}
                          onClick={() => { setMudarResp(p.id); setRespTexto(p.pergunta_mes ? '' : p.resposta ?? ''); }}>mudar</button>
                      </div>
                    ) : p.pergunta_mes ? (
                      <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                        {[addMonths(agora, -1), agora].map((m) => (
                          <button key={m} type="button" className="btn sm line" disabled={busy} onClick={() => responder(p, m)}>{monthLabel(m).split(' ')[0]}</button>
                        ))}
                      </div>
                    ) : (
                      <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                        <input className="input" value={respTexto} maxLength={2000} onChange={(e) => setRespTexto(e.target.value)} placeholder="Sua resposta" style={{ flex: 1, minWidth: 180 }} />
                        <button type="button" className="btn sm" disabled={busy} onClick={() => responder(p, respTexto)}>Responder</button>
                      </div>
                    )}
                    {p.pergunta_mes && (!p.resposta || mudarResp === p.id) && (
                      <div className="small" style={{ marginTop: 6 }}>Se foi do mês passado (já recebido), ela sai da conta deste mês.</div>
                    )}
                  </div>
                )}
                {p.briefing && <p className="small" style={{ margin: '10px 0 0', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><Linkify text={p.briefing} /></p>}
                {p.autoria === 'pendente' && (
                  <div className="ed-perg" style={{ marginTop: 10 }}>
                    <b>❓ {firstName(data.nome)}, esse vídeo foi editado por você?</b>
                    <div className="small" style={{ marginTop: 4 }}>Abra o material para conferir. Se foi você, a alteração não conta como edição nova.</div>
                    <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                      <button type="button" className="btn sm" disabled={busy} onClick={() => autoria(p, true)}>Sim, fui eu</button>
                      <button type="button" className="btn sm line" disabled={busy} onClick={() => autoria(p, false)}>Não editei</button>
                      {p.material_link && <a className="btn sm ghost" href={p.material_link} target="_blank" rel="noreferrer"><Icon name="ext" />Abrir material</a>}
                    </div>
                  </div>
                )}
                {p.autoria !== 'pendente' && <div className="row" style={{ marginTop: 12, gap: 8, flexWrap: 'wrap' }}>
                  {p.material_link && <a className="btn sm ghost" href={p.material_link} target="_blank" rel="noreferrer"><Icon name="ext" />Abrir material</a>}
                  {p.status === 'pedido' && <button className="btn sm line" disabled={busy} onClick={() => mudar(p, 'editando')}><Icon name="pen" />Comecei a editar</button>}
                  {p.status !== 'entregue' && entregar !== p.id && <button className="btn sm" disabled={busy} onClick={() => { setEntregar(p.id); setLinkPedido(''); }}><Icon name="check" />Entregar</button>}
                  {p.status === 'entregue' && p.entrega_link && <a className="btn sm" href={p.entrega_link} target="_blank" rel="noreferrer"><Icon name="play" />Ver vídeo</a>}
                  {p.status === 'entregue' && p.entregue_em && Date.now() - new Date(p.entregue_em).getTime() < SETE_DIAS && (
                    <button className="btn sm ghost" disabled={busy} onClick={() => desfazer(p)}>Desfazer entrega</button>
                  )}
                </div>}
                {entregar === p.id && (
                  <div className="field" style={{ marginTop: 12, marginBottom: 0 }}>
                    <label htmlFor={`ent-${p.id}`}>Link do vídeo editado</label>
                    <input id={`ent-${p.id}`} className="input" type="url" inputMode="url" autoFocus value={linkPedido} maxLength={1000}
                      onChange={(e) => setLinkPedido(e.target.value)} placeholder="https://drive.google.com/…" />
                    <div className="row" style={{ gap: 8 }}>
                      <button className="btn sm" disabled={busy} onClick={() => mudar(p, 'entregue', linkPedido)}>{busy ? 'Enviando…' : 'Confirmar entrega'}</button>
                      <button className="btn sm ghost" onClick={() => setEntregar(null)}>Cancelar</button>
                    </div>
                    <span className="hint">{p.alteracao_em ? 'É uma alteração: o link novo substitui o da entrega anterior.' : `Ao entregar, a edição entra sozinha nas suas entregas do mês (${brl(data.valor)}).`}</span>
                  </div>
                )}
                <div className="conv" style={{ marginTop: 10 }}>
                  <button type="button" className={`btn sm line conv-btn${novasDe(p.id) ? ' tem' : ''}`} aria-expanded={chatAberto === p.id} onClick={() => abrirChat(p)}>
                    <Icon name="chat" />Bate-papo com a equipe
                    {(() => { const n = novasDe(p.id); const t = msgs.filter((m) => m.pedido_id === p.id).length; return n ? <span className="conv-n" aria-label={`${n} nova${n > 1 ? 's' : ''}`}>{n}</span> : t ? <span className="muted small"> ({t})</span> : null; })()}
                  </button>
                  {chatAberto === p.id && (
                    <div className="conv-box">
                      {!msgs.some((m) => m.pedido_id === p.id) && <p className="small muted" style={{ margin: 0 }}>Nenhuma mensagem ainda. Mande uma dúvida ou observação sobre este vídeo (ex.: “Não achei o material do final, tem outro corte?”).</p>}
                      {msgs.filter((m) => m.pedido_id === p.id).map((m) => (
                        <div key={m.id} className={`conv-msg${m.de === 'editora' ? ' ed-dela' : ''}`}>
                          <div className="conv-who"><b>{m.de === 'editora' ? 'Você' : m.autor_nome || 'Equipe'}</b> · {fmtQuando(m.created_at)}</div>
                          <div className="conv-body">{m.body}</div>
                        </div>
                      ))}
                      <div ref={fimChat} />
                      <div className="conv-new">
                        <textarea className="textarea" rows={2} value={chatTexto} maxLength={2000} onChange={(e) => setChatTexto(e.target.value)} placeholder="Escreva sua mensagem ou observação…" />
                        <button type="button" className="btn sm" disabled={busy || !chatTexto.trim()} onClick={() => enviarMsg(p)}><Icon name="send" />{busy ? 'Enviando…' : 'Enviar'}</button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <h2 className="rt-h2">Registrar <b>outra entrega</b></h2>
        <p className="muted small" style={{ margin: '-6px 0 10px' }}>Para uma edição que não veio pelos pedidos acima.</p>
        <div className="card rt-pad">
          <div className="field"><label htmlFor="ed-cli">Cliente</label>
            <select id="ed-cli" className="input" value={cliente} onChange={(e) => setCliente(e.target.value)}>
              <option value="">Escolha o cliente…</option>
              {data.clientes.map((c) => <option key={c} value={c}>{c}</option>)}
              <option value={OUTRO}>Outro cliente (escrever o nome)</option>
            </select>
            {cliente === OUTRO && (
              <input className="input" value={outro} maxLength={120} autoFocus aria-label="Nome do cliente"
                onChange={(e) => setOutro(e.target.value)} placeholder="Nome do cliente" />
            )}
          </div>
          <div className="field"><label htmlFor="ed-vid">Qual vídeo? <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
            <input id="ed-vid" className="input" value={video} maxLength={200} onChange={(e) => setVideo(e.target.value)} placeholder="Ex.: Reels 08/12 · skincare" />
          </div>
          <div className="field"><label htmlFor="ed-link">Link do vídeo editado</label>
            <input id="ed-link" className="input" type="url" inputMode="url" value={link} maxLength={1000} onChange={(e) => setLink(e.target.value)} placeholder="https://drive.google.com/…" />
          </div>
          <div className="field"><label htmlFor="ed-dia">Data da entrega</label>
            <input id="ed-dia" className="input" type="date" value={dia} max={todayYMD()} onChange={(e) => setDia(e.target.value)} />
            <span className="hint">Cada edição: {brl(data.valor)}.</span>
          </div>
          <button className="btn block" disabled={busy} onClick={enviar}>{busy ? 'Enviando…' : 'Registrar edição'}</button>
        </div>

        <h2 className="rt-h2">Captações de <b>conteúdo</b></h2>
        <p className="muted small" style={{ margin: '-6px 0 10px' }}>Marque aqui cada gravação que você fez no mês. Ela soma no valor que você recebe.</p>
        <div className="card rt-pad">
          <div className="field"><label htmlFor="cap-cli">Cliente</label>
            <select id="cap-cli" className="input" value={capCliente} onChange={(e) => setCapCliente(e.target.value)}>
              <option value="">Escolha o cliente…</option>
              {data.clientes.map((c) => <option key={c} value={c}>{c}</option>)}
              <option value={OUTRO}>Outro cliente (escrever o nome)</option>
            </select>
            {capCliente === OUTRO && (
              <input className="input" value={capOutro} maxLength={120} autoFocus aria-label="Nome do cliente"
                onChange={(e) => setCapOutro(e.target.value)} placeholder="Nome do cliente" />
            )}
          </div>
          <div className="field"><label htmlFor="cap-desc">O que você gravou? <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
            <input id="cap-desc" className="input" value={capDesc} maxLength={200} onChange={(e) => setCapDesc(e.target.value)} placeholder="Ex.: bastidores do evento, 3 Reels de procedimento" />
          </div>
          <div className="field"><label htmlFor="cap-pasta">Link da pasta com o material</label>
            <input id="cap-pasta" className="input" type="url" inputMode="url" value={capPasta} maxLength={1000} onChange={(e) => setCapPasta(e.target.value)} placeholder="https://drive.google.com/drive/folders/…" />
          </div>
          <div className="field"><label htmlFor="cap-dia">Data da captação</label>
            <input id="cap-dia" className="input" type="date" value={capDia} max={todayYMD()} onChange={(e) => setCapDia(e.target.value)} />
          </div>
          <div className="field"><label htmlFor="cap-valor">Valor desta captação (R$)</label>
            <input id="cap-valor" className="input" inputMode="decimal" value={capValor} maxLength={12} onChange={(e) => setCapValor(e.target.value.replace(/[^\d.,]/g, ''))} placeholder="Ex.: 150,00" />
            <span className="hint">Soma no valor que você recebe no mês.</span>
          </div>
          <button className="btn block" disabled={busy} onClick={registrarCaptacao}>{busy ? 'Enviando…' : 'Registrar captação'}</button>
        </div>

        <h2 className="rt-h2">Minhas <b>entregas</b></h2>
        {meses.length === 0 && <div className="card empty"><h3>Nenhuma edição <b>ainda</b></h3><p>As edições que você registrar aparecem aqui, separadas por mês.</p></div>}
        <div className="rt-stack">
          {meses.map(([k, lista]) => {
            const total = lista.reduce((s, e) => s + Number(e.valor), 0);
            const nCap = lista.filter((e) => e.tipo === 'captacao').length;
            const nEd = lista.length - nCap;
            return (
              <details key={k} className="card ed-mes" open={k === agora || k === meses[0][0]}>
                <summary>
                  <span className="ed-mes-t">{monthLabel(k)}{k === agora && <span className="ed-atual">atual</span>}</span>
                  <span className="ed-mes-n">{nEd} {nEd === 1 ? 'edição' : 'edições'}{nCap ? ` + ${nCap} ${nCap === 1 ? 'captação' : 'captações'}` : ''} · <b>{brl(total)}</b></span>
                </summary>
                <div className="ed-lista">
                  {lista.map((e) => (
                    <div key={e.id} className="ed-item">
                      <div className="ed-info">
                        <b>{e.cliente}</b>{e.tipo === 'captacao' && <span className="role-tag" style={{ marginLeft: 6 }}>Captação</span>}
                        <div className="muted small">{fmtDia(e.entregue_em)}{e.video ? ` · ${e.video}` : ''} · {brl(e.valor)}</div>
                      </div>
                      <div className="ed-acoes">
                        <a className="rt-link" href={e.link} target="_blank" rel="noreferrer">{e.tipo === 'captacao' ? 'Abrir pasta' : 'Ver vídeo'}</a>
                        {Date.now() - new Date(e.created_at).getTime() < SETE_DIAS && (
                          <button className="btn line sm" aria-label="Apagar" title="Apagar" onClick={() => apagar(e)}><Icon name="trash" /></button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </details>
            );
          })}
        </div>
        <div className="pfoot"><Wordmark className="wm" /></div>
      </main>
    </>
  );
}
