import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatBusinessTime } from '../utils/dateTime.js';
import { formatCurrency } from '../utils/formatCurrency.js';
import { useTranslation, useCurrency } from '../utils/i18n/useTranslation.js';
import { useOrder } from '../context/OrderContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import Loader from '../components/common/Loader.jsx';
import { getProducts } from '../services/productService.js';
import {	getPromotions } from '../services/promotionService.js';
import { getOpenCashRegister } from '../services/cashRegisterService.js';
import { createSale } from '../services/saleService.js';
import ProductCard from '../components/pos/ProductCard.jsx';
import OrderItem from '../components/pos/OrderItem.jsx';
import OrderSummary from '../components/pos/OrderSummary.jsx';
import Modal from '../components/common/Modal.jsx';
import Toast from '../components/common/Toast.jsx';
import { Coffee, Search, DollarSign, CreditCard, Smartphone, X, Sun, Moon, LogOut, ShoppingBag, Phone } from 'lucide-react';
import api from '../services/api.js';
import { printTicket } from '../services/ticketService.js';
import { printLabels } from '../services/labelService.js';
import { cachePrintSettings } from '../utils/printUtils.js';
import { getLoyaltyConfig } from '../services/loyaltyService.js';
import { getAllConfig } from '../services/configService.js';
import { getMyClient } from '../services/clientService.js';
import { DEFAULT_CATEGORIES, getCategories } from '../utils/constants.js';
import ProductCustomizationModal from '../components/pos/ProductCustomizationModal.jsx';
import CashPaymentModal from '../components/pos/CashPaymentModal.jsx';
import DollarPaymentModal from '../components/pos/DollarPaymentModal.jsx';
import MixedPaymentModal from '../components/pos/MixedPaymentModal.jsx';
import { useToast } from '../hooks/useToast.js';
import PosLoyaltyBox, { loyaltyResultToast } from '../components/loyalty/PosLoyaltyBox.jsx';
import { isPromotionActiveNow, getPromotionStatus } from '../utils/promotionEngine.js';
import Swal from 'sweetalert2';
import './POS.css';

