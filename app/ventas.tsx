import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
import { getProductos } from '@/services/articulosService';
import { getDepositos } from '@/services/depositosService';
import { getStockPorDeposito } from '@/services/movimientosService';
import { getPresentacionesEmpresa } from '@/services/presentacionesService';
import { convertirMonto, getTasaVigente } from '@/services/tasasService';
import {
  anularVenta,
  getResumenVentas,
  getVentas,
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
  const [depositos, setDepositos] = useState<DepositoConUbicacion[]>([]);
  const [stocks, setStocks] = useState<StockPorDeposito[]>([]);
  const [presentaciones, setPresentaciones] = useState<Presentacion[]>([]);
  const [tasaVigente, setTasaVigente] = useState<TasaVigente | null>(null);
  const [ventas, setVentas] = useState<VentaConDetalles[]>([]);
  const [resumen, setResumen] = useState<ResumenVentas | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Estado POS
  const [depositoId, setDepositoId] = useState<string>('');
  const [busquedaProd, setBusquedaProd] = useState('');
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

  const cargarTodo = useCallback(
    async (targetRango: RangoReporte, isRefresh = false) => {
      if (!empresaId) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);

      try {
        const parOrigen = moneda === 'VES' ? 'USD' : moneda;
        const { desde, hasta } = buildRangeIso(targetRango);

        const [listaProds, listaDeps, listaStocks, listaPres, tasa, listaVentas, rep] =
          await Promise.all([
            getProductos(empresaId),
            getDepositos(empresaId, { soloActivos: true }),
            getStockPorDeposito(empresaId),
            getPresentacionesEmpresa(empresaId, { soloActivas: true }).catch(
              () => [] as Presentacion[]
            ),
            getTasaVigente(empresaId, parOrigen, 'VES').catch(() => null),
            getVentas(empresaId, { limite: 60 }).catch(() => [] as VentaConDetalles[]),
            getResumenVentas(empresaId, desde, hasta).catch(() => null),
          ]);

        const prodsActivos = listaProds.filter((p) => p.activo);
        setProductos(prodsActivos);
        setDepositos(listaDeps);
        setStocks(listaStocks);
        setPresentaciones(listaPres);
        setTasaVigente(tasa);
        setVentas(listaVentas);
        setResumen(rep);

        if (listaDeps.length > 0) {
          setDepositoId((prev) =>
            listaDeps.some((d) => d.id === prev) ? prev : listaDeps[0].id
          );
        }
        if (prodsActivos.length > 0) {
          setSelectedProdId((prev) =>
            prodsActivos.some((p) => p.id === prev) ? prev : prodsActivos[0].id
          );
        }
        if (tasa) {
          setTasaInput((prev) => (prev === '1' || prev === '' ? String(tasa.tasa) : prev));
        }
      } catch (e: unknown) {
        setLoadError(
          e instanceof Error ? e.message : 'No se pudieron cargar los datos de ventas.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [empresaId, moneda]
  );

  useFocusEffect(
    useCallback(() => {
      cargarTodo(rango);
    }, [cargarTodo, rango])
  );

  const stockPorClave = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of stocks) {
      map[`${s.deposito_id}:${s.producto_id}`] = s.cantidad;
    }
    return map;
  }, [stocks]);

  const productosFiltrados = useMemo(() => {
    const term = busquedaProd.trim().toLowerCase();
    if (!term) return productos;
    return productos.filter(
      (p) =>
        p.nombre.toLowerCase().includes(term) ||
        (p.sku || '').toLowerCase().includes(term) ||
        (p.codigo_barras || '').toLowerCase().includes(term)
    );
  }, [productos, busquedaProd]);

  const productoActual = useMemo(
    () => productos.find((p) => p.id === selectedProdId) ?? null,
    [productos, selectedProdId]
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

  const handleScanVentaBarcode = (rawCode: string): { ok: boolean; message: string } => {
    const code = rawCode.trim().toUpperCase();
    if (!code) {
      return { ok: false, message: 'Código de barras vacío.' };
    }

    // 1. Buscar coincidencia exacta en presentaciones (ej. bulto / caja con código propio)
    const presMatch = presentaciones.find(
      (pr) => pr.activa && (pr.codigo_barras || '').trim().toUpperCase() === code
    );
    if (presMatch) {
      const prodDePres = productos.find((p) => p.id === presMatch.producto_id && p.activo);
      if (prodDePres) {
        const factor = presMatch.factor_conversion || 1;
        const precioUnit =
          presMatch.precio_venta !== null && presMatch.precio_venta !== undefined
            ? presMatch.precio_venta
            : Math.round(prodDePres.precio_base * factor * 100) / 100;
        const itemKey = `${prodDePres.id}:${presMatch.id}`;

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
              producto_id: prodDePres.id,
              presentacion_id: presMatch.id,
              nombre_producto: prodDePres.nombre,
              nombre_presentacion: presMatch.nombre,
              unidad_medida: prodDePres.unidad_medida,
              factor,
              cantidad: 1,
              precio_unitario_est: precioUnit,
            },
          ];
        });
        return {
          ok: true,
          message: `+1 ${prodDePres.nombre} (${presMatch.nombre}) · ${precioUnit.toFixed(2)} ${moneda}`,
        };
      }
    }

    // 2. Buscar coincidencia exacta en productos por `codigo_barras` o `sku`
    const prodMatch = productos.find(
      (p) =>
        p.activo &&
        ((p.codigo_barras || '').trim().toUpperCase() === code ||
          (p.sku || '').trim().toUpperCase() === code)
    );

    if (!prodMatch) {
      return {
        ok: false,
        message: `Código "${code}" no encontrado en tus productos activos.`,
      };
    }

    const itemKey = `${prodMatch.id}:base`;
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
          producto_id: prodMatch.id,
          presentacion_id: null,
          nombre_producto: prodMatch.nombre,
          nombre_presentacion: null,
          unidad_medida: prodMatch.unidad_medida,
          factor: 1,
          cantidad: 1,
          precio_unitario_est: prodMatch.precio_base,
        },
      ];
    });

    return {
      ok: true,
      message: `+1 ${prodMatch.nombre} · ${prodMatch.precio_base.toFixed(2)} ${moneda}`,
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
        clienteNombre: clienteNombre || null,
        clienteIdentificacion: clienteIdDoc || null,
        observaciones: observaciones || null,
      });

      setCart([]);
      setClienteNombre('');
      setClienteIdDoc('');
      setObservaciones('');
      await cargarTodo(rango, true);

      notifyMessage(
        `Venta ${res.numero_venta} registrada`,
        `Total: ${res.total.toFixed(2)} ${moneda}` +
        (moneda !== 'VES' ? `\nEquivalente: ${res.total_ves.toFixed(2)} Bs.` : '')
      );
      setActiveTab('historial');
    } catch (e: unknown) {
      setPosError(e instanceof Error ? e.message : 'No se pudo completar la venta.');
    } finally {
      setSubmitting(false);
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
    <View style={styles.screen}>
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
              Historial ({ventas.length})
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
                {productos.length === 0 || depositos.length === 0 ? (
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

                      <Text style={styles.fieldLabel}>Depósito de despacho *</Text>
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        style={styles.chipsRow}
                      >
                        {depositos.map((d) => (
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
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </ScrollView>

                      {productos.length > 5 && (
                        <Input
                          placeholder="Buscar producto por nombre o SKU..."
                          value={busquedaProd}
                          onChangeText={setBusquedaProd}
                        />
                      )}

                      <Text style={styles.fieldLabel}>Producto *</Text>
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        style={styles.chipsRow}
                      >
                        {productosFiltrados.map((p) => {
                          const disp = stockPorClave[`${depositoId}:${p.id}`] ?? 0;
                          return (
                            <TouchableOpacity
                              key={p.id}
                              style={[styles.chip, selectedProdId === p.id && styles.chipActive]}
                              onPress={() => {
                                setSelectedProdId(p.id);
                                setSelectedPresId(null);
                              }}
                            >
                              <Text
                                style={[
                                  styles.chipText,
                                  selectedProdId === p.id && styles.chipTextActive,
                                ]}
                              >
                                {p.nombre} ({p.precio_base.toFixed(2)} {moneda} · Disp: {disp})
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
                {ventas.length === 0 ? (
                  <View style={styles.emptyCard}>
                    <Ionicons name="receipt-outline" size={36} color={Colors.textSecondary} />
                    <Text style={styles.emptyTitle}>Sin ventas registradas</Text>
                    <Text style={styles.emptySubtitle}>
                      Registra tu primera venta desde la pestaña Nueva Venta.
                    </Text>
                  </View>
                ) : (
                  ventas.map((v) => {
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
                    );
                  })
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

      <BarcodeScannerModal
        visible={scannerVisible}
        mode="continuous"
        title="Escáner rápido de ventas"
        subtitle="Apunta al código de cada producto para sumarlo automáticamente a la venta."
        itemsCount={cart.reduce((acc, i) => acc + i.cantidad, 0)}
        onClose={() => setScannerVisible(false)}
        onScanned={handleScanVentaBarcode}
      />
    </View>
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
    justifyContent: 'space-between',
    alignItems: 'center',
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
