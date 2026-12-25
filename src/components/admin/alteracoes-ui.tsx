'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Linkify } from '@/components/linkify';
import { Icon } from '@/components/icon';
import { Modal, Mono, Viewer } from '@/components/ui';
import { embedThumb, isCover, isEmbed } from '@/lib/media';
import { dayLabel, etapasOf, WEEKDAYS, type Etapa } from '@/lib/alteracoes';
import type { PostMedia } from '@/lib/types';

/** Abas de cliente: só os clientes com algo na lista, cada um com o número de pendências. */
export function ClientTabs({ clients, current, hrefFor }: {
  clients: { id: string; name: string; logo_url: string | null; n: number; late?: number }[];
  current: string | null;
  hrefFor: (id: string) => string;
}) {
  if (!clients.length) return null;
  return (
    <nav className="alt-clients" aria-label="Clientes">
      {clients.map((c) => (
        <Link prefetch={false} key={c.id} href={hrefFor(c.id)} scroll={false} className={`alt-cl${c.id === current ? ' on' : ''}`} aria-current={c.id === current ? 'page' : undefined}>
          <Mono name={c.name} logo={c.logo_url} className="alt-mono" />
          <span className="nm">{c.name}</span>
          <span className={`n${c.late ? ' late' : ''}`}>{c.n}</span>
        </Link>
      ))}
    </nav>
  );
}

/** Miniatura de um arquivo (foto, vídeo, link ou PDF). Com `onOpen`, vira botão que abre o arquivo. */
export function Thumb({ m, tag, onOpen, label }: {
  m: Pick<PostMedia, 'file_url' | 'file_type' | 'file_name'> | null; tag?: string; onOpen?: () => void; label?: string;
}) {
  let inner: React.ReactNode = <Icon name="image" />;
  if (m) {
    if (m.file_type.startsWith('image/') || isCover(m)) {
      // eslint-disable-next-line @next/next/no-img-element
      inner = <img src={m.file_url} alt="" loading="lazy" />;
    } else if (m.file_type.startsWith('video/')) {
      inner = <video src={`${m.file_url}#t=0.5`} muted preload="metadata" playsInline />;
    } else if (isEmbed(m)) {
      const t = embedThumb(m.file_url);
      // eslint-disable-next-line @next/next/no-img-element
      inner = t ? <img src={t} alt="" loading="lazy" /> : <Icon name="video" />;
    } else inner = <Icon name="doc" />;
  }
  if (onOpen && m) {
    return (
      <button type="button" className="alt-thumb open" onClick={onOpen} title={label ?? 'Abrir'} aria-label={label ?? 'Abrir arquivo'}>
        {inner}{tag && <small>{tag}</small>}<span className="zoom" aria-hidden><Icon name="eye" /></span>
      </button>
    );
  }
  return <span className="alt-thumb">{inner}{tag && <small>{tag}</small>}</span>;
}

type Media = Pick<PostMedia, 'id' | 'file_url' | 'file_type' | 'file_name'>;

/** Abre os arquivos do conteúdo em tela grande, começando no que foi clicado. */
export function MediaModal({ items, start, title, onClose }: { items: Media[]; start: number; title: string; onClose: () => void }) {
  const isVid = items.length > 0 && items.every((m) => m.file_type.startsWith('video/') || isEmbed(m));
  return (
    <Modal title={title} onClose={onClose} wide bodyStyle={{ display: 'grid', placeItems: 'center' }}>
      <div style={{ width: isVid ? 'min(420px,100%)' : 'min(620px,100%)' }}>
        <Viewer
          files={items.map((f) => ({ url: f.file_url, mime: f.file_type, name: f.file_name }))}
          ratio={isVid ? '9 / 16' : '4 / 5'}
          maxHeight="72vh"
          start={start}
        />
      </div>
      <p className="small muted" style={{ margin: '10px 0 0', textAlign: 'center' }}>
        {items.length > 1 ? 'Arraste ou use as setas para ver os outros arquivos. ' : ''}
        <a href={items[start]?.file_url} target="_blank" rel="noopener noreferrer">Abrir em outra aba</a>
      </p>
    </Modal>
  );
}

