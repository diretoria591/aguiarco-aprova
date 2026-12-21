/*
 * Modelos de mensagem do WhatsApp do Aprova (cadastrados na Meta, categoria "Utilidade", pt_BR).
 * Mensagem que o Aprova inicia só pode sair num modelo aprovado. Regras da Meta: variável não
 * pode abrir nem fechar o texto e não pode ter quebra de linha (por isso as listas usam " · ").
 * Para cadastrar: scripts/whatsapp-modelos.mjs (lê este arquivo).
 */

export type Modelo = { nome: string; texto: string; exemplo: string[]; /** botões de resposta rápida (o Aprova recebe o clique no webhook) */ botoes?: string[] };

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
  nao_agendado: {
    nome: 'aprova_post_nao_agendado',
    texto: 'Oi, {{1}}! Posts aprovados para hoje que ainda não foram agendados: {{2}}. Fila de agendamento: {{3}}\n\nAviso automático do Aprova.',
    exemplo: ['Carol', 'Espaço Hi (2) · Ellen Amadi (1)', 'https://aguiarco-aprova.vercel.app/dashboard/agendamento'],
  },
  atrasos: {
    nome: 'aprova_atrasos',
    texto: 'Oi, {{1}}! Demandas atrasadas há 2 dias úteis ou mais: {{2}}. Veja no Aprova: {{3}}\n\nAviso automático do Aprova.',
    exemplo: ['João', '3 (Duda 2 · Brenda 1). Mais antiga: Carrossel de dezembro · Neu Professional, prazo 15/12', 'https://aguiarco-aprova.vercel.app/dashboard/demandas'],
  },
  resumo_semana: {
    nome: 'aprova_resumo_semana',
    texto: 'Bom dia, {{1}}! Resumo da semana no Aprova: {{2}}. Painel: {{3}}\n\nAviso automático do Aprova.',
    exemplo: ['João', 'Atrasadas: 3 · Abertas por pessoa: Duda 12, Carol 9 · Clientes sem aprovar há 3 dias ou mais: Mega Hair · Contratos vencendo em 30 dias: JAH', 'https://aguiarco-aprova.vercel.app/dashboard'],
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
  resposta: {
    nome: 'aprova_resposta_recebida',
    texto: 'Oi, {{1}}! {{2}} respondeu no WhatsApp do Aprova: "{{3}}". Responda pelo WhatsApp da agência.\n\nAviso automático do Aprova.',
    exemplo: ['Kim', 'Valéria Bichara', 'Pode trocar a foto do post de quinta?'],
  },
  email_sem_resposta: {
    nome: 'aprova_email_sem_resposta',
    texto: 'Oi, {{1}}! O e-mail de {{2}} no projeto {{3}} está sem resposta há {{4}}. Assunto: {{5}}. Veja no Aprova: {{6}}\n\nSe já está resolvido, toque em "Estou ciente" e eu paro de avisar sobre ele.',
    exemplo: ['Kim', 'Ana (jah.company)', 'JAH Portugal', '26 horas', 'Aprovação do vídeo de lançamento', 'https://aguiarco-aprova.vercel.app/dashboard/projetos/jah'],
    botoes: ['Estou ciente'],
  },
  tarefa_projeto: {
    nome: 'aprova_lembrete_tarefa',
    texto: 'Oi, {{1}}! Lembrete do projeto {{2}}: {{3}}. Prazo: {{4}}. Me conte pelos botões abaixo como está, ou abra no Aprova: {{5}}\n\nAviso automático do Aprova. Ele se repete até a tarefa ser marcada como feita.',
    exemplo: ['Cintia', 'JAH Portugal', 'Relatório de sexta ao Rafael', 'hoje', 'https://aguiarco-aprova.vercel.app/dashboard/projetos/jah'],
    botoes: ['Tô fazendo', 'Feito'],
  },
  agenda_confirmar: {
    nome: 'aprova_confirmar_agenda',
    texto: 'Oi, {{1}}! Passando para confirmar {{2}} com a Aguiar&Co: {{3}}, {{4}}.\n\nToque em um dos botões abaixo para confirmar ou pedir outro horário.',
    exemplo: ['Ana', 'a reunião mensal', 'sexta, 15/01 às 14h (horário de Brasília)', 'online, https://meet.google.com/abc-defg-hij'],
    botoes: ['Confirmo', 'Preciso remarcar'],
  },
  agenda_atencao: {
    nome: 'aprova_agenda_atencao',
    texto: 'Oi, {{1}}! Precisamos de atenção na agenda dos clientes. Evento: {{2}} de {{3}}, marcado para {{4}}. O que aconteceu: {{5}}. Veja todos os eventos e confirmações no Aprova: {{6}}\n\nAviso automático do Aprova, enviado só para quem marca as reuniões e captações.',
    exemplo: ['Kim', 'a reunião mensal', 'Espaço Hi', 'sexta, 15/01 às 14h (horário de Brasília)', 'O cliente pediu para remarcar. Combine um novo horário e mude o evento na agenda compartilhada', 'https://aguiarco-aprova.vercel.app/dashboard/agenda'],
  },
  agenda_equipe: {
    nome: 'aprova_agenda_equipe',
    texto: 'Oi, {{1}}! Lembrete da agenda dos clientes: amanhã tem {{2}} com {{3}}, marcada para {{4}}. Onde vai ser: {{5}}. Confirmação do cliente: {{6}}.\n\nSe precisar de algo antes, fale com a Kim ou o João. Aviso automático do Aprova.',
    exemplo: ['Carol', 'a captação', 'Espaço Hi', 'sexta, 15/01 às 14h (horário de Brasília)', 'Rua da Mooca, 100', 'o cliente confirmou'],
  },
  agenda_como_marcar: {
    nome: 'aprova_agenda_como_marcar',
    texto: 'Oi, {{1}}! A partir de agora é obrigatório marcar toda reunião mensal e toda captação na agenda compartilhada Clientes do Google, com o título "Reunião mensal · Nome do cliente" ou "Captação · Nome do cliente".\n\nImportante: aceite o convite da agenda Clientes que chegou no seu e-mail. Sem aceitar, ela não aparece no seu Google Agenda.\n\nPor quê: o Aprova só reconhece esse formato. Com ele, o cliente confirma pelo WhatsApp 3 dias antes, a Kim e o João são avisados se ele pedir para remarcar ou não responder, e quem participa recebe um lembrete 1 dia antes. Online: adicione o Google Meet. Presencial: coloque o endereço no Local. Convide quem da equipe vai participar.\n\nO passo a passo completo está no seu e-mail. Acompanhe tudo no Aprova: {{2}}\n\nAviso da Aguiar&Co.',
    exemplo: ['João', 'https://aguiarco-aprova.vercel.app/dashboard/agenda'],
  },
  revisar_entregas: {
    nome: 'aprova_revisar_entregas',
    texto: 'Oi, {{1}}! Revisão das entregas, {{2}}: {{3}} esperando a sua revisão antes de ir para o cliente. A mais antiga: {{4}}. Revise no Aprova: {{5}}\n\nAviso automático do Aprova, enviado às 8h e às 17h enquanto houver entrega para revisar.',
    exemplo: ['João', 'início do expediente', '3 entregas (Espaço Hi Beleza 2 · Ellen Amadi 1)', 'Duda entregou a arte de Ellen Amadi, há 2 dias', 'https://aguiarco-aprova.vercel.app/dashboard/demandas?aba=conferir'],
  },
  demanda_cliente_fuso: {
    nome: 'aprova_demanda_cliente_fuso',
    texto: 'Oi, {{1}}, tudo bem? Você tem demanda em atraso ou para hoje de {{2}}: {{3}}. Entregue ainda nesta manhã, porque {{4}}. Abra no Aprova: {{5}}\n\nAviso automático do Aprova, enviado às segundas de manhã enquanto houver demanda atrasada desse cliente.',
    exemplo: ['Brenda', 'Suzane Bressan', 'Stories da semana (prazo 18/12) · Carrossel de janeiro (prazo hoje)', 'a cliente está na Espanha e o fuso dela é 4 horas à frente do Brasil', 'https://aguiarco-aprova.vercel.app/dashboard/demandas'],
  },
} satisfies Record<string, Modelo>;

export type ModeloKey = keyof typeof MODELOS;
