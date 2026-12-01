/**
 * Guardar archivos (PDF, Excel, imágenes) de forma compatible con iPhone/iPad.
 *
 * Safari en iOS ignora muchas veces <a download> y pierde el "gesto" del usuario
 * si antes hubo un await (generar PDF, etc.), así que share() falla en silencio.
 * Igual que con la tarjeta de lealtad: en iOS SIEMPRE se abre una pantalla de
 * guardado con botones que el usuario toca (gesto nuevo y garantizado):
 *   - imagen: pulsación larga → "Guardar en Fotos"
 *   - "Guardar / Compartir": hoja nativa de iOS (Guardar en Archivos, Fotos, WhatsApp…)
 *   - "Abrir": lo abre en Safari (PDF/imagen) para usar el botón Compartir
 *   - "Descargar archivo": enlace de descarga real
 * En escritorio y Android se descarga normal.
 */

export const isIOS = () =>
  typeof navigator !== 'undefined' &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

/** dataURL → Blob de forma síncrona (sin fetch, para no perder el gesto). */
export function dataUrlToBlob(dataUrl) {
  const [header, base64] = dataUrl.split(',');
  const mime = header.match(/:(.*?);/)?.[1] || 'application/octet-stream';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** Nombre de archivo sin acentos ni caracteres raros. */
export function safeFilePart(text, fallback = 'archivo') {
  return (String(text || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '')) || fallback;
}

function plainDownload(url, filename) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

const BTN = 'display:block;width:100%;max-width:340px;box-sizing:border-box;padding:14px 20px;border:none;border-radius:12px;font-size:16px;font-weight:600;text-align:center;text-decoration:none;cursor:pointer;font-family:inherit;';

function el(tag, css, text) {
  const n = document.createElement(tag);
  if (css) n.style.cssText = css;
  if (text != null) n.textContent = text;
  return n;
}

function overlayShell(title, subtitle) {
  const overlay = el('div',
    'position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,0.88);display:flex;flex-direction:column;' +
    'align-items:center;justify-content:flex-start;gap:14px;padding:24px 16px;overflow-y:auto;' +
    '-webkit-overflow-scrolling:touch;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.appendChild(el('h2', 'color:#fff;font-size:20px;margin:8px 0 0;text-align:center;', title));
  if (subtitle) {
    const p = el('p', 'color:#e5e7eb;font-size:15px;line-height:1.5;margin:0;text-align:center;max-width:360px;');
    p.innerHTML = subtitle; // texto fijo nuestro, no viene del usuario
    overlay.appendChild(p);
  }
  return overlay;
}

/**
 * Pantalla de guardado para iOS.
 * @param {Blob} blob
 * @param {string} filename
 * @param {{title?: string}} opts
 */
function showSaveSheet(blob, filename, { title } = {}) {
  const type = blob.type || '';
  const isImage = type.startsWith('image/');
  const isPdf = type === 'application/pdf';
  const file = new File([blob], filename, { type: type || 'application/octet-stream' });
  const url = URL.createObjectURL(file);

  let canShare = false;
  try { canShare = !!(navigator.canShare && navigator.canShare({ files: [file] })); } catch { canShare = false; }

  const hint = isImage
    ? '<b>Mantén presionada la imagen</b> y elige <b>"Guardar en Fotos"</b>, o usa los botones.'
    : isPdf
      ? 'Toca <b>"Guardar / Compartir"</b> y elige <b>"Guardar en Archivos"</b>.<br>También puedes tocar <b>"Abrir"</b> y usar el botón Compartir de Safari.'
      : 'Toca <b>"Guardar / Compartir"</b> y elige <b>"Guardar en Archivos"</b>, o usa <b>"Descargar archivo"</b>.';

  const overlay = overlayShell(title || 'Guardar archivo', hint);

  const close = () => {
    overlay.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000); // por si quedó abierto en otra pestaña
  };
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

  if (isImage) {
    const img = el('img', 'max-width:100%;max-height:55vh;border-radius:12px;background:#fff;-webkit-touch-callout:default;user-select:auto;');
    img.src = url;
    img.alt = filename;
    overlay.appendChild(img);
  } else {
    overlay.appendChild(el('div',
      'background:#fff;color:#111;border-radius:12px;padding:14px 18px;font-size:15px;max-width:340px;width:100%;box-sizing:border-box;text-align:center;word-break:break-all;',
      `📄 ${filename}`));
  }

  if (canShare) {
    const shareBtn = el('button', BTN + 'background:#10b981;color:#fff;', isImage ? 'Guardar en Fotos / Compartir' : 'Guardar / Compartir');
    shareBtn.type = 'button';
    shareBtn.addEventListener('click', async () => {
      try {
        await navigator.share({ files: [file] });
      } catch (err) {
        if (err?.name !== 'AbortError') {
          console.error('No se pudo compartir:', err);
          shareBtn.textContent = 'No se pudo abrir: usa "Descargar archivo"';
        }
      }
    });
    overlay.appendChild(shareBtn);
  }

  if (isImage || isPdf) {
    const open = el('a', BTN + 'background:#3b82f6;color:#fff;', 'Abrir');
    open.href = url;
    open.target = '_blank';
    open.rel = 'noopener';
    overlay.appendChild(open);
  }

  const dl = el('a', BTN + 'background:#6366f1;color:#fff;', 'Descargar archivo');
  dl.href = url;
  dl.download = filename;
  overlay.appendChild(dl);

  const closeBtn = el('button', 'background:none;border:none;color:#fff;font-size:16px;text-decoration:underline;padding:10px;cursor:pointer;', 'Cerrar');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', close);
  overlay.appendChild(closeBtn);

  document.body.appendChild(overlay);
}

/**
 * Guarda un archivo en el dispositivo.
 * @param {Blob|string} data - Blob, dataURL o URL de imagen
 * @param {string} filename
 * @param {{title?: string}} opts - título de la pantalla de guardado en iPhone
 * @returns {Promise<'ios-sheet'|'download'>}
 */
export async function saveFile(data, filename, opts = {}) {
  let blob = data;
  if (typeof data === 'string') {
    blob = data.startsWith('data:') ? dataUrlToBlob(data) : await (await fetch(data)).blob();
  }
  if (isIOS()) {
    showSaveSheet(blob, filename, opts);
    return 'ios-sheet';
  }
  const url = URL.createObjectURL(blob);
  plainDownload(url, filename);
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return 'download';
}

// ---------- Impresión en iPhone/iPad ----------

const IOS_PRINT_BAR = `
<div class="ios-print-spacer" style="height:80px"></div>
<div class="ios-print-bar" style="position:fixed;left:0;right:0;bottom:0;display:flex;gap:10px;padding:12px 12px calc(12px + env(safe-area-inset-bottom));background:#111827;z-index:99999;font-family:-apple-system,BlinkMacSystemFont,sans-serif;">
  <button type="button" onclick="try{window.__beforePrint&&window.__beforePrint()}catch(e){};window.print()" style="flex:1;padding:14px;border:none;border-radius:10px;background:#10b981;color:#fff;font-size:16px;font-weight:600;">Imprimir</button>
  <button type="button" onclick="window.close()" style="flex:1;padding:14px;border:none;border-radius:10px;background:#374151;color:#fff;font-size:16px;font-weight:600;">Cerrar</button>
</div>
<style>@media print{.ios-print-bar,.ios-print-spacer{display:none!important}}</style>
<script>
  window.addEventListener('load', function () {
    setTimeout(function () {
      try { window.__beforePrint && window.__beforePrint(); } catch (e) {}
      try { window.print(); } catch (e) {}
    }, 400);
  });
</script>`;

/** Agrega al documento la barra Imprimir/Cerrar y la impresión automática para iOS. */
export function withIOSPrintBar(html) {
  const i = html.toLowerCase().lastIndexOf('</body>');
  return i === -1 ? html + IOS_PRINT_BAR : html.slice(0, i) + IOS_PRINT_BAR + html.slice(i);
}

function writeTo(win, html) {
  win.document.open();
  win.document.write(html);
  win.document.close();
}

/**
 * iOS: abre el documento en una pestaña nueva con barra Imprimir/Cerrar.
 * Si Safari bloquea la pestaña (pasa después de un cobro, sin toque directo),
 * muestra una vista previa con un botón "Imprimir" que sí cuenta como toque.
 */
export function printHtmlOnIOS(html) {
  const doc = withIOSPrintBar(html);
  const w = window.open('', '_blank');
  if (w && w.document) {
    writeTo(w, doc);
    return true;
  }

  const overlay = overlayShell('Listo para imprimir', 'Toca <b>"Imprimir"</b> para abrir el diálogo de impresión.');
  const frame = el('iframe', 'width:100%;max-width:360px;height:50vh;border:0;border-radius:12px;background:#fff;flex-shrink:0;');
  frame.setAttribute('title', 'Vista previa');
  frame.srcdoc = html;
  overlay.appendChild(frame);

  const close = () => overlay.remove();

  const printBtn = el('button', BTN + 'background:#10b981;color:#fff;', 'Imprimir');
  printBtn.type = 'button';
  printBtn.addEventListener('click', () => {
    const win = window.open('', '_blank');
    if (win && win.document) {
      writeTo(win, doc);
      close();
      return;
    }
    // Último recurso: imprimir desde la vista previa
    try {
      const fw = frame.contentWindow;
      try { fw.__beforePrint && fw.__beforePrint(); } catch { /* sin ajuste */ }
      fw.focus();
      fw.print();
    } catch (e) {
      console.error('No se pudo imprimir:', e);
    }
  });
  overlay.appendChild(printBtn);

  const closeBtn = el('button', 'background:none;border:none;color:#fff;font-size:16px;text-decoration:underline;padding:10px;cursor:pointer;', 'Cerrar');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', close);
  overlay.appendChild(closeBtn);

  document.body.appendChild(overlay);
  return true;
}
