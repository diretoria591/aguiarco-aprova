import { Fragment } from 'react';
import { pedacos, rotuloLink } from '@/lib/texto-rico';

/**
 * Texto com links clicáveis (ex.: link do Drive que o cliente mandou),
 * parágrafos mantidos e **grifo** (ou *grifo*, do WhatsApp) destacado.
 */
export function Linkify({ text }: { text: string }) {
  return (
    <span className="texto-rico">
      {pedacos(text.trim()).map((p, i) => (
        p.t === 'link' ? (
          <Fragment key={i}><a href={p.url} target="_blank" rel="noopener noreferrer" className="alt-link">{rotuloLink(p.url)}</a>{p.resto}</Fragment>
        ) : p.t === 'grifo' ? <mark key={i} className="grifo">{p.s}</mark> : <Fragment key={i}>{p.s}</Fragment>
      ))}
    </span>
  );
}
