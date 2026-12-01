import { useEffect } from 'react';
import QRCode from 'qrcode';
import { buildLoyaltyPass } from './loyalty/loyaltyPass.js';

/**
 * Genera la imagen PNG de la tarjeta (la que el cliente guarda en Fotos) con el mismo
 * diseño de <LoyaltyPassCard />: pase vertical 2:3. Los colores se leen de los tokens
 * --loyalty-card-* de global.css; los valores de respaldo son los mismos de ese archivo.
 * No muestra nada en pantalla: entrega la imagen por onImageGenerated(dataUrl).
 */

const W = 720;          // 360px de la tarjeta en pantalla × 2 (nítida en celular)
const S = W / 360;      // escala
const PAD = 24 * S;
const GAP = 20 * S;

// Íconos de lucide-react (Coffee y Gift), en su cuadrícula de 24×24
const ICONS = {
  coffee: ['M10 2v2', 'M14 2v2', 'M6 2v2',
    'M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1'],
  gift: ['M12 7v14', 'M20 11v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8',
    'M7.5 7a1 1 0 0 1 0-5A4.8 8 0 0 1 12 7a4.8 8 0 0 1 4.5-5 1 1 0 0 1 0 5',
    'M4 7h16a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z']
};

function readTokens() {
  const css = getComputedStyle(document.documentElement);
  const t = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
  return {
    bg: t('--loyalty-card-bg', '#3d2a21'),
    bgEnd: t('--loyalty-card-bg-end', '#5c4033'),
    text: t('--loyalty-card-text', '#ffffff'),
    muted: t('--loyalty-card-text-muted', 'rgba(255, 255, 255, 0.72)'),
    accent: t('--loyalty-card-accent', '#d4a574'),
    accentContrast: t('--loyalty-card-accent-contrast', '#3d2a21'),
    slot: t('--loyalty-card-slot', 'rgba(255, 255, 255, 0.16)'),
    slotBorder: t('--loyalty-card-slot-border', 'rgba(255, 255, 255, 0.35)'),
    qrBg: t('--loyalty-card-qr-bg', '#ffffff'),
    divider: t('--loyalty-card-divider', 'rgba(255, 255, 255, 0.14)'),
    font: t('--font-family-base', "Inter, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif")
  };
}

