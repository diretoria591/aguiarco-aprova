'use client';

import { useEffect, useState } from 'react';
import { Icon } from '@/components/icon';
import { copyText, Modal, useUI } from '@/components/ui';
import { firstName } from '@/lib/format';
import { embedThumb, isEmbed } from '@/lib/media';
import type { PostMedia } from '@/lib/types';

type Media = Pick<PostMedia, 'id' | 'file_url' | 'file_type' | 'file_name'>;

/**
 * "Não entendi a alteração": gera um print limpo (só o conteúdo e o pedido do cliente)
 * e uma mensagem pronta para a pessoa da equipe perguntar direto ao cliente,
 * sem precisar passar pela Kim ou pelo João.
 */
export function PrintCliente({ client, title, format, version, ask, items, me, onClose }: {
  client: { name: string; contact_name?: string; whatsapp?: string };
  title: string; format: string; version: number; ask: string; items: Media[]; me: string;
  onClose: () => void;
}) {
  const { toast } = useUI();
  const [png, setPng] = useState<{ url: string; blob: Blob } | null>(null);
  const [fail, setFail] = useState(false);
  const who = firstName(client.contact_name) || '';
  const [msg, setMsg] = useState(
    `Oi${who ? `, ${who}` : ''}! Tudo bem? Aqui é a ${firstName(me) || 'equipe'}, da Aguiar&Co. 😊\n\n`
    + `Estou fazendo a alteração que você pediu no conteúdo “${title}” e fiquei com uma dúvida: pode me explicar um pouco melhor o que você gostaria? `
    + 'Te mandei o print do conteúdo e do seu pedido aqui.\n\nObrigada!',
  );
  const phone = String(client.whatsapp || '').replace(/\D/g, '');

  useEffect(() => {
    let url = '';
    let alive = true;
    drawPrint({ clientName: client.name, title, format, version, ask, items })
      .then((blob) => {
        if (!alive) return;
        url = URL.createObjectURL(blob);
        setPng({ url, blob });
      })
      .catch(() => { if (alive) setFail(true); });
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fileName = `pedido-${slug(client.name)}-${slug(title)}.png`;
  const file = png ? new File([png.blob], fileName, { type: 'image/png' }) : null;
  const canShare = !!file && typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [file] });

  async function share() {
    if (!file) return;
    try {
      await navigator.share({ files: [file], text: msg });
    } catch { /* cancelou */ }
  }
  function download() {
    if (!png) return;
    const a = document.createElement('a');
    a.href = png.url;
    a.download = fileName;
    a.click();
  }
  async function copyImage() {
    if (!png) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png.blob })]);
      toast('Print copiado: é só colar (Ctrl+V) na conversa do cliente');
    } catch {
      toast('Seu navegador não deixou copiar a imagem. Use “Baixar print”.', 'err');
    }
  }
  async function copyMsg() {
    const ok = await copyText(msg);
    toast(ok ? 'Mensagem copiada' : 'Não foi possível copiar', ok ? undefined : 'err');
  }
  function whats() {
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
  }

  return (
    <Modal title="Perguntar ao cliente" onClose={onClose} wide>
      <div className="print-cli">
        <div className="shot">
          {png ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={png.url} alt={`Print do pedido de alteração de ${client.name}`} />
          ) : fail ? (
            <p className="small muted">Não foi possível gerar o print. Você pode tirar um print desta tela.</p>
          ) : (
            <p className="small muted">Gerando o print…</p>
          )}
        </div>
        <div className="side">
          <ol className="steps small">
            <li><b>Mande o print</b> para o cliente (só aparece o conteúdo e o pedido dele).</li>
            <li><b>Mande a mensagem</b> perguntando o que ele quis dizer.</li>
            <li>Quando ele responder, siga com a alteração. Se mudar muito o pedido, avise a Kim ou o João.</li>
          </ol>
          <div className="row">
            {canShare && <button type="button" className="btn" onClick={share}><Icon name="send" />Enviar print e mensagem</button>}
            <button type="button" className={`btn${canShare ? ' line' : ''}`} onClick={download} disabled={!png}><Icon name="download" />Baixar print</button>
            <button type="button" className="btn line" onClick={copyImage} disabled={!png}>Copiar print</button>
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="print-msg">Mensagem para o cliente <span className="muted" style={{ fontWeight: 400 }}>(pode editar)</span></label>
            <textarea id="print-msg" className="textarea" rows={7} value={msg} onChange={(e) => setMsg(e.target.value)} />
          </div>
          <div className="row">
            <button type="button" className="btn line" onClick={copyMsg}><Icon name="copy" />Copiar mensagem</button>
            {phone && <button type="button" className="btn line" onClick={whats}><Icon name="whats" />Abrir WhatsApp do cliente</button>}
          </div>
          {phone && !canShare && <p className="small muted" style={{ margin: 0 }}>No WhatsApp, cole o print (Ctrl+V) ou anexe o arquivo baixado junto com a mensagem.</p>}
        </div>
      </div>
    </Modal>
  );
}

