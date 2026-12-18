'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { removeFiles, safePath, uploadFile } from '@/lib/upload';
import { portalLink } from '@/lib/constants';
import type { Client, ClientSegment } from '@/lib/types';
import { Icon } from '@/components/icon';
import { Modal, Mono, copyText, useUI } from '@/components/ui';
import { SEGMENTS } from '@/lib/segments';
import { BRIEFING_MODELOS, type BriefingModelo } from '@/lib/briefing';
import { useMe } from './me';

function randomToken() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export function ClientForm({ client, onClose }: { client?: Client; onClose: () => void }) {
  const editing = !!client;
  const router = useRouter();
  const me = useMe();
  const { toast, confirm } = useUI();
  const formRef = useRef<HTMLFormElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [segment, setSegment] = useState<ClientSegment>(client?.segment ?? '');
  const [logo, setLogo] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(client?.logo_url ?? null);
  const [removeLogo, setRemoveLogo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<Client | null>(null);
  const [name, setName] = useState(client?.name ?? '');
  // novo cliente: escolha obrigatória; quem já existe é recorrente até alguém mudar
  const [clientType, setClientType] = useState<'' | 'recorrente' | 'pontual'>(client ? (client.client_type ?? 'recorrente') : '');
  const [strategist, setStrategist] = useState<string>(client?.strategist_id ?? '');
  const [modelo, setModelo] = useState<BriefingModelo>(client?.briefing_modelo ?? 'padrao');
  // depois de respondido, o modelo não muda (as respostas são daquele modelo)
  const modeloFixo = !!client?.briefing_answered_at;
  // lista de clientes: situação (ativo/pausado) e serviço
  const [situacao, setSituacao] = useState<'ativo' | 'pausado'>(client?.situacao ?? 'ativo');
  const [servico, setServico] = useState<'' | 'consultoria' | 'gestao'>(client?.servico ?? '');
  // cadastro de quem já é cliente: sem boas-vindas nem pedido de briefing (pasta e briefing já existem)
  const [jaCliente, setJaCliente] = useState(false);
  const [team, setTeam] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    createClient().from('profiles').select('id,name').order('name')
      .then(({ data }) => setTeam(((data ?? []) as { id: string; name: string }[]).filter((p) => p.name)));
  }, []);

  function pickLogo(f: File | undefined) {
    if (!f) return;
    if (!f.type.startsWith('image/')) return toast('Escolha uma imagem para o logo.', 'err');
    if (f.size > 5 * 1024 * 1024) return toast('O logo precisa ter até 5 MB.', 'err');
    setLogo(f);
    setRemoveLogo(false);
    setLogoPreview(URL.createObjectURL(f));
  }

  async function save() {
    const f = Object.fromEntries(new FormData(formRef.current!)) as Record<string, string>;
    const num = (v: string | undefined) => {
      const t = (v ?? '').trim();
      if (!t) return null;
      const n = Math.round(Number(t));
      return Number.isFinite(n) && n >= 0 ? Math.min(n, 999) : null;
    };
    const link = (v: string | undefined) => (v ?? '').trim();
    const recorrente = clientType === 'recorrente';
    const postsMin = num(f.meta_posts_min);
    const postsMax = num(f.meta_posts_max);
    const videos = num(f.meta_videos_min);
    const fields = {
      name: (f.name || '').trim(),
      contact_name: (f.contact_name || '').trim(),
      whatsapp: (f.whatsapp || '').trim(),
      email: (f.email || '').trim(),
      instagram: normalizeIg(f.instagram || ''),
      collab_ig: f.collab_ig?.trim() ? normalizeIg(f.collab_ig) : null,
      aviso_agendar: (f.aviso_agendar || '').trim() || null,
      aprovacao_interna: f.aprovacao_interna === 'on',
      envio_direto: f.envio_direto === 'on',
      roteiro_entrega: (f.roteiro_entrega || '').trim().slice(0, 2000),
      segment,
      revision_limit: Math.min(20, Math.max(0, Math.round(Number(f.revision_limit)) || 0)),
      ...(clientType ? { client_type: clientType } : {}),
      strategist_id: clientType === 'recorrente' ? (strategist || null) : (client?.strategist_id ?? null),
      situacao,
      servico: servico || null,
      ...(modeloFixo ? {} : { briefing_modelo: modelo }),
      ...(recorrente ? {
        drive_url: link(f.drive_url),
        briefing_doc_url: link(f.briefing_doc_url),
        // contrato só de vídeos: o total de entregas do mês é o número de vídeos
        meta_posts_min: postsMin ?? (postsMax == null ? videos : null),
        meta_posts_max: postsMax != null && postsMin != null && postsMax < postsMin ? postsMin : postsMax ?? (postsMin == null ? videos : null),
        meta_videos_min: videos,
        meta_obs: (f.meta_obs || '').trim(),
      } : {}),
      // já é cliente: não entra na rotina de onboarding (sem boas-vindas, pasta nova nem briefing)
      ...(!editing && recorrente && jaCliente ? { onboarding_status: 'antigo' as const } : {}),
    };
    const badLink = [fields.drive_url, fields.briefing_doc_url].some((u) => u && !/^https:\/\//i.test(u));
    if (badLink) return toast('Cole os links completos da pasta e do briefing (começando com https://).', 'err');
    if (!fields.name) return toast('Dê um nome para o cliente.', 'err');
    if (!clientType) return toast('Escolha se o cliente é recorrente ou pontual.', 'err');
    if (clientType === 'recorrente' && !strategist) return toast('Escolha a estrategista responsável pelo cliente.', 'err');
    setBusy(true);
    const supabase = createClient();
    try {
      let row: Client;
      if (editing) {
        const { data, error } = await supabase.from('clients').update(fields).eq('id', client.id).select().single();
        if (error) throw error;
        row = data as Client;
      } else {
        const { data, error } = await supabase.from('clients').insert(fields).select().single();
        if (error) throw error;
        row = data as Client;
        await supabase.from('activity_logs').insert({
          client_id: row.id, type: 'cliente_criado', actor: me.name, action_text: `${me.name} cadastrou o cliente`,
        });
      }

      if (logo) {
        const path = safePath(`clients/${row.id}`, logo);
        const url = await uploadFile(path, logo);
        const { data, error } = await supabase.from('clients').update({ logo_url: url, logo_path: path }).eq('id', row.id).select().single();
        if (error) throw error;
        if (client?.logo_path) await removeFiles([client.logo_path]).catch(() => {});
        row = data as Client;
      } else if (removeLogo && client?.logo_path) {
        await supabase.from('clients').update({ logo_url: null, logo_path: null }).eq('id', row.id);
        await removeFiles([client.logo_path]).catch(() => {});
      }

      router.refresh();
      if (editing) {
        toast('Cliente atualizado');
        onClose();
      } else {
        toast('Cliente cadastrado');
        setCreated(row);
      }
    } catch (e) {
      toast(errMsg(e), 'err');
    } finally {
      setBusy(false);
    }
  }

  async function relink() {
    if (!client) return;
    const ok = await confirm({
      title: 'Gerar novo link?',
      text: 'O link atual deixa de funcionar imediatamente. Você precisará enviar o novo link para o cliente.',
      okLabel: 'Gerar novo link',
    });
    if (!ok) return;
    const { error } = await createClient().from('clients').update({ access_token: randomToken() }).eq('id', client.id);
    if (error) return toast(errMsg(error), 'err');
    toast('Novo link gerado');
    onClose();
    router.refresh();
  }

  async function del() {
    if (!client) return;
    const ok = await confirm({
      title: `Excluir ${client.name}?`,
      text: 'Todos os materiais, arquivos e comentários deste cliente serão apagados. Essa ação não pode ser desfeita.',
      okLabel: 'Excluir definitivamente',
      danger: true,
    });
    if (!ok) return;
    const supabase = createClient();
    const { data: media } = await supabase
      .from('post_media').select('storage_path, posts!inner(client_id)').eq('posts.client_id', client.id);
    const { error } = await supabase.from('clients').delete().eq('id', client.id);
    if (error) return toast(errMsg(error), 'err');
    await removeFiles([...(media ?? []).map((m) => m.storage_path as string | null), client.logo_path]).catch(() => {});
    toast('Cliente excluído');
    onClose();
    router.push('/dashboard');
    router.refresh();
  }

  if (created) {
    const link = portalLink(created.access_token, window.location.origin);
    return (
      <Modal
        title={<>Cliente <b>cadastrado</b></>}
        onClose={onClose}
        foot={
          <>
            <button className="btn line" onClick={onClose}>Fechar</button>
            <button className="btn" onClick={() => { onClose(); router.push(`/dashboard/clientes/${created.id}`); }}>
              <Icon name="upload" />Enviar primeiro material
            </button>
          </>
        }
      >
        <div className="success">
          <div className="logo-pick">
            <Mono name={created.name} logo={created.logo_url} />
            <div>
              <div style={{ fontWeight: 500 }}>{created.name}</div>
              <div className="small muted">Link exclusivo de aprovação gerado.</div>
            </div>
          </div>
          <div className="linkbox">
            <code>{link}</code>
            <button className="btn sm sand" onClick={async () => { const ok = await copyText(link); toast(ok ? 'Link copiado' : 'Não foi possível copiar', ok ? undefined : 'err'); }}>
              <Icon name="copy" />Copiar link
            </button>
          </div>
          <p className="small muted" style={{ margin: 0 }}>
            Envie este link para o cliente. Ele acessa sem senha e só enxerga os próprios materiais.
          </p>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title={editing ? <>Editar <b>cliente</b></> : <>Novo <b>cliente</b></>}
      onClose={onClose}
      foot={
        <>
          <button className="btn line" onClick={onClose}>Cancelar</button>
          <button className="btn" onClick={save} disabled={busy}>{busy ? 'Salvando…' : editing ? 'Salvar' : 'Cadastrar'}</button>
        </>
      }
    >
      <form ref={formRef} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="field">
          <label>Logo do cliente <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
          <div className="logo-pick">
            <Mono name={name || '?'} logo={logoPreview} />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn sm line" onClick={() => fileRef.current?.click()}>
                <Icon name="upload" />{logoPreview ? 'Trocar logo' : 'Enviar logo'}
              </button>
              {logoPreview && (
                <button type="button" className="btn sm ghost" onClick={() => { setLogo(null); setLogoPreview(null); setRemoveLogo(true); }}>
                  Remover
                </button>
              )}
            </div>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { pickLogo(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
        </div>
        <div className="field">
          <label>Nome do cliente / marca</label>
          <input className="input" name="name" required defaultValue={client?.name ?? ''} placeholder="Ex.: Operlead" onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label>Tipo de cliente</label>
          <div className="chips">
            <button type="button" className={`chip-opt ${clientType === 'recorrente' ? 'on' : ''}`} onClick={() => setClientType('recorrente')}>Recorrente (mensal)</button>
            <button type="button" className={`chip-opt ${clientType === 'pontual' ? 'on' : ''}`} onClick={() => setClientType('pontual')}>Pontual (avulso)</button>
          </div>
          <span className="hint">
            {clientType === 'pontual'
              ? 'Pontual: só o link de aprovação. Sem boas-vindas, briefing, pasta no Drive, números ou relatório mensal.'
              : clientType === 'recorrente'
                ? 'Recorrente: recebe boas-vindas e briefing, ganha pasta no Drive e entra nos números e relatórios do mês.'
                : 'Recorrente = cliente mensal (com onboarding e relatórios). Pontual = vídeo ou posts avulsos, sem automações.'}
          </span>
        </div>
        {clientType === 'recorrente' && (
          <div className="field">
            <label htmlFor="cf-strat">Estrategista responsável</label>
            <select id="cf-strat" className="input" value={strategist} onChange={(e) => setStrategist(e.target.value)}>
              <option value="">Escolha quem cuida da estratégia…</option>
              {team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <span className="hint">Ela recebe as pautas, os relatórios e os lembretes deste cliente.</span>
          </div>
        )}
        {clientType === 'recorrente' && !editing && (
          <div className="field">
            <label>Já é cliente da Aguiar&amp;Co?</label>
            <div className="chips">
              <button type="button" className={`chip-opt ${!jaCliente ? 'on' : ''}`} onClick={() => setJaCliente(false)}>Cliente novo</button>
              <button type="button" className={`chip-opt ${jaCliente ? 'on' : ''}`} onClick={() => setJaCliente(true)}>Já é cliente</button>
            </div>
            <span className="hint">
              {jaCliente
                ? 'Já é cliente: não manda boas-vindas, não pede briefing e não cria pasta nova. Cole abaixo a pasta e o briefing que já existem.'
                : 'Cliente novo: em até 1 hora recebe boas-vindas com o briefing e ganha pasta no Drive.'}
            </span>
          </div>
        )}
        {clientType === 'recorrente' && (editing || jaCliente) && (
          <div className="row2">
            <div className="field">
              <label htmlFor="cf-drive">Pasta no Drive {!editing && <span className="muted" style={{ fontWeight: 400 }}>(já existente)</span>}</label>
              <input className="input" id="cf-drive" name="drive_url" type="url" defaultValue={client?.drive_url ?? ''} placeholder="https://drive.google.com/…" autoComplete="off" />
            </div>
            <div className="field">
              <label htmlFor="cf-brief">Briefing (Doc) <span className="muted" style={{ fontWeight: 400 }}>(se tiver)</span></label>
              <input className="input" id="cf-brief" name="briefing_doc_url" type="url" defaultValue={client?.briefing_doc_url ?? ''} placeholder="https://docs.google.com/…" autoComplete="off" />
            </div>
          </div>
        )}
        {clientType === 'recorrente' && !modeloFixo && !jaCliente && (
          <div className="field">
            <label>Modelo do briefing</label>
            <div className="chips">
              {(Object.keys(BRIEFING_MODELOS) as BriefingModelo[]).map((k) => (
                <button type="button" key={k} className={`chip-opt ${modelo === k ? 'on' : ''}`} onClick={() => setModelo(k)}>{BRIEFING_MODELOS[k].label}</button>
              ))}
            </div>
            <span className="hint">{BRIEFING_MODELOS[modelo].hint}</span>
          </div>
        )}
        {clientType === 'recorrente' && (
          <div className="field">
            <label>Escopo do contrato (por mês)</label>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <div style={{ display: 'grid', gap: 4 }}>
                <span className="small muted">Vídeos / Reels</span>
                <input className="input" name="meta_videos_min" type="number" min={0} max={999} inputMode="numeric" defaultValue={client?.meta_videos_min ?? ''} placeholder="Ex.: 12" style={{ maxWidth: 110 }} />
              </div>
              <div style={{ display: 'grid', gap: 4 }}>
                <span className="small muted">Posts no total (de)</span>
                <input className="input" name="meta_posts_min" type="number" min={0} max={999} inputMode="numeric" defaultValue={client?.meta_posts_min ?? ''} placeholder="mín." style={{ maxWidth: 110 }} />
              </div>
              <div style={{ display: 'grid', gap: 4 }}>
                <span className="small muted">até</span>
                <input className="input" name="meta_posts_max" type="number" min={0} max={999} inputMode="numeric" defaultValue={client?.meta_posts_max ?? ''} placeholder="máx." style={{ maxWidth: 110 }} />
              </div>
            </div>
            <input className="input" name="meta_obs" defaultValue={client?.meta_obs ?? ''} placeholder="Observação do escopo (ex.: só vídeos, sem feed estático)" style={{ marginTop: 8 }} />
            <span className="hint">Stories e destaques não contam na meta. Se o total de posts for igual ao de vídeos, só Reels/vídeos contam.</span>
            <span className="hint">Usado no termômetro de entregas e nos pedidos de roteiro. Se o contrato é só de vídeos, preencha só os vídeos: o total do mês fica igual.</span>
          </div>
        )}
        <div className="row2">
          <div className="field">
            <label>Serviço</label>
            <div className="chips">
              <button type="button" className={`chip-opt ${servico === 'gestao' ? 'on' : ''}`} onClick={() => setServico(servico === 'gestao' ? '' : 'gestao')}>Gestão e execução</button>
              <button type="button" className={`chip-opt ${servico === 'consultoria' ? 'on' : ''}`} onClick={() => setServico(servico === 'consultoria' ? '' : 'consultoria')}>Consultoria</button>
            </div>
          </div>
          <div className="field">
            <label>Situação</label>
            <div className="chips">
              <button type="button" className={`chip-opt ${situacao === 'ativo' ? 'on' : ''}`} onClick={() => setSituacao('ativo')}>Ativo</button>
              <button type="button" className={`chip-opt ${situacao === 'pausado' ? 'on' : ''}`} onClick={() => setSituacao('pausado')}>Pausado</button>
            </div>
            <span className="hint">Pausado só sai da lista de ativos; o cliente continua funcionando normal.</span>
          </div>
        </div>
        <div className="field">
          <label>Pessoa de contato</label>
          <input className="input" name="contact_name" defaultValue={client?.contact_name ?? ''} placeholder="Quem aprova os conteúdos" />
        </div>
        <div className="row2">
          <div className="field">
            <label>WhatsApp</label>
            <input className="input" name="whatsapp" inputMode="tel" defaultValue={client?.whatsapp ?? ''} placeholder="+55 11 90000-0000" />
          </div>
          <div className="field">
            <label>E-mail</label>
            <input className="input" name="email" type="email" defaultValue={client?.email ?? ''} placeholder="contato@cliente.com" />
          </div>
        </div>
        <div className="field">
          <label htmlFor="cf-ig">Instagram do cliente</label>
          <input className="input" id="cf-ig" name="instagram" defaultValue={client?.instagram ?? ''} placeholder="@perfil" autoComplete="off" />
          <span className="hint">Usado para lembrar a marcação na hora de agendar.</span>
        </div>
        <div className="field">
          <label htmlFor="cf-collab">Pedir collab com <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
          <input className="input" id="cf-collab" name="collab_ig" defaultValue={client?.collab_ig ?? ''} placeholder="@marca" autoComplete="off" />
          <span className="hint">Todo post deste cliente vai com convite de collab para esse perfil. O cliente vê o aviso no link e quem agenda recebe o lembrete.</span>
        </div>
        <label className="sc-conf" style={{ alignItems: 'flex-start' }}>
          <input type="checkbox" name="aprovacao_interna" defaultChecked={!!client?.aprovacao_interna} />
          <span>Aprovação pela Aguiar&Co <span className="muted">(outra agência faz os posts e nós aprovamos: no envio, “Já aprovado pela Aguiar&Co” vem marcado, menos em vídeos; o cliente só vê no link)</span></span>
        </label>
        <label className="sc-conf" style={{ alignItems: 'flex-start' }}>
          <input type="checkbox" name="envio_direto" defaultChecked={!!client?.envio_direto} />
          <span>A equipe envia direto para o cliente aprovar <span className="muted">(quem faz a demanda fala direto com o cliente: ao concluir, o Aprova avisa “Está concluído? Então envie para o cliente aprovar”)</span></span>
        </label>
        <div className="field">
          <label htmlFor="cf-rot-ent">Como entregar o roteiro <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
          <textarea className="input" id="cf-rot-ent" name="roteiro_entrega" rows={2} defaultValue={client?.roteiro_entrega ?? ''} placeholder="Ex.: colar o roteiro na guia do mês deste documento: https://docs.google.com/…" />
          <span className="hint">Roteiro é demanda autônoma desde janeiro: quem escreve envia direto ao cliente. Isto aparece na demanda e na hora de entregar.</span>
        </div>
        <div className="field">
          <label htmlFor="cf-aviso-ag">Aviso para quem agenda <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
          <textarea className="input" id="cf-aviso-ag" name="aviso_agendar" rows={3} defaultValue={client?.aviso_agendar ?? ''} placeholder="Ex.: cliente mora em outro fuso, agendar em horário de Brasília…" />
          <span className="hint">Aparece em vermelho em todo post deste cliente na fila de agendamento e no e-mail de quem agenda.</span>
        </div>
        <div className="field">
          <label htmlFor="cf-rev">Rodadas de revisão por conteúdo</label>
          <input className="input" id="cf-rev" name="revision_limit" type="number" min={0} max={20} inputMode="numeric"
            defaultValue={client?.revision_limit ?? 2} style={{ maxWidth: 120 }} />
          <span className="hint">Depois desse número, o cliente é avisado de que a alteração será cobrada à parte. Erros da agência não contam.</span>
        </div>
        <div className="field">
          <label>Área do cliente</label>
          <div className="chips">
            {SEGMENTS.map(([k, l]) => (
              <button type="button" key={k} className={`chip-opt ${segment === k ? 'on' : ''}`} onClick={() => setSegment(segment === k ? '' : k)}>{l}</button>
            ))}
          </div>
          {segment === 'beleza' && <span className="hint">Na área da beleza, quem agenda recebe o lembrete de marcar o salão e a profissional que aparece.</span>}
        </div>
        {editing && (
          <div className="card" style={{ padding: '14px 16px', boxShadow: 'none', margin: '6px 0 4px', display: 'grid', gap: 10 }}>
            <div className="small muted">Gerar um link novo desativa o link antigo — use se o link foi compartilhado com alguém por engano.</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn sm line" onClick={relink}><Icon name="refresh" />Gerar novo link</button>
              <button type="button" className="btn sm danger" onClick={del}><Icon name="trash" />Excluir cliente</button>
            </div>
          </div>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}


/** "perfil", "@perfil" ou "instagram.com/perfil" → "@perfil". */
export function normalizeIg(v: string) {
  const h = v.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/[/?#].*$/, '').replace(/^@+/, '');
  return h ? `@${h}` : '';
}

export function errMsg(e: unknown): string {
  if (e && typeof e === 'object' && 'message' in e && typeof (e as { message: unknown }).message === 'string') {
    const m = (e as { message: string }).message;
    if (/row-level security|permission denied/i.test(m)) return 'Sem permissão para esta ação.';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'Sem conexão. Tente novamente.';
    return m;
  }
  return 'Não foi possível concluir. Tente novamente.';
}
