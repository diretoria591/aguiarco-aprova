'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { fmtAgo } from '@/lib/format';
import type { Novidades } from '@/lib/novidades-server';
import { Icon } from '@/components/icon';

/** Sininho no topo: entregas esperando conferir (Kim e João) e o que a equipe entregou (vídeo da editora, números, relatório, reunião). Ponto vermelho = tem novidade. */
export function Sino({ data, profileId, viewing }: { data: Novidades | null; profileId: string; viewing: boolean }) {
  const [open, setOpen] = useState(false);
  const [visto, setVisto] = useState(data?.visto ?? null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { setVisto(data?.visto ?? null); }, [data?.visto]);
  useEffect(() => {
    if (!open) return;
    const fora = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc); };
  }, [open]);
  if (!data) return null;
  const nova = (q: string) => !visto || q > visto;
  const tem = data.items.some((i) => nova(i.quando));

  const rev = data.items.filter((i) => i.revisar);
  const minhas = data.items.filter((i) => i.minha);
  const outras = data.items.filter((i) => !i.revisar && !i.minha);
  const item = (i: Novidades['items'][number]) => {
    const conteudo = <><span>{i.texto}</span><small className="muted" suppressHydrationWarning>{fmtAgo(i.quando)}</small></>;
    const cls = !data.visto || i.quando > data.visto ? 'novo' : undefined;
    return (
      <li key={i.id} className={cls}>
        {i.externo
          ? <a href={i.href} target="_blank" rel="noreferrer" className="sino-item" onClick={() => setOpen(false)}>{conteudo}</a>
          : <Link href={i.href} className="sino-item" onClick={() => setOpen(false)}>{conteudo}</Link>}
      </li>
    );
  };

  function abrir() {
    const agora = !open;
    setOpen(agora);
    // ao abrir, marca como visto (no "Ver como" não mexe)
    if (agora && tem && !viewing) {
      const now = new Date().toISOString();
      void createClient().from('profiles').update({ novidades_visto_em: now }).eq('id', profileId).then(() => null);
      setVisto(now);
    }
  }

  return (
    <div className="sino" ref={box}>
      <button className="icon-btn" onClick={abrir} aria-label={tem ? 'Novidades (tem novidade)' : 'Novidades'} title="Novidades" aria-expanded={open}>
        <Icon name="bell" />{tem && <i className="sino-dot" aria-hidden />}
      </button>
      {open && (
        <div className="sino-pop" role="dialog" aria-label="Novidades">
          {rev.length > 0 && <b className="sino-tit">Para revisar ({rev.length})</b>}
          {rev.length > 0 && <ul>{rev.map(item)}</ul>}
          {minhas.length > 0 && <b className="sino-tit">Para você ({minhas.length})</b>}
          {minhas.length > 0 && <ul>{minhas.map(item)}</ul>}
          {(outras.length > 0 || !data.items.length) && <b className="sino-tit">Novidades da equipe</b>}
          {!data.items.length && <p className="small muted" style={{ margin: 0 }}>Nada de novo nos últimos dias.</p>}
          {outras.length > 0 && <ul>{outras.map(item)}</ul>}
        </div>
      )}
    </div>
  );
}