const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'conteudo';

/* ------------------------------------------------------------ desenho do print (canvas) */

const W = 1080;
const PAD = 64;
const C = { bg: '#F7F6F4', card: '#FFFFFF', ink: '#2C2C2C', muted: '#8C8781', sand: '#E1CABA', ask: '#FFF3E0', askInk: '#A15C07', line: '#E8E4E0' };
const FONT = 'Poppins, "Helvetica Neue", Arial, sans-serif';

/** Carrega uma imagem com CORS (sem CORS, cai no espaço vazio em vez de travar o print). */
function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const t = setTimeout(() => res(null), 8000);
    img.onload = () => { clearTimeout(t); res(img); };
    img.onerror = () => { clearTimeout(t); res(null); };
    img.src = src;
  });
}

/** Pega um quadro do vídeo (meio segundo) para usar como miniatura. */
function loadVideoFrame(src: string): Promise<HTMLCanvasElement | null> {
  return new Promise((res) => {
    const v = document.createElement('video');
    v.crossOrigin = 'anonymous';
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    const done = (r: HTMLCanvasElement | null) => { clearTimeout(t); v.removeAttribute('src'); v.load(); res(r); };
    const t = setTimeout(() => done(null), 10000);
    v.onloadeddata = () => { v.currentTime = Math.min(0.5, (v.duration || 1) / 2); };
    v.onseeked = () => {
      try {
        const c = document.createElement('canvas');
        c.width = v.videoWidth; c.height = v.videoHeight;
        c.getContext('2d')!.drawImage(v, 0, 0);
        c.getContext('2d')!.getImageData(0, 0, 1, 1); // dispara erro se a imagem "sujar" o canvas
        done(c);
      } catch { done(null); }
    };
    v.onerror = () => done(null);
    v.src = src;
  });
}

async function visualOf(m: Media): Promise<CanvasImageSource | null> {
  if (m.file_type.startsWith('image/')) return loadImg(m.file_url);
  if (m.file_type.startsWith('video/')) return loadVideoFrame(m.file_url);
  if (isEmbed(m)) { const t = embedThumb(m.file_url); return t ? loadImg(t) : null; }
  return null;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    if (!para.trim()) { out.push(''); continue; }
    let line = '';
    for (const word of para.split(/\s+/)) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > max && line) { out.push(line); line = word; } else line = test;
    }
    out.push(line);
  }
  return out;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Desenha "cover" (preenche cortando) dentro da caixa. */
function drawCover(ctx: CanvasRenderingContext2D, src: CanvasImageSource, x: number, y: number, w: number, h: number) {
  const sw = (src as HTMLImageElement).naturalWidth || (src as HTMLCanvasElement).width;
  const sh = (src as HTMLImageElement).naturalHeight || (src as HTMLCanvasElement).height;
  if (!sw || !sh) return;
  const s = Math.max(w / sw, h / sh);
  const cw = w / s, ch = h / s;
  ctx.drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, x, y, w, h);
}

