import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '@/context/AuthContext';
import { usePedidosWeb } from '@/context/PedidosWebContext';
import { getDepositos } from '@/services/depositosService';
import {
  descargarComprobantePedidoWeb,
  listarPedidosWeb,
  PedidoWeb,
  resolverPedidoWeb,
} from '@/services/pedidosWebService';
import { Deposito } from '@/types/database.types';
import Button from '@/components/ui/Button';
import { confirmAction, notifyMessage } from '@/components/ui/confirmAction';
import { Colors, Radius, Shadows } from '@/constants/colors';

type FiltroEstado = 'pendiente' | 'aprobado' | 'rechazado';

const METODO_LABELS: Record<PedidoWeb['metodo_pago'], string> = {
  pago_movil: 'Pago Móvil',
  transferencia: 'Transferencia',
  binance: 'Binance Pay',
  zinli: 'Zinli',
  efectivo: 'Efectivo',
  otro: 'Otro método',
};

export default function PedidosWebScreen() {
  const { empresaId } = useAuth();
  const { realtimeVersion, refrescarPendientes } = usePedidosWeb();
  const [filtro, setFiltro] = useState<FiltroEstado>('pendiente');
  const [pedidos, setPedidos] = useState<PedidoWeb[]>([]);
  const [depositos, setDepositos] = useState<Deposito[]>([]);
  const [depositoSeleccionado, setDepositoSeleccionado] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [procesandoId, setProcesandoId] = useState<string | null>(null);

  // Visor privado de capture
  const [captureModalPedido, setCaptureModalPedido] = useState<PedidoWeb | null>(null);
  const [captureDataUrl, setCaptureDataUrl] = useState<string | null>(null);
  const [loadingCapture, setLoadingCapture] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);

  const cargar = useCallback(
    async (isRefresh = false) => {
      if (!empresaId) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const [lista, deps] = await Promise.all([
          listarPedidosWeb(empresaId, filtro),
          getDepositos(empresaId, { soloActivos: true }),
        ]);
        setPedidos(lista);
        setDepositos(deps);
        if (deps.length > 0) {
          setDepositoSeleccionado((prev) =>
            prev && deps.some((d) => d.id === prev) ? prev : deps[0].id
          );
        }
      } catch (e: unknown) {
        notifyMessage(
          'Error',
          e instanceof Error ? e.message : 'No se pudieron cargar los pedidos web.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [empresaId, filtro]
  );

  useFocusEffect(
    useCallback(() => {
      cargar();
    }, [cargar])
  );

  // Recarga en vivo cuando llega un pedido nuevo o cuando otro compañero completa uno
  useEffect(() => {
    if (realtimeVersion === 0 || !empresaId) return;
    let cancelled = false;
    void listarPedidosWeb(empresaId, filtro)
      .then((lista) => {
        if (!cancelled) setPedidos(lista);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [realtimeVersion, empresaId, filtro]);

  const abrirCapture = async (pedido: PedidoWeb) => {
    if (!empresaId) return;
    setCaptureModalPedido(pedido);
    setCaptureDataUrl(null);
    setCaptureError(null);
    setLoadingCapture(true);

    try {
      const dataUrl = await descargarComprobantePedidoWeb(empresaId, pedido.id);
      setCaptureDataUrl(dataUrl);
    } catch (e: unknown) {
      setCaptureError(
        e instanceof Error ? e.message : 'No se pudo descargar el comprobante.'
      );
    } finally {
      setLoadingCapture(false);
    }
  };

  const handleAprobar = (pedido: PedidoWeb) => {
    if (!empresaId) return;
    const depNombre =
      depositos.find((d) => d.id === depositoSeleccionado)?.nombre || 'depósito principal';

    confirmAction({
      title: `Aprobar #${pedido.codigo_pedido}`,
      message: `Se descontará automáticamente el stock de ${pedido.items.length} producto(s) desde "${depNombre}" y se actualizará tu tienda web en vivo.`,
      confirmText: 'Aprobar y descontar',
      onConfirm: async () => {
        setProcesandoId(pedido.id);
        try {
          const res = await resolverPedidoWeb({
            empresaId,
            pedidoId: pedido.id,
            accion: 'aprobar',
            depositoId: depositoSeleccionado,
          });
          if (res.idempotent_replay) {
            notifyMessage(
              'Pedido ya completado',
              res.ya_procesado_por_otro
                ? `El pedido #${pedido.codigo_pedido} ya había sido completado por otro integrante de tu equipo. No se descontó stock adicional.`
                : `El pedido #${pedido.codigo_pedido} ya estaba aprobado. No se realizó un segundo descuento.`
            );
          } else {
            notifyMessage(
              'Pedido aprobado',
              res.numero_venta
                ? `El pedido #${pedido.codigo_pedido} se registró como venta ${res.numero_venta} en Historial y Caja, y el inventario se actualizó.`
                : `El pedido #${pedido.codigo_pedido} fue aprobado y el inventario se actualizó.`
            );
          }
          await Promise.all([cargar(true), refrescarPendientes()]);
        } catch (e: unknown) {
          notifyMessage(
            'No se pudo aprobar',
            e instanceof Error ? e.message : 'Error al procesar el pedido.'
          );
        } finally {
          setProcesandoId(null);
        }
      },
    });
  };

  const handleRechazar = (pedido: PedidoWeb) => {
    if (!empresaId) return;
    confirmAction({
      title: `Rechazar #${pedido.codigo_pedido}`,
      message: 'El pedido pasará a estado rechazado sin descontar inventario.',
      confirmText: 'Rechazar',
      destructive: true,
      onConfirm: async () => {
        setProcesandoId(pedido.id);
        try {
          await resolverPedidoWeb({
            empresaId,
            pedidoId: pedido.id,
            accion: 'rechazar',
            motivoRechazo: 'Rechazado tras verificación del comercio.',
          });
          notifyMessage('Pedido rechazado', `Pedido #${pedido.codigo_pedido} marcado como rechazado.`);
          await Promise.all([cargar(true), refrescarPendientes()]);
        } catch (e: unknown) {
          notifyMessage(
            'Error',
            e instanceof Error ? e.message : 'No se pudo rechazar el pedido.'
          );
        } finally {
          setProcesandoId(null);
        }
      },
    });
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => cargar(true)}
            tintColor={Colors.primary}
          />
        }
      >
        <View style={styles.filterRow}>
          {(['pendiente', 'aprobado', 'rechazado'] as FiltroEstado[]).map((est) => (
            <TouchableOpacity
              key={est}
              style={[styles.filterChip, filtro === est && styles.filterChipActive]}
              onPress={() => setFiltro(est)}
            >
              <Text
                style={[styles.filterChipText, filtro === est && styles.filterChipTextActive]}
              >
                {est === 'pendiente'
                  ? 'Pendientes'
                  : est === 'aprobado'
                    ? 'Aprobados'
                    : 'Rechazados'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {filtro === 'pendiente' && depositos.length > 1 ? (
          <View style={styles.depBox}>
            <Text style={styles.depLabel}>Depósito para descontar al aprobar:</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.depChips}>
                {depositos.map((d) => (
                  <TouchableOpacity
                    key={d.id}
                    style={[
                      styles.depChip,
                      depositoSeleccionado === d.id && styles.depChipActive,
                    ]}
                    onPress={() => setDepositoSeleccionado(d.id)}
                  >
                    <Text
                      style={[
                        styles.depChipText,
                        depositoSeleccionado === d.id && styles.depChipTextActive,
                      ]}
                    >
                      {d.nombre}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>
          </View>
        ) : null}

        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={Colors.primary} />
          </View>
        ) : pedidos.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="receipt-outline" size={38} color={Colors.textMuted} />
            <Text style={styles.emptyTitle}>Sin pedidos en esta bandeja</Text>
            <Text style={styles.emptySubtitle}>
              Cuando un comprador envíe un pedido desde tu tienda web con su comprobante, aparecerá
              aquí de forma privada.
            </Text>
          </View>
        ) : (
          pedidos.map((ped) => {
            const busy = procesandoId === ped.id;
            return (
              <View key={ped.id} style={styles.card}>
                <View style={styles.cardHeader}>
                  <View>
                    <Text style={styles.codeTitle}>#{ped.codigo_pedido}</Text>
                    <Text style={styles.dateText}>
                      {new Date(ped.created_at).toLocaleString('es-VE')}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.badge,
                      ped.estado === 'aprobado'
                        ? styles.badgeOk
                        : ped.estado === 'rechazado'
                          ? styles.badgeDanger
                          : styles.badgePending,
                    ]}
                  >
                    <Text
                      style={[
                        styles.badgeText,
                        ped.estado === 'aprobado'
                          ? styles.badgeOkText
                          : ped.estado === 'rechazado'
                            ? styles.badgeDangerText
                            : styles.badgePendingText,
                      ]}
                    >
                      {ped.estado.toUpperCase()}
                    </Text>
                  </View>
                </View>

                <View style={styles.infoBlock}>
                  <Text style={styles.infoLine}>
                    <Text style={styles.infoBold}>Cliente: </Text>
                    {ped.cliente_nombre || 'Comprador web'}
                    {ped.cliente_telefono ? ` · ${ped.cliente_telefono}` : ''}
                  </Text>
                  <Text style={styles.infoLine}>
                    <Text style={styles.infoBold}>Pago: </Text>
                    {METODO_LABELS[ped.metodo_pago]}
                    {ped.banco_origen ? ` · ${ped.banco_origen}` : ''}
                    {ped.referencia_pago ? ` · Ref: ${ped.referencia_pago}` : ''}
                  </Text>
                </View>

                <View style={styles.itemsBox}>
                  {ped.items.map((it, idx) => (
                    <View key={`${ped.id}-${it.producto_id}-${idx}`} style={styles.itemRow}>
                      <Text style={styles.itemName} numberOfLines={1}>
                        {it.cantidad} {it.unidad_medida} × {it.nombre}
                      </Text>
                      <Text style={styles.itemSub}>
                        {Number(it.subtotal).toFixed(2)} {ped.moneda}
                      </Text>
                    </View>
                  ))}
                  <View style={styles.totalRow}>
                    <Text style={styles.totalLabel}>Total</Text>
                    <View style={styles.totalRight}>
                      <Text style={styles.totalValue}>
                        {ped.total_moneda.toFixed(2)} {ped.moneda}
                      </Text>
                      {ped.total_ves !== null ? (
                        <Text style={styles.totalBs}>
                          ≈ {ped.total_ves.toFixed(2)} Bs.
                        </Text>
                      ) : null}
                    </View>
                  </View>
                </View>

                {ped.comprobante_path ? (
                  <TouchableOpacity
                    style={styles.captureBtn}
                    onPress={() => abrirCapture(ped)}
                  >
                    <Ionicons name="image-outline" size={18} color={Colors.primary} />
                    <Text style={styles.captureBtnText}>Ver capture del comprobante (privado)</Text>
                  </TouchableOpacity>
                ) : (
                  <Text style={styles.noCaptureText}>Sin capture adjunto en este pedido.</Text>
                )}

                {ped.estado === 'pendiente' ? (
                  <View style={styles.actionsRow}>
                    <View style={styles.actionHalf}>
                      <Button
                        title="Aprobar y descontar"
                        onPress={() => handleAprobar(ped)}
                        loading={busy}
                      />
                    </View>
                    <View style={styles.actionHalf}>
                      <Button
                        title="Rechazar"
                        variant="outline"
                        onPress={() => handleRechazar(ped)}
                        disabled={busy}
                      />
                    </View>
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Modal visor privado de capture */}
      <Modal
        visible={captureModalPedido !== null}
        animationType="fade"
        transparent
        onRequestClose={() => setCaptureModalPedido(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>
                  Comprobante #{captureModalPedido?.codigo_pedido}
                </Text>
                {captureModalPedido?.referencia_pago ? (
                  <Text style={styles.modalSub}>
                    Ref: {captureModalPedido.referencia_pago}
                    {captureModalPedido.banco_origen ? ` · ${captureModalPedido.banco_origen}` : ''}
                  </Text>
                ) : null}
              </View>
              <TouchableOpacity onPress={() => setCaptureModalPedido(null)}>
                <Ionicons name="close" size={24} color={Colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {loadingCapture ? (
              <View style={styles.captureLoading}>
                <ActivityIndicator size="large" color={Colors.primary} />
                <Text style={styles.modalSub}>Descargando comprobante protegido...</Text>
              </View>
            ) : captureError ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{captureError}</Text>
              </View>
            ) : captureDataUrl ? (
              <ExpoImage
                source={{ uri: captureDataUrl }}
                style={styles.captureFullImage}
                contentFit="contain"
                cachePolicy="none"
                transition={150}
              />
            ) : null}

            <Button
              title="Cerrar visor"
              variant="outline"
              onPress={() => setCaptureModalPedido(null)}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  container: {
    padding: 16,
    paddingBottom: 36,
    maxWidth: 680,
    width: '100%',
    alignSelf: 'center',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  filterChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  filterChipActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  filterChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  filterChipTextActive: {
    color: Colors.onPrimary,
  },
  depBox: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 12,
    marginBottom: 14,
  },
  depLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textSecondary,
    marginBottom: 8,
  },
  depChips: {
    flexDirection: 'row',
    gap: 8,
  },
  depChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
  },
  depChipActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primarySoft,
  },
  depChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  depChipTextActive: {
    color: Colors.primary,
  },
  centerBox: {
    paddingVertical: 48,
    alignItems: 'center',
  },
  emptyCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 28,
    alignItems: 'center',
  },
  emptyTitle: {
    marginTop: 10,
    fontSize: 16,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  emptySubtitle: {
    marginTop: 6,
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    marginBottom: 14,
    ...Shadows.subtle,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  codeTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  dateText: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.pill,
  },
  badgePending: {
    backgroundColor: Colors.accentSoft,
  },
  badgeOk: {
    backgroundColor: Colors.successSoft,
  },
  badgeDanger: {
    backgroundColor: Colors.dangerSoft,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  badgePendingText: {
    color: Colors.accent,
  },
  badgeOkText: {
    color: Colors.success,
  },
  badgeDangerText: {
    color: Colors.danger,
  },
  infoBlock: {
    marginBottom: 10,
    gap: 3,
  },
  infoLine: {
    fontSize: 13,
    color: Colors.textSecondary,
  },
  infoBold: {
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  itemsBox: {
    backgroundColor: Colors.background,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 12,
    marginBottom: 12,
    gap: 6,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  itemName: {
    flex: 1,
    fontSize: 13,
    color: Colors.textPrimary,
  },
  itemSub: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primary,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingTop: 8,
    marginTop: 4,
  },
  totalLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  totalRight: {
    alignItems: 'flex-end',
  },
  totalValue: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.primary,
  },
  totalBs: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.accent,
  },
  captureBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.primary,
    backgroundColor: Colors.primarySoft,
    marginBottom: 12,
  },
  captureBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primary,
  },
  noCaptureText: {
    fontSize: 12,
    color: Colors.textSecondary,
    fontStyle: 'italic',
    marginBottom: 10,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  actionHalf: {
    flex: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 18,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
    ...Shadows.modal,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  modalSub: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  captureLoading: {
    height: 260,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  captureFullImage: {
    width: '100%',
    height: 380,
    borderRadius: Radius.md,
    backgroundColor: Colors.background,
    marginBottom: 14,
  },
  errorBox: {
    backgroundColor: Colors.dangerSoft,
    borderRadius: Radius.sm,
    padding: 14,
    marginBottom: 14,
  },
  errorText: {
    color: Colors.danger,
    fontSize: 13,
    textAlign: 'center',
    fontWeight: '600',
  },
});
