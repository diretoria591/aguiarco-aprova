'use client';

import { useMemo, useRef, useState } from 'react';
import { Linkify } from '@/components/linkify';
import { Icon } from '@/components/icon';
import { useUI } from '@/components/ui';
import { MAX_UPLOAD_MB } from '@/lib/constants';
import { safePath, uploadFile } from '@/lib/upload';
import { FORMATOS_AGENDA, TIPO_AGENDAR, formatoLabel, type Midia, type PerfilItem } from '@/lib/perfil';

export type Conteudo = { formato: string; quando: string; legenda: string; link: string; detalhe: string; midia: Midia[];
  /** só o direcionamento (quem agenda procura, faz legenda e capa) */ direcionamento?: boolean; qtd?: string };
export const conteudoVazio = (): Conteudo => ({ formato: 'post', quando: '', legenda: '', link: '', detalhe: '', midia: [] });
export const direcionamentoVazio = (): Conteudo => ({ ...conteudoVazio(), formato: 'video', direcionamento: true, qtd: '' });

/** "26/12 às 18h" */
export function quandoLabel(v?: string) {
  if (!v) return '';
  const [d, t] = v.split('T');
  const hm = t ? (t.endsWith(':00') ? ` às ${Number(t.slice(0, 2))}h` : ` às ${t}`) : '';
  return `${d.slice(8, 10)}/${d.slice(5, 7)}${hm}`;
}

/** Conteúdo do formulário → item do checklist (com um resumo em texto para e-mail e listas). */
export function toItem(c: Conteudo): Omit<PerfilItem, 'feito'> {
  if (c.direcionamento) {
    const qtd = Math.max(0, Math.floor(Number(c.qtd) || 0));
    const resumo = ['Só direcionamento', formatoLabel(c.formato), qtd ? `${qtd} conteúdo${qtd > 1 ? 's' : ''}` : '', c.detalhe.trim().slice(0, 300)].filter(Boolean).join(' · ');
    return { tipo: TIPO_AGENDAR, detalhe: resumo, formato: c.formato, quando: c.quando, legenda: '', link: c.link.trim(), obs: c.detalhe.trim(), midia: c.midia, direcionamento: true, ...(qtd ? { qtd } : {}) };
  }
  const resumo = [formatoLabel(c.formato), c.quando ? `agendar para ${quandoLabel(c.quando)}` : '', c.midia.length ? `${c.midia.length} arquivo${c.midia.length > 1 ? 's' : ''}` : '', c.detalhe.trim()]
    .filter(Boolean).join(' · ');
  return { tipo: TIPO_AGENDAR, detalhe: resumo, formato: c.formato, quando: c.quando, legenda: c.formato === 'story' ? '' : c.legenda, link: c.link.trim(), obs: c.detalhe.trim(), midia: c.midia };
}
export const temConteudo = (c: Conteudo) => !!(c.midia.length || c.link.trim() || c.detalhe.trim());
/** Item salvo → formulário (para editar). */
export const fromItem = (it: PerfilItem): Conteudo => ({
  formato: it.formato || 'post', quando: it.quando ?? '', legenda: it.legenda ?? '', link: it.link ?? '', detalhe: it.obs ?? '', midia: it.midia ?? [],
  ...(it.direcionamento ? { direcionamento: true, qtd: it.qtd ? String(it.qtd) : '' } : {}),
});

