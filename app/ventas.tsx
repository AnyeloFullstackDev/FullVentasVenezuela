import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '@/context/AuthContext';
import {
  buscarProductoPorCodigoBarras,
  getProductosConStockPaginados,
} from '@/services/articulosService';
import { getDepositos } from '@/services/depositosService';
import { getStockPorDeposito } from '@/services/movimientosService';
import { getPresentacionesPorProductos } from '@/services/presentacionesService';
import {
  abrirReciboWhatsApp,
  compartirReciboTexto,
  construirReciboVentaTexto,
  exportarCsvReporte,
  generarCsvVentas,
  generarNombreArchivoCsv,
  ReciboVentaInput,
  ventaAReciboInput,
} from '@/services/reportesService';
import { formatAppError } from '@/services/networkErrors';
import { convertirMonto, getTasaVigente } from '@/services/tasasService';
import {
  anularVenta,
  exportarVentasPeriodo,
  getResumenVentas,
  getVentasPaginadas,
  METODO_PAGO_LABEL,
  METODOS_PAGO_OPCIONES,
  registrarVenta,
} from '@/services/ventasService';
import {
  DepositoConUbicacion,
  MetodoPagoVenta,
  Presentacion,
  Producto,
  ResumenVentas,
  StockPorDeposito,
  TasaVigente,
  VentaConDetalles,
} from '@/types/database.types';
import BarcodeScannerModal from '@/components/ui/BarcodeScannerModal';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { confirmAction, notifyMessage } from '@/components/ui/confirmAction';
import { Colors, Radius, Shadows } from '@/constants/colors';

type SectionTab = 'pos' | 'historial' | 'caja';
type RangoReporte = 'hoy' | '7d' | '30d';

const POS_PAGE_SIZE = 30;
const VENTAS_PAGE_SIZE = 30;

function formatCantidad(value: number): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0';
  const rounded = Math.round(n * 10000) / 10000;
  const isInt = Math.abs(rounded - Math.round(rounded)) < 1e-9;
  const fixed = isInt ? String(Math.round(rounded)) : rounded.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  const [intPart, decPart] = fixed.split('.');
  const withThousands = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decPart ? `${withThousands},${decPart}` : withThousands;
}

type CartItem = {
  key: string;
  producto_id: string;
  presentacion_id: string | null;
  nombre_producto: string;
  nombre_presentacion: string | null;
  unidad_medida: string;
  factor: number;
  cantidad: number;
  precio_unitario_est: number;
};

function parseDecimal(value: string): number {
  const normalized = value.trim().replace(',', '.');
  if (!normalized) return Number.NaN;
  return Number(normalized);
}

function formatFecha(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
}

function buildRangeIso(rango: RangoReporte): { desde: string; hasta: string } {
  const hasta = new Date();
  const desde = new Date();
  if (rango === 'hoy') {
    desde.setHours(0, 0, 0, 0);
  } else if (rango === '7d') {
    desde.setDate(desde.getDate() - 6);
    desde.setHours(0, 0, 0, 0);
  } else {
    desde.setDate(desde.getDate() - 29);
    desde.setHours(0, 0, 0, 0);
  }
  return { desde: desde.toISOString(), hasta: hasta.toISOString() };
}

