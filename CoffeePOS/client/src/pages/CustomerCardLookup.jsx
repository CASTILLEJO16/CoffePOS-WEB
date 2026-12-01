import { useState, useEffect } from 'react';
import { QrCode, Search, Phone, Download } from 'lucide-react';
import { publicLookupCustomer, getPublicCafeInfo, getPublicCafeIdFromUrl } from '../services/customerService.js';
import LoyaltyPassCard from '../components/loyalty/LoyaltyPassCard.jsx';
import LoyaltyCardGenerator from '../components/LoyaltyCardGenerator.jsx';
import Swal from 'sweetalert2';
import { saveFile, safeFilePart } from '../utils/fileSaver.js';
import GoogleWalletButton from '../components/GoogleWalletButton.jsx';

export default function CustomerCardLookup() {
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [card, setCard] = useState(null);
  const [cafeId] = useState(() => getPublicCafeIdFromUrl());
  const [cafeInfo, setCafeInfo] = useState({ businessName: null, programName: null, rewardProduct: null });
  const [cardImage, setCardImage] = useState(null);

  // Nombre de la cafetería, del programa y premio para dibujar la tarjeta
  useEffect(() => {
    if (!cafeId) return;
    getPublicCafeInfo(cafeId)
      .then(res => { if (res?.success && res.data) setCafeInfo(res.data); })
      .catch(() => {});
  }, [cafeId]);

  const handleSearch = async (e) => {
    e.preventDefault();
    
    if (!phone.trim()) {
      Swal.fire('Error', 'Ingresa tu número de teléfono', 'warning');
      return;
    }

    try {
      setLoading(true);
      if (!cafeId) {
        Swal.fire('Enlace inválido', 'Abre esta página desde el QR de la cafetería.', 'error');
        return;
      }
      const response = await publicLookupCustomer(phone.trim(), cafeId);
      
      if (response.success && response.data.loyaltyCard) {
        setCardImage(null); // la imagen se vuelve a generar para esta tarjeta
        setCard(response.data.loyaltyCard);
      } else {
        Swal.fire('No encontrado', 'Cliente no encontrado o sin tarjeta de lealtad', 'warning');
        setCard(null);
      }
    } catch (error) {
      console.error('Error searching:', error);
      if (error.response?.status === 404) {
        Swal.fire('No encontrado', 'Cliente no encontrado o sin tarjeta de lealtad', 'warning');
      } else {
        Swal.fire('Error', error.response?.data?.message || 'Error al buscar cliente', 'error');
      }
      setCard(null);
    } finally {
      setLoading(false);
    }
  };

  const downloadQR = async () => {
    // La tarjeta con diseño; si aún no se genera, el QR simple
    const image = cardImage || card?.qr_code;
    if (!image) return;
    // En iPhone abre la pantalla de guardado (pulsación larga / Guardar en Fotos)
    try {
      await saveFile(image, `mi-tarjeta-lealtad-${safeFilePart(card.customer?.nombre, 'cliente')}.png`, { title: 'Guarda tu tarjeta' });
    } catch (err) {
      console.error('Error al guardar tarjeta:', err);
      Swal.fire('Error', 'No se pudo guardar la tarjeta', 'error');
    }
  };

  const styles = {
    page: {
      minHeight: '100vh',
      background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '20px'
    },
    container: {
      background: 'white',
      padding: '40px',
      borderRadius: '20px',
      maxWidth: '500px',
      width: '100%',
      boxShadow: '0 20px 60px rgba(0,0,0,0.3)'
    },
    header: {
      textAlign: 'center',
      marginBottom: '30px'
    },
    headerIcon: {
      color: '#667eea',
      marginBottom: '15px'
    },
    title: {
      fontSize: '1.8rem',
      color: '#1a1a1a',
      marginBottom: '10px'
    },
    subtitle: {
      color: '#666',
      fontSize: '1rem'
    },
    form: {
      display: 'flex',
      flexDirection: 'column',
      gap: '20px',
      marginBottom: '30px'
    },
    formGroup: {
      display: 'flex',
      flexDirection: 'column',
      gap: '8px'
    },
    label: {
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      fontWeight: '600',
      color: '#1a1a1a',
      fontSize: '14px'
    },
    input: {
      padding: '12px 16px',
      border: '2px solid #e0e0e0',
      borderRadius: '8px',
      fontSize: '16px'
    },
    button: {
      padding: '18px 36px',
      border: 'none',
      borderRadius: '8px',
      fontSize: '18px',
      fontWeight: '600',
      cursor: 'pointer',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '10px',
      background: '#667eea',
      color: 'white'
    },
    buttonSecondary: {
      background: '#666',
      color: 'white'
    },
    cardDisplay: {
      display: 'flex',
      flexDirection: 'column',
      gap: '20px',
      marginBottom: '30px'
    },
    cardVisual: {
      background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
      borderRadius: '20px',
      padding: '30px',
      color: 'white',
      boxShadow: '0 10px 30px rgba(0,0,0,0.2)'
    },
    cardHeader: {
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: '20px'
    },
    cardTitle: {
      fontSize: '1.5rem',
      margin: 0
    },
    status: {
      padding: '6px 12px',
      borderRadius: '20px',
      fontSize: '12px',
      fontWeight: '600',
      textTransform: 'uppercase'
    },
    statusActiva: {
      background: 'rgba(16, 185, 129, 0.2)',
      color: '#10b981'
    },
    statusBloqueada: {
      background: 'rgba(239, 68, 68, 0.2)',
      color: '#ef4444'
    },
    customerInfo: {
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
      marginBottom: '25px',
      fontSize: '1.1rem'
    },
    stampsContainer: {
      marginBottom: '25px'
    },
    stampsGrid: {
      display: 'grid',
      gridTemplateColumns: 'repeat(5, 1fr)',
      gap: '10px',
      marginBottom: '15px'
    },
    stampSlot: {
      width: '50px',
      height: '50px',
      border: '2px dashed rgba(255,255,255,0.5)',
      borderRadius: '50%',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center'
    },
    stampSlotEarned: {
      background: 'rgba(255,255,255,0.3)',
      borderStyle: 'solid',
      borderColor: '#10b981'
    },
    progressText: {
      textAlign: 'center',
      fontSize: '1.2rem',
      fontWeight: '600'
    },
    rewardAvailable: {
      background: 'rgba(16, 185, 129, 0.2)',
      border: '2px solid #10b981',
      borderRadius: '12px',
      padding: '15px',
      fontWeight: '600',
      marginBottom: '25px'
    },
    qrDisplay: {
      display: 'flex',
      justifyContent: 'center',
      marginTop: '20px'
    },
    qrImage: {
      width: '150px',
      height: '150px',
      background: 'white',
      padding: '15px',
      borderRadius: '12px'
    },
    info: {
      paddingTop: '30px',
      borderTop: '2px solid #f0f0f0',
      textAlign: 'center'
    },
    infoTitle: {
      fontSize: '1.1rem',
      color: '#1a1a1a',
      marginBottom: '10px'
    },
    infoText: {
      color: '#666',
      fontSize: '14px',
      marginBottom: '15px'
    },
    link: {
      color: '#667eea',
      textDecoration: 'none',
      fontWeight: '600',
      fontSize: '16px'
    }
  };

  return (
    <div style={styles.page}>
      <div style={styles.container}>
        <div style={styles.header}>
          <QrCode size={48} style={styles.headerIcon} />
          <h1 style={styles.title}>Consulta tu Tarjeta de Lealtad</h1>
          <p style={styles.subtitle}>Ingresa tu teléfono para ver tu progreso</p>
        </div>

        <form onSubmit={handleSearch} style={styles.form}>
          <div style={styles.formGroup}>
            <label style={styles.label}>
              <Phone size={18} />
              Número de Teléfono
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Tu número de teléfono"
              required
              style={styles.input}
            />
          </div>

          <button type="submit" style={styles.button} disabled={loading}>
            {loading ? 'Buscando...' : <><Search size={20} /> Consultar Tarjeta</>}
          </button>
        </form>

        {card && (
          <div style={styles.cardDisplay}>
            <LoyaltyCardGenerator
              customer={card.customer}
              qrToken={card.qr_token}
              businessName={cafeInfo.businessName}
              stamps={card.sellos_actuales}
              required={card.sellos_requeridos}
              rewardName={cafeInfo.rewardProduct}
              title={cafeInfo.programName}
              onImageGenerated={setCardImage}
            />

            <LoyaltyPassCard
              businessName={cafeInfo.businessName}
              title={cafeInfo.programName}
              customerName={card.customer?.nombre}
              rewardName={cafeInfo.rewardProduct}
              stamps={card.sellos_actuales}
              required={card.sellos_requeridos}
              qrToken={card.qr_token}
              badge={card.estado !== 'activa' ? 'Inactiva' : null}
            />

            {card.recompensas_disponibles > 0 && (
              <div style={styles.rewardAvailable}>
                🎁 ¡{card.recompensas_disponibles} recompensa(s) disponible(s)!
              </div>
            )}

            <button onClick={downloadQR} style={{...styles.button, ...styles.buttonSecondary}}>
              <Download size={20} /> Guardar Tarjeta
            </button>
            <GoogleWalletButton qrToken={card.qr_token} />
          </div>
        )}

        <div style={styles.info}>
          <h3 style={styles.infoTitle}>¿No tienes tarjeta?</h3>
          <p style={styles.infoText}>Regístrate en el programa de lealtad para empezar a acumular sellos.</p>
          <a href={cafeId ? `/registro-cliente?c=${encodeURIComponent(cafeId)}` : '/registro-cliente'} style={styles.link}>Registrarme ahora</a>
        </div>
      </div>
    </div>
  );
}