/** Um conteúdo para agendar: formato, arquivos, data e hora, legenda (como no cadastro de conteúdo). */
export function ConteudoEditor({ n, c, today, onChange, onRemove }: {
  n: number; c: Conteudo; today: string; onChange: (c: Conteudo) => void; onRemove?: () => void;
}) {
  const { toast } = useUI();
  const fileRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [subindo, setSubindo] = useState(0);
  const story = c.formato === 'story';
  // mantém o estado mais recente para os envios que terminam depois
  const latest = useRef(c);
  latest.current = c;

  async function add(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    const grande = files.find((f) => f.size > MAX_UPLOAD_MB * 1048576);
    if (grande) return toast(`“${grande.name}” passa de ${MAX_UPLOAD_MB} MB. Cole o link do Drive no campo de link.`, 'err');
    setSubindo((x) => x + files.length);
    for (const [i, f] of files.entries()) {
      try {
        const path = safePath('agendamento', f, i);
        const url = await uploadFile(path, f);
        const cur = latest.current;
        onChange({ ...cur, midia: [...cur.midia, { url, path, name: f.name, type: f.type }] });
      } catch (e) {
        toast(e instanceof Error ? e.message : `Não foi possível enviar “${f.name}”.`, 'err');
      } finally { setSubindo((x) => x - 1); }
    }
  }
  const move = (i: number, d: -1 | 1) => {
    const m = [...c.midia]; const j = i + d;
    if (j < 0 || j >= m.length) return;
    [m[i], m[j]] = [m[j], m[i]];
    onChange({ ...c, midia: m });
  };

  if (c.direcionamento) {
    return (
      <div className="ag-card">
        <div className="ag-head"><b>Direcionamento</b>{onRemove && <button type="button" className="btn sm ghost" onClick={onRemove}><Icon name="x" />Tirar</button>}</div>
        <p className="small muted" style={{ margin: '0 0 12px' }}>Quem agenda procura os conteúdos no link, cria a legenda e a capa de cada um e agenda.</p>
        <div className="field"><label>Formato</label>
          <div className="chips">{FORMATOS_AGENDA.map((f) => <button key={f.key} type="button" className={`chip-opt${c.formato === f.key ? ' on' : ''}`} onClick={() => onChange({ ...c, formato: f.key })}>{f.label}</button>)}</div>
        </div>
        <div className="field"><label>O que é para fazer</label>
          <textarea className="textarea" rows={5} maxLength={5000} value={c.detalhe} onChange={(e) => onChange({ ...c, detalhe: e.target.value })}
            placeholder="Ex.: Agendar os vídeos da pasta no TikTok, 1 por dia de segunda a sexta às 18h. Criar a legenda com 3 a 5 hashtags e escolher a capa." />
        </div>
        <div className="row2">
          <div className="field"><label>Link (pasta do Drive, Instagram…)</label>
            <input className="input" type="url" value={c.link} onChange={(e) => onChange({ ...c, link: e.target.value })} placeholder="https://drive.google.com/…" />
          </div>
          <div className="field"><label>Quantos conteúdos <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></label>
            <input className="input" type="number" min={1} max={500} inputMode="numeric" value={c.qtd ?? ''} onChange={(e) => onChange({ ...c, qtd: e.target.value })} placeholder="Ex.: 10" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="ag-card">
      <div className="ag-head">
        <b>Conteúdo {n}</b>
        {onRemove && <button type="button" className="btn sm ghost" onClick={onRemove}><Icon name="x" />Tirar</button>}
      </div>
      <div className="field"><label>Formato</label>
        <div className="chips">{FORMATOS_AGENDA.map((f) => <button key={f.key} type="button" className={`chip-opt${c.formato === f.key ? ' on' : ''}`} onClick={() => onChange({ ...c, formato: f.key })}>{f.label}</button>)}</div>
      </div>
      <div className="field">
        <label>Arquivos <span className="muted" style={{ fontWeight: 400 }}>— fotos ou vídeos; no carrossel, a ordem é a das fotos</span></label>
        <div className={`drop${over ? ' over' : ''}`} role="button" tabIndex={0}
          onClick={() => fileRef.current?.click()}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileRef.current?.click(); } }}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); void add(e.dataTransfer.files); }}>
          <Icon name="upload" />
          <div style={{ marginTop: 6 }}><b style={{ fontWeight: 500 }}>{subindo ? `Enviando ${subindo}…` : 'Clique para escolher'}</b>{subindo ? '' : ' ou arraste aqui'}</div>
          <div className="small muted">até {MAX_UPLOAD_MB} MB por arquivo</div>
        </div>
        <input ref={fileRef} type="file" multiple accept="image/*,video/*" hidden onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
        {c.midia.length > 0 && (
          <div className="ag-thumbs">
            {c.midia.map((m, i) => (
              <div key={m.path || m.url} className="ag-thumb">
                <Thumb m={m} />
                <div className="ag-thumb-bar">
                  {c.midia.length > 1 && <button type="button" aria-label="Para a esquerda" onClick={() => move(i, -1)} disabled={i === 0}>‹</button>}
                  <span>{i + 1}</span>
                  {c.midia.length > 1 && <button type="button" aria-label="Para a direita" onClick={() => move(i, 1)} disabled={i === c.midia.length - 1}>›</button>}
                  <button type="button" aria-label="Tirar arquivo" onClick={() => onChange({ ...c, midia: c.midia.filter((_, k) => k !== i) })}>×</button>
                </div>
              </div>
            ))}
          </div>
        )}
        <input className="input" style={{ marginTop: 8 }} type="url" value={c.link} onChange={(e) => onChange({ ...c, link: e.target.value })}
          placeholder="Ou cole o link (post que já saiu no Instagram, pasta do Drive…)" />
      </div>
      <div className="row2">
        <div className="field"><label>Data e horário para publicar</label>
          <input className="input" type="datetime-local" value={c.quando} min={`${today}T00:00`} onChange={(e) => onChange({ ...c, quando: e.target.value })} />
          <span className="hint">Em branco: quem agenda escolhe o melhor horário.</span>
        </div>
        <div className="field"><label>Observação deste conteúdo (opcional)</label>
          <input className="input" value={c.detalhe} onChange={(e) => onChange({ ...c, detalhe: e.target.value })} placeholder="Ex.: usar o áudio em alta; marcar a @loja" />
        </div>
      </div>
      {!story && (
        <div className="field" style={{ marginBottom: 0 }}><label>Legenda</label>
          <textarea className="textarea" rows={5} value={c.legenda} onChange={(e) => onChange({ ...c, legenda: e.target.value })} placeholder="Cole aqui a legenda que vai no post." />
        </div>
      )}
    </div>
  );
}

