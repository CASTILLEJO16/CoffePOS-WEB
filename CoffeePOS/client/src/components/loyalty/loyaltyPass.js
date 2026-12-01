/**
 * Datos del pase de lealtad, con la misma forma que usan Apple Wallet / Google Wallet:
 * header, primaryField, secondaryFields y barcode. El componente <LoyaltyPassCard />
 * y la imagen descargable (LoyaltyCardGenerator) se dibujan a partir de este objeto,
 * así que el día que se exporte a Wallet ya están los mismos campos.
 */

/** Iniciales del negocio para el círculo del logo cuando no hay imagen. */
export function getInitials(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'CP';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/** Código en bloques de 4 para leerlo o capturarlo a mano: "a1b2 c3d4 …". */
export function formatPassCode(token) {
  return String(token || '').replace(/\s+/g, '').match(/.{1,4}/g)?.join(' ') || '';
}

// El nombre por defecto del programa es genérico: en ese caso se usa "Tarjeta <negocio>"
const GENERIC_TITLES = new Set(['programa de lealtad', 'tarjeta de lealtad']);
function customTitle(title) {
  const t = String(title || '').trim();
  return t && !GENERIC_TITLES.has(t.toLowerCase()) ? t : '';
}

/**
 * @param {object} p
 * @param {string} p.businessName
 * @param {string} [p.logoUrl]
 * @param {string} [p.title]        - nombre del programa; si está vacío o es el genérico, "Tarjeta <negocio>"
 * @param {string} [p.customerName]
 * @param {string} [p.rewardName]
 * @param {number} p.stamps         - sellos actuales
 * @param {number} p.required       - sellos para el premio (configurable)
 * @param {string} p.qrToken
 */
export function buildLoyaltyPass({
  businessName,
  logoUrl = null,
  title,
  customerName,
  rewardName,
  stamps = 0,
  required = 10,
  qrToken = ''
}) {
  const total = Math.max(1, parseInt(required, 10) || 10);
  // Si por algún motivo trae más sellos que los requeridos, mostrar la tarjeta llena (no "12/10")
  const earned = Math.min(Math.max(0, parseInt(stamps, 10) || 0), total);
  const name = (businessName || '').trim() || 'Mi Cafetería';

  return {
    header: {
      businessName: name,
      logoUrl: logoUrl || null,
      initials: getInitials(name),
      title: customTitle(title) || `Tarjeta ${name}`
    },
    primaryField: {
      key: 'reward',
      label: 'Próximo premio',
      value: (rewardName || '').trim() || 'Café gratis'
    },
    secondaryFields: [
      { key: 'visits', label: 'Visitas', value: `${earned}/${total}` },
      { key: 'customer', label: 'Cliente', value: (customerName || '').trim() || 'Cliente' }
    ],
    barcode: {
      format: 'QR',
      message: qrToken,
      altText: formatPassCode(qrToken)
    },
    stamps: { earned, total }
  };
}