export default function VentasScreen() {
  const { empresaId, empresa, rol, suscripcion } = useAuth();
  const router = useRouter();
  const isAdmin = rol === 'admin';
  const moneda = empresa?.moneda_principal || 'USD';
  const permiteEscaner = Boolean(suscripcion?.limites?.permite_escaner_barras);
  const [scannerVisible, setScannerVisible] = useState(false);

  const [activeTab, setActiveTab] = useState<SectionTab>('pos');
  const [rango, setRango] = useState<RangoReporte>('hoy');

  const [productos, setProductos] = useState<Producto[]>([]);
  const [productosCache, setProductosCache] = useState<Record<string, Producto>>({});
  const [totalProductosActivos, setTotalProductosActivos] = useState(0);
  const [hasMoreProductos, setHasMoreProductos] = useState(false);
  const [loadingMoreProductos, setLoadingMoreProductos] = useState(false);
  const [searchingProductos, setSearchingProductos] = useState(false);

  const [depositos, setDepositos] = useState<DepositoConUbicacion[]>([]);
  const [stocks, setStocks] = useState<StockPorDeposito[]>([]);
  const [presentaciones, setPresentaciones] = useState<Presentacion[]>([]);
  const [tasaVigente, setTasaVigente] = useState<TasaVigente | null>(null);

  const [ventas, setVentas] = useState<VentaConDetalles[]>([]);
  const [totalVentas, setTotalVentas] = useState(0);
  const [hasMoreVentas, setHasMoreVentas] = useState(false);
  const [loadingMoreVentas, setLoadingMoreVentas] = useState(false);
  const [resumen, setResumen] = useState<ResumenVentas | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [reciboModalData, setReciboModalData] = useState<ReciboVentaInput | null>(null);

  // Estado POS
  const [depositoId, setDepositoId] = useState<string>('');
  const [busquedaProd, setBusquedaProd] = useState('');
  const [debouncedBusquedaProd, setDebouncedBusquedaProd] = useState('');
  const [selectedProdId, setSelectedProdId] = useState<string>('');
  const [selectedPresId, setSelectedPresId] = useState<string | null>(null);
  const [cantidadInput, setCantidadInput] = useState('1');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [metodoPago, setMetodoPago] = useState<MetodoPagoVenta>('PAGO_MOVIL');
  const [tasaInput, setTasaInput] = useState('1');
  const [clienteNombre, setClienteNombre] = useState('');
  const [clienteIdDoc, setClienteIdDoc] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [posError, setPosError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const prodSearchSeqRef = useRef(0);
  const hasLoadedOnceRef = useRef(false);
  const busquedaRef = useRef('');
  const selectedProdIdRef = useRef('');

  useEffect(() => {
    selectedProdIdRef.current = selectedProdId;
  }, [selectedProdId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const clean = busquedaProd.trim();
      busquedaRef.current = clean;
      setDebouncedBusquedaProd(clean);
    }, 300);
    return () => clearTimeout(timer);
  }, [busquedaProd]);

  const cargarPaginaProductosPos = useCallback(
    async (opts: { offset: number; append: boolean; searchTerm: string; silent?: boolean }) => {
      if (!empresaId) return;
      const seq = ++prodSearchSeqRef.current;
      if (opts.append) setLoadingMoreProductos(true);
      else if (!opts.silent) setSearchingProductos(true);

      try {
        const res = await getProductosConStockPaginados(empresaId, {
          limit: POS_PAGE_SIZE,
          offset: opts.offset,
          busqueda: opts.searchTerm,
          soloActivos: true,
        });
        if (seq !== prodSearchSeqRef.current) return;

        const presBatch = await getPresentacionesPorProductos(
          empresaId,
          res.items.map((p) => p.id),
          { soloActivas: true }
        ).catch(() => [] as Presentacion[]);
        if (seq !== prodSearchSeqRef.current) return;

        setTotalProductosActivos(res.total);
        setHasMoreProductos(res.hasMore);

        setProductosCache((prev) => {
          const next = { ...prev };
          for (const p of res.items) next[p.id] = p;
          return next;
        });

        if (opts.append) {
          setProductos((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            return [...prev, ...res.items.filter((p) => !seen.has(p.id))];
          });
          setPresentaciones((prev) => {
            const seen = new Set(prev.map((pr) => pr.id));
            return [...prev, ...presBatch.filter((pr) => !seen.has(pr.id))];
          });
        } else {
          setProductos(res.items);
          setPresentaciones((prev) => {
            const seen = new Set(presBatch.map((pr) => pr.id));
            const keepSelected = prev.filter(
              (pr) => !seen.has(pr.id) && pr.producto_id === selectedProdIdRef.current
            );
            return [...presBatch, ...keepSelected];
          });
          if (res.items.length > 0) {
            setSelectedProdId((prev) =>
              prev && res.items.some((p) => p.id === prev) ? prev : res.items[0].id
            );
          }
        }
      } catch {
        // Mantener lista anterior si falla red durante búsqueda
      } finally {
        if (seq === prodSearchSeqRef.current) {
          setLoadingMoreProductos(false);
          setSearchingProductos(false);
        }
      }
    },
    [empresaId]
  );

  const cargarTodo = useCallback(
    async (targetRango: RangoReporte, isRefresh = false) => {
      if (!empresaId) return;
      if (isRefresh) setRefreshing(true);
      else if (!hasLoadedOnceRef.current) setLoading(true);
      setLoadError(null);

      try {
        const parOrigen = moneda === 'VES' ? 'USD' : moneda;
        const { desde, hasta } = buildRangeIso(targetRango);

        const [prodsRes, listaDeps, listaStocks, tasa, ventasRes, rep] =
          await Promise.all([
            getProductosConStockPaginados(empresaId, {
              limit: POS_PAGE_SIZE,
              offset: 0,
              busqueda: busquedaRef.current,
              soloActivos: true,
            }),
            getDepositos(empresaId, { soloActivos: true }),
            getStockPorDeposito(empresaId),
            getTasaVigente(empresaId, parOrigen, 'VES').catch(() => null),
            getVentasPaginadas(empresaId, { limit: VENTAS_PAGE_SIZE, offset: 0 }).catch(
              () => ({ items: [] as VentaConDetalles[], total: 0, hasMore: false })
            ),
            getResumenVentas(empresaId, desde, hasta).catch(() => null),
          ]);

        const listaPres = await getPresentacionesPorProductos(
          empresaId,
          prodsRes.items.map((p) => p.id),
          { soloActivas: true }
        ).catch(() => [] as Presentacion[]);

        setProductos(prodsRes.items);
        setTotalProductosActivos(prodsRes.total);
        setHasMoreProductos(prodsRes.hasMore);
        setProductosCache((prev) => {
          const next = { ...prev };
          for (const p of prodsRes.items) next[p.id] = p;
          return next;
        });
        setDepositos(listaDeps);
        setStocks(listaStocks);
        setPresentaciones(listaPres);
        setTasaVigente(tasa);
        setVentas(ventasRes.items);
        setTotalVentas(ventasRes.total);
        setHasMoreVentas(ventasRes.hasMore);
        setResumen(rep);
        hasLoadedOnceRef.current = true;

        if (listaDeps.length > 0) {
          setDepositoId((prev) =>
            listaDeps.some((d) => d.id === prev) ? prev : listaDeps[0].id
          );
        }
        if (prodsRes.items.length > 0) {
          setSelectedProdId((prev) =>
            prodsRes.items.some((p) => p.id === prev) ? prev : prodsRes.items[0].id
          );
        }
        if (tasa) {
          setTasaInput((prev) => (prev === '1' || prev === '' ? String(tasa.tasa) : prev));
        }
      } catch (e: unknown) {
        setLoadError(formatAppError(e, 'No se pudieron cargar los datos de ventas.'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [empresaId, moneda]
  );

  useFocusEffect(
    useCallback(() => {
      cargarTodo(rango, hasLoadedOnceRef.current);
    }, [cargarTodo, rango])
  );

  useEffect(() => {
    if (!hasLoadedOnceRef.current || !empresaId) return;
    void cargarPaginaProductosPos({
      offset: 0,
      append: false,
      searchTerm: debouncedBusquedaProd,
    });
  }, [empresaId, debouncedBusquedaProd, cargarPaginaProductosPos]);

  const handleCargarMasProductosPos = () => {
    if (loadingMoreProductos || !hasMoreProductos) return;
    void cargarPaginaProductosPos({
      offset: productos.length,
      append: true,
      searchTerm: debouncedBusquedaProd,
    });
  };

  const handleCargarMasVentas = async () => {
    if (!empresaId || loadingMoreVentas || !hasMoreVentas) return;
    setLoadingMoreVentas(true);
    try {
      const res = await getVentasPaginadas(empresaId, {
        limit: VENTAS_PAGE_SIZE,
        offset: ventas.length,
      });
      setTotalVentas(res.total);
      setHasMoreVentas(res.hasMore);
      setVentas((prev) => {
        const seen = new Set(prev.map((v) => v.id));
        return [...prev, ...res.items.filter((v) => !seen.has(v.id))];
      });
    } catch {
      notifyMessage('Error', 'No se pudieron cargar más ventas del historial.');
    } finally {
      setLoadingMoreVentas(false);
    }
  };

  const stockPorClave = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of stocks) {
      map[`${s.deposito_id}:${s.producto_id}`] = s.cantidad;
    }
    return map;
  }, [stocks]);

  const stockTotalPorProducto = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of stocks) {
      map[s.producto_id] = (map[s.producto_id] ?? 0) + s.cantidad;
    }
    return map;
  }, [stocks]);

  const handleSeleccionarProducto = (prodId: string) => {
    setSelectedProdId(prodId);
    setSelectedPresId(null);
    // Si el depósito actual no tiene stock de este producto, autoseleccionar uno que sí tenga
    const dispActual = stockPorClave[`${depositoId}:${prodId}`] ?? 0;
    if (dispActual <= 0) {
      const depositoConStock = depositos.find(
        (d) => (stockPorClave[`${d.id}:${prodId}`] ?? 0) > 0
      );
      if (depositoConStock) {
        setDepositoId(depositoConStock.id);
      }
    }
  };

  const productosFiltrados = productos;

  const productoActual = useMemo(
    () => productos.find((p) => p.id === selectedProdId) ?? productosCache[selectedProdId] ?? null,
    [productos, productosCache, selectedProdId]
  );

  const presentacionesProductoActual = useMemo(
    () => presentaciones.filter((pr) => pr.producto_id === selectedProdId),
    [presentaciones, selectedProdId]
  );

  const presentacionActual = useMemo(
    () => presentacionesProductoActual.find((pr) => pr.id === selectedPresId) ?? null,
    [presentacionesProductoActual, selectedPresId]
  );

  const tasaNumerica = useMemo(() => {
    const parsed = parseDecimal(tasaInput);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  }, [tasaInput]);

  const totalCarrito = useMemo(
    () =>
      Math.round(
        cart.reduce((acc, item) => acc + item.cantidad * item.precio_unitario_est, 0) * 100
      ) / 100,
    [cart]
  );

  const totalCarritoVes = useMemo(
    () => (moneda === 'VES' ? totalCarrito : convertirMonto(totalCarrito, tasaNumerica)),
    [moneda, totalCarrito, tasaNumerica]
  );

  const cambiarRango = async (nuevoRango: RangoReporte) => {
    setRango(nuevoRango);
    if (!empresaId) return;
    try {
      const { desde, hasta } = buildRangeIso(nuevoRango);
      const rep = await getResumenVentas(empresaId, desde, hasta);
      setResumen(rep);
    } catch {
      // Mantener resumen previo si falla red
    }
  };

  const agregarAlCarrito = () => {
    setPosError('');
    if (!productoActual) {
      setPosError('Selecciona un producto.');
      return;
    }
    const cant = parseDecimal(cantidadInput);
    if (!Number.isFinite(cant) || cant <= 0) {
      setPosError('Ingresa una cantidad mayor a cero.');
      return;
    }

    const factor = presentacionActual ? presentacionActual.factor_conversion : 1;
    const precioUnit = presentacionActual
      ? presentacionActual.precio_venta !== null && presentacionActual.precio_venta !== undefined
        ? presentacionActual.precio_venta
        : Math.round(productoActual.precio_base * factor * 100) / 100
      : productoActual.precio_base;

    const itemKey = `${productoActual.id}:${presentacionActual?.id ?? 'base'}`;

    setCart((prev) => {
      const idx = prev.findIndex((i) => i.key === itemKey);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], cantidad: copy[idx].cantidad + cant };
        return copy;
      }
      return [
        ...prev,
        {
          key: itemKey,
          producto_id: productoActual.id,
          presentacion_id: presentacionActual?.id ?? null,
          nombre_producto: productoActual.nombre,
          nombre_presentacion: presentacionActual?.nombre ?? null,
          unidad_medida: productoActual.unidad_medida,
          factor,
          cantidad: cant,
          precio_unitario_est: precioUnit,
        },
      ];
    });
    setCantidadInput('1');
  };

  const quitarDelCarrito = (key: string) => {
    setCart((prev) => prev.filter((item) => item.key !== key));
  };

  const agregarItemPorScan = (prod: Producto, pres: Presentacion | null) => {
    const factor = pres ? pres.factor_conversion || 1 : 1;
    const precioUnit = pres
      ? pres.precio_venta !== null && pres.precio_venta !== undefined
        ? pres.precio_venta
        : Math.round(prod.precio_base * factor * 100) / 100
      : prod.precio_base;
    const itemKey = `${prod.id}:${pres ? pres.id : 'base'}`;

    setProductosCache((prev) => (prev[prod.id] ? prev : { ...prev, [prod.id]: prod }));
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.key === itemKey);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], cantidad: copy[idx].cantidad + 1 };
        return copy;
      }
      return [
        ...prev,
        {
          key: itemKey,
          producto_id: prod.id,
          presentacion_id: pres?.id ?? null,
          nombre_producto: prod.nombre,
          nombre_presentacion: pres?.nombre ?? null,
          unidad_medida: prod.unidad_medida,
          factor,
          cantidad: 1,
          precio_unitario_est: precioUnit,
        },
      ];
    });

    return {
      ok: true,
      message: pres
        ? `+1 ${prod.nombre} (${pres.nombre}) · ${precioUnit.toFixed(2)} ${moneda}`
        : `+1 ${prod.nombre} · ${precioUnit.toFixed(2)} ${moneda}`,
    };
  };

  const handleScanVentaBarcode = async (
    rawCode: string
  ): Promise<{ ok: boolean; message: string }> => {
    const code = rawCode.trim().toUpperCase();
    if (!code) {
      return { ok: false, message: 'Código de barras vacío.' };
    }

    // 1. Búsqueda instantánea en memoria (presentaciones / productos del lote actual)
    const presMatch = presentaciones.find(
      (pr) => pr.activa && (pr.codigo_barras || '').trim().toUpperCase() === code
    );
    if (presMatch) {
      const prodDePres =
        productos.find((p) => p.id === presMatch.producto_id && p.activo) ||
        productosCache[presMatch.producto_id];
      if (prodDePres && prodDePres.activo) {
        return agregarItemPorScan(prodDePres, presMatch);
      }
    }

    const prodMatch = productos.find(
      (p) =>
        p.activo &&
        ((p.codigo_barras || '').trim().toUpperCase() === code ||
          (p.sku || '').trim().toUpperCase() === code)
    );
    if (prodMatch) {
      return agregarItemPorScan(prodMatch, null);
    }

    // 2. Fallback en servidor para tiendas grandes (artículo #1.001 - #50.000)
    if (empresaId) {
      try {
        const remoto = await buscarProductoPorCodigoBarras(empresaId, code);
        if (remoto) {
          return agregarItemPorScan(remoto.producto, remoto.presentacion);
        }
      } catch {
        return {
          ok: false,
          message: `No se pudo consultar el código "${code}". Revisa tu conexión.`,
        };
      }
    }

    return {
      ok: false,
      message: `Código "${code}" no encontrado en tus productos activos.`,
    };
  };

  const handleAbrirEscanerVenta = () => {
    if (!permiteEscaner) {
      confirmAction({
        title: 'Escáner no disponible',
        message:
          'Tu plan actual no tiene activo el escáner de código de barras o tu suscripción venció. ¿Deseas ver los planes disponibles?',
        confirmText: 'Ver planes',
        cancelText: 'Cerrar',
        onConfirm: () => {
          router.push('/planes');
        },
      });
      return;
    }
    setScannerVisible(true);
  };

  const handleCobrarVenta = async () => {
    if (!empresaId) return;
    if (!depositoId) {
      setPosError('Selecciona un depósito para despachar la venta.');
      return;
    }
    if (cart.length === 0) {
      setPosError('Agrega al menos un producto a la venta.');
      return;
    }
    const tasaNum = parseDecimal(tasaInput);
    if (!Number.isFinite(tasaNum) || tasaNum <= 0) {
      setPosError('Indica una tasa de cambio válida mayor a cero.');
      return;
    }

    const itemsSnapshot = cart.map((item) => ({
      nombre_producto: item.nombre_producto,
      nombre_presentacion: item.nombre_presentacion,
      unidad_medida: item.unidad_medida,
      cantidad: item.cantidad,
      precio_unitario: item.precio_unitario_est,
      subtotal: Math.round(item.cantidad * item.precio_unitario_est * 100) / 100,
    }));
    const depositoActual = depositos.find((d) => d.id === depositoId) ?? null;
    const clienteNombreSnap = clienteNombre.trim() || null;
    const clienteIdSnap = clienteIdDoc.trim() || null;
    const obsSnap = observaciones.trim() || null;

    setPosError('');
    setSubmitting(true);
    try {
      const res = await registrarVenta({
        empresaId,
        depositoId,
        metodoPago,
        items: cart.map((i) => ({
          producto_id: i.producto_id,
          presentacion_id: i.presentacion_id,
          cantidad: i.cantidad,
        })),
        tasaCambioUsada: tasaNum,
        clienteNombre: clienteNombreSnap,
        clienteIdentificacion: clienteIdSnap,
        observaciones: obsSnap,
      });

      setCart([]);
      setClienteNombre('');
      setClienteIdDoc('');
      setObservaciones('');
      await cargarTodo(rango, true);

      setReciboModalData({
        numero_venta: res.numero_venta,
        fecha_iso: new Date().toISOString(),
        metodo_pago: metodoPago,
        moneda,
        tasa_cambio_usada: tasaNum,
        total: res.total,
        total_ves: res.total_ves,
        deposito_nombre: depositoActual?.nombre ?? null,
        cliente_nombre: clienteNombreSnap,
        cliente_identificacion: clienteIdSnap,
        observaciones: obsSnap,
        estado: 'COMPLETADA',
        items: itemsSnapshot,
      });
    } catch (e: unknown) {
      setPosError(e instanceof Error ? e.message : 'No se pudo completar la venta.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEnviarReciboWhatsApp = async (recibo: ReciboVentaInput) => {
    try {
      const texto = construirReciboVentaTexto({ empresa, venta: recibo });
      await abrirReciboWhatsApp(texto);
    } catch (e: unknown) {
      notifyMessage(
        'WhatsApp no disponible',
        e instanceof Error ? e.message : 'No se pudo abrir WhatsApp en este dispositivo.'
      );
    }
  };

  const handleCompartirRecibo = async (recibo: ReciboVentaInput) => {
    try {
      const texto = construirReciboVentaTexto({ empresa, venta: recibo });
      const res = await compartirReciboTexto(texto, `Recibo ${recibo.numero_venta}`);
      if (res === 'copied') {
        notifyMessage('Recibo copiado', 'El recibo se copió al portapapeles para pegarlo donde desees.');
      }
    } catch (e: unknown) {
      notifyMessage(
        'Error',
        e instanceof Error ? e.message : 'No se pudo compartir el recibo.'
      );
    }
  };

  const handleExportarVentasCsv = async (targetRango: RangoReporte) => {
    if (!empresaId || exportingCsv) return;
    setExportingCsv(true);
    try {
      const { desde, hasta } = buildRangeIso(targetRango);
      const lista = await exportarVentasPeriodo(empresaId, desde, hasta);
      if (lista.length === 0) {
        notifyMessage('Sin ventas', 'No hay ventas registradas en el período seleccionado.');
        return;
      }
      const csv = generarCsvVentas({ ventas: lista, moneda });
      const etiqueta = targetRango === 'hoy' ? 'hoy' : targetRango;
      const filename = generarNombreArchivoCsv(`ventas_${etiqueta}`, empresa?.nombre);
      const result = await exportarCsvReporte({
        filename,
        content: csv,
        title: `Reporte de ventas (${etiqueta} · ${lista.length} registros)`,
      });
      if (result === 'downloaded') {
        notifyMessage(
          'Reporte descargado',
          `Se exportaron ${lista.length} ventas a ${filename} (compatible con Excel).`
        );
      }
    } catch (e: unknown) {
      notifyMessage(
        'Error al exportar',
        e instanceof Error ? e.message : 'No se pudo generar el reporte de ventas.'
      );
    } finally {
      setExportingCsv(false);
    }
  };

  const handleAnularVenta = (venta: VentaConDetalles) => {
    if (!empresaId) return;
    confirmAction({
      title: `Anular ${venta.numero_venta}`,
      message:
        'La venta quedará marcada como ANULADA y se reintegrará automáticamente todo el stock al depósito origen. ¿Deseas continuar?',
      confirmText: 'Anular y reintegrar',
      destructive: true,
      onConfirm: async () => {
        try {
          await anularVenta(empresaId, venta.id, 'Anulada desde panel de ventas');
          await cargarTodo(rango, true);
          notifyMessage(
            'Venta anulada',
            `${venta.numero_venta} fue anulada y el stock se reintegró correctamente.`
          );
        } catch (e: unknown) {
          notifyMessage(
            'Error',
            e instanceof Error ? e.message : 'No se pudo anular la venta.'
          );
        }
      },
    });
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 80}
    >
      {/* Selector superior */}
      <View style={styles.topBar}>
        <View style={styles.segmentContainer}>
          <TouchableOpacity
            style={[styles.segmentBtn, activeTab === 'pos' && styles.segmentBtnActive]}
            onPress={() => setActiveTab('pos')}
          >
            <Text style={[styles.segmentText, activeTab === 'pos' && styles.segmentTextActive]}>
              Nueva Venta
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.segmentBtn, activeTab === 'historial' && styles.segmentBtnActive]}
            onPress={() => setActiveTab('historial')}
          >
            <Text
              style={[styles.segmentText, activeTab === 'historial' && styles.segmentTextActive]}
            >
              Historial ({totalVentas})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.segmentBtn, activeTab === 'caja' && styles.segmentBtnActive]}
            onPress={() => setActiveTab('caja')}
          >
            <Text style={[styles.segmentText, activeTab === 'caja' && styles.segmentTextActive]}>
              Caja
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={Colors.primary} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => cargarTodo(rango, true)}
              tintColor={Colors.primary}
            />
          }
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.container}>
            {loadError ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{loadError}</Text>
              </View>
            ) : null}

            {/* VISTA 1: NUEVA VENTA (POS) */}
            {activeTab === 'pos' && (
              <>
                {totalProductosActivos === 0 && !busquedaProd.trim() || depositos.length === 0 ? (
                  <View style={styles.emptyCard}>
                    <Ionicons name="cart-outline" size={36} color={Colors.textSecondary} />
                    <Text style={styles.emptyTitle}>Configuración previa requerida</Text>
                    <Text style={styles.emptySubtitle}>
                      Necesitas al menos un producto activo y un depósito activo con existencias
                      para registrar ventas.
                    </Text>
                  </View>
                ) : (
                  <>
                    {/* Selector de depósito y producto */}
                    <View style={styles.card}>
                      <View style={styles.cardHeadingRow}>
                        <Text style={styles.cardHeading}>1. Seleccionar productos</Text>
                        <TouchableOpacity
                          style={[
                            styles.scanVentaBtn,
                            !permiteEscaner && styles.scanVentaBtnLocked,
                          ]}
                          onPress={handleAbrirEscanerVenta}
                          activeOpacity={0.85}
                        >
                          <Ionicons
                            name={permiteEscaner ? 'barcode-outline' : 'lock-closed-outline'}
                            size={16}
                            color={permiteEscaner ? '#FFFFFF' : Colors.textSecondary}
                          />
                          <Text
                            style={[
                              styles.scanVentaBtnText,
                              !permiteEscaner && styles.scanVentaBtnTextLocked,
                            ]}
                          >
                            {permiteEscaner ? 'Escanear' : 'Escanear (Pro)'}
                          </Text>
                        </TouchableOpacity>
                      </View>

                      <Input
                        placeholder="Buscar producto por nombre, SKU o código de barras..."
                        value={busquedaProd}
                        onChangeText={setBusquedaProd}
                      />

                      <View style={styles.posMetaRow}>
                        <Text style={styles.fieldLabel}>
                          Producto * ({productosFiltrados.length} de {totalProductosActivos})
                        </Text>
                        {searchingProductos ? (
                          <ActivityIndicator size="small" color={Colors.primary} />
                        ) : null}
                      </View>
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        style={styles.chipsRow}
                      >
                        {productosFiltrados.length === 0 ? (
                          <Text style={styles.emptyInline}>
                            Sin resultados para &quot;{busquedaProd.trim()}&quot;.
                          </Text>
                        ) : (
                          productosFiltrados.map((p) => {
                            const dispTotal = stockTotalPorProducto[p.id] ?? 0;
                            return (
                              <TouchableOpacity
                                key={p.id}
                                style={[styles.chip, selectedProdId === p.id && styles.chipActive]}
                                onPress={() => handleSeleccionarProducto(p.id)}
                              >
                                <Text
                                  style={[
                                    styles.chipText,
                                    selectedProdId === p.id && styles.chipTextActive,
                                  ]}
                                >
                                  {p.nombre} ({p.precio_base.toFixed(2)} {moneda} · Total: {formatCantidad(dispTotal)})
                                </Text>
                              </TouchableOpacity>
                            );
                          })
                        )}
                        {hasMoreProductos && (
                          <TouchableOpacity
                            style={styles.loadMoreChip}
                            onPress={handleCargarMasProductosPos}
                            disabled={loadingMoreProductos}
                          >
                            <Text style={styles.loadMoreChipText}>
                              {loadingMoreProductos ? 'Cargando...' : '+ Cargar más'}
                            </Text>
                          </TouchableOpacity>
                        )}
                      </ScrollView>

                      <Text style={styles.fieldLabel}>
                        Depósito de despacho *{productoActual ? ` (${productoActual.nombre})` : ''}
                      </Text>
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        style={styles.chipsRow}
                      >
                        {depositos.map((d) => {
                          const dispDep = selectedProdId
                            ? stockPorClave[`${d.id}:${selectedProdId}`] ?? 0
                            : null;
                          return (
                            <TouchableOpacity
                              key={d.id}
                              style={[styles.chip, depositoId === d.id && styles.chipActive]}
                              onPress={() => setDepositoId(d.id)}
                            >
                              <Text
                                style={[
                                  styles.chipText,
                                  depositoId === d.id && styles.chipTextActive,
                                ]}
                              >
                                {d.nombre}
                                {dispDep !== null ? ` (Disp: ${formatCantidad(dispDep)})` : ''}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </ScrollView>

                      {presentacionesProductoActual.length > 0 && (
                        <>
                          <Text style={styles.fieldLabel}>Presentación</Text>
                          <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            style={styles.chipsRow}
                          >
                            <TouchableOpacity
                              style={[styles.chip, selectedPresId === null && styles.chipActive]}
                              onPress={() => setSelectedPresId(null)}
                            >
                              <Text
                                style={[
                                  styles.chipText,
                                  selectedPresId === null && styles.chipTextActive,
                                ]}
                              >
                                Unidad base ({productoActual?.unidad_medida || 'UND'})
                              </Text>
                            </TouchableOpacity>
                            {presentacionesProductoActual.map((pr) => (
                              <TouchableOpacity
                                key={pr.id}
                                style={[
                                  styles.chip,
                                  selectedPresId === pr.id && styles.chipActive,
                                ]}
                                onPress={() => setSelectedPresId(pr.id)}
                              >
                                <Text
                                  style={[
                                    styles.chipText,
                                    selectedPresId === pr.id && styles.chipTextActive,
                                  ]}
                                >
                                  {pr.nombre} (×{pr.factor_conversion})
                                </Text>
                              </TouchableOpacity>
                            ))}
                          </ScrollView>
                        </>
                      )}

                      <Input
                        label="Cantidad *"
                        placeholder="Ej: 1"
                        value={cantidadInput}
                        onChangeText={setCantidadInput}
                        keyboardType="decimal-pad"
                      />

                      <Button
                        title="+ Agregar a la venta"
                        variant="secondary"
                        onPress={agregarAlCarrito}
                      />
                    </View>

                    {/* Detalle de la venta */}
                    <View style={styles.card}>
                      <Text style={styles.cardHeading}>2. Detalle de la venta ({cart.length})</Text>
                      {cart.length === 0 ? (
                        <Text style={styles.emptyInline}>
                          Aún no has agregado productos a esta venta.
                        </Text>
                      ) : (
                        <>
                          {cart.map((item) => (
                            <View key={item.key} style={styles.cartRow}>
                              <View style={styles.cartInfo}>
                                <Text style={styles.cartTitle}>{item.nombre_producto}</Text>
                                <Text style={styles.cartMeta}>
                                  {item.cantidad} ×{' '}
                                  {item.nombre_presentacion
                                    ? `${item.nombre_presentacion} (${item.cantidad * item.factor} ${item.unidad_medida})`
                                    : item.unidad_medida}{' '}
                                  · {item.precio_unitario_est.toFixed(2)} {moneda}
                                </Text>
                              </View>
                              <Text style={styles.cartSubtotal}>
                                {(item.cantidad * item.precio_unitario_est).toFixed(2)}
                              </Text>
                              <TouchableOpacity
                                onPress={() => quitarDelCarrito(item.key)}
                                style={styles.removeBtn}
                              >
                                <Ionicons name="close-circle-outline" size={20} color={Colors.danger} />
                              </TouchableOpacity>
                            </View>
                          ))}

                          <View style={styles.totalsBox}>
                            <View style={styles.totalRow}>
                              <Text style={styles.totalLabel}>Total ({moneda}):</Text>
                              <Text style={styles.totalMain}>
                                {totalCarrito.toFixed(2)} {moneda}
                              </Text>
                            </View>
                            {moneda !== 'VES' && (
                              <View style={styles.totalRow}>
                                <Text style={styles.totalLabel}>Equivalente estimado (Bs.):</Text>
                                <Text style={styles.totalSecondary}>
                                  {totalCarritoVes.toFixed(2)} Bs.
                                </Text>
                              </View>
                            )}
                          </View>
                        </>
                      )}
                    </View>

                    {/* Pago y Cliente */}
                    <View style={styles.card}>
                      <Text style={styles.cardHeading}>3. Pago y datos del cliente</Text>

                      <Text style={styles.fieldLabel}>Método de pago *</Text>
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        style={styles.chipsRow}
                      >
                        {METODOS_PAGO_OPCIONES.map((m) => (
                          <TouchableOpacity
                            key={m.codigo}
                            style={[styles.chip, metodoPago === m.codigo && styles.chipActive]}
                            onPress={() => setMetodoPago(m.codigo)}
                          >
                            <Text
                              style={[
                                styles.chipText,
                                metodoPago === m.codigo && styles.chipTextActive,
                              ]}
                            >
                              {m.label}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </ScrollView>

                      <Input
                        label={
                          tasaVigente
                            ? `Tasa de cambio (${tasaVigente.moneda_origen} → ${tasaVigente.moneda_destino})`
                            : 'Tasa de cambio'
                        }
                        placeholder="1"
                        value={tasaInput}
                        onChangeText={setTasaInput}
                        keyboardType="decimal-pad"
                      />

                      <Input
                        label="Cliente (opcional)"
                        placeholder="Ej: María Pérez"
                        value={clienteNombre}
                        onChangeText={setClienteNombre}
                      />

                      <Input
                        label="CI / RIF (opcional)"
                        placeholder="Ej: V-18500123"
                        value={clienteIdDoc}
                        onChangeText={setClienteIdDoc}
                        autoCapitalize="characters"
                      />

                      <Input
                        label="Observaciones (opcional)"
                        placeholder="Referencia de pago móvil o nota"
                        value={observaciones}
                        onChangeText={setObservaciones}
                      />

                      {posError ? (
                        <View style={styles.errorBox}>
                          <Text style={styles.errorText}>{posError}</Text>
                        </View>
                      ) : null}

                      <Button
                        title={`Cobrar ${totalCarrito.toFixed(2)} ${moneda}`}
                        onPress={handleCobrarVenta}
                        loading={submitting}
                        disabled={cart.length === 0}
                      />
                    </View>
                  </>
                )}
              </>
            )}

            {/* VISTA 2: HISTORIAL DE VENTAS */}
            {activeTab === 'historial' && (
              <>
                {isAdmin && ventas.length > 0 && (
                  <View style={styles.exportHeaderRow}>
                    <Text style={styles.exportHeaderMeta}>
                      Mostrando {ventas.length} de {totalVentas} venta(s)
                    </Text>
                    <TouchableOpacity
                      style={[styles.exportChipBtn, exportingCsv && styles.btnDisabled]}
                      onPress={() => handleExportarVentasCsv('30d')}
                      disabled={exportingCsv}
                    >
                      {exportingCsv ? (
                        <ActivityIndicator size="small" color={Colors.primary} />
                      ) : (
                        <Ionicons name="download-outline" size={15} color={Colors.primary} />
                      )}
                      <Text style={styles.exportChipText}>
                        {exportingCsv ? 'Exportando...' : 'Excel / CSV (30d)'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                {ventas.length === 0 ? (
                  <View style={styles.emptyCard}>
                    <Ionicons name="receipt-outline" size={36} color={Colors.textSecondary} />
                    <Text style={styles.emptyTitle}>Sin ventas registradas</Text>
                    <Text style={styles.emptySubtitle}>
                      Registra tu primera venta desde la pestaña Nueva Venta.
                    </Text>
                  </View>
                ) : (
                  <>
                    {ventas.map((v) => {
                      const anulada = v.estado === 'ANULADA';
                      return (
                        <View
                          key={v.id}
                          style={[styles.card, anulada && styles.cardAnulada]}
                        >
                          <View style={styles.cardHeader}>
                            <View style={styles.flex1}>
                              <Text style={styles.saleNumber}>{v.numero_venta}</Text>
                              <Text style={styles.cardMeta}>
                                {formatFecha(v.created_at)} · {METODO_PAGO_LABEL[v.metodo_pago]}
                              </Text>
                              {v.cliente_nombre ? (
                                <Text style={styles.cardMeta}>
                                  Cliente: {v.cliente_nombre}
                                  {v.cliente_identificacion ? ` (${v.cliente_identificacion})` : ''}
                                </Text>
                              ) : null}
                            </View>
                            <View
                              style={[
                                styles.statusPill,
                                anulada ? styles.pillDanger : styles.pillSuccess,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.statusPillText,
                                  anulada ? styles.pillDangerText : styles.pillSuccessText,
                                ]}
                              >
                                {anulada ? 'Anulada' : 'Completada'}
                              </Text>
                            </View>
                          </View>

                          <View style={styles.saleItemsBox}>
                            {v.detalles.map((d) => (
                              <Text key={d.id} style={styles.saleItemLine}>
                                • {d.cantidad}{' '}
                                {d.nombre_presentacion_snapshot || d.unidad_medida_snapshot} —{' '}
                                {d.nombre_producto_snapshot} ({d.subtotal.toFixed(2)} {v.moneda})
                              </Text>
                            ))}
                          </View>

                          <View style={styles.saleFooter}>
                            <View>
                              <Text style={styles.saleTotal}>
                                Total: {v.total.toFixed(2)} {v.moneda}
                              </Text>
                              {v.moneda !== 'VES' && (
                                <Text style={styles.cardMeta}>
                                  {v.total_ves.toFixed(2)} Bs. (Tasa {v.tasa_cambio_usada})
                                </Text>
                              )}
                            </View>

                            <View style={styles.saleActionsWrap}>
                              <TouchableOpacity
                                style={styles.whatsappSaleBtn}
                                onPress={() => handleEnviarReciboWhatsApp(ventaAReciboInput(v))}
                              >
                                <Ionicons name="logo-whatsapp" size={15} color="#166534" />
                                <Text style={styles.whatsappSaleText}>WhatsApp</Text>
                              </TouchableOpacity>

                              <TouchableOpacity
                                style={styles.receiptSaleBtn}
                                onPress={() => setReciboModalData(ventaAReciboInput(v))}
                              >
                                <Ionicons name="receipt-outline" size={15} color={Colors.primary} />
                                <Text style={styles.receiptSaleText}>Recibo</Text>
                              </TouchableOpacity>

                              {isAdmin && !anulada && (
                                <TouchableOpacity
                                  style={styles.cancelSaleBtn}
                                  onPress={() => handleAnularVenta(v)}
                                >
                                  <Ionicons name="arrow-undo-outline" size={15} color={Colors.danger} />
                                  <Text style={styles.cancelSaleText}>Anular</Text>
                                </TouchableOpacity>
                              )}
                            </View>
                          </View>
                        </View>
                      );
                    })}

                    {hasMoreVentas && (
                      <Button
                        title={
                          loadingMoreVentas
                            ? 'Cargando más ventas...'
                            : `Cargar más ventas (${ventas.length} / ${totalVentas})`
                        }
                        variant="outline"
                        onPress={handleCargarMasVentas}
                        loading={loadingMoreVentas}
                      />
                    )}
                  </>
                )}
              </>
            )}

            {/* VISTA 3: CAJA Y REPORTES */}
            {activeTab === 'caja' && (
              <>
                <View style={styles.rangeRow}>
                  {(
                    [
                      { key: 'hoy', label: 'Hoy' },
                      { key: '7d', label: '7 días' },
                      { key: '30d', label: '30 días' },
                    ] as { key: RangoReporte; label: string }[]
                  ).map((opt) => (
                    <TouchableOpacity
                      key={opt.key}
                      style={[styles.rangeChip, rango === opt.key && styles.chipActive]}
                      onPress={() => cambiarRango(opt.key)}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          rango === opt.key && styles.chipTextActive,
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {isAdmin && (
                  <View style={styles.cajaExportWrap}>
                    <Button
                      title={
                        exportingCsv
                          ? 'Generando Excel / CSV...'
                          : `Exportar ventas (${rango === 'hoy' ? 'Hoy' : rango}) a Excel / CSV`
                      }
                      variant="outline"
                      onPress={() => handleExportarVentasCsv(rango)}
                      loading={exportingCsv}
                    />
                  </View>
                )}

                {resumen ? (
                  <>
                    <View style={styles.kpiGrid}>
                      <View style={styles.kpiCard}>
                        <Text style={styles.kpiLabel}>Vendido ({moneda})</Text>
                        <Text style={styles.kpiValuePrimary}>
                          {resumen.total_vendido.toFixed(2)}
                        </Text>
                      </View>
                      <View style={styles.kpiCard}>
                        <Text style={styles.kpiLabel}>Equivalente Bs.</Text>
                        <Text style={styles.kpiValue}>{resumen.total_ves.toFixed(2)}</Text>
                      </View>
                    </View>

                    <View style={styles.kpiGrid}>
                      <View style={styles.kpiCard}>
                        <Text style={styles.kpiLabel}>Ventas válidas</Text>
                        <Text style={styles.kpiValue}>{resumen.cantidad_ventas}</Text>
                      </View>
                      <View style={styles.kpiCard}>
                        <Text style={styles.kpiLabel}>Anuladas</Text>
                        <Text style={styles.kpiValue}>{resumen.cantidad_anuladas}</Text>
                      </View>
                    </View>

                    {resumen.margen_bruto !== null && resumen.costo_total !== null && (
                      <View style={styles.kpiGrid}>
                        <View style={styles.kpiCard}>
                          <Text style={styles.kpiLabel}>Costo ({moneda})</Text>
                          <Text style={styles.kpiValue}>{resumen.costo_total.toFixed(2)}</Text>
                        </View>
                        <View style={styles.kpiCard}>
                          <Text style={styles.kpiLabel}>Margen bruto ({moneda})</Text>
                          <Text style={styles.kpiValueSuccess}>
                            {resumen.margen_bruto.toFixed(2)}
                          </Text>
                        </View>
                      </View>
                    )}

                    <View style={styles.card}>
                      <Text style={styles.cardHeading}>Cuadre por método de pago</Text>
                      {resumen.desglose_metodos_pago.length === 0 ? (
                        <Text style={styles.emptyInline}>Sin cobros en este período.</Text>
                      ) : (
                        resumen.desglose_metodos_pago.map((m) => (
                          <View key={m.metodo_pago} style={styles.reportRow}>
                            <View>
                              <Text style={styles.reportTitle}>
                                {METODO_PAGO_LABEL[m.metodo_pago]}
                              </Text>
                              <Text style={styles.cardMeta}>{m.cantidad} venta(s)</Text>
                            </View>
                            <View style={styles.reportRight}>
                              <Text style={styles.reportAmount}>
                                {m.total.toFixed(2)} {moneda}
                              </Text>
                              {moneda !== 'VES' && (
                                <Text style={styles.cardMeta}>{m.total_ves.toFixed(2)} Bs.</Text>
                              )}
                            </View>
                          </View>
                        ))
                      )}
                    </View>

                    <View style={styles.card}>
                      <Text style={styles.cardHeading}>Top productos vendidos</Text>
                      {resumen.top_productos.length === 0 ? (
                        <Text style={styles.emptyInline}>Sin productos vendidos aún.</Text>
                      ) : (
                        resumen.top_productos.map((p) => (
                          <View key={p.producto_id} style={styles.reportRow}>
                            <View style={styles.flex1}>
                              <Text style={styles.reportTitle}>{p.nombre}</Text>
                              <Text style={styles.cardMeta}>
                                {p.unidades_base} {p.unidad_medida} vendidas
                              </Text>
                            </View>
                            <Text style={styles.reportAmount}>
                              {p.total.toFixed(2)} {moneda}
                            </Text>
                          </View>
                        ))
                      )}
                    </View>
                  </>
                ) : (
                  <View style={styles.emptyCard}>
                    <Text style={styles.emptySubtitle}>
                      No se pudo cargar el resumen de caja.
                    </Text>
                  </View>
                )}
              </>
            )}
          </View>
        </ScrollView>
      )}

      {/* Modal de Recibo / Nota de entrega compartible */}
      <Modal
        visible={Boolean(reciboModalData)}
        animationType="fade"
        transparent
        onRequestClose={() => setReciboModalData(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.reciboModalCard}>
            <View style={styles.reciboModalHeader}>
              <View style={styles.flex1}>
                <Text style={styles.reciboModalTitle}>
                  Recibo {reciboModalData?.numero_venta || ''}
                </Text>
                <Text style={styles.cardMeta}>
                  Listo para enviar al cliente por WhatsApp o compartir
                </Text>
              </View>
              <TouchableOpacity onPress={() => setReciboModalData(null)}>
                <Ionicons name="close" size={24} color={Colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.reciboPreviewBox}>
              <Text style={styles.reciboPreviewText}>
                {reciboModalData
                  ? construirReciboVentaTexto({ empresa, venta: reciboModalData })
                  : ''}
              </Text>
            </ScrollView>

            {reciboModalData && (
              <View style={styles.reciboModalActions}>
                <TouchableOpacity
                  style={styles.whatsappPrimaryBtn}
                  onPress={() => handleEnviarReciboWhatsApp(reciboModalData)}
                  activeOpacity={0.85}
                >
                  <Ionicons name="logo-whatsapp" size={18} color="#FFFFFF" />
                  <Text style={styles.whatsappPrimaryBtnText}>Enviar por WhatsApp</Text>
                </TouchableOpacity>

                <Button
                  title="Compartir / Copiar recibo"
                  variant="outline"
                  onPress={() => handleCompartirRecibo(reciboModalData)}
                />

                <Button
                  title="Cerrar"
                  variant="secondary"
                  onPress={() => setReciboModalData(null)}
                />
              </View>
            )}
          </View>
        </View>
      </Modal>

      <BarcodeScannerModal
        visible={scannerVisible}
        mode="continuous"
        title="Escáner rápido de ventas"
        subtitle="Apunta al código de cada producto para sumarlo automáticamente a la venta."
        itemsCount={cart.reduce((acc, i) => acc + i.cantidad, 0)}
        onClose={() => setScannerVisible(false)}
        onScanned={handleScanVentaBarcode}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  cardHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  scanVentaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.md,
    backgroundColor: Colors.primary,
  },
  scanVentaBtnLocked: {
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  scanVentaBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  scanVentaBtnTextLocked: {
    color: Colors.textSecondary,
  },
  topBar: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  segmentContainer: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceSubtle,
    borderRadius: Radius.md,
    padding: 4,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radius.sm,
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: Colors.primary,
  },
  segmentText: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  segmentTextActive: {
    color: Colors.onPrimary,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scroll: {
    padding: 16,
    paddingBottom: 36,
  },
  container: {
    width: '100%',
    maxWidth: 660,
    alignSelf: 'center',
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.subtle,
  },
  cardAnulada: {
    opacity: 0.78,
  },
  cardHeading: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 12,
  },
  fieldLabel: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
  },
  chipsRow: {
    marginBottom: 14,
  },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: Radius.sm,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    marginRight: 8,
  },
  chipActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  chipText: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  chipTextActive: {
    color: Colors.onPrimary,
  },
  emptyCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.subtle,
  },
  emptyTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginTop: 10,
    marginBottom: 4,
  },
  emptySubtitle: {
    color: Colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  emptyInline: {
    color: Colors.textSecondary,
    fontSize: 13,
  },
  cartRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  cartInfo: {
    flex: 1,
  },
  cartTitle: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  cartMeta: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  cartSubtotal: {
    color: Colors.primary,
    fontSize: 14,
    fontWeight: '700',
  },
  removeBtn: {
    padding: 2,
  },
  totalsBox: {
    marginTop: 12,
    backgroundColor: Colors.primarySoft,
    padding: 12,
    borderRadius: Radius.sm,
    gap: 4,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  totalLabel: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  totalMain: {
    color: Colors.primary,
    fontSize: 17,
    fontWeight: '700',
  },
  totalSecondary: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  flex1: {
    flex: 1,
  },
  saleNumber: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  cardMeta: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.sm,
    borderWidth: 1,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  pillSuccess: {
    backgroundColor: Colors.successSoft,
    borderColor: Colors.secondary,
  },
  pillSuccessText: {
    color: Colors.success,
  },
  pillDanger: {
    backgroundColor: Colors.dangerSoft,
    borderColor: Colors.danger,
  },
  pillDangerText: {
    color: Colors.danger,
  },
  saleItemsBox: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    gap: 4,
  },
  saleItemLine: {
    color: Colors.textPrimary,
    fontSize: 13,
  },
  saleFooter: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  saleActionsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  whatsappSaleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: Radius.sm,
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#86EFAC',
  },
  whatsappSaleText: {
    color: '#166534',
    fontSize: 12,
    fontWeight: '700',
  },
  receiptSaleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: Radius.sm,
    backgroundColor: Colors.primarySoft,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  receiptSaleText: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  posMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  loadMoreChip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: Radius.sm,
    backgroundColor: Colors.primarySoft,
    borderWidth: 1,
    borderColor: Colors.primary,
    marginRight: 8,
  },
  loadMoreChipText: {
    color: Colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  exportHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    gap: 8,
  },
  exportHeaderMeta: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  exportChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  exportChipText: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  btnDisabled: {
    opacity: 0.65,
  },
  cajaExportWrap: {
    marginBottom: 14,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'center',
    padding: 16,
  },
  reciboModalCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: 18,
    maxHeight: '88%',
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.modal,
  },
  reciboModalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  reciboModalTitle: {
    color: Colors.textPrimary,
    fontSize: 17,
    fontWeight: '800',
  },
  reciboPreviewBox: {
    backgroundColor: Colors.background,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
    maxHeight: 300,
    marginBottom: 14,
  },
  reciboPreviewText: {
    color: Colors.textPrimary,
    fontSize: 13,
    lineHeight: 20,
    fontFamily: 'monospace',
  },
  reciboModalActions: {
    gap: 10,
  },
  whatsappPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: Radius.md,
    backgroundColor: '#16A34A',
  },
  whatsappPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  saleTotal: {
    color: Colors.primary,
    fontSize: 15,
    fontWeight: '700',
  },
  cancelSaleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: Radius.sm,
    backgroundColor: Colors.dangerSoft,
    borderWidth: 1,
    borderColor: Colors.danger,
  },
  cancelSaleText: {
    color: Colors.danger,
    fontSize: 12,
    fontWeight: '700',
  },
  rangeRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  rangeChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  kpiGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.subtle,
  },
  kpiLabel: {
    color: Colors.textSecondary,
    fontSize: 12,
  },
  kpiValue: {
    color: Colors.textPrimary,
    fontSize: 19,
    fontWeight: '700',
    marginTop: 4,
  },
  kpiValuePrimary: {
    color: Colors.primary,
    fontSize: 19,
    fontWeight: '700',
    marginTop: 4,
  },
  kpiValueSuccess: {
    color: Colors.success,
    fontSize: 19,
    fontWeight: '700',
    marginTop: 4,
  },
  reportRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  reportTitle: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  reportRight: {
    alignItems: 'flex-end',
  },
  reportAmount: {
    color: Colors.primary,
    fontSize: 14,
    fontWeight: '700',
  },
  errorBox: {
    backgroundColor: Colors.dangerSoft,
    borderWidth: 1,
    borderColor: Colors.danger,
    borderRadius: Radius.sm,
    padding: 10,
    marginBottom: 14,
  },
  errorText: {
    color: Colors.danger,
    fontSize: 13,
    textAlign: 'center',
    fontWeight: '500',
  },
});
