/*
 * Cadastra (ou confere) na Meta os modelos de mensagem do WhatsApp do Aprova (src/lib/whatsapp-modelos.ts).
 * Uso: WHATSAPP_TOKEN=... WHATSAPP_WABA_ID=... node --experimental-strip-types scripts/whatsapp-modelos.mts [--listar]
 * (atrás do proxy do Claude: NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt WHATSAPP_TOKEN=proxy-injected)
 * Modelo que já existe com o mesmo nome é pulado (para mudar o texto, crie com outro nome).
 */
import { MODELOS } from '../src/lib/whatsapp-modelos.ts';

const v = process.env.WHATSAPP_API_VERSION || 'v21.0';
const token = process.env.WHATSAPP_TOKEN ?? '';
const waba = process.env.WHATSAPP_WABA_ID ?? '';
if (!waba) throw new Error('Falta WHATSAPP_WABA_ID.');
const base = `https://graph.facebook.com/${v}/${waba}/message_templates`;
const auth = token ? { Authorization: `Bearer ${token}` } : {};

const lista = await (await fetch(`${base}?fields=name,status,language,category&limit=200`, { headers: auth })).json();
if (lista.error) throw new Error(JSON.stringify(lista.error));
const existentes = new Map<string, string>((lista.data ?? []).map((t: { name: string; status: string }) => [t.name, t.status]));

for (const m of Object.values(MODELOS)) {
  if (process.argv.includes('--listar') || existentes.has(m.nome)) {
    console.log(`${m.nome}: ${existentes.get(m.nome) ?? 'não cadastrado'}`);
    continue;
  }
  const r = await fetch(base, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: m.nome, language: 'pt_BR', category: 'UTILITY',
      components: [
        { type: 'BODY', text: m.texto, example: { body_text: [m.exemplo] } },
        ...('rodape' in m && m.rodape ? [{ type: 'FOOTER', text: m.rodape }] : []),
        ...('botoes' in m && m.botoes?.length ? [{ type: 'BUTTONS', buttons: m.botoes.map((text) => ({ type: 'QUICK_REPLY', text })) }] : []),
      ],
    }),
  });
  const j = await r.json();
  console.log(`${m.nome}: ${r.ok ? `enviado para aprovação (${j.status ?? j.id})` : `ERRO ${j.error?.error_user_msg || j.error?.message}`}`);
}