// roundRect propio: Safari < 16 no trae ctx.roundRect
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function setSpacing(ctx, px) {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${px}px`;
}

/** Recorta con "…" si no cabe en maxWidth. */
function fit(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

/** Parte el texto en líneas (máx. maxLines; la última con "…" si sobra). */
function wrap(ctx, text, maxWidth, maxLines) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width <= maxWidth || !line) {
      line = test;
    } else {
      lines.push(line);
      line = words[i];
      if (lines.length === maxLines - 1) {
        line = words.slice(i).join(' ');
        break;
      }
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, maxLines).map(l => fit(ctx, l, maxWidth));
}

function drawIcon(ctx, name, cx, cy, size, color) {
  const k = size / 24;
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(k, k);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.25;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ICONS[name].forEach(d => ctx.stroke(new Path2D(d)));
  ctx.restore();
}

async function loadFonts(font) {
  try {
    if (document.fonts?.load) {
      await Promise.all([
        document.fonts.load(`700 ${24 * S}px ${font}`),
        document.fonts.load(`600 ${18 * S}px ${font}`),
        document.fonts.load(`500 ${12 * S}px ${font}`)
      ]);
    }
  } catch { /* se usa la fuente de respaldo */ }
}

async function renderPass(pass) {
  const tk = readTokens();
  await loadFonts(tk.font);
  const qr = await QRCode.toCanvas(document.createElement('canvas'), pass.barcode.message, { width: 400, margin: 1 });

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const inner = W - PAD * 2;
  const F = (weight, px) => `${weight} ${px * S}px ${tk.font}`;
  const MONO = `500 ${12 * S}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;

  // --- Medidas (para saber el alto: crece si hay muchos sellos) ---
  ctx.font = F(700, 24);
  const titleLines = wrap(ctx, pass.header.title, inner, 2);
  const titleLH = 24 * S * 1.25;

  ctx.font = MONO;
  const codeLines = wrap(ctx, pass.barcode.altText, inner, 2);

  const headerH = 36 * S;
  const fieldsH = 12 * S * 1.4 + 4 * S + 18 * S * 1.25 + 16 * S; // etiqueta + valor + separación
  const qrBox = Math.min(inner * 0.56, 176 * S);
  const barcodeH = qrBox + 4 * S + 8 * S + 14 * S * 1.3 + codeLines.length * (12 * S * 1.4) + 8 * S;

  const cols = 5;
  const sGap = 12 * S;
  const cell = (inner - sGap * (cols - 1)) / cols;
  const rows = Math.ceil(pass.stamps.total / cols);
  const stampsH = rows * cell + (rows - 1) * sGap;

  const topH = PAD + headerH + GAP + titleLines.length * titleLH + GAP + fieldsH;
  const H = Math.ceil(Math.max(W * 1.5, topH + GAP + barcodeH + GAP + stampsH + PAD));
  canvas.width = W;
  canvas.height = H;

  // --- Fondo ---
  roundRect(ctx, 0, 0, W, H, 20 * S);
  ctx.save();
  ctx.clip();
  const g = ctx.createLinearGradient(0, 0, W * 0.35, H);
  g.addColorStop(0, tk.bg);
  g.addColorStop(1, tk.bgEnd);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const shine = ctx.createRadialGradient(W, 0, 0, W, 0, W * 1.1);
  shine.addColorStop(0, 'rgba(255,255,255,0.10)');
  shine.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = shine;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  ctx.textBaseline = 'alphabetic';
  let y = PAD;

  // --- Header: logo (iniciales) + negocio ---
  const r = headerH / 2;
  ctx.fillStyle = tk.accent;
  ctx.beginPath();
  ctx.arc(PAD + r, y + r, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = tk.accentContrast;
  ctx.font = F(700, 14);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(pass.header.initials, PAD + r, y + r + 1);
  ctx.textAlign = 'left';
  ctx.fillStyle = tk.text;
  ctx.font = F(600, 14);
  ctx.fillText(fit(ctx, pass.header.businessName, inner - headerH - 12 * S), PAD + headerH + 12 * S, y + r + 1);
  ctx.textBaseline = 'alphabetic';
  y += headerH + GAP;

  // --- Título ---
  ctx.font = F(700, 24);
  titleLines.forEach((line, i) => ctx.fillText(line, PAD, y + titleLH * i + 24 * S * 0.95));
  y += titleLines.length * titleLH + GAP;

  // --- Campos: próximo premio / visitas ---
  const visits = pass.secondaryFields.find(f => f.key === 'visits');
  const labelY = y + 12 * S;
  const valueY = labelY + 4 * S + 18 * S * 1.1;
  ctx.font = F(600, 18);
  const visitsW = ctx.measureText(visits.value).width;
  ctx.font = F(500, 12);
  setSpacing(ctx, 1.4 * S);
  ctx.fillStyle = tk.muted;
  ctx.fillText(pass.primaryField.label.toUpperCase(), PAD, labelY);
  ctx.textAlign = 'right';
  ctx.fillText(visits.label.toUpperCase(), W - PAD, labelY);
  setSpacing(ctx, 0);
  ctx.fillStyle = tk.text;
  ctx.font = F(600, 18);
  ctx.fillText(visits.value, W - PAD, valueY);
  ctx.textAlign = 'left';
  ctx.fillText(fit(ctx, pass.primaryField.value, inner - visitsW - 16 * S), PAD, valueY);
  y += fieldsH;
  ctx.fillStyle = tk.divider;
  ctx.fillRect(PAD, y - 1 * S, inner, 1 * S);

  // --- QR (pegado arriba de los sellos, como en el componente) ---
  const stampsTop = H - PAD - stampsH;
  let by = stampsTop - GAP - barcodeH;
  const qx = (W - qrBox) / 2;
  ctx.fillStyle = tk.qrBg;
  roundRect(ctx, qx, by, qrBox, qrBox, 12 * S);
  ctx.fill();
  const qp = 12 * S;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qr, qx + qp, by + qp, qrBox - qp * 2, qrBox - qp * 2);
  ctx.imageSmoothingEnabled = true;
  by += qrBox + 4 * S + 8 * S;

  const customer = pass.secondaryFields.find(f => f.key === 'customer');
  ctx.textAlign = 'center';
  ctx.fillStyle = tk.text;
  ctx.font = F(600, 14);
  by += 14 * S;
  ctx.fillText(fit(ctx, customer?.value || '', inner), W / 2, by);
  ctx.font = MONO;
  ctx.fillStyle = tk.muted;
  setSpacing(ctx, 0.5 * S);
  codeLines.forEach(line => {
    by += 12 * S * 1.4;
    ctx.fillText(line, W / 2, by);
  });
  setSpacing(ctx, 0);
  ctx.textAlign = 'left';

  // --- Sellos ---
  for (let i = 0; i < pass.stamps.total; i++) {
    const cx = PAD + (i % cols) * (cell + sGap) + cell / 2;
    const cy = stampsTop + Math.floor(i / cols) * (cell + sGap) + cell / 2;
    const earned = i < pass.stamps.earned;
    const isReward = i === pass.stamps.total - 1;
    const rr = cell / 2 - 0.75 * S;

    ctx.beginPath();
    ctx.arc(cx, cy, rr, 0, Math.PI * 2);
    ctx.fillStyle = earned ? tk.accent : tk.slot;
    ctx.fill();
    ctx.lineWidth = 1.5 * S;
    ctx.strokeStyle = earned ? tk.accent : tk.slotBorder;
    ctx.stroke();

    if (earned || isReward) {
      drawIcon(ctx, isReward ? 'gift' : 'coffee', cx, cy, cell * 0.52, earned ? tk.accentContrast : tk.muted);
    }
  }

  return canvas.toDataURL('image/png');
}

const LoyaltyCardGenerator = ({
  customer, qrToken, businessName, stamps, required, rewardName, title, onImageGenerated
}) => {
  const customerName = customer?.nombre;

  useEffect(() => {
    if (!customerName || !qrToken) return undefined;
    let alive = true;
    const pass = buildLoyaltyPass({ businessName, title, customerName, rewardName, stamps, required, qrToken });
    renderPass(pass)
      .then(url => { if (alive && onImageGenerated) onImageGenerated(url); })
      .catch(err => console.error('Error al generar la tarjeta:', err));
    return () => { alive = false; };
  }, [customerName, qrToken, businessName, stamps, required, rewardName, title, onImageGenerated]);

  return null;
};

export default LoyaltyCardGenerator;
