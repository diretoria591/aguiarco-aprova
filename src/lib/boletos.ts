/* Boletos para pagar (aba só da dona): tipos e leitura do texto do e-mail. */

/** Quem manda as guias por e-mail (a contadora). */
export const REMETENTES_BOLETO = ['samaramaraujo.cont@gmail.com'];

export type Boleto = {
  id: string; gmail_id: string; remetente: string; assunto: string; resumo: string;
  vencimento: string | null; valor: number | null; anexos: { id: string; nome: string }[];
  recebido_em: string; pago_em: string | null;
};

/** "Vencimento: 18/12/2026" e "Valor: R$ 1.900,06" no texto do e-mail. */
export function lerBoleto(texto: string): { vencimento: string | null; valor: number | null } {
  const v = texto.match(/vencimento\s*:?\s*(\d{2})\/(\d{2})\/(\d{4})/i);
  const r = texto.match(/valor\s*:?\s*R\$\s*([\d.]+,\d{2})/i);
  return {
    vencimento: v ? `${v[3]}-${v[2]}-${v[1]}` : null,
    valor: r ? Number(r[1].replace(/\./g, '').replace(',', '.')) : null,
  };
}

/** "Guia INSS ref novembro de 2026" a partir do assunto em maiúsculas. */
export function tituloBoleto(assunto: string) {
  const s = assunto.trim();
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/(^|\s)(\S)/g, (m) => m.toUpperCase())
    .replace(/\b(Inss|Das|Darf|Fgts|Iss|Irrf)\b/g, (m) => m.toUpperCase())
    .replace(/\b(De|Do|Da|Ref|Referente|Às|Aos)\b/g, (m) => m.toLowerCase());
}

export const brlBoleto = (n: number | null) => (n == null ? '' : n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