/**
 * Fileira de miniaturas numeradas (1, 2, 3…): clicar abre o arquivo em tela grande.
 * Ajuda a achar “a foto 3” que o cliente pediu para trocar.
 */
export function MediaStrip({ items, title, tagFor, small }: {
  items: Media[]; title: string; tagFor?: (m: Media, i: number) => string | undefined; small?: boolean;
}) {
  const [open, setOpen] = useState<number | null>(null);
  if (!items.length) return <span className="small muted">Sem arquivos</span>;
  return (
    <>
      <div className={`alt-strip${small ? ' sm' : ''}`}>
        {items.map((m, i) => (
          <Thumb key={m.id} m={m} tag={tagFor ? tagFor(m, i) : items.length > 1 ? String(i + 1) : undefined}
            onOpen={() => setOpen(i)} label={items.length > 1 ? `Abrir arquivo ${i + 1}` : 'Abrir arquivo'} />
        ))}
      </div>
      {open !== null && (
        <MediaModal items={items} start={open} onClose={() => setOpen(null)}
          title={items.length > 1 ? `${title} · arquivo ${open + 1} de ${items.length}` : title} />
      )}
    </>
  );
}


/** Trilha do pedido: 1ª pessoa → 2ª → revisão → cliente. */
export function Trail({ etapas, review, today, meId }: { etapas: Etapa[]; review: boolean; today: string; meId?: string }) {
  const list = etapasOf({ alteracao_etapas: etapas });
  return (
    <div className="alt-trail">
      {list.map((e) => {
        const late = e.status === 'fazendo' && !!e.due_date && e.due_date < today;
        const who = meId && e.profile_id === meId ? 'Você' : e.name;
        return (
          <span key={e.id} className="seg">
            <span className={`t ${e.status === 'feita' ? 'done' : e.status === 'fazendo' ? (late ? 'late' : 'now') : ''}`}>
              {e.status === 'feita' ? '✓' : e.status === 'fazendo' ? '●' : '○'} {who}
              {e.due_date && e.status !== 'feita' && <em> · {late ? 'atrasada desde ' : 'prazo '}{dayLabel(e.due_date)}</em>}
            </span>
            <span className="sep" aria-hidden>→</span>
          </span>
        );
      })}
      <span className={`t ${review ? 'rev' : ''}`}>{review ? '●' : '○'} Revisão</span>
      <span className="sep" aria-hidden>→</span>
      <span className="t">Cliente</span>
    </div>
  );
}

/** Dias da semana em que a pessoa entrega. */
export function DayStrip({ days, hours }: { days: number[]; hours?: string }) {
  return (
    <span className="alt-days" title="Dias de entrega">
      {WEEKDAYS.map((w) => <span key={w.n} className={days.includes(w.n) ? '' : 'no'}>{w.short}</span>)}
      {hours ? <span className="hrs">{hours}</span> : null}
    </span>
  );
}

/** Observação de quem encaminhou: "traduz" o pedido do cliente para quem vai fazer. */
export function ObsBox({ text, by }: { text: string; by?: string }) {
  if (!text) return null;
  return <div className="alt-obs"><b>Observação{by ? ` da ${by.trim().split(/\s+/)[0]}` : ''}:</b> <Linkify text={text} /></div>;
}

/** Pedido de alteração. `by`: quem da equipe pediu (pedido feito antes de enviar ao cliente). */
export function AskBox({ text, by }: { text: string; by?: string | null }) {
  if (!text) return null;
  const who = by ? `${by.trim().split(/\s+/)[0] || 'A equipe'} pediu (antes de enviar ao cliente)` : 'O cliente pediu';
  return <div className="alt-ask"><b>{who}:</b> “<Linkify text={text} />”</div>;
}
