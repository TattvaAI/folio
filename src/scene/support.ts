// Live 3D needs a real graphics chip and a connection that can spare the download.
// Everyone else gets pictures of the same board.
const WEEK = 7 * 24 * 3600 * 1000;
const net = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
export function canDraw() {
  if (net?.saveData || net?.effectiveType?.includes('2g')) return false;
  try {
    if (Date.now() - Number(localStorage.getItem('stills') ?? 0) < WEEK) return false; // it struggled here before
  } catch {}
  const probe = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  if (!probe) return false;
  const info = probe.getExtension('WEBGL_debug_renderer_info');
  const chip = String(probe.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : probe.RENDERER));
  probe.getExtension('WEBGL_lose_context')?.loseContext();
  return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(chip); // the processor pretending to be one
}

/** It couldn't keep up: remember, and go straight to pictures next time. */
export function remember() {
  try { localStorage.setItem('stills', String(Date.now())); } catch {}
}
