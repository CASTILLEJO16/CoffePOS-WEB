import { useState, useEffect } from 'react';
import { QrCode, User, Phone, Mail, CheckCircle } from 'lucide-react';
import { publicRegisterCustomer, getPublicCafeInfo, getPublicCafeIdFromUrl } from '../services/customerService.js';
import LoyaltyCardGenerator from '../components/LoyaltyCardGenerator.jsx';
import LoyaltyPassCard from '../components/loyalty/LoyaltyPassCard.jsx';
import GoogleWalletButton from '../components/GoogleWalletButton.jsx';
import Swal from 'sweetalert2';

export default function CustomerRegistration() {
  const [formData, setFormData] = useState({
    nombre: '',
    telefono: '',
    email: ''
  });
  const [loading, setLoading] = useState(false);
  const [registeredCard, setRegisteredCard] = useState(null);
  const [generatedCardImage, setGeneratedCardImage] = useState(null);
  const [businessName, setBusinessName] = useState('Mi Cafetería');
  const [program, setProgram] = useState({ programName: null, rewardProduct: null });
  const [cardFile, setCardFile] = useState(null);
  const [cardBlobUrl, setCardBlobUrl] = useState(null);
  const [showSaveModal, setShowSaveModal] = useState(false);

  const [cafeId] = useState(() => getPublicCafeIdFromUrl());

  useEffect(() => {
    // Nombre de la cafetería del enlace QR (el cliente no tiene sesión ni localStorage del POS)
    if (!cafeId) return;
    getPublicCafeInfo(cafeId)
      .then(res => {
        if (res?.success && res.data?.businessName) setBusinessName(res.data.businessName);
        if (res?.success) setProgram({ programName: res.data?.programName || null, rewardProduct: res.data?.rewardProduct || null });
      })
      .catch(() => {});
  }, [cafeId]);

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!cafeId) {
      Swal.fire('Enlace inválido', 'Escanea el QR de registro que está en la cafetería.', 'error');
      return;
    }

    if (!formData.nombre.trim() || !formData.telefono.trim()) {
      Swal.fire('Error', 'Nombre y teléfono son requeridos', 'warning');
      return;
    }

    const telefono = formData.telefono.replace(/\D/g, '');
    if (telefono.length < 10) {
      Swal.fire('Teléfono incompleto', 'Escribe tu número a 10 dígitos.', 'warning');
      return;
    }

    try {
      setLoading(true);
      const response = await publicRegisterCustomer({ ...formData, telefono }, cafeId);

      if (response.success) {
        const card = response.data.loyaltyCard;
        const c = card.customer || response.data.customer || {};
        // La tarjeta necesita nombre y teléfono para dibujarse (sin ellos no hay imagen)
        setRegisteredCard({
          ...card,
          customer: { nombre: c.nombre || formData.nombre.trim(), telefono: c.telefono || telefono }
        });
        Swal.fire({
          title: response.alreadyRegistered ? 'Ya estabas registrado' : '¡Registro Exitoso!',
          text: response.alreadyRegistered
            ? 'Este teléfono ya tenía tarjeta. Aquí está para que la guardes.'
            : 'Tu tarjeta de lealtad ha sido creada',
          icon: 'success'
        });
      } else {
        Swal.fire('Error', response.message || 'Error al registrar', 'error');
      }
    } catch (error) {
      console.error('Error registering:', error);
      Swal.fire('Error', error.response?.data?.message || 'Error al registrar cliente', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Convierte el dataURL a File de forma síncrona: navigator.share debe llamarse
  // dentro del gesto del usuario (iOS lo rechaza si antes hay un await largo).
  const dataUrlToFile = (dataUrl, filename) => {
    const [header, base64] = dataUrl.split(',');
    const mime = header.match(/:(.*?);/)?.[1] || 'image/png';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new File([bytes], filename, { type: mime });
  };

  const isIOS = () =>
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  const cardFilename = (() => {
    const safeName = (registeredCard?.customer?.nombre || 'cliente')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'cliente';
    return `mi-tarjeta-lealtad-${safeName}.png`;
  })();

  // Archivo y URL blob preparados de antemano: en iOS, share() y la descarga
  // tienen que ocurrir en el mismo toque, sin conversiones de por medio.
  useEffect(() => {
    if (!generatedCardImage) return;
    const file = dataUrlToFile(generatedCardImage, cardFilename);
    const url = URL.createObjectURL(file);
    setCardFile(file);
    setCardBlobUrl(url);
    return () => URL.revokeObjectURL(url);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [generatedCardImage]);

  const canShareCard = () => {
    try {
      return !!(cardFile && navigator.canShare && navigator.canShare({ files: [cardFile] }));
    } catch {
      return false;
    }
  };

  // Hoja de compartir nativa (en iPhone trae "Guardar imagen" → Fotos)
  const shareCard = async () => {
    try {
      await navigator.share({ files: [cardFile] });
    } catch (err) {
      if (err?.name !== 'AbortError') {
        console.error('Error al compartir tarjeta:', err);
        Swal.fire('No se pudo abrir', 'Mantén presionada la tarjeta y elige "Guardar en Fotos".', 'info');
      }
    }
  };

  const downloadQR = async () => {
    if (!generatedCardImage) return;
    const filename = cardFilename;

    // iPhone: SIEMPRE abrir la pantalla de guardado (respuesta visible garantizada).
    // Ahí está la tarjeta para pulsación larga, el botón de compartir y la descarga.
    if (isIOS()) {
      setShowSaveModal(true);
      return;
    }

    // 1) Android moderno: hoja de compartir nativa
    try {
      const file = cardFile || dataUrlToFile(generatedCardImage, filename);
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file] });
        return;
      }
    } catch (err) {
      if (err?.name === 'AbortError') return; // el usuario cerró la hoja de compartir
      console.error('Error al compartir tarjeta:', err);
      // si falla, seguimos con el plan B
    }

    // 2) Escritorio / otros: descarga normal
    const link = document.createElement('a');
    link.href = generatedCardImage;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    Swal.fire({
      title: '¡Tarjeta descargada!',
      text: 'Guarda esta imagen en tu galería. Muéstrala en la cafetería para acumular sellos.',
      icon: 'success'
    });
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
      gap: '20px'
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
    info: {
      marginTop: '30px',
      paddingTop: '30px',
      borderTop: '2px solid #f0f0f0'
    },
    infoTitle: {
      fontSize: '1.1rem',
      color: '#1a1a1a',
      marginBottom: '15px'
    },
    infoList: {
      listStyle: 'none',
      padding: 0
    },
    infoItem: {
      padding: '8px 0',
      color: '#666',
      fontSize: '14px'
    },
    successContainer: {
      background: 'white',
      padding: '40px',
      borderRadius: '20px',
      maxWidth: '500px',
      width: '100%',
      boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
      textAlign: 'center'
    },
    successIcon: {
      color: '#10b981',
      marginBottom: '20px'
    },
    customerName: {
      fontSize: '1.3rem',
      color: '#667eea',
      fontWeight: '600',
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
      textTransform: 'uppercase',
      background: 'rgba(16, 185, 129, 0.2)',
      color: '#10b981'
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
    progressText: {
      textAlign: 'center',
      fontSize: '1.2rem',
      fontWeight: '600'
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
    cardPreview: {
      display: 'flex',
      justifyContent: 'center',
      marginBottom: '30px'
    },
    cardImage: {
      maxWidth: '100%',
      height: 'auto',
      borderRadius: '16px',
      boxShadow: '0 10px 30px rgba(0,0,0,0.2)'
    },
    successActions: {
      display: 'flex',
      flexDirection: 'column',
      gap: '20px'
    },
    instructions: {
      textAlign: 'left',
      color: '#666',
      fontSize: '14px',
      lineHeight: '1.8',
      padding: '20px',
      background: '#f9fafb',
      borderRadius: '8px'
    }
  };

  // Enlace sin cafetería (QR viejo o mal copiado): avisar antes de que llenen el formulario
  if (!cafeId) {
    return (
      <div style={styles.page}>
        <div style={{ ...styles.container, textAlign: 'center' }}>
          <QrCode size={48} style={styles.headerIcon} />
          <h1 style={styles.title}>Enlace incompleto</h1>
          <p style={styles.subtitle}>
            Este enlace no indica a qué cafetería perteneces. Pide al personal el código QR de registro actualizado y vuelve a escanearlo.
          </p>
        </div>
      </div>
    );
  }

  if (registeredCard) {
    return (
      <div style={styles.page}>
        <div style={styles.successContainer}>
          <div style={styles.successIcon}>
            <CheckCircle size={64} />
          </div>
          <h1>¡Tarjeta de Lealtad Creada!</h1>
          <p style={styles.customerName}>{registeredCard.customer?.nombre}</p>
          
          {/* Generador de tarjeta con diseño */}
          <LoyaltyCardGenerator
            customer={registeredCard.customer}
            qrToken={registeredCard.qr_token}
            businessName={businessName}
            stamps={registeredCard.sellos_actuales}
            required={registeredCard.sellos_requeridos}
            rewardName={program.rewardProduct}
            title={program.programName}
            onImageGenerated={setGeneratedCardImage}
          />

          <div style={{ ...styles.cardPreview, flexDirection: 'column', alignItems: 'center' }}>
            <LoyaltyPassCard
              businessName={businessName}
              title={program.programName}
              customerName={registeredCard.customer?.nombre}
              rewardName={program.rewardProduct}
              stamps={registeredCard.sellos_actuales}
              required={registeredCard.sellos_requeridos}
              qrToken={registeredCard.qr_token}
            />
          </div>

          <div style={styles.successActions}>
            <button onClick={downloadQR} style={styles.button} disabled={!generatedCardImage}>
              <QrCode size={24} /> Guardar Tarjeta en Fotos
            </button>
            {showSaveModal && (
              <div
                onClick={() => setShowSaveModal(false)}
                style={{
                  position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', zIndex: 9999,
                  display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                  padding: '20px', gap: '16px'
                }}
              >
                <p style={{ color: 'white', fontSize: '17px', textAlign: 'center', margin: 0, lineHeight: 1.5 }}>
                  <b>Mantén presionada la tarjeta</b><br />y elige <b>"Guardar en Fotos"</b>
                </p>
                <img
                  src={cardBlobUrl || generatedCardImage}
                  alt="Tarjeta de Lealtad"
                  onClick={(e) => e.stopPropagation()}
                  style={{ maxWidth: '100%', maxHeight: '60vh', borderRadius: '12px', WebkitTouchCallout: 'default', userSelect: 'auto' }}
                />
                {canShareCard() && (
                  <button
                    onClick={(e) => { e.stopPropagation(); shareCard(); }}
                    style={{ ...styles.button, fontSize: '16px', padding: '14px 24px', background: '#10b981' }}
                  >
                    Guardar en Fotos
                  </button>
                )}
                <a
                  href={cardBlobUrl || generatedCardImage}
                  download={cardFilename}
                  onClick={(e) => e.stopPropagation()}
                  style={{ ...styles.button, textDecoration: 'none', fontSize: '16px', padding: '14px 24px' }}
                >
                  Descargar archivo
                </a>
                <button
                  onClick={() => setShowSaveModal(false)}
                  style={{ background: 'none', border: 'none', color: 'white', fontSize: '16px', textDecoration: 'underline' }}
                >
                  Cerrar
                </button>
              </div>
            )}
            <GoogleWalletButton qrToken={registeredCard.qr_token} style={{ marginTop: '12px' }} />
            <p style={styles.instructions}>
              <strong>Instrucciones:</strong>
              <br />
              1. Guarda esta imagen en tu galería
              <br />
              2. Muéstrala en la cafetería para acumular sellos
              <br />
              3. Cada {registeredCard.sellos_requeridos} sellos obtienes una recompensa gratis
              <br />
              4. Para ver tu progreso, regresa e ingresa tu teléfono
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.page}>
      <div style={styles.container}>
        <div style={styles.header}>
          <QrCode size={48} style={styles.headerIcon} />
          <h1 style={styles.title}>Regístrate en el Programa de Lealtad</h1>
          <p style={styles.subtitle}>Completa tus datos para obtener tu tarjeta digital</p>
        </div>

        <form onSubmit={handleSubmit} style={styles.form}>
          <div style={styles.formGroup}>
            <label style={styles.label}>
              <User size={18} />
              Nombre Completo *
            </label>
            <input
              type="text"
              name="nombre"
              value={formData.nombre}
              onChange={handleChange}
              placeholder="Tu nombre completo"
              required
              style={styles.input}
            />
          </div>

          <div style={styles.formGroup}>
            <label style={styles.label}>
              <Phone size={18} />
              Teléfono *
            </label>
            <input
              type="tel"
              name="telefono"
              value={formData.telefono}
              onChange={handleChange}
              placeholder="Tu número de teléfono"
              required
              style={styles.input}
            />
          </div>

          <div style={styles.formGroup}>
            <label style={styles.label}>
              <Mail size={18} />
              Email (opcional)
            </label>
            <input
              type="email"
              name="email"
              value={formData.email}
              onChange={handleChange}
              placeholder="tu@email.com"
              style={styles.input}
            />
          </div>

          <button type="submit" style={styles.button} disabled={loading}>
            {loading ? 'Registrando...' : 'Crear Tarjeta de Lealtad'}
          </button>
        </form>

        <div style={styles.info}>
          <h3 style={styles.infoTitle}>¿Cómo funciona?</h3>
          <ul style={styles.infoList}>
            <li style={styles.infoItem}>📱 Escanea tu QR en cada visita</li>
            <li style={styles.infoItem}>⭐ Acumula 1 sello por compra</li>
            <li style={styles.infoItem}>🎁 Con 10 sellos obtienes una recompensa gratis</li>
            <li style={styles.infoItem}>🔄 Tu tarjeta se reinicia automáticamente</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
