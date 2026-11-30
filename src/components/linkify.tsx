import { Fragment } from 'react';

/** Texto com links clicáveis (ex.: link do Drive que o cliente mandou). */
export function Linkify({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>"“”]+)/g);
  return (
    <>
      {parts.map((p, i) => {
        if (i % 2 === 0) return <Fragment key={i}>{p}</Fragment>;
        const url = p.replace(/[.,;:!?)\]]+$/, '');
        const rest = p.slice(url.length);
        const drive = /drive\.google\.com|docs\.google\.com/.test(url);
        return (
          <Fragment key={i}>
            <a href={url} target="_blank" rel="noopener noreferrer" className="alt-link">{drive ? 'Abrir no Drive ↗' : url}</a>{rest}
          </Fragment>
        );
      })}
    </>
  );
}
