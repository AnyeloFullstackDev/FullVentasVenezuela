import React, { useCallback, useMemo, useState } from 'react';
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
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '@/context/AuthContext';
import { getMonedasActivas, MONEDAS_FALLBACK } from '@/services/monedasService';
import { formatAppError } from '@/services/networkErrors';
import {
  convertirMonto,
  getTasasEmpresa,
  getTasaVigente,
  registrarTasaEmpresa,
} from '@/services/tasasService';
import { Moneda, TasaCambioEmpresa, TasaVigente } from '@/types/database.types';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { Colors, Radius, Shadows } from '@/constants/colors';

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

export default function TasasScreen() {
  const { empresaId, empresa, rol, suscripcion } = useAuth();
  const isAdmin = rol === 'admin';
  const tieneBcvAuto = Boolean(suscripcion?.limites?.permite_tasa_bcv_auto && !suscripcion?.vencida);
  const monedaPrincipal = empresa?.moneda_principal || 'USD';
  const parOrigenDefault = monedaPrincipal === 'VES' ? 'USD' : monedaPrincipal;
  const parDestinoDefault = 'VES';

  const [monedas, setMonedas] = useState<Moneda[]>(MONEDAS_FALLBACK);
  const [tasas, setTasas] = useState<TasaCambioEmpresa[]>([]);
  const [tasaPrincipal, setTasaPrincipal] = useState<TasaVigente | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Conversor rápido
  const [montoCalc, setMontoCalc] = useState('1');

  // Modal registrar nueva tasa
  const [modalVisible, setModalVisible] = useState(false);
  const [monedaOrigen, setMonedaOrigen] = useState(parOrigenDefault);
  const [monedaDestino, setMonedaDestino] = useState(parDestinoDefault);
  const [valorTasa, setValorTasa] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const cargarDatos = useCallback(
    async (isRefresh = false) => {
      if (!empresaId) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);

      try {
        const [listaMonedas, historial, vigente] = await Promise.all([
          getMonedasActivas(),
          getTasasEmpresa(empresaId, { limite: 50 }),
          getTasaVigente(empresaId, parOrigenDefault, parDestinoDefault),
        ]);
        setMonedas(listaMonedas);
        setTasas(historial);
        setTasaPrincipal(vigente);
      } catch (e: unknown) {
        setLoadError(formatAppError(e, 'No se pudieron cargar las tasas de cambio.'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [empresaId, parOrigenDefault, parDestinoDefault]
  );

  useFocusEffect(
    useCallback(() => {
      cargarDatos();
    }, [cargarDatos])
  );

  const resultadoConversion = useMemo(() => {
    if (!tasaPrincipal) return null;
    const num = parseDecimal(montoCalc);
    if (!Number.isFinite(num) || num < 0) return 0;
    return convertirMonto(num, tasaPrincipal.tasa);
  }, [montoCalc, tasaPrincipal]);

  const abrirModal = () => {
    setMonedaOrigen(parOrigenDefault);
    setMonedaDestino(parDestinoDefault);
    setValorTasa(tasaPrincipal ? String(tasaPrincipal.tasa) : '');
    setFormError('');
    setModalVisible(true);
  };

  const handleGuardarTasa = async () => {
    if (!empresaId) return;
    if (monedaOrigen === monedaDestino) {
      setFormError('La moneda de origen y destino deben ser distintas.');
      return;
    }

    const tasaNum = parseDecimal(valorTasa);
    if (!Number.isFinite(tasaNum) || tasaNum <= 0) {
      setFormError('Ingresa una tasa válida mayor a cero.');
      return;
    }

    setFormError('');
    setSaving(true);
    try {
      await registrarTasaEmpresa({
        empresaId,
        moneda_origen: monedaOrigen,
        moneda_destino: monedaDestino,
        tasa: tasaNum,
      });
      setModalVisible(false);
      await cargarDatos(true);
    } catch (e: unknown) {
      setFormError(
        e instanceof Error ? e.message : 'No se pudo registrar la tasa de cambio.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.screen}>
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
              onRefresh={() => cargarDatos(true)}
              tintColor={Colors.primary}
            />
          }
        >
          <View style={styles.container}>
            {!isAdmin && (
              <View style={styles.readOnlyBanner}>
                <Ionicons name="lock-closed-outline" size={14} color={Colors.accent} />
                <Text style={styles.readOnlyText}>
                  Modo solo lectura (Operador). Solo un administrador puede actualizar tasas.
                </Text>
              </View>
            )}

            {loadError ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{loadError}</Text>
              </View>
            ) : null}

            {/* Tarjeta de Tasa Vigente */}
            <View style={styles.heroCard}>
              <View style={styles.autoBadge}>
                <Ionicons
                  name={tieneBcvAuto ? 'sync-circle-outline' : 'hand-left-outline'}
                  size={15}
                  color={tieneBcvAuto ? Colors.success : Colors.textSecondary}
                />
                <Text
                  style={[
                    styles.autoBadgeText,
                    tieneBcvAuto && styles.autoBadgeTextActive,
                  ]}
                >
                  {tieneBcvAuto
                    ? 'BCV automático activo (con alerta en Telegram si falla)'
                    : 'Actualización manual (BCV automático disponible en Pro/Ultra)'}
                </Text>
              </View>
              <Text style={styles.heroLabel}>
                Tasa vigente ({parOrigenDefault} → {parDestinoDefault})
              </Text>
              {tasaPrincipal ? (
                <>
                  <Text style={styles.heroRate}>
                    1 {tasaPrincipal.moneda_origen} = {tasaPrincipal.tasa.toFixed(4)}{' '}
                    {tasaPrincipal.moneda_destino}
                  </Text>
                  <Text style={styles.heroMeta}>
                    Actualizada: {formatFecha(tasaPrincipal.fecha_efectiva)} · Fuente:{' '}
                    {tasaPrincipal.origen === 'global' ? 'Global' : 'Empresa'}
                  </Text>
                </>
              ) : (
                <Text style={styles.heroEmpty}>
                  Aún no has registrado una tasa {parOrigenDefault} → {parDestinoDefault}.
                </Text>
              )}

              {isAdmin && (
                <Button
                  title="+ Registrar nueva tasa"
                  onPress={abrirModal}
                  style={styles.heroBtn}
                />
              )}
            </View>

            {/* Conversor rápido */}
            {tasaPrincipal && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Conversor rápido</Text>
                <Input
                  label={`Monto en ${tasaPrincipal.moneda_origen}`}
                  placeholder="Ej: 10"
                  value={montoCalc}
                  onChangeText={setMontoCalc}
                  keyboardType="decimal-pad"
                />
                <View style={styles.calcResult}>
                  <Text style={styles.calcLabel}>Equivalente en {tasaPrincipal.moneda_destino}:</Text>
                  <Text style={styles.calcValue}>
                    {resultadoConversion !== null ? resultadoConversion.toFixed(2) : '0.00'}{' '}
                    {tasaPrincipal.moneda_destino}
                  </Text>
                </View>
              </View>
            )}

            {/* Historial */}
            <Text style={styles.sectionTitle}>Historial de tasas registradas</Text>

            {tasas.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="cash-outline" size={34} color={Colors.textSecondary} />
                <Text style={styles.emptyTitle}>Sin tasas registradas</Text>
                <Text style={styles.emptySubtitle}>
                  Registra la tasa del día para ver conversiones automáticas en productos y
                  movimientos.
                </Text>
              </View>
            ) : (
              tasas.map((item) => (
                <View key={item.id} style={styles.historyCard}>
                  <View style={styles.historyHeader}>
                    <Text style={styles.historyPair}>
                      {item.moneda_origen} → {item.moneda_destino}
                    </Text>
                    <Text style={styles.historyRate}>{item.tasa.toFixed(4)}</Text>
                  </View>
                  <Text style={styles.historyDate}>
                    Efectiva: {formatFecha(item.fecha_efectiva)}
                  </Text>
                </View>
              ))
            )}
          </View>
        </ScrollView>
      )}

      {/* Modal Registrar Tasa */}
      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Nueva Tasa de Cambio</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Ionicons name="close" size={24} color={Colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.fieldLabel}>Moneda origen *</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.chipsRow}
              >
                {monedas.map((m) => (
                  <TouchableOpacity
                    key={`orig-${m.codigo}`}
                    style={[styles.chip, monedaOrigen === m.codigo && styles.chipActive]}
                    onPress={() => setMonedaOrigen(m.codigo)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        monedaOrigen === m.codigo && styles.chipTextActive,
                      ]}
                    >
                      {m.codigo} ({m.simbolo})
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <Text style={styles.fieldLabel}>Moneda destino *</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.chipsRow}
              >
                {monedas.map((m) => (
                  <TouchableOpacity
                    key={`dest-${m.codigo}`}
                    style={[styles.chip, monedaDestino === m.codigo && styles.chipActive]}
                    onPress={() => setMonedaDestino(m.codigo)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        monedaDestino === m.codigo && styles.chipTextActive,
                      ]}
                    >
                      {m.codigo} ({m.simbolo})
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <Input
                label={`Valor (1 ${monedaOrigen} en ${monedaDestino}) *`}
                placeholder="Ej: 54.25"
                value={valorTasa}
                onChangeText={setValorTasa}
                keyboardType="decimal-pad"
              />

              {formError ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{formError}</Text>
                </View>
              ) : null}

              <Button
                title="Guardar tasa"
                onPress={handleGuardarTasa}
                loading={saving}
              />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.background,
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
    maxWidth: 640,
    alignSelf: 'center',
  },
  readOnlyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 10,
    borderRadius: Radius.sm,
    backgroundColor: Colors.accentSoft,
    marginBottom: 14,
  },
  readOnlyText: {
    color: Colors.textPrimary,
    fontSize: 12,
    flex: 1,
  },
  heroCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 14,
    ...Shadows.subtle,
  },
  heroLabel: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  autoBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 10,
  },
  autoBadgeText: {
    flex: 1,
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  autoBadgeTextActive: {
    color: Colors.success,
  },
  heroRate: {
    color: Colors.primary,
    fontSize: 22,
    fontWeight: '700',
    marginTop: 6,
  },
  heroMeta: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 6,
  },
  heroEmpty: {
    color: Colors.textSecondary,
    fontSize: 14,
    marginTop: 8,
    lineHeight: 20,
  },
  heroBtn: {
    marginTop: 16,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 16,
    ...Shadows.subtle,
  },
  cardTitle: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 12,
  },
  calcResult: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Colors.primarySoft,
    padding: 12,
    borderRadius: Radius.sm,
  },
  calcLabel: {
    color: Colors.textSecondary,
    fontSize: 13,
  },
  calcValue: {
    color: Colors.primary,
    fontSize: 16,
    fontWeight: '700',
  },
  sectionTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 10,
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
  historyCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.subtle,
  },
  historyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  historyPair: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  historyRate: {
    color: Colors.primary,
    fontSize: 16,
    fontWeight: '700',
  },
  historyDate: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 4,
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
    padding: 20,
    maxHeight: '88%',
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.modal,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    color: Colors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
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
