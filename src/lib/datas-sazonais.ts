/*
 * Datas sazonais por país (Brasil, Espanha, Reino Unido) para as demandas de roteiro e calendário.
 * Pedido da Kim: a equipe grava sempre um mês antes o conteúdo das datas do mês seguinte,
 * para ter fôlego (ex.: nos roteiros de janeiro, já gravar produção de Carnaval).
 */
export type Pais = 'BR' | 'ES' | 'UK' | 'PT' | 'US' | 'NL';
export type DataSazonal = { dia: string; nome: string; dica?: string };

type Seg = 'beleza' | 'saude' | 'gastronomia' | 'marca_pessoal' | 'empresas' | string;
type Regra = { paises: Pais[]; nome: string; quando: (ano: number) => Date | null; mes?: boolean; dicas?: Partial<Record<Seg, string>> & { geral?: string } };

const d = (ano: number, mes: number, dia: number) => new Date(Date.UTC(ano, mes - 1, dia));
const somaDias = (x: Date, n: number) => new Date(x.getTime() + n * 864e5);
/** Domingo de Páscoa (algoritmo gregoriano anônimo). */
function pascoa(ano: number) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, dd = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - dd - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return d(ano, mes, dia);
}
/** n-ésimo dia da semana (0 = domingo) do mês; n = -1 é o último. */
function nesimo(ano: number, mes: number, semana: number, n: number) {
  if (n > 0) { const x = d(ano, mes, 1); return somaDias(x, ((semana - x.getUTCDay() + 7) % 7) + (n - 1) * 7); }
  const x = d(ano, mes + 1, 0); return somaDias(x, -((x.getUTCDay() - semana + 7) % 7));
}
const fixa = (mes: number, dia: number) => (ano: number) => d(ano, mes, dia);
const todoMes = (mes: number) => (ano: number) => d(ano, mes, 1);
const TODOS: Pais[] = ['BR', 'ES', 'UK', 'PT', 'US', 'NL'];
const EUROPA: Pais[] = ['ES', 'UK', 'PT'];