export async function drawPrint(o: { clientName: string; title: string; format: string; version: number; ask: string; items: Media[] }): Promise<Blob> {
  try { await document.fonts?.ready; } catch { /* segue com a fonte padrão */ }
  const shown = o.items.slice(0, 6);
  const visuals = await Promise.all(shown.map(visualOf));

  // medidas
  const inner = W - PAD * 2;
  const one = shown.length <= 1;
  const cols = one ? 1 : Math.min(3, shown.length);
  const gap = 16;
  const tileW = one ? Math.min(560, inner) : (inner - gap * (cols - 1)) / cols;
  const tileH = tileW * 1.25;
  const rows = Math.max(1, Math.ceil(shown.length / cols));
  const gridH = shown.length ? rows * tileH + (rows - 1) * gap : 0;

  const measure = document.createElement('canvas').getContext('2d')!;
  measure.font = `400 30px ${FONT}`;
  const askLines = wrap(measure, `“${o.ask || 'sem texto'}”`, inner - 56).slice(0, 18);
  const askH = 40 + 44 + askLines.length * 42 + 28;

  const H = 120 + 40 + 110 + gridH + (o.items.length > shown.length ? 50 : 0) + 40 + askH + 110;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d')!;
  ctx.textBaseline = 'top';

  // fundo e cabeçalho
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = C.ink; ctx.fillRect(0, 0, W, 120);
  ctx.fillStyle = '#fff'; ctx.font = `300 44px ${FONT}`;
  ctx.fillText('Aguiar', PAD, 36);
  const aw = ctx.measureText('Aguiar').width;
  ctx.font = `600 44px ${FONT}`; ctx.fillText('&co', PAD + aw, 36);
  ctx.fillStyle = C.sand; ctx.font = `500 22px ${FONT}`;
  const tag = 'PEDIDO DE ALTERAÇÃO';
  ctx.fillText(tag, W - PAD - ctx.measureText(tag).width, 50);

  // título
  let y = 160;
  ctx.fillStyle = C.muted; ctx.font = `400 26px ${FONT}`;
  ctx.fillText(`${o.clientName} · ${o.format} · versão ${o.version}`, PAD, y);
  ctx.fillStyle = C.ink; ctx.font = `600 38px ${FONT}`;
  const t = wrap(ctx, `“${o.title}”`, inner)[0] ?? '';
  ctx.fillText(t, PAD, y + 38);
  y += 110;

  // material
  shown.forEach((m, i) => {
    const c = i % cols, r = Math.floor(i / cols);
    const x = one ? (W - tileW) / 2 : PAD + c * (tileW + gap);
    const ty = y + r * (tileH + gap);
    ctx.save();
    roundRect(ctx, x, ty, tileW, tileH, 18); ctx.clip();
    ctx.fillStyle = '#EDEAE6'; ctx.fillRect(x, ty, tileW, tileH);
    const v = visuals[i];
    if (v) drawCover(ctx, v, x, ty, tileW, tileH);
    else {
      ctx.fillStyle = C.muted; ctx.font = `500 26px ${FONT}`;
      const label = m.file_type.startsWith('video/') || isEmbed(m) ? 'Vídeo' : m.file_name || 'Arquivo';
      const lw = Math.min(ctx.measureText(label).width, tileW - 20);
      ctx.fillText(label, x + (tileW - lw) / 2, ty + tileH / 2 - 13, tileW - 20);
    }
    ctx.restore();
    if (shown.length > 1) {
      ctx.fillStyle = 'rgba(44,44,44,.8)';
      roundRect(ctx, x + 12, ty + 12, 48, 40, 12); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `600 24px ${FONT}`;
      const n = String(i + 1);
      ctx.fillText(n, x + 12 + (48 - ctx.measureText(n).width) / 2, ty + 20);
    }
  });
  y += gridH;
  if (o.items.length > shown.length) {
    ctx.fillStyle = C.muted; ctx.font = `400 24px ${FONT}`;
    ctx.fillText(`+ ${o.items.length - shown.length} arquivo(s)`, PAD, y + 14);
    y += 50;
  }
  y += 40;

  // pedido do cliente
  ctx.fillStyle = C.ask; roundRect(ctx, PAD, y, inner, askH, 20); ctx.fill();
  ctx.fillStyle = C.askInk; ctx.font = `600 28px ${FONT}`;
  ctx.fillText('Seu pedido de alteração:', PAD + 28, y + 40);
  ctx.fillStyle = C.ink; ctx.font = `400 30px ${FONT}`;
  askLines.forEach((l, i) => ctx.fillText(l, PAD + 28, y + 40 + 44 + i * 42));
  y += askH;

  // rodapé
  ctx.fillStyle = C.ink; ctx.font = `500 28px ${FONT}`;
  ctx.fillText('Pode nos explicar um pouco melhor? 🙂', PAD, y + 44);

  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('sem imagem'))), 'image/png'));
}
