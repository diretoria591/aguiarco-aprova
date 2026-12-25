'use client';

import Link from 'next/link';
import { Icon } from '@/components/icon';
import { addMonths, monthLabel } from '@/lib/format';
import { corCliente, type CoresClientes } from '@/lib/cliente-cor';

/** Nome do cliente com a bolinha da cor dele. */
export function ClientePill({ nome, cores }: { nome: string; cores?: CoresClientes }) {
  const c = corCliente(nome, cores);
  return <span className="cli-pill" style={{ background: c.bg, color: c.fg }}><i style={{ background: c.bar }} />{nome}</span>;
}

export type ClienteOpcao = { chave: string; nome: string; n: number; late?: number };

/**
 * Botões de cliente, cada um na cor dele, com quantas demandas tem.
 * `href`: vira link (filtro no servidor) · `on`: filtro na própria tela.
 */
export function ClienteChips({ itens, valor, cores, on, href }: {
  itens: ClienteOpcao[]; valor: string; cores?: CoresClientes;
  on?: (chave: string) => void; href?: (chave: string) => string;
}) {
  if (itens.length < 2 && !valor) return null;
  const total = itens.reduce((s, i) => s + i.n, 0);
  const Btn = ({ chave, children, className, style }: { chave: string; children: React.ReactNode; className: string; style?: React.CSSProperties }) =>
    href ? <Link prefetch={false} href={href(chave)} scroll={false} className={className} style={style} aria-current={valor === chave ? 'true' : undefined}>{children}</Link>
      : <button type="button" className={className} style={style} aria-pressed={valor === chave} onClick={() => on?.(chave)}>{children}</button>;
  return (
    <nav className="cli-chips" aria-label="Filtrar por cliente">
      <Btn chave="" className={`cli-chip todos${!valor ? ' on' : ''}`}>Todos os clientes<span className="n">{total}</span></Btn>
      {itens.map((i) => {
        const c = corCliente(i.nome, cores);
        return (
          <Btn key={i.chave} chave={valor === i.chave ? '' : i.chave} className={`cli-chip${valor === i.chave ? ' on' : ''}`} style={{ background: c.bg, color: c.fg }}>
            <i style={{ background: c.bar }} />{i.nome}<span className="n" style={i.late ? { color: 'var(--late)' } : undefined}>{i.n}</span>
          </Btn>
        );
      })}
    </nav>
  );
}

/**
 * ‹ Dezembro 2026 › e "Todos os meses". `valor` vazio = todos.
 * `href`: links (filtro no servidor) · `on`: filtro na própria tela.
 */
export function MesNav({ valor, atual, on, href, dica }: {
  valor: string; atual: string; on?: (m: string) => void; href?: (m: string) => string; dica?: string;
}) {
  const base = valor || atual;
  const Btn = ({ m, children, label, className }: { m: string; children: React.ReactNode; label?: string; className?: string }) =>
    href ? <Link prefetch={false} href={href(m)} scroll={false} aria-label={label} className={className}>{children}</Link>
      : <button type="button" aria-label={label} className={className} onClick={() => on?.(m)}>{children}</button>;
  return (
    <div className="mes-nav">
      <div className="mes">
        <Btn m={addMonths(base, -1)} label="Mês anterior"><Icon name="left" /></Btn>
        <b>{valor ? monthLabel(valor) : 'Todos os meses'}</b>
        <Btn m={addMonths(base, 1)} label="Próximo mês"><Icon name="right" /></Btn>
      </div>
      {valor
        ? <Btn m="" className="chip-opt">Ver todos os meses</Btn>
        : <Btn m={atual} className="chip-opt">Só este mês</Btn>}
      {dica && <span className="small muted">{dica}</span>}
    </div>
  );
}