export default function POS() {
  const { t, language } = useTranslation();
  const currency = useCurrency(); // Force re-render on currency change
  const { items, subtotal, impuestos, total, addItem, removeItem, updateQuantity, clearOrder, recalcTotals, customerName, setCustomerName, updateItem, setPromotions: setContextPromotions, customerPhone, setCustomerPhone, loyaltyCard, setLoyaltyCard, loyaltyDiscount, setLoyaltyDiscount, loyaltyFreeProduct, setLoyaltyFreeProduct, loadCustomerLoyalty, calculateLoyaltyDiscount, promoDiscount, loyaltyReward, setLoyaltyReward, loyaltyDiscountAmount, loyaltyRewardNote } = useOrder();
  console.log('[POS] Estado de la orden - Items:', items.length, 'Subtotal:', subtotal, 'Impuestos:', impuestos, 'Total:', total);
  const { theme, toggleTheme } = useTheme();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [promotions, setPromotions] = useState([]);
  // Promociones con estado "Activa" aunque hoy no apliquen (fechas, día u horario).
  // Se listan en las categorías Promociones/Combos; las que no aplican salen apagadas.
  const [listedPromos, setListedPromos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Todas');
  const [loyaltyConfig, setLoyaltyConfig] = useState(null);
  const [customerPhoneInput, setCustomerPhoneInput] = useState('');
  const [loadingLoyalty, setLoadingLoyalty] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showCashModal, setShowCashModal] = useState(false);
  const [showDollarModal, setShowDollarModal] = useState(false);
  const [showCardTypeModal, setShowCardTypeModal] = useState(false);
  const [showMixedPaymentModal, setShowMixedPaymentModal] = useState(false);
  const [currentTipoCambio, setCurrentTipoCambio] = useState(20.00); // Valor específico para el modal actual
  const [processing, setProcessing] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [showCustomizationModal, setShowCustomizationModal] = useState(false);
  const [editingItem, setEditingItem] = useState(null); // Para edición de items existentes
  const [cashRegister, setCashRegister] = useState(null);
  const [tipoCambio, setTipoCambio] = useState(20.00);
  const [ivaRate, setIvaRate] = useState(0.16);
  const [imprimirTicket, setImprimirTicket] = useState(true);
  const [imprimirEtiquetas, setImprimirEtiquetas] = useState(true);
  const [showMobileCart, setShowMobileCart] = useState(false);
  const [businessInfo, setBusinessInfo] = useState(() => {
    try {
      const n = localStorage.getItem('businessName');
      const a = localStorage.getItem('businessAddress');
      return n || a ? { businessName: n || '', address: a || '' } : null;
    } catch { return null; }
  });
  const { toast, showToast, hideToast } = useToast();

  // Resultado del sello automático de lealtad al cobrar
  useEffect(() => {
    const onLoyalty = (e) => loyaltyResultToast(e.detail, showToast);
    window.addEventListener('loyalty:result', onLoyalty);
    return () => window.removeEventListener('loyalty:result', onLoyalty);
  }, [showToast]);

  // Log inicial para depurar
  console.log('[POS] Componente montado - tipoCambio inicial:', 20.00);
  
  // Atajos de teclado (modo POS rápido)
  useEffect(() => {
    function handleKey(e) {
      // Ignorar atajos mientras se escribe (buscador, teléfono, montos, modales con inputs)
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
      // Si hay otro modal abierto (efectivo, dólar, mixto, personalización), no interferir
      if (document.querySelector('.swal2-container')) return;
      if (e.key === 'Enter') {
        if (!showPaymentModal) {
          handleCheckout();
        }
      }
      if (e.key === 'Escape') {
        if (showPaymentModal) {
          setShowPaymentModal(false);
        } else {
          handleCancelSale();
        }
      }
      if (showPaymentModal) {
        if (e.key === '1') handlePayment('efectivo');
        if (e.key === '2') handlePayment('tarjeta');
        if (e.key === '3') handlePayment('usd');
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [showPaymentModal, items, processing]);

  const baseCategoriesRef = useRef(DEFAULT_CATEGORIES);
  const promotionsRef = useRef([]);
  const listedPromosRef = useRef([]);

  function mergeCategories(baseCats, activePromos) {
    const list = [...(baseCats || DEFAULT_CATEGORIES)];
    const hasPromotions = activePromos?.some(p => p.tipo !== 'COMBO');
    const hasCombos = activePromos?.some(p => p.tipo === 'COMBO');

    if (hasPromotions && !list.includes('Promociones')) {
      list.push('Promociones');
    }
    if (hasCombos && !list.includes('Combos')) {
      list.push('Combos');
    }
    return list;
  }

  useEffect(() => {
    loadProducts();
  }, [searchTerm, selectedCategory]);

  useEffect(() => {
    loadCategories();
    loadPromotions();
    loadCashRegister();
    loadBusinessInfo();
    loadIVA();
    loadTipoCambio();
    loadLoyaltyConfig();
  }, []);

  const loadLoyaltyConfig = async () => {
    try {
      const response = await getLoyaltyConfig();
      if (response.success) {
        setLoyaltyConfig(response.data);
      }
    } catch (error) {
      console.error('Error loading loyalty config:', error);
    }
  };


  // Escuchar cambios de promociones en tiempo real
  useEffect(() => {
    function handlePromotionsUpdate() {
      loadPromotions();
    }
    function handlePromotionsStorage(e) {
      if (e.key === 'promotions_updated_at') loadPromotions();
    }
    window.addEventListener('promotionsUpdated', handlePromotionsUpdate);
    window.addEventListener('storage', handlePromotionsStorage);
    return () => {
      window.removeEventListener('promotionsUpdated', handlePromotionsUpdate);
      window.removeEventListener('storage', handlePromotionsStorage);
    };
  }, []);

  async function loadPromotions() {
    try {
      const response = await getPromotions();
      // getPromotions() ya devuelve el array directamente (desenvuelve .data.data internamente)
      const promosData = Array.isArray(response) ? response : [];
      const activePromos = promosData.filter(p => isPromotionActiveNow(p));
      setPromotions(activePromos);
      promotionsRef.current = activePromos;

      // Enviar promociones al OrderContext
      setContextPromotions(activePromos, new Map());

      // Las categorías salen si hay promociones/combos con estado "Activa",
      // aunque hoy no apliquen (antes desaparecían por completo y no se sabía por qué).
      const listed = promosData.filter(p => p.estado === 'Activa');
      setListedPromos(listed);
      listedPromosRef.current = listed;
      setCategories(mergeCategories(baseCategoriesRef.current, listed));
    } catch (error) {
      console.error('Error al cargar promociones:', error);
      setPromotions([]);
      promotionsRef.current = [];
      setListedPromos([]);
      listedPromosRef.current = [];
    }
  }

  async function loadBusinessInfo() {
    try {
      const data = await getMyClient();
      const info = { businessName: data.businessName || '', address: data.address || '' };
      setBusinessInfo(info);
      try {
        if (info.businessName) localStorage.setItem('businessName', info.businessName);
        if (info.address) localStorage.setItem('businessAddress', info.address);
      } catch {}
    } catch {}
  }

  useEffect(() => {
    function handleBusinessUpdate() { loadBusinessInfo(); }
    function handleBusinessStorage(e) {
      if (e.key === 'business_updated_at' || e.key === 'businessName' || e.key === 'businessAddress') loadBusinessInfo();
    }
    window.addEventListener('businessUpdated', handleBusinessUpdate);
    window.addEventListener('storage', handleBusinessStorage);
    return () => {
      window.removeEventListener('businessUpdated', handleBusinessUpdate);
      window.removeEventListener('storage', handleBusinessStorage);
    };
  }, []);

  // Escuchar cambios de categorías (cuando se crea "Postre" desde Admin)
  useEffect(() => {
    function handleCategoriesUpdate() { loadCategories(); }
    function handleCategoriesStorage(e) {
      if (e.key === 'categories_updated_at') loadCategories();
    }
    window.addEventListener('categoriesUpdated', handleCategoriesUpdate);
    window.addEventListener('storage', handleCategoriesStorage);
    return () => {
      window.removeEventListener('categoriesUpdated', handleCategoriesUpdate);
      window.removeEventListener('storage', handleCategoriesStorage);
    };
  }, []);

  // Escuchar cambios de IVA en vivo
  useEffect(() => {
    function handleIVAUpdate() {
      loadIVA();
      recalcTotals();
    }
    window.addEventListener('ivaUpdated', handleIVAUpdate);
    return () => window.removeEventListener('ivaUpdated', handleIVAUpdate);
  }, []);

  // Escuchar cambios de configuración (tipo de cambio) usando localStorage (funciona entre pestañas)
  useEffect(() => {
    function handleConfigUpdate() {
      console.log('[POS] Evento configUpdated recibido, recargando tipo de cambio...');
      loadTipoCambio();
      loadLabelConfig();
    }
    
    function handleStorageChange(e) {
      if (e.key === 'config_updated_at') {
        console.log('[POS] Cambio en localStorage detectado, recargando tipo de cambio...');
        loadTipoCambio();
        loadLabelConfig();
      }
    }
    
    window.addEventListener('configUpdated', handleConfigUpdate);
    window.addEventListener('storage', handleStorageChange);
    return () => {
      window.removeEventListener('configUpdated', handleConfigUpdate);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  async function loadTipoCambio() {
    try {
      console.log('[POS] loadTipoCambio - Iniciando carga de tipo de cambio...');
      const config = await getAllConfig();
      console.log('[POS] loadTipoCambio - Respuesta completa:', config);
      const tc = config?.tipo_cambio_dolar;
      console.log('[POS] loadTipoCambio - Tipo de cambio extraído:', tc);
      if (tc) {
        const parsed = parseFloat(tc);
        console.log('[POS] loadTipoCambio - Tipo de cambio parseado:', parsed);
        setTipoCambio(parsed);
        console.log('[POS] loadTipoCambio - Estado tipoCambio actualizado a:', parsed);
      } else {
        console.warn('[POS] loadTipoCambio - No se encontró tipo_cambio_dolar en la respuesta');
      }
    } catch (error) {
      console.error('[POS] Error cargando tipo de cambio:', error);
    }
  }

  async function loadIVA() {
    // El servidor cobra SIEMPRE con el IVA configurado para la cafetería,
    // así que el POS lo toma de ahí para que lo mostrado coincida con lo cobrado.
    let rate = 0.16;
    try {
      const config = await getAllConfig();
      const serverRate = parseFloat(config?.iva_rate);
      if (Number.isFinite(serverRate) && serverRate >= 0 && serverRate < 1) {
        rate = serverRate;
      }
    } catch (e) {
      // Sin conexión: usar el último valor conocido
      const local = parseFloat(localStorage.getItem('iva_rate'));
      if (Number.isFinite(local)) rate = local;
      console.error('Error cargando IVA del servidor', e);
    }
    try { localStorage.setItem('iva_rate', String(rate)); } catch {}
    setIvaRate(rate);
    recalcTotals();
  }

  async function loadLabelConfig() {
    try {
      const config = await getAllConfig();
      const imprimirTicketConfig = config?.imprimir_ticket;
      const imprimirEtiquetasConfig = config?.imprimir_etiquetas;
      cachePrintSettings(config); // tamaño de ticket/etiqueta
      // Si no existe la clave, default true para no romper flujo existente
      setImprimirTicket(imprimirTicketConfig === undefined || imprimirTicketConfig === '1' || imprimirTicketConfig === 'true');
      setImprimirEtiquetas(imprimirEtiquetasConfig === '1' || imprimirEtiquetasConfig === 'true');
    } catch (error) {
      console.error('Error cargando configuración de etiquetas:', error);
    }
  }

  async function loadCategories() {
    try {
      setLoadingCategories(true);
      const data = await getCategories();
      baseCategoriesRef.current = data;
      setCategories(mergeCategories(data, listedPromosRef.current));
    } catch (error) {
      console.error('Error al cargar categorías:', error);
      baseCategoriesRef.current = DEFAULT_CATEGORIES;
      setCategories(mergeCategories(DEFAULT_CATEGORIES, listedPromosRef.current));
    } finally {
      setLoadingCategories(false);
    }
  }

  async function loadCashRegister() {
    try {
      console.log('[POS] Cargando caja abierta...');
      const data = await getOpenCashRegister();
      console.log('[POS] Caja recibida del servidor:', data);
      console.log('[POS] Estado de caja:', data?.estado);
      console.log('[POS] Usuario actual:', user);
      setCashRegister(data);
    } catch (error) {
      console.error('[POS] Error al cargar caja:', error);
      console.error('[POS] Detalle del error:', error.response?.data);
    }
  }

  async function loadProducts() {
    try {
      setLoading(true);

      // Si seleccionó "Promociones", mostrar promociones
      if (selectedCategory === 'Promociones') {
        const activePromos = listedPromos.filter(p => p.tipo !== 'COMBO');
        // Convertir promociones a formato similar a productos para mostrarlas como cards
        const promoProducts = activePromos.map(promo => ({
          _id: promo._id,
          id: promo._id,
          nombre: promo.nombre,
          precio: 0,
          categoria: 'Promociones',
          descripcion: `${formatTipo(promo.tipo)} - ${promo.productosParticipantes?.map(p => p.nombre).join(', ') || ''}`,
          isPromotion: true,
          promotionData: promo,
          unavailable: getPromotionStatus(promo).reason
        }));
        setProducts(promoProducts);
      } else if (selectedCategory === 'Combos') {
        // Si seleccionó "Combos", mostrar combos
        const activeCombos = listedPromos.filter(p => p.tipo === 'COMBO');
        const comboProducts = activeCombos.map(combo => ({
          _id: combo._id,
          id: combo._id,
          nombre: combo.nombre,
          precio: combo.precioCombo,
          categoria: 'Combos',
          descripcion: combo.descripcion || combo.productosCombo?.map(pc => `${pc.nombre} (x${pc.cantidad})`).join(', ') || '',
          isCombo: true,
          comboData: combo,
          unavailable: getPromotionStatus(combo).reason
        }));
        setProducts(comboProducts);
      } else {
        const category = selectedCategory === 'Todas' ? '' : selectedCategory;
        const data = await getProducts(searchTerm, category);
        setProducts(data);
      }
    } catch (error) {
      console.error('Error al cargar productos:', error);
    } finally {
      setLoading(false);
    }
  }

  function formatTipo(tipo) {
    const map = {
      'BUY_X_PAY_Y': '2x1 / X/Y',
      'PERCENTAGE_DISCOUNT': 'Descuento %',
      'FIXED_DISCOUNT': 'Descuento fijo',
      'COMBO': 'Combo'
    };
    return map[tipo] || tipo;
  }

  // Recompensa "producto gratis": si no está en la orden, se agrega igual que al tocarlo en el menú
  function addRewardProduct(productId) {
    const pid = String(productId);
    if (items.some(it => String(it.producto_id) === pid)) return true;
    const product = products.find(p => String(p._id || p.id) === pid && !p.isPromotion && !p.isCombo);
    if (!product) return false;
    handleProductClick(product);
    return true;
  }

  function handleProductClick(product) {
    // Promoción o combo que hoy no aplica: se muestra, pero no se puede agregar
    if (product.unavailable) {
      Swal.fire({
        icon: 'info',
        title: product.nombre,
        text: `No disponible en este momento: ${product.unavailable}. Puedes cambiar sus fechas, días u horario en Promociones.`,
      });
      return;
    }

    // Si es una promoción, agregar los productos participantes automáticamente
    if (product.isPromotion && product.promotionData) {
      handlePromotionClick(product.promotionData);
      return;
    }

    // Si es un combo, agregar el combo al carrito
    if (product.isCombo && product.comboData) {
      handleComboClick(product.comboData);
      return;
    }

    setSelectedProduct(product);
    setShowCustomizationModal(true);
  }

  function calcPrecioConPromo(precio, promotion) {
    if (promotion.tipo === 'BUY_X_PAY_Y') {
      // Comprar X, pagar Y → precio efectivo por unidad = precio × (Y/X)
      // Ejemplo 2x1: precio × (1/2) = precio/2 por unidad
      const factor = promotion.cantidadPagar / promotion.cantidadComprar;
      return parseFloat((precio * factor).toFixed(2));
    }
    if (promotion.tipo === 'PERCENTAGE_DISCOUNT') {
      return parseFloat((precio * (1 - promotion.descuentoPorcentaje / 100)).toFixed(2));
    }
    if (promotion.tipo === 'FIXED_DISCOUNT') {
      return Math.max(0, parseFloat((precio - promotion.descuentoFijo).toFixed(2)));
    }
    return precio;
  }

  async function handlePromotionClick(promotion) {
    try {
      const allProducts = await getProducts();
      const participantProducts = allProducts.filter(p =>
        promotion.productosParticipantes.some(pp => pp.producto_id === (p._id || p.id))
      );

      if (participantProducts.length === 0) {
        Swal.fire('Info', 'No hay productos disponibles para esta promoción', 'info');
        return;
      }

      // Para promociones BUY_X_PAY_Y, agregar productos con precio normal
      // El descuento se aplicará en el backend al momento de la venta
      // Para otros tipos de promociones, aplicar descuento inmediatamente
      for (const product of participantProducts) {
        let precioFinal = product.precio;
        let precioOriginal = product.precio;
        let promoAplicada = null;

        if (promotion.tipo === 'BUY_X_PAY_Y') {
          // No aplicar descuento en frontend para 2x1
          // El backend calculará el descuento al procesar la venta
          promoAplicada = promotion.nombre;
        } else {
          // Aplicar descuento inmediato para porcentaje y descuento fijo
          precioFinal = calcPrecioConPromo(product.precio, promotion);
          promoAplicada = promotion.nombre;
        }

        addItem({
          ...product,
          precio: precioFinal,
          precioOriginal: precioOriginal,
          promoAplicada
        }, {});
      }

      Swal.fire({
        title: '¡Promoción aplicada!',
        text: `Se agregaron ${participantProducts.length} producto(s) al carrito${promotion.tipo === 'BUY_X_PAY_Y' ? '. El descuento 2x1 se aplicará al cobrar.' : ''}`,
        icon: 'success',
        timer: 2000,
        showConfirmButton: false
      });
    } catch (error) {
      console.error('Error al aplicar promoción:', error);
      Swal.fire('Error', 'No se pudo aplicar la promoción', 'error');
    }
  }


  async function handleComboClick(combo) {
    try {
      // Obtener los productos del combo
      const allProducts = await getProducts();
      const comboProducts = [];

      for (const pc of combo.productosCombo) {
        const product = allProducts.find(p => (p._id || p.id) === pc.producto_id);
        if (product) {
          comboProducts.push({
            ...product,
            cantidadCombo: pc.cantidad
          });
        }
      }

      if (comboProducts.length === 0) {
        Swal.fire('Info', 'No hay productos disponibles para este combo', 'info');
        return;
      }

      // Agregar el combo como un item especial al carrito
      const comboItem = {
        _id: combo._id,
        id: combo._id,
        nombre: combo.nombre,
        precio: combo.precioCombo,
        categoria: 'Combos',
        isCombo: true,
        comboData: combo,
        comboProducts: comboProducts
      };

      addItem(comboItem, { isCombo: true, comboProducts });

      Swal.fire({
        title: '¡Combo agregado!',
        text: `Se agregó el combo "${combo.nombre}" al carrito`,
        icon: 'success',
        timer: 1500,
        showConfirmButton: false
      });
    } catch (error) {
      console.error('Error al agregar combo:', error);
      Swal.fire('Error', 'No se pudo agregar el combo', 'error');
    }
  }

  function handleCustomizationConfirm(customization) {
    if (editingItem) {
      // Estamos editando un item existente
      updateItem(editingItem.uniqueId, customization);
      setEditingItem(null);
    } else if (selectedProduct) {
      // Estamos agregando un nuevo producto
      addItem(selectedProduct, customization);
    }
    setShowCustomizationModal(false);
    setSelectedProduct(null);
  }

  function handleEditItem(item) {
    // No permitir editar combos - no tienen personalizaciones editables
    if (item.isCombo || item.personalizaciones?.isCombo) {
      showToast('Los combos no se pueden editar. Elimínalo y agrégalo nuevamente.', 'info');
      return;
    }

    setEditingItem(item);
    setSelectedProduct({
      id: item.producto_id,
      nombre: item.producto_nombre,
      precio: item.precio_base,
      categoria: item.categoria || '',
      descuento: item.descuento
    });
    setShowCustomizationModal(true);
  }

  function handleRemoveItem(uniqueId) {
    removeItem(uniqueId);
  }

  function handleCheckout() {
    if (!items || items.length === 0) {
      showToast(t('Agrega productos antes de cobrar'), 'info');
      return;
    }
    setShowPaymentModal(true);
  }

  async function handlePayment(method) {
    try {
      console.log('[POS] handlePayment called with method:', method);
      if (processing) return;

      if (method === 'efectivo') {
        console.log('[POS] Opening CashPaymentModal');
        setShowPaymentModal(false);
        setShowCashModal(true);
        return;
      }

      if (method === 'usd') {
        console.log('[POS] Opening DollarPaymentModal - Recargando tipo de cambio antes de abrir modal');
        console.log('[POS] Estado actual de la orden - Subtotal:', subtotal, 'Impuestos:', impuestos, 'Total:', total);
        await loadTipoCambio(); // Recargar tipo de cambio antes de abrir el modal
        const config = await getAllConfig();
        const tc = config?.tipo_cambio_dolar;
        const parsedTc = tc ? parseFloat(tc) : 20.00;
        console.log('[POS] DollarPaymentModal - Tipo de cambio cargado:', parsedTc);
        setCurrentTipoCambio(parsedTc); // Actualizar el valor específico para este modal
        console.log('[POS] Valor que se pasará al modal - Total:', total);
        setShowPaymentModal(false);
        setShowDollarModal(true);
        return;
      }

      if (method === 'tarjeta') {
        setShowPaymentModal(false);
        setShowCardTypeModal(true);
        return;
      }

      if (!cashRegister) {
        showToast(t('Debes abrir una caja antes de vender'), 'error');
        return;
      }

      if (!items || items.length === 0) {
        showToast(t('No hay productos en la orden'), 'error');
        return;
      }
      setProcessing(true);
      
      let totalUSD = null;
      if (method === 'usd') {
        totalUSD = Number((total / tipoCambio).toFixed(2));
      }

      const saleData = {
        loyalty_qr_token: loyaltyCard?.qr_token || undefined,
        loyalty_reward: loyaltyCard && loyaltyReward && loyaltyDiscountAmount > 0 ? loyaltyReward.key : undefined,
        items: items.map(item => ({
          producto_id: item.producto_id,
          cantidad: item.cantidad,
          personalizaciones: item.personalizaciones,
          // ✅ enviar precio final (incluye extras)
          precio_final: item.precio_final
        })),
        metodo_pago: method,
        total_usd: totalUSD,
        // ✅ Enviar IVA actual al backend (tiempo real)
        iva_rate: localStorage.getItem('iva_rate')
      };

      const sale = await createSale(saleData);

      // 🔥 Notificar a otras pantallas (ej: Ventas) que hay nueva venta
      window.dispatchEvent(new Event('saleCreated'));
      
      // Imprimir ticket
      if (imprimirTicket) printTicket(sale, customerName, businessInfo);
      
      // Imprimir etiquetas automáticamente si está activado
      if (imprimirEtiquetas) {
        printLabels(sale, customerName, businessInfo);
      }
      
      clearOrder();
      setCustomerName('');
      setShowPaymentModal(false);
      
      Swal.fire({
        title: '¡Venta Exitosa!',
        text: 'La venta se ha procesado correctamente.',
        icon: 'success',
        confirmButtonText: 'Aceptar',
        timer: 3000,
        timerProgressBar: true
      });
    } catch (error) {
      console.error('Error al procesar venta:', error);
      const msg = error.response?.data?.error || error.message || 'Error al procesar la venta';
      const isStock = error.response?.data?.code === 'INSUFFICIENT_STOCK' || msg.includes('Stock insuficiente');
      if (isStock) {
        Swal.fire({ icon: 'error', title: 'Sin stock suficiente', html: msg.replace(/\n/g, '<br>'), confirmButtonText: 'Ver almacén', showCancelButton: true, cancelButtonText: 'Cerrar', confirmButtonColor: '#ef4444' }).then(r => { if (r.isConfirmed) navigate('/almacen'); });
        window.dispatchEvent(new CustomEvent('stock-updated'));
      } else {
        showToast(msg, 'error');
      }
    } finally {
      setProcessing(false);
    }
  }

  async function handleDollarConfirm({ dolar_recibido, cambio_pesos, tipo_cambio, monto_dolar }) {
    try {
      console.log('[POS] handleDollarConfirm', { dolar_recibido, cambio_pesos, tipo_cambio, monto_dolar });
      if (processing) return;
      setProcessing(true);

      const saleData = {
        loyalty_qr_token: loyaltyCard?.qr_token || undefined,
        loyalty_reward: loyaltyCard && loyaltyReward && loyaltyDiscountAmount > 0 ? loyaltyReward.key : undefined,
        items: items.map(item => ({
          producto_id: item.producto_id,
          cantidad: item.cantidad,
          personalizaciones: item.personalizaciones,
          precio_final: item.precio_final
        })),
        metodo_pago: 'dolar',
        tipo_cambio,
        dolar_recibido,
        iva_rate: localStorage.getItem('iva_rate')
      };

      const sale = await createSale(saleData);
      window.dispatchEvent(new Event('saleCreated'));
      if (imprimirTicket) printTicket(sale, customerName, businessInfo);
      if (imprimirEtiquetas) {
        printLabels(sale, customerName, businessInfo);
      }
      clearOrder();
      setCustomerName('');
      setShowDollarModal(false);

      Swal.fire({
        title: '¡Venta Exitosa!',
        text: `Venta procesada: ${formatCurrency(total)} MXN = $${monto_dolar.toFixed(2)} USD`,
        icon: 'success',
        confirmButtonText: 'Aceptar',
        timer: 3000,
        timerProgressBar: true
      });
    } catch (error) {
      console.error('Error al procesar venta:', error);
      const msg = error.response?.data?.error || error.message || 'Error al procesar la venta';
      const isStock = error.response?.data?.code === 'INSUFFICIENT_STOCK' || msg.includes('Stock insuficiente');
      if (isStock) {
        Swal.fire({ icon: 'error', title: 'Sin stock suficiente', html: msg.replace(/\n/g, '<br>'), confirmButtonText: 'Ver almacén', showCancelButton: true, cancelButtonText: 'Cerrar', confirmButtonColor: '#ef4444' }).then(r => { if (r.isConfirmed) navigate('/almacen'); });
        window.dispatchEvent(new CustomEvent('stock-updated'));
      } else {
        showToast(msg, 'error');
      }
    } finally {
      setProcessing(false);
    }
  }

  async function handleCardPayment(cardType) {
    try {
      if (!cashRegister) {
        showToast('Debes abrir una caja antes de vender', 'error');
        return;
      }

      setProcessing(true);
      const saleData = {
        loyalty_qr_token: loyaltyCard?.qr_token || undefined,
        loyalty_reward: loyaltyCard && loyaltyReward && loyaltyDiscountAmount > 0 ? loyaltyReward.key : undefined,
        items: items.map(item => ({
          producto_id: item.producto_id,
          cantidad: item.cantidad,
          personalizaciones: item.personalizaciones,
          precio_final: item.precio_final
        })),
        metodo_pago: 'tarjeta',
        tipo_tarjeta: cardType,
        iva_rate: localStorage.getItem('iva_rate')
      };
      const sale = await createSale(saleData);
      window.dispatchEvent(new Event('saleCreated'));
      if (imprimirTicket) printTicket(sale, customerName, businessInfo);
      if (imprimirEtiquetas) {
        printLabels(sale, customerName, businessInfo);
      }
      clearOrder();
      setCustomerName('');
      setShowCardTypeModal(false);

      Swal.fire({
        title: '¡Venta Exitosa!',
        text: 'La venta se ha procesado correctamente.',
        icon: 'success',
        confirmButtonText: 'Aceptar',
        timer: 3000,
        timerProgressBar: true
      });
    } catch (error) {
      console.error('Error al procesar venta:', error);
      const msg = error.response?.data?.error || error.message || 'Error al procesar la venta';
      const isStock = error.response?.data?.code === 'INSUFFICIENT_STOCK' || msg.includes('Stock insuficiente');
      if (isStock) {
        Swal.fire({ icon: 'error', title: 'Sin stock suficiente', html: msg.replace(/\n/g, '<br>'), confirmButtonText: 'Ver almacén', showCancelButton: true, cancelButtonText: 'Cerrar', confirmButtonColor: '#ef4444' }).then(r => { if (r.isConfirmed) navigate('/almacen'); });
        window.dispatchEvent(new CustomEvent('stock-updated'));
      } else {
        showToast(msg, 'error');
      }
    } finally {
      setProcessing(false);
    }
  }

  async function handleMixedPayment(paymentData) {
    try {
      console.log('[POS] handleMixedPayment', paymentData);
      if (!cashRegister) {
        showToast('Debes abrir una caja antes de vender', 'error');
        return;
      }

      setProcessing(true);

      const saleData = {
        loyalty_qr_token: loyaltyCard?.qr_token || undefined,
        loyalty_reward: loyaltyCard && loyaltyReward && loyaltyDiscountAmount > 0 ? loyaltyReward.key : undefined,
        items: items.map(item => ({
          producto_id: item.producto_id,
          cantidad: item.cantidad,
          personalizaciones: item.personalizaciones,
          precio_final: item.precio_final
        })),
        metodo_pago: 'mixto',
        ...paymentData,
        iva_rate: localStorage.getItem('iva_rate')
      };

      const sale = await createSale(saleData);
      window.dispatchEvent(new Event('saleCreated'));
      if (imprimirTicket) printTicket(sale, customerName, businessInfo);
      if (imprimirEtiquetas) {
        printLabels(sale, customerName, businessInfo);
      }
      clearOrder();
      setCustomerName('');
      setShowMixedPaymentModal(false);

      Swal.fire({
        title: '¡Venta Exitosa!',
        text: 'La venta se ha procesado correctamente.',
        icon: 'success',
        confirmButtonText: 'Aceptar',
        timer: 3000,
        timerProgressBar: true
      });
    } catch (error) {
      console.error('Error al procesar venta:', error);
      const msg2 = error.response?.data?.error || error.message || 'Error al procesar la venta';
      const isStock2 = error.response?.data?.code === 'INSUFFICIENT_STOCK' || msg2.includes('Stock insuficiente');
      if (isStock2) {
        Swal.fire({ icon: 'error', title: 'Sin stock suficiente', html: msg2.replace(/\n/g, '<br>'), confirmButtonText: 'Ver almacén', showCancelButton: true, cancelButtonText: 'Cerrar', confirmButtonColor: '#ef4444' }).then(r => { if (r.isConfirmed) navigate('/almacen'); });
        window.dispatchEvent(new CustomEvent('stock-updated'));
      } else {
        showToast(msg2, 'error');
      }
    } finally {
      setProcessing(false);
    }
  }

  async function handleCashConfirm({ recibido, cambio }) {
    try {
      console.log('[POS] handleCashConfirm', { recibido, cambio });
      if (processing) return;
      setProcessing(true);

      const saleData = {
        loyalty_qr_token: loyaltyCard?.qr_token || undefined,
        loyalty_reward: loyaltyCard && loyaltyReward && loyaltyDiscountAmount > 0 ? loyaltyReward.key : undefined,
        items: items.map(item => ({
          producto_id: item.producto_id,
          cantidad: item.cantidad,
          personalizaciones: item.personalizaciones,
          precio_final: item.precio_final
        })),
        metodo_pago: 'efectivo',
        monto_recibido: recibido,
        cambio,
        iva_rate: localStorage.getItem('iva_rate')
      };

      const sale = await createSale(saleData);
      window.dispatchEvent(new Event('saleCreated'));
      if (imprimirTicket) printTicket(sale, customerName, businessInfo);
      if (imprimirEtiquetas) {
        printLabels(sale, customerName, businessInfo);
      }
      clearOrder();
      setCustomerName('');
      setShowCashModal(false);

      Swal.fire({
        title: '¡Venta Exitosa!',
        text: 'La venta se ha procesado correctamente.',
        icon: 'success',
        confirmButtonText: 'Aceptar',
        timer: 3000,
        timerProgressBar: true
      });
    } catch (error) {
      console.error('Error al procesar venta:', error);
      const msg3 = error.response?.data?.error || error.message || 'Error al procesar la venta';
      const isStock3 = error.response?.data?.code === 'INSUFFICIENT_STOCK' || msg3.includes('Stock insuficiente');
      if (isStock3) {
        Swal.fire({ icon: 'error', title: 'Sin stock suficiente', html: msg3.replace(/\n/g, '<br>'), confirmButtonText: 'Ver almacén', showCancelButton: true, cancelButtonText: 'Cerrar', confirmButtonColor: '#ef4444' }).then(r => { if (r.isConfirmed) navigate('/almacen'); });
        window.dispatchEvent(new CustomEvent('stock-updated'));
      } else {
        showToast(msg3, 'error');
      }
    } finally {
      setProcessing(false);
    }
  }

  function handleCancelSale() {
    Swal.fire({
      title: '¿Cancelar venta?',
      text: 'Se perderán los productos agregados',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, cancelar',
      cancelButtonText: 'No'
    }).then((result) => {
      if (result.isConfirmed) {
        clearOrder();
        showToast('Venta cancelada', 'info');
      }
    });
  }

  function handleClearOrder() {
    clearOrder();
    showToast('Orden vaciada', 'info');
  }

  function handleCloseCashRegister() {
    if (cashRegister) {
      navigate(`/cierre-caja/${cashRegister._id || cashRegister.id}`);
    }
  }

  const filteredProducts = products;

  return (
    <div className="pos">
      <div className="pos-left">
        <div className="pos-header">
          <div className="pos-header-left">
            <Coffee className="pos-logo" size={28} />
            <h1 className="pos-title">Coffee POS</h1>
            {cashRegister && (
              <div className="cash-register-info">
                <span className="cash-register-label">{cashRegister.nombre_caja || `Caja #${cashRegister._id || cashRegister.id}`}</span>
                <span className="cash-register-time">
                  {formatBusinessTime(cashRegister.fecha_apertura, false)}
                </span>
              </div>
            )}
          </div>
          <div className="pos-header-right">
            {/* Indicador accesible de estado */}
            <div aria-live="polite" style={{ fontSize: 12, opacity: 0.8 }}>
              {cashRegister ? 'Caja abierta' : 'Sin caja abierta'}
            </div>
            {cashRegister && (
              <button
                className="close-cash-register-btn"
                onClick={handleCloseCashRegister}
                title="Cerrar Caja"
              >
                <LogOut size={20} />
                <span>Cerrar Caja</span>
              </button>
            )}
            <button
              className="theme-toggle-btn pos-theme-toggle"
              onClick={toggleTheme}
              title={theme === 'light' ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro'}
            >
              {theme === 'light' ? <Moon size={20} /> : <Sun size={20} />}
            </button>
          </div>
        </div>
        
        <div className="pos-controls">
          <div className="search-wrapper">
            <Search className="search-icon" size={18} />
            <input
              type="text"
              placeholder="Buscar productos..."
              className="search-input"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              aria-label="Buscar productos por nombre"
              role="searchbox"
              id="product-search"
              autoFocus
            />
          </div>
          
          <div className="category-filters" role="group" aria-label="Filtros de categoría">
            {categories.map(category => (
              <button
                key={category}
                className={`category-filter ${selectedCategory === category ? 'active' : ''}`}
                onClick={() => setSelectedCategory(category)}
                aria-pressed={selectedCategory === category}
                aria-label={`Filtrar por ${category}`}
                disabled={loadingCategories}
              >
                {category}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <Loader text="Cargando productos..." />
        ) : (
          <div className="products-grid">
            {filteredProducts.map(product => (
              <ProductCard
                key={product._id || product.id}
                product={product}
                onClick={handleProductClick}
              />
            ))}
          </div>
        )}
      </div>

      <div className="pos-right">
        <div className="order-panel">
          <h2 className="order-title">Orden Actual</h2>
          
          <div className="customer-name-input" style={{ marginBottom: '15px' }}>
            <input
              type="text"
              placeholder="Nombre del cliente (para etiqueta)"
              className="form-input"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              style={{ width: '100%', padding: '10px', fontSize: '14px' }}
            />
          </div>
          <PosLoyaltyBox
            card={loyaltyCard}
            onCardChange={setLoyaltyCard}
            onCustomerName={(n) => { if (!customerName) setCustomerName(n); }}
            reward={loyaltyReward}
            onRewardChange={setLoyaltyReward}
            discountAmount={loyaltyDiscountAmount}
            rewardNote={loyaltyRewardNote}
            config={loyaltyConfig}
            onAddProduct={addRewardProduct}
            showToast={showToast}
            disabled={processing}
          />
          
          {items.length === 0 ? (
            <div className="order-empty">
              <p>No hay productos en la orden</p>
            </div>
          ) : (
            <>
              <div className="order-items">
                {items.map(item => (
                  <OrderItem
                    key={item.uniqueId}
                    item={item}
                    onRemove={handleRemoveItem}
                    onUpdateQuantity={(id, qty) => updateQuantity(id, qty)}
                    onEdit={handleEditItem}
                  />
                ))}
              </div>
              
              <OrderSummary promoDiscount={promoDiscount} loyaltyDiscountAmount={loyaltyDiscountAmount} loyaltyRewardLabel={loyaltyReward?.description}
                subtotal={subtotal}
                impuestos={impuestos}
                total={total}
                onCheckout={handleCheckout}
                onCancel={handleCancelSale}
                onClear={handleClearOrder}
                disabled={processing}
              />
              {/* Atajos de teclado accesibles */}
              <div style={{ fontSize: 11, opacity: 0.7, marginTop: 8 }}>
                Enter = Cobrar | Esc = Cancelar
              </div>
            </>
          )}
        </div>
      </div>

      {/* Mobile cart floating bar */}
      <div className="pos-mobile-cart-bar">
        <div className="pos-mobile-cart-info">
          <span className="pos-mobile-cart-count">{items.length} {items.length === 1 ? 'producto' : 'productos'}</span>
          <span className="pos-mobile-cart-total">{formatCurrency(total)}</span>
        </div>
        <button className="pos-mobile-cart-btn" onClick={() => setShowMobileCart(true)} disabled={items.length===0}>
          <ShoppingBag size={18} />
          Ver orden
          {items.length>0 && <span className="pos-mobile-cart-badge">{items.reduce((a,b)=>a+b.cantidad,0)}</span>}
        </button>
      </div>

      {/* Mobile drawer */}
      {showMobileCart && (
        <>
          <div className="pos-drawer-overlay" onClick={()=>setShowMobileCart(false)} />
          <div className="pos-drawer">
            <div className="pos-drawer-handle" />
            <div className="pos-drawer-header">
              <span className="pos-drawer-title">Orden Actual · {items.length} {items.length===1?'producto':'productos'}</span>
              <button className="pos-drawer-close" onClick={()=>setShowMobileCart(false)} aria-label="Cerrar"><X size={16} /></button>
            </div>
            <div className="pos-drawer-body">
              <div className="customer-name-input">
                <input type="text" placeholder="Nombre del cliente (para etiqueta)" className="form-input" value={customerName} onChange={(e)=>setCustomerName(e.target.value)} style={{ width:'100%', padding:'10px', fontSize:'14px' }} />
              </div>
              <PosLoyaltyBox
                card={loyaltyCard}
                onCardChange={setLoyaltyCard}
                onCustomerName={(n) => { if (!customerName) setCustomerName(n); }}
                reward={loyaltyReward}
                onRewardChange={setLoyaltyReward}
                discountAmount={loyaltyDiscountAmount}
                rewardNote={loyaltyRewardNote}
                config={loyaltyConfig}
                onAddProduct={addRewardProduct}
                showToast={showToast}
                disabled={processing}
              />
              {items.length===0 ? <div className="order-empty"><p>No hay productos en la orden</p></div> : (
                <>
                  <div className="order-items" style={{flex:'none'}}>
                    {items.map(item=>(
                      <OrderItem key={item.uniqueId} item={item} onRemove={(id)=>{handleRemoveItem(id); if(items.length<=1) setShowMobileCart(false);}} onUpdateQuantity={(id,qty)=>updateQuantity(id,qty)} onEdit={handleEditItem} />
                    ))}
                  </div>
                  <OrderSummary promoDiscount={promoDiscount} loyaltyDiscountAmount={loyaltyDiscountAmount} loyaltyRewardLabel={loyaltyReward?.description} subtotal={subtotal} impuestos={impuestos} total={total} onCheckout={()=>{setShowMobileCart(false); handleCheckout();}} onCancel={()=>{handleCancelSale(); setShowMobileCart(false);}} onClear={()=>{handleClearOrder(); setShowMobileCart(false);}} disabled={processing} />
                </>
              )}
            </div>
          </div>
        </>
      )}

      <Modal isOpen={showPaymentModal} onClose={() => setShowPaymentModal(false)} title="Seleccionar Método de Pago" size="large">
        <div className="payment-selection-modal">
          <button
            className="payment-option-btn cash"
            onClick={() => handlePayment('efectivo')}
            disabled={processing}
          >
            <DollarSign size={32} className="payment-option-icon" />
            <span className="payment-option-label">Efectivo</span>
          </button>
          <button
            className="payment-option-btn card"
            onClick={() => handlePayment('tarjeta')}
            disabled={processing}
          >
            <CreditCard size={32} className="payment-option-icon" />
            <span className="payment-option-label">Tarjeta</span>
          </button>
          <button
            className="payment-option-btn usd"
            onClick={() => handlePayment('usd')}
            disabled={processing}
            aria-label="Pagar en dólares"
          >
            <DollarSign size={32} className="payment-option-icon" />
            <span className="payment-option-label">USD</span>
          </button>
          <button
            className="payment-option-btn mixed"
            onClick={() => {
              setShowPaymentModal(false);
              setShowMixedPaymentModal(true);
            }}
            disabled={processing}
          >
            <Smartphone size={32} className="payment-option-icon" />
            <span className="payment-option-label">Pago Mixto</span>
          </button>
        </div>
      </Modal>

      <Modal
        isOpen={showCardTypeModal}
        onClose={() => setShowCardTypeModal(false)}
        title="Seleccionar Tipo de Tarjeta"
        size="medium"
      >
        <div className="payment-methods">
          <button className="payment-method" onClick={() => handleCardPayment('credito')} disabled={processing}>
            <CreditCard size={24} />
            <span>Tarjeta de Crédito</span>
          </button>
          <button className="payment-method" onClick={() => handleCardPayment('debito')} disabled={processing}>
            <CreditCard size={24} />
            <span>Tarjeta de Débito</span>
          </button>
        </div>
      </Modal>

      <CashPaymentModal
        isOpen={showCashModal}
        onClose={() => setShowCashModal(false)}
        total={total}
        onConfirm={handleCashConfirm}
      />


      <DollarPaymentModal
        isOpen={showDollarModal}
        onClose={() => setShowDollarModal(false)}
        total={total}
        tipoCambio={currentTipoCambio}
        onConfirm={handleDollarConfirm}
      />

      <MixedPaymentModal
        isOpen={showMixedPaymentModal}
        onClose={() => setShowMixedPaymentModal(false)}
        total={total}
        tipoCambio={currentTipoCambio}
        onConfirm={handleMixedPayment}
      />

      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          duration={toast.duration}
          onClose={hideToast}
        />
      )}

      <ProductCustomizationModal
        product={selectedProduct}
        isOpen={showCustomizationModal}
        onClose={() => {
          setShowCustomizationModal(false);
          setSelectedProduct(null);
          setEditingItem(null);
        }}
        onConfirm={handleCustomizationConfirm}
        existingCustomization={editingItem?.personalizaciones}
        isEdit={!!editingItem}
      />
    </div>
  );
}
