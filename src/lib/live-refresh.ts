'use client';

/**
 * Atualização ao vivo econômica (cada router.refresh() roda a página inteira no servidor, e isso custa na Vercel):
 * - mudança com a aba escondida só marca "tem novidade"; a página atualiza uma vez quando a pessoa volta para a aba;
 * - várias mudanças seguidas viram uma atualização só;
 * - voltar para a aba sem novidade não recarrega nada.
 */
export function liveRefresh(refreshPage: () => void, espera = 1500) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pendente = false;
  const visivel = () => typeof document === 'undefined' || document.visibilityState === 'visible';
  const refresh = () => {
    if (!visivel()) { pendente = true; return; }
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; pendente = false; refreshPage(); }, espera);
  };
  const aoVoltar = () => { if (pendente && visivel()) refresh(); };
  document.addEventListener('visibilitychange', aoVoltar);
  window.addEventListener('focus', aoVoltar);
  const parar = () => {
    if (timer) clearTimeout(timer);
    document.removeEventListener('visibilitychange', aoVoltar);
    window.removeEventListener('focus', aoVoltar);
  };
  return { refresh, parar };
}