const REGRAS: Regra[] = [
  // janeiro
  { paises: TODOS, nome: 'Ano Novo', quando: fixa(1, 1), dicas: { geral: 'metas, recomeço, "comece o ano cuidando de você"' } },
  { paises: ['ES'], nome: 'Día de Reyes', quando: fixa(1, 6) },
  { paises: ['ES', 'PT', 'UK'], nome: 'Rebajas / saldos de janeiro', quando: todoMes(1), mes: true },
  { paises: ['UK'], nome: 'Blue Monday', quando: (a) => nesimo(a, 1, 1, 3) },
  { paises: ['UK'], nome: 'Veganuary / Dry January', quando: todoMes(1), mes: true },
  { paises: ['BR'], nome: 'Janeiro Branco (saúde mental) e férias de verão', quando: todoMes(1), mes: true },
  // fevereiro / março (móveis)
  { paises: ['BR', 'PT', 'ES', 'NL'], nome: 'Carnaval', quando: (a) => somaDias(pascoa(a), -47), dicas: { beleza: 'penteado, maquiagem e produção para o Carnaval; pós-folia: hidratação de cabelo e pele', saude: 'cuidados antes e depois do Carnaval: hidratação, imunidade, recuperação', gastronomia: 'pratos, drinks e combos para o Carnaval', geral: 'conteúdo de Carnaval e do pós-folia' } },
  { paises: ['ES', 'UK', 'PT', 'US', 'NL'], nome: "Valentine's / San Valentín", quando: fixa(2, 14), dicas: { beleza: 'produção para o jantar a dois, presentes e vouchers', geral: 'presentes e experiências a dois' } },
  { paises: TODOS, nome: 'Dia Internacional da Mulher', quando: fixa(3, 8), dicas: { geral: 'homenagem, histórias de mulheres, autocuidado (evite só desconto)' } },
  { paises: ['UK'], nome: 'Mothering Sunday (Dia das Mães UK)', quando: (a) => somaDias(pascoa(a), -21), dicas: { geral: 'presentes e vouchers para as mães' } },
  { paises: ['BR'], nome: 'Dia do Consumidor', quando: fixa(3, 15), dicas: { geral: 'benefício para quem já é cliente, sem desvalorizar a marca' } },
  { paises: ['ES', 'PT'], nome: 'Día del Padre / Dia do Pai', quando: fixa(3, 19) },
  { paises: ['BR'], nome: 'Início do outono', quando: fixa(3, 20) },
  { paises: ['ES', 'UK', 'PT', 'US', 'NL'], nome: 'Início da primavera', quando: fixa(3, 20) },
  { paises: ['ES', 'PT'], nome: 'Semana Santa', quando: (a) => somaDias(pascoa(a), -7) },
  { paises: TODOS, nome: 'Páscoa', quando: pascoa, dicas: { beleza: 'Páscoa como mimo e experiência para clientes', gastronomia: 'cardápio e encomendas de Páscoa', geral: 'Páscoa como experiência e mimo, não só promoção' } },
  // abril / maio
  { paises: TODOS, nome: 'Dia Mundial da Saúde', quando: fixa(4, 7), dicas: { saude: 'prevenção e check-up' } },
  { paises: ['ES'], nome: 'Sant Jordi / Dia do Livro', quando: fixa(4, 23) },
  { paises: ['ES', 'PT'], nome: 'Día de la Madre / Dia da Mãe', quando: (a) => nesimo(a, 5, 0, 1), dicas: { geral: 'presentes, vouchers e campanha emocional' } },
  { paises: ['BR', 'US', 'NL'], nome: 'Dia das Mães (Moederdag na Holanda)', quando: (a) => nesimo(a, 5, 0, 2), dicas: { beleza: 'voucher-presente, dia de beleza mãe e filha', geral: 'um dos maiores meses: campanha emocional e venda antecipada de presentes' } },
  { paises: ['PT'], nome: '25 de Abril (Dia da Liberdade)', quando: fixa(4, 25) },
  { paises: ['NL'], nome: "Koningsdag (Dia do Rei)", quando: fixa(4, 27), dicas: { geral: 'tudo laranja: festa nacional, mercados de rua' } },
  { paises: ['NL'], nome: 'Bevrijdingsdag (Dia da Libertação)', quando: fixa(5, 5) },
  // junho
  { paises: ['PT'], nome: 'Dia de Portugal', quando: fixa(6, 10) },
  { paises: ['PT'], nome: 'Santos Populares (Santo António em Lisboa, São João no Porto)', quando: fixa(6, 13), dicas: { gastronomia: 'sardinhas, arraiais e festas de junho', geral: 'arraiais e festas de junho' } },
  { paises: ['BR'], nome: 'Dia dos Namorados', quando: fixa(6, 12), dicas: { beleza: '"prepare-se para o Dia dos Namorados": cabelo, unhas, maquiagem', geral: 'presentes e experiências a dois' } },
  { paises: ['BR'], nome: 'Festa Junina', quando: todoMes(6), mes: true },
  { paises: ['UK', 'US', 'NL'], nome: "Father's Day / Vaderdag", quando: (a) => nesimo(a, 6, 0, 3) },
  { paises: ['BR'], nome: 'Início do inverno', quando: fixa(6, 21) },
  { paises: ['ES', 'UK', 'PT', 'US', 'NL'], nome: 'Início do verão', quando: fixa(6, 21), dicas: { beleza: 'cuidados de verão: sol, cabelo, pele' } },
  { paises: ['ES'], nome: 'Noche de San Juan', quando: fixa(6, 23) },
  // julho / agosto
  { paises: ['BR'], nome: 'Férias de inverno', quando: todoMes(7), mes: true, dicas: { geral: 'clientes com mais tempo: bom para tratamentos e experiências' } },
  { paises: ['ES', 'UK', 'PT'], nome: 'Férias de verão (rebajas/saldos de julho)', quando: todoMes(7), mes: true },
  { paises: ['BR'], nome: 'Dia dos Avós', quando: fixa(7, 26) },
  { paises: ['BR'], nome: 'Dia dos Pais', quando: (a) => nesimo(a, 8, 0, 2) },
  { paises: ['ES', 'PT', 'UK'], nome: 'Volta às aulas / rotina (fim de agosto)', quando: fixa(8, 25) },
  // setembro / outubro
  { paises: ['BR'], nome: 'Setembro Amarelo', quando: todoMes(9), mes: true, dicas: { saude: 'saúde mental e prevenção' } },
  { paises: ['BR'], nome: 'Independência do Brasil', quando: fixa(9, 7) },
  { paises: ['BR'], nome: 'Dia do Cliente', quando: fixa(9, 15), dicas: { geral: 'reativar a base, presente para clientes, pedir avaliações e indicações' } },
  { paises: ['BR'], nome: 'Início da primavera', quando: fixa(9, 22) },
  { paises: ['ES', 'UK', 'PT', 'US', 'NL'], nome: 'Início do outono', quando: fixa(9, 22) },
  { paises: TODOS, nome: 'Outubro Rosa', quando: todoMes(10), mes: true, dicas: { geral: 'ação institucional ou parceria, sem transformar a causa em promoção' } },
  { paises: ['BR'], nome: 'Dia das Crianças', quando: fixa(10, 12) },
  { paises: ['ES'], nome: 'Día de la Hispanidad', quando: fixa(10, 12) },
  { paises: TODOS, nome: 'World Menopause Day', quando: fixa(10, 18), dicas: { saude: 'menopausa e saúde da mulher' } },
  { paises: TODOS, nome: 'Halloween', quando: fixa(10, 31) },
  // novembro / dezembro
  { paises: TODOS, nome: 'Novembro Azul / Movember', quando: todoMes(11), mes: true, dicas: { saude: 'saúde do homem' } },
  { paises: ['ES', 'PT'], nome: 'Todos os Santos', quando: fixa(11, 1) },
  { paises: ['PT'], nome: 'São Martinho (castanhas)', quando: fixa(11, 11) },
  { paises: ['BR'], nome: 'Dia da Consciência Negra', quando: fixa(11, 20) },
  { paises: TODOS, nome: 'Black Friday', quando: (a) => somaDias(nesimo(a, 11, 4, 4), 1), dicas: { geral: 'condições especiais em pacotes, combos e vouchers, em vez de desconto generalizado; aquecer a lista antes' } },
  { paises: ['NL'], nome: 'Sinterklaas', quando: fixa(12, 5), dicas: { geral: 'presentes e surpresas de Sinterklaas (antes do Natal)' } },
  { paises: TODOS, nome: 'Natal', quando: fixa(12, 25), dicas: { beleza: 'agenda de festas: cabelo, unhas, maquiagem; vouchers de Natal', gastronomia: 'encomendas e cardápio de festas', geral: 'vouchers, kits e presentes; retrospectiva do ano' } },
  { paises: TODOS, nome: 'Réveillon', quando: fixa(12, 31), dicas: { beleza: '"prepare-se para o Réveillon"', geral: 'retrospectiva e metas para o ano novo' } },
];

