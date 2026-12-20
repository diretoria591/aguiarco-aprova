/* Leitura de agenda no formato iCal (.ics): o "endereço secreto" de uma agenda do Google. Sem biblioteca. */

export type EventoIcs = {
  uid: string; titulo: string; inicio: string; fim: string | null; local: string; link: string;
  descricao: string; convidados: string[]; cancelado: boolean; repetido: boolean;
};

const unesc = (s: string) => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

/** Horário local de um fuso → ISO em UTC (ex.: 20270115T140000 em America/Sao_Paulo). */
function zonedToIso(v: string, tz: string | null) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(v.trim());
  if (!m) return null;
  const [, y, mo, d, h = '00', mi = '00', s = '00', z] = m;
  const utc = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
  if (z || !tz) return new Date(z ? utc : utc + 3 * 3600e3).toISOString(); // sem fuso: horário de Brasília
  // diferença do fuso naquele instante (funciona com horário de verão)
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(new Date(utc)).map((p) => [p.type, p.value]));
  const comoLocal = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return new Date(utc - (comoLocal - utc)).toISOString();
}

export function lerIcs(texto: string): EventoIcs[] {
  // linhas dobradas: continuação começa com espaço ou tab
  const linhas = texto.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const out: EventoIcs[] = [];
  let ev: Record<string, { params: Record<string, string>; value: string }[]> | null = null;
  for (const l of linhas) {
    if (l === 'BEGIN:VEVENT') { ev = {}; continue; }
    if (l === 'END:VEVENT') {
      if (ev) {
        const g = (k: string) => ev![k]?.[0];
        const ini = g('DTSTART');
        const inicio = ini ? zonedToIso(ini.value, ini.params.TZID ?? null) : null;
        if (inicio && g('UID')) {
          const fimR = g('DTEND');
          const desc = unesc(g('DESCRIPTION')?.value ?? '');
          const meet = g('X-GOOGLE-CONFERENCE')?.value || /https:\/\/meet\.google\.com\/[a-z-]+/i.exec(desc)?.[0] || /https:\/\/[^\s]*zoom\.us\/[^\s]+/i.exec(desc)?.[0] || '';
          const rec = g('RECURRENCE-ID');
          out.push({
            uid: `${g('UID')!.value}${rec ? `#${rec.value}` : ''}`,
            titulo: unesc(g('SUMMARY')?.value ?? '').trim(),
            inicio, fim: fimR ? zonedToIso(fimR.value, fimR.params.TZID ?? null) : null,
            local: unesc(g('LOCATION')?.value ?? '').trim(), link: meet, descricao: desc,
            convidados: (ev.ATTENDEE ?? []).map((a) => a.value.replace(/^mailto:/i, '').trim().toLowerCase()).filter((e) => e.includes('@')),
            cancelado: (g('STATUS')?.value ?? '').toUpperCase() === 'CANCELLED',
            repetido: !!g('RRULE'),
          });
        }
      }
      ev = null;
      continue;
    }
    if (!ev) continue;
    const i = l.indexOf(':');
    if (i < 0) continue;
    const [nome, ...ps] = l.slice(0, i).split(';');
    const params = Object.fromEntries(ps.map((p) => { const j = p.indexOf('='); return [p.slice(0, j).toUpperCase(), p.slice(j + 1).replace(/^"|"$/g, '')]; }));
    (ev[nome.toUpperCase()] ??= []).push({ params, value: l.slice(i + 1) });
  }
  return out;
}

/** Reunião mensal ou captação, pelo começo do título (outras reuniões da agenda, ex. "Reunião interna", ficam de fora). */
export function tipoDoTitulo(t: string): 'reuniao' | 'captacao' | null {
  const s = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  if (/^reuniao mensal\b/.test(s)) return 'reuniao';
  if (/^captacao\b/.test(s)) return 'captacao';
  return null;
}
