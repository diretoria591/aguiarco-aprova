/*
 * Modelos de mensagem do WhatsApp do Aprova (cadastrados na Meta, categoria "Utilidade", pt_BR).
 * Mensagem que o Aprova inicia só pode sair num modelo aprovado. Regras da Meta: variável não
 * pode abrir nem fechar o texto e não pode ter quebra de linha (por isso as listas usam " · ").
 * Para cadastrar: scripts/whatsapp-modelos.mjs (lê este arquivo).
 */

export type Modelo = { nome: string; texto: string; exemplo: string[] };

export const MODELOS = {
  demanda_urgente: {
    nome: 'aprova_demanda_urgente',
    texto: 'Oi, {{1}}! 🚨 Chegou uma demanda urgente para você: {{2}}. Prazo: {{3}}. Abra no Aprova para ver os detalhes: {{4}}\n\nAviso automático do Aprova.',
    exemplo: ['Duda', 'Arte do feriado · Espaço Hi', 'hoje', 'https://aguiarco-aprova.vercel.app/dashboard/demandas'],
  },
  alteracoes_dia: {
    nome: 'aprova_alteracoes_do_dia',
    texto: 'Oi, {{1}}! Pedidos de alteração dos clientes hoje: {{2}}. Veja tudo no Aprova: {{3}}\n\nAviso automático do Aprova.',
    exemplo: ['Carol', 'Valéria Bichara em 5 posts · Espaço Hi em 2 posts', 'https://aguiarco-aprova.vercel.app/dashboard/alteracoes'],
  },
  radar_parado: {
    nome: 'aprova_radar_pontos_5',
    texto: 'Oi, {{1}}! O aviso do radar "{{2}}" ainda está aberto. Se você não resolver (ou marcar "tô ciente") até o fim do dia, perde 5 pontos no ranking. Abra no Aprova: {{3}}\n\nAviso automático do Aprova.',
    exemplo: ['Duda', 'Conferir os destaques da VN Concept', 'https://aguiarco-aprova.vercel.app/dashboard'],
  },
  radar_dona: {
    nome: 'aprova_radar_sem_resolver',
    texto: 'Oi, {{1}}! O aviso do radar de {{2}} ainda não foi resolvido: {{3}}. Já foi marcado como "tô ciente" {{4}} vezes. Veja no Aprova: {{5}}\n\nAviso automático do Aprova.',
    exemplo: ['Kim', 'Duda', 'Conferir os destaques da VN Concept', '2', 'https://aguiarco-aprova.vercel.app/dashboard/radar'],
  },
  nao_agendado: {
    nome: 'aprova_post_nao_agendado',
    texto: 'Oi, {{1}}! Posts aprovados para hoje que ainda não foram agendados: {{2}}. Fila de agendamento: {{3}}\n\nAviso automático do Aprova.',
    exemplo: ['Carol', 'Espaço Hi (2) · Ellen Amadi (1)', 'https://aguiarco-aprova.vercel.app/dashboard/agendamento'],
  },
  atrasos: {
    nome: 'aprova_atrasos',
    texto: 'Oi, {{1}}! Demandas atrasadas há 2 dias úteis ou mais: {{2}}. Veja no Aprova: {{3}}\n\nAviso automático do Aprova.',
    exemplo: ['Kim', '3 (Duda 2 · Brenda 1). Mais antiga: Carrossel de dezembro · Neu Professional, prazo 15/12', 'https://aguiarco-aprova.vercel.app/dashboard/demandas'],
  },
  resumo_semana: {
    nome: 'aprova_resumo_semana',
    texto: 'Bom dia, {{1}}! Resumo da semana no Aprova: {{2}}. Painel: {{3}}\n\nAviso automático do Aprova.',
    exemplo: ['Kim', 'Atrasadas: 3 · Abertas por pessoa: Duda 12, Carol 9 · Clientes sem aprovar há 3 dias ou mais: Mega Hair · Contratos vencendo em 30 dias: JAH', 'https://aguiarco-aprova.vercel.app/dashboard'],
  },
  cliente_aprovar: {
    nome: 'aprova_conteudo_para_aprovar',
    texto: 'Oi, {{1}}! 🤍 A equipe da Aguiar&Co enviou {{2}} para você aprovar. É só abrir o link e aprovar ou pedir ajustes: {{3}}\n\nQualquer dúvida, é só chamar a gente.',
    exemplo: ['Valéria', '6 conteúdos novos', 'https://aguiarco-aprova.vercel.app/aprovar/abc123'],
  },
  cliente_lembrete: {
    nome: 'aprova_lembrete_aprovacao',
    texto: 'Oi, {{1}}! Passando para lembrar que {{2}} esperando a sua aprovação. Para não atrasar as publicações, é só abrir: {{3}}\n\nObrigada! Equipe Aguiar&Co',
    exemplo: ['Valéria', '4 conteúdos estão', 'https://aguiarco-aprova.vercel.app/aprovar/abc123'],
  },
  cliente_parado: {
    nome: 'aprova_cliente_sem_aprovar',
    texto: 'Oi, {{1}}! {{2}} recebeu 2 lembretes e ainda não aprovou {{3}}. Talvez valha um contato direto. Veja no Aprova: {{4}}\n\nAviso automático do Aprova.',
    exemplo: ['Kim', 'Mega Hair', '5 conteúdos', 'https://aguiarco-aprova.vercel.app/dashboard/clientes/abc'],
  },
  resposta: {
    nome: 'aprova_resposta_recebida',
    texto: 'Oi, {{1}}! {{2}} respondeu no WhatsApp do Aprova: "{{3}}". Responda pelo WhatsApp da agência.\n\nAviso automático do Aprova.',
    exemplo: ['Kim', 'Valéria Bichara', 'Pode trocar a foto do post de quinta?'],
  },
} satisfies Record<string, Modelo>;

export type ModeloKey = keyof typeof MODELOS;
