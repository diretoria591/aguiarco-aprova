/*
 * PDF do relatório mensal gerado no próprio navegador (funciona no celular, sem a janela de impressão).
 * Copia o relatório para fora da tela no layout de computador (classe .rp-pdf), tira a "foto" da página
 * e corta em folhas A4 sem partir os blocos (seções, posts, números) quando dá.
 */

const PAGE_W = 210, PAGE_H = 297, MARGIN = 10; // mm
const WIDTH = 820; // px: a largura do relatório no computador
// limite de pixels de um canvas no iPhone (~16,7 mi): fica abaixo com folga
const MAX_PIXELS = 15_000_000;
// onde dá para virar a folha sem cortar nada no meio
// (sempre no começo de um bloco: o título de uma seção nunca fica sozinho no pé da folha)
const BREAKS = '.rp-cover, .rp-kpis, .rp-chips, .rp-sec, .rp-metric, .rp-post, .rp-mini-item, .rp-foot';

// o armazenamento do Supabase já libera a cópia das imagens
const SEM_PROXY = /\.supabase\.co$/i;
const sameOrigin = (src: string) => { try { return new URL(src).origin === location.origin; } catch { return false; } };

export async function gerarRelatorioPdf(article: HTMLElement, fileName: string) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas-pro'), import('jspdf')]);

  const clone = article.cloneNode(true) as HTMLElement;
  clone.classList.add('rp-pdf');
  clone.style.width = `${WIDTH}px`;
  document.body.appendChild(clone);
  try {
    // capas de fora (Aprova Job…) não deixam copiar a imagem: passam pelo Aprova (/api/relatorios/imagem)
    for (const img of clone.querySelectorAll('img')) {
      const src = img.currentSrc || img.src;
      if (!/^https:/i.test(src) || sameOrigin(src) || SEM_PROXY.test(new URL(src).hostname)) continue;
      img.removeAttribute('srcset');
      img.src = `/api/relatorios/imagem?u=${encodeURIComponent(src)}`;
    }
    await Promise.all([...clone.querySelectorAll('img')].map((img) =>
      img.complete ? Promise.resolve() : new Promise<void>((ok) => { img.onload = img.onerror = () => ok(); })));
    if (document.fonts?.ready) await document.fonts.ready;

    const height = clone.scrollHeight;
    const scale = Math.min(2, Math.sqrt(MAX_PIXELS / (WIDTH * height)));
    const top = clone.getBoundingClientRect().top;
    // a 1ª linha de posts/números fica junto do título da seção
    const firstRow = new Set([...clone.querySelectorAll<HTMLElement>('.rp-grid, .rp-metrics, .rp-mini')]
      .flatMap((g) => [...g.children].filter((c) => (c as HTMLElement).offsetTop === (g.firstElementChild as HTMLElement | null)?.offsetTop)));
    const breaks = [...new Set([...clone.querySelectorAll<HTMLElement>(BREAKS)].filter((el) => !firstRow.has(el))
      .map((el) => el.getBoundingClientRect().top - top)
      .map((y) => Math.round(y * scale)))]
      .sort((a, b) => a - b);

    const canvas = await html2canvas(clone, {
      scale, useCORS: true, backgroundColor: '#ffffff', width: WIDTH, height, windowWidth: 1280, logging: false,
    });

    const contentW = PAGE_W - 2 * MARGIN;
    const pxPerMm = canvas.width / contentW;
    const pageH = Math.floor((PAGE_H - 2 * MARGIN) * pxPerMm);
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });

    let y = 0, first = true;
    while (y < canvas.height - 2) {
      const limit = y + pageH;
      let end = canvas.height;
      if (limit < canvas.height) {
        // o maior ponto de quebra que cabe na folha; se só sobra pouco, corta reto
        const fit = breaks.filter((b) => b > y + pageH * 0.35 && b <= limit).pop();
        end = fit ?? limit;
      }
      const sliceH = end - y;
      const page = document.createElement('canvas');
      page.width = canvas.width;
      page.height = sliceH;
      const ctx = page.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, page.width, page.height);
      ctx.drawImage(canvas, 0, y, canvas.width, sliceH, 0, 0, canvas.width, sliceH);
      if (!first) pdf.addPage();
      pdf.addImage(page.toDataURL('image/jpeg', 0.92), 'JPEG', MARGIN, MARGIN, contentW, sliceH / pxPerMm);
      first = false;
      y = end;
    }
    pdf.setProperties({ title: fileName.replace(/\.pdf$/i, ''), creator: 'Aguiar&Co' });
    pdf.save(fileName);
  } finally {
    clone.remove();
  }
}
