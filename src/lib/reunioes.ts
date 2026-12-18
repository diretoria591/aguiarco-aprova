/* Reuniões → demandas: leitura das "Anotações" do Gemini (Google Meet). Sem IA paga: o Gemini já separa
 * as "Próximas etapas sugeridas" por pessoa ("[Nome] Título: descrição"); aqui só se lê esse trecho. */

export type Etapa = { nome: string; titulo: string; descricao: string };
export type NotaGemini = { titulo: string; resumo: string; etapas: Etapa[] };

export type Rascunho = {
  id: string; nota_id: string; ordem: number; nome_google: string; titulo: string; descricao: string;
  profile_id: string | null; client_id: string | null; due_date: string | null;
  status: 'pendente' | 'aprovado' | 'descartado' | 'concluido'; revisado_por: string; created_at: string;
  /** dia em que foi concluído (quando marcado como "Concluído") */
  concluido_em?: string | null;
  reuniao_notas?: { titulo: string; recebido_em: string } | null;
};

/** Assunto do e-mail do Gemini: Anotações: "Alinhamento" em 8 de dez. de 2026 */
export const ehAnotacao = (assunto: string) => /^(anota[çc][õo]es|notes)\s*:/i.test(assunto.trim());
export function tituloDoAssunto(assunto: string) {
  const m = assunto.match(/["“](.+?)["”]/);
  return (m ? m[1] : assunto.replace(/^[^:]*:\s*/, '')).trim();
}

const FIM = /^(registros da reuni[ãa]o|o conte[úu]do deste e-?mail|voc[êe] recebeu este e-?mail|meeting records|is this email helpful)/i;

/** Lê o texto do e-mail: resumo e cada próxima etapa (linhas quebradas são juntadas). */
export function lerNota(texto: string, assunto = ''): NotaGemini {
  const linhas = texto.replace(/\r/g, '').split('\n').map((l) => l.trim());
  const iEtapas = linhas.findIndex((l) => /^(pr[óo]ximas etapas( sugeridas)?|suggested next steps|next steps)$/i.test(l));
  const iResumo = linhas.findIndex((l) => /^(resumo|summary)$/i.test(l));
  const resumo = iResumo >= 0
    ? linhas.slice(iResumo + 1, iEtapas >= 0 ? iEtapas : undefined).join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 4000)
    : '';
  const etapas: Etapa[] = [];
  if (iEtapas >= 0) {
    // blocos separados por linha em branco; cada bloco começa com [Nome]
    let bloco: string[] = [];
    const fechar = () => {
      const t = bloco.join(' ').replace(/\s+/g, ' ').trim();
      bloco = [];
      const m = t.match(/^\[([^\]]+)\]\s*(.+)$/);
      if (!m) return;
      const resto = m[2];
      const dois = resto.indexOf(':');
      const titulo = (dois > 0 && dois < 90 ? resto.slice(0, dois) : resto.split(/[.!?]/)[0]).trim();
      const descricao = (dois > 0 && dois < 90 ? resto.slice(dois + 1) : resto).trim();
      etapas.push({ nome: m[1].trim(), titulo: titulo.slice(0, 200), descricao: descricao.slice(0, 2000) });
    };
    for (const l of linhas.slice(iEtapas + 1)) {
      if (FIM.test(l)) break;
      if (!l) { fechar(); continue; }
      if (l.startsWith('[') && bloco.length) fechar();
      bloco.push(l);
    }
    fechar();
  }
  return { titulo: tituloDoAssunto(assunto), resumo, etapas };
}

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
export const chaveNome = (s: string) => semAcento(s).replace(/[^a-z0-9& ]/g, '').replace(/\s+/g, ' ').trim();

/** Quem é a pessoa do "[Nome]": apelido cadastrado, nome igual ou primeiro nome igual. */
export function acharPessoa(nome: string, apelidos: Map<string, string>, equipe: { id: string; name: string; nickname?: string | null }[]): string | null {
  const k = chaveNome(nome);
  if (apelidos.has(k)) return apelidos.get(k)!;
  const exato = equipe.find((p) => chaveNome(p.name) === k || (p.nickname && chaveNome(p.nickname) === k));
  if (exato) return exato.id;
  const primeiro = k.split(' ')[0];
  const porPrimeiro = equipe.filter((p) => chaveNome(p.name).split(' ')[0] === primeiro || (p.nickname && chaveNome(p.nickname) === primeiro));
  return porPrimeiro.length === 1 ? porPrimeiro[0].id : null;
}

/** Cliente citado no título ou na descrição (nome inteiro do cliente). */
export function acharCliente(texto: string, clientes: { id: string; name: string }[]): string | null {
  const t = ` ${chaveNome(texto)} `;
  const achados = clientes.filter((c) => chaveNome(c.name).length >= 4 && t.includes(` ${chaveNome(c.name)} `));
  return achados.sort((a, b) => b.name.length - a.name.length)[0]?.id ?? null;
}
