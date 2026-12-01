import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Coffee, Gift } from 'lucide-react';
import { buildLoyaltyPass } from './loyaltyPass.js';
import './LoyaltyPassCard.css';

/**
 * Tarjeta de lealtad con estilo de pase de Wallet.
 *
 * Uso:
 *   <LoyaltyPassCard pass={buildLoyaltyPass({...})} />
 * o directamente con los mismos props que buildLoyaltyPass:
 *   <LoyaltyPassCard businessName="Café Luna" stamps={4} required={10} qrToken="…" />
 *
 * @param {object}  [pass]    - objeto de buildLoyaltyPass
 * @param {string}  [badge]   - etiqueta opcional arriba a la derecha (ej. "Dado de baja")
 * @param {boolean} [compact] - versión más chica para vistas previas
 */
export default function LoyaltyPassCard({ pass: passProp, badge, compact = false, className = '', ...data }) {
  const pass = passProp || buildLoyaltyPass(data);
  const { header, primaryField, secondaryFields, barcode, stamps } = pass;
  const visits = secondaryFields.find(f => f.key === 'visits');
  const customer = secondaryFields.find(f => f.key === 'customer');

  // QR como imagen (misma librería que ya usa el sistema)
  const [qrSrc, setQrSrc] = useState(null);
  useEffect(() => {
    let alive = true;
    if (!barcode.message) { setQrSrc(null); return undefined; }
    QRCode.toDataURL(barcode.message, { width: 320, margin: 1 })
      .then(url => { if (alive) setQrSrc(url); })
      .catch(() => { if (alive) setQrSrc(null); });
    return () => { alive = false; };
  }, [barcode.message]);

  // Animación sutil solo en los sellos recién ganados (no al cargar la tarjeta)
  const prevEarned = useRef(stamps.earned);
  const newFrom = stamps.earned > prevEarned.current ? prevEarned.current : stamps.earned;
  useEffect(() => { prevEarned.current = stamps.earned; }, [stamps.earned]);

  const [logoFailed, setLogoFailed] = useState(false);
  const showLogo = header.logoUrl && !logoFailed;

  return (
    <article
      className={`lpc ${compact ? 'lpc--compact' : ''} ${className}`.trim()}
      aria-label={`${header.title}. ${visits?.label}: ${visits?.value}. ${primaryField.label}: ${primaryField.value}`}
    >
      <header className="lpc-header">
        <div className="lpc-logo" aria-hidden="true">
          {showLogo
            ? <img src={header.logoUrl} alt="" onError={() => setLogoFailed(true)} />
            : <span>{header.initials}</span>}
        </div>
        <span className="lpc-business">{header.businessName}</span>
        {badge && <span className="lpc-badge">{badge}</span>}
      </header>

      <h2 className="lpc-title">{header.title}</h2>

      <div className="lpc-fields">
        <div className="lpc-field">
          <span className="lpc-label">{primaryField.label}</span>
          <span className="lpc-value">{primaryField.value}</span>
        </div>
        {visits && (
          <div className="lpc-field lpc-field--end">
            <span className="lpc-label">{visits.label}</span>
            <span className="lpc-value">{visits.value}</span>
          </div>
        )}
      </div>

      <div className="lpc-barcode">
        <div className="lpc-qr">
          {qrSrc
            ? <img src={qrSrc} alt="Código QR de la tarjeta" />
            : <div className="lpc-qr-placeholder" aria-hidden="true" />}
        </div>
        {customer && <span className="lpc-customer">{customer.value}</span>}
        {barcode.altText && <span className="lpc-code">{barcode.altText}</span>}
      </div>

      <ol className="lpc-stamps" aria-label={`${stamps.earned} de ${stamps.total} sellos`}>
        {Array.from({ length: stamps.total }, (_, i) => {
          const earned = i < stamps.earned;
          const isReward = i === stamps.total - 1;
          const Icon = isReward ? Gift : Coffee;
          const cls = [
            'lpc-stamp',
            earned && 'lpc-stamp--earned',
            isReward && 'lpc-stamp--reward',
            earned && i >= newFrom && 'lpc-stamp--new'
          ].filter(Boolean).join(' ');
          return (
            <li key={i} className={cls} aria-label={earned ? `Sello ${i + 1} ganado` : `Sello ${i + 1} pendiente`}>
              {(earned || isReward) && <Icon aria-hidden="true" />}
            </li>
          );
        })}
      </ol>
    </article>
  );
}