/** Datas sazonais de um mês ('YYYY-MM') para o país e o segmento do cliente. */
export function datasDoMes(refMonth: string, pais: string | null | undefined, segmento?: string | null): DataSazonal[] {
  const [ano, mes] = refMonth.split('-').map(Number);
  const p = (pais || 'BR').toUpperCase() as Pais;
  const out: (DataSazonal & { ord: number })[] = [];
  for (const r of REGRAS) {
    if (!r.paises.includes(p)) continue;
    const x = r.quando(ano);
    if (!x || x.getUTCFullYear() !== ano || x.getUTCMonth() + 1 !== mes) continue;
    const dica = (segmento && r.dicas?.[segmento]) || r.dicas?.geral;
    out.push({ dia: r.mes ? 'o mês todo' : `${String(x.getUTCDate()).padStart(2, '0')}/${String(mes).padStart(2, '0')}`, nome: r.nome, dica, ord: r.mes ? 0 : x.getUTCDate() });
  }
  return out.sort((a, b) => a.ord - b.ord).map(({ ord: _o, ...x }) => x);
}

export const NOME_PAIS: Record<string, string> = { BR: 'Brasil', ES: 'Espanha', UK: 'Reino Unido', PT: 'Portugal', US: 'Estados Unidos', NL: 'Holanda' };