function Thumb({ m }: { m: Midia }) {
  if (m.type.startsWith('image/')) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={m.url} alt={m.name} />;
  }
  if (m.type.startsWith('video/')) return <video src={`${m.url}#t=0.1`} muted preload="metadata" />;
  return <span className="small">{m.name}</span>;
}

/** O conteúdo no card de quem agenda: arquivos para baixar, data, legenda para copiar. */
export function ConteudoView({ it }: { it: PerfilItem }) {
  const { toast } = useUI();
  const midia = it.midia ?? [];
  const legenda = it.legenda ?? '';
  async function copiar() {
    try { await navigator.clipboard.writeText(legenda); toast('Legenda copiada'); } catch { toast('Não foi possível copiar.', 'err'); }
  }
  if (it.direcionamento) {
    return (
      <div className="ag-view">
        <div className="ag-meta">
          <span className="status alt-rev">Só direcionamento</span>
          {it.formato && <span className="status">{formatoLabel(it.formato)}</span>}
          {it.qtd ? <span className="status ajustes">{it.qtd} conteúdo{it.qtd > 1 ? 's' : ''}</span> : null}
        </div>
        <div className="small muted">Você procura os conteúdos, cria a legenda e a capa de cada um e agenda.</div>
        {it.obs && <div className="ag-legenda"><p style={{ whiteSpace: 'pre-wrap' }}><Linkify text={it.obs} /></p></div>}
        {it.link && <a className="btn sm line" style={{ alignSelf: 'flex-start' }} href={it.link} target="_blank" rel="noopener noreferrer"><Icon name="link" />Abrir o link</a>}
      </div>
    );
  }
  return (
    <div className="ag-view">
      <div className="ag-meta">
        {it.formato && <span className="status">{formatoLabel(it.formato)}</span>}
        <span className={`status ${it.quando ? 'ajustes' : 'alt-wait'}`}>{it.quando ? `Publicar ${quandoLabel(it.quando)}` : 'Horário livre'}</span>
      </div>
      {midia.length > 0 && (
        <div className="ag-thumbs">
          {midia.map((m, i) => (
            <a key={m.url} className="ag-thumb" href={m.url} target="_blank" rel="noopener noreferrer" download={m.name} title={`Baixar ${m.name}`}>
              <Thumb m={m} />
              <div className="ag-thumb-bar"><span>{i + 1}</span><Icon name="upload" style={{ transform: 'rotate(180deg)', width: 12, height: 12 }} /></div>
            </a>
          ))}
        </div>
      )}
      {it.obs && <div className="small"><b>Obs.:</b> {it.obs}</div>}
      {it.link && <a className="small" href={it.link} target="_blank" rel="noopener noreferrer"><Icon name="link" /> Abrir o link</a>}
      {legenda && (
        <div className="ag-legenda">
          <div className="ag-head"><b>Legenda</b><button type="button" className="btn sm line" onClick={copiar}>Copiar legenda</button></div>
          <p>{legenda}</p>
        </div>
      )}
    </div>
  );
}

export function useConteudos() {
  const [list, setList] = useState<Conteudo[]>([conteudoVazio()]);
  const api = useMemo(() => ({
    set: (i: number, c: Conteudo) => setList((cur) => cur.map((x, k) => (k === i ? c : x))),
    add: () => setList((cur) => [...cur, conteudoVazio()]),
    remove: (i: number) => setList((cur) => cur.filter((_, k) => k !== i)),
    reset: () => setList([conteudoVazio()]),
    replace: (l: Conteudo[]) => setList(l),
  }), []);
  return [list, api] as const;
}
