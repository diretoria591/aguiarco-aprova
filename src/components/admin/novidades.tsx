'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { fmtAgo } from '@/lib/format';
import type { Novidades } from '@/lib/novidades-server';
import { Icon } from '@/components/icon';

/**
 * Sininho no topo, com duas abas:
 * Novidades: entregas esperando conferir (Kim e João) e o que a equipe entregou (vídeo da editora, números, relatório, reunião).
 * Bate-papo: mensagens que chegaram nas demandas (tarefas, roteiros, artes…); clicar abre a demanda com a conversa.
 * Ponto vermelho = tem novidade ou mensagem sem ler.
 */
export function Sino({ data, profileId, viewing }: { data: Novidades | null; profileId: string; viewing: boolean }) {
  const [open, setOpen] = useState(false);
  const [aba, setAba] = useState<'novidades' | 'chat'>('novidades');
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
  const conversas = data.conversas ?? [];
  const msgNovas = conversas.reduce((n, c) => n + c.novas, 0);
  const temAlgo = tem || msgNovas > 0;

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
          : <Link prefetch={false} href={i.href} className="sino-item" onClick={() => setOpen(false)}>{conteudo}</Link>}
      </li>
    );
  };

  function abrir() {
    const agora = !open;
    setOpen(agora);
    // abre no Bate-papo quando só tem mensagem nova
    if (agora) setAba(msgNovas > 0 && !tem ? 'chat' : 'novidades');
    // ao abrir, marca como visto (no "Ver como" não mexe)
    if (agora && tem && !viewing) {
      const now = new Date().toISOString();
      void createClient().from('profiles').update({ novidades_visto_em: now }).eq('id', profileId).then(() => null);
      setVisto(now);
    }
  }

  return (
    <div className="sino" ref={box}>
      <button className="icon-btn" onClick={abrir} aria-label={temAlgo ? `Novidades (tem novidade${msgNovas ? ` · ${msgNovas} mensage${msgNovas > 1 ? 'ns' : 'm'} nova${msgNovas > 1 ? 's' : ''}` : ''})` : 'Novidades'} title="Novidades e bate-papo" aria-expanded={open}>
        <Icon name="bell" />{temAlgo && <i className="sino-dot" aria-hidden />}
      </button>
      {open && (
        <div className="sino-pop" role="dialog" aria-label="Novidades e bate-papo">
          <div className="sino-abas" role="tablist">
            <button type="button" role="tab" aria-selected={aba === 'novidades'} className={aba === 'novidades' ? 'on' : ''} onClick={() => setAba('novidades')}>
              <Icon name="bell" />Novidades{tem && <i className="sino-abas-dot" aria-hidden />}
            </button>
            <button type="button" role="tab" aria-selected={aba === 'chat'} className={aba === 'chat' ? 'on' : ''} onClick={() => setAba('chat')}>
              <Icon name="chat" />Bate-papo{msgNovas > 0 && <span className="sino-abas-n">{msgNovas}</span>}
            </button>
          </div>
          {aba === 'chat' && (
            <>
              {!conversas.length && <p className="small muted" style={{ margin: 0 }}>Nenhuma mensagem nova. Quando alguém escrever numa tarefa ou demanda sua, aparece aqui.</p>}
              {conversas.length > 0 && (
                <ul>
                  {conversas.map((c) => (
                    <li key={c.key} className={c.novas ? 'novo' : undefined}>
                      <Link prefetch={false} href={c.href} className="sino-item" onClick={() => setOpen(false)}>
                        <span><b>{c.autor}</b>{c.novas > 1 ? ` · ${c.novas} mensagens novas` : ''}</span>
                        <small className="sino-chat-t">{c.titulo}</small>
                        <small className="sino-chat-msg">“{c.texto}”</small>
                        <small className="muted" suppressHydrationWarning>{fmtAgo(c.quando)}</small>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          {aba === 'novidades' && <>
          {rev.length > 0 && <b className="sino-tit">Para revisar ({rev.length})</b>}
          {rev.length > 0 && <ul>{rev.map(item)}</ul>}
          {minhas.length > 0 && <b className="sino-tit">Para você ({minhas.length})</b>}
          {minhas.length > 0 && <ul>{minhas.map(item)}</ul>}
          {(outras.length > 0 || !data.items.length) && <b className="sino-tit">Novidades da equipe</b>}
          {!data.items.length && <p className="small muted" style={{ margin: 0 }}>Nada de novo nos últimos dias.</p>}
          {outras.length > 0 && <ul>{outras.map(item)}</ul>}
          </>}
        </div>
      )}
    </div>
  );
}
