import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import {
  buildPlanHighlights,
  construirResumenPlanesCompartible,
  crearEnlaceCheckoutSuscripcion,
  crearEnlaceWhatsAppSuscripcion,
  getPlanesActivos,
} from '@/services/suscripcionesService';
import { PlanComercial } from '@/types/database.types';
import Button from '@/components/ui/Button';
import { notifyMessage } from '@/components/ui/confirmAction';
import { Colors, Radius, Shadows } from '@/constants/colors';

const BILLING_WEB_URL = (process.env.EXPO_PUBLIC_BILLING_WEB_URL || '').trim().replace(/\/+$/, '');

function formatFechaLocal(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString();
}

export default function PlanesScreen() {
  const { empresa, suscripcion, refrescarSuscripcion } = useAuth();
  const [planes, setPlanes] = useState<PlanComercial[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const cargar = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const [, lista] = await Promise.all([refrescarSuscripcion(), getPlanesActivos()]);
        setPlanes(lista);
      } catch {
        setPlanes([]);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [refrescarSuscripcion]
  );

  useFocusEffect(
    useCallback(() => {
      cargar();
    }, [cargar])
  );

  const renderBarraUso = (label: string, usado: number, maximo: number, ilimitado?: boolean) => {
    const ratio = maximo > 0 ? Math.min(1, usado / maximo) : 0;
    const cercaLimite = ratio >= 0.85;
    return (
      <View style={styles.usageItem}>
        <View style={styles.usageHeader}>
          <Text style={styles.usageLabel}>{label}</Text>
          <Text style={[styles.usageValue, cercaLimite && styles.usageWarn]}>
            {ilimitado ? `${usado} (Capacidad ampliada)` : `${usado} / ${maximo}`}
          </Text>
        </View>
        {!ilimitado && (
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${Math.round(ratio * 100)}%` },
                cercaLimite && styles.progressWarn,
              ]}
            />
          </View>
        )}
      </View>
    );
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.scroll}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => cargar(true)}
          tintColor={Colors.primary}
        />
      }
    >
      <View style={styles.container}>
        {/* Estado actual */}
        <View style={styles.card}>
          <Text style={styles.cardHeading}>Tu suscripción actual</Text>
          {suscripcion ? (
            <>
              <View style={styles.row}>
                <Text style={styles.label}>Plan:</Text>
                <Text style={styles.valuePrimary}>{suscripcion.plan_nombre || 'Prueba Gratis'}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.label}>Estado:</Text>
                <Text style={styles.value}>
                  {suscripcion.en_gracia
                    ? `EN GRACIA (${suscripcion.dias_gracia_restantes ?? 1} día(s) restantes)`
                    : suscripcion.estado_efectivo === 'trialing'
                      ? 'PRUEBA GRATIS'
                      : suscripcion.estado_efectivo === 'active'
                        ? 'ACTIVO'
                        : 'VENCIDO'}
                </Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.label}>
                  {suscripcion.en_gracia ? 'Margen de gracia:' : 'Días restantes:'}
                </Text>
                <Text style={styles.value}>
                  {suscripcion.en_gracia
                    ? `${suscripcion.dias_gracia_restantes ?? 1} día(s) antes de pausar`
                    : `${suscripcion.dias_restantes} día(s)`}
                </Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.label}>Vence el:</Text>
                <Text style={styles.value}>{formatFechaLocal(suscripcion.vence_at)}</Text>
              </View>

              {suscripcion.uso && suscripcion.limites && (
                <View style={styles.usageSection}>
                  {renderBarraUso(
                    'Artículos',
                    suscripcion.uso.productos,
                    suscripcion.limites.max_productos,
                    suscripcion.es_ilimitado_comercial
                  )}
                  {renderBarraUso(
                    'Depósitos activos',
                    suscripcion.uso.depositos,
                    suscripcion.limites.max_depositos,
                    suscripcion.es_ilimitado_comercial
                  )}
                  {renderBarraUso(
                    'Usuarios activos',
                    suscripcion.uso.usuarios,
                    suscripcion.limites.max_usuarios,
                    suscripcion.es_ilimitado_comercial
                  )}
                </View>
              )}
            </>
          ) : (
            <Text style={styles.muted}>
              No se pudo obtener el estado de suscripción desde el servidor.
            </Text>
          )}
        </View>

        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Catálogo de planes</Text>
          {planes.length > 0 ? (
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => {
                const resumen = construirResumenPlanesCompartible(planes);
                Share.share({
                  title: 'Planes Full Ventas Venezuela',
                  message: resumen,
                }).catch(() => undefined);
              }}
              style={styles.shareChip}
            >
              <Text style={styles.shareChipText}>Compartir planes</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {loading ? (
          <ActivityIndicator color={Colors.primary} style={styles.loader} />
        ) : (
          planes.map((plan) => {
            const esActual = suscripcion?.plan_codigo === plan.codigo;
            const highlights = buildPlanHighlights(plan);
            return (
              <View
                key={plan.codigo}
                style={[styles.card, esActual && styles.cardActivePlan]}
              >
                <View style={styles.planHeader}>
                  <Text style={styles.planName}>{plan.nombre}</Text>
                  <Text style={styles.planPrice}>
                    {plan.precio_mensual === 0
                      ? 'Gratis'
                      : `$${plan.precio_mensual.toFixed(0)}/${plan.moneda} mes`}
                  </Text>
                </View>

                {plan.precio_anual ? (
                  <Text style={styles.annualText}>
                    Plan anual: ${plan.precio_anual.toFixed(0)} {plan.moneda}/año (ahorras 2 meses)
                  </Text>
                ) : null}

                {plan.descripcion ? (
                  <Text style={styles.planDesc}>{plan.descripcion}</Text>
                ) : null}

                {highlights.map((item) => (
                  <Text key={item} style={styles.planMeta}>
                    • {item}
                  </Text>
                ))}

                {esActual && !suscripcion?.en_gracia ? (
                  <View style={styles.currentBadge}>
                    <Text style={styles.currentBadgeText}>Plan actual</Text>
                  </View>
                ) : !plan.es_trial ? (
                  <View style={styles.planActions}>
                    <Button
                      title={
                        esActual && suscripcion?.en_gracia
                          ? `Renovar ${plan.nombre} por WhatsApp`
                          : `Activar ${plan.nombre} por WhatsApp`
                      }
                      variant="primary"
                      onPress={() => {
                        const waUrl = crearEnlaceWhatsAppSuscripcion({
                          plan,
                          empresaNombre: empresa?.nombre,
                          empresaRif: empresa?.identificacion_fiscal,
                        });
                        Linking.openURL(waUrl).catch(() => {
                          notifyMessage(
                            'No se pudo abrir WhatsApp',
                            `Escríbenos directamente a nuestro WhatsApp oficial:\n${waUrl}`
                          );
                        });
                      }}
                      style={styles.planBtn}
                    />
                    {BILLING_WEB_URL ? (
                      <Button
                        title="Pagar con enlace seguro (15 min)"
                        variant="outline"
                        onPress={async () => {
                          const res = await crearEnlaceCheckoutSuscripcion(
                            BILLING_WEB_URL,
                            plan.codigo
                          );
                          if (!res.ok) {
                            notifyMessage('Enlace seguro no disponible', res.error);
                            return;
                          }
                          Linking.openURL(res.url).catch(() => {
                            notifyMessage(
                              'No se pudo abrir el navegador',
                              `Abre este enlace seguro en tu navegador (válido 15 min):\n${res.url}`
                            );
                          });
                        }}
                        style={styles.planSecondaryBtn}
                      />
                    ) : null}
                  </View>
                ) : null}
              </View>
            );
          })
        )}

        <Text style={styles.footnote}>
          * Por tu seguridad, la atención y verificación de planes se realiza únicamente por nuestro
          WhatsApp oficial. Tus planes pagos cuentan con 3 días de gracia al vencer y tus datos
          nunca se eliminan.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scroll: {
    padding: 16,
    paddingBottom: 36,
  },
  container: {
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.subtle,
  },
  cardActivePlan: {
    borderColor: Colors.primary,
    borderWidth: 1.5,
  },
  cardHeading: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 12,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  label: {
    color: Colors.textSecondary,
    fontSize: 13,
  },
  value: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  valuePrimary: {
    color: Colors.primary,
    fontSize: 14,
    fontWeight: '700',
  },
  muted: {
    color: Colors.textSecondary,
    fontSize: 13,
  },
  usageSection: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    gap: 10,
  },
  usageItem: {
    gap: 5,
  },
  usageHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  usageLabel: {
    color: Colors.textSecondary,
    fontSize: 12,
  },
  usageValue: {
    color: Colors.textPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  usageWarn: {
    color: Colors.accent,
  },
  progressTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: Colors.surfaceSubtle,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: Colors.primary,
    borderRadius: 4,
  },
  progressWarn: {
    backgroundColor: Colors.accent,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
    marginTop: 4,
  },
  sectionTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    flexShrink: 1,
  },
  shareChip: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.md,
    flexShrink: 0,
  },
  shareChipText: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  loader: {
    marginVertical: 20,
  },
  planHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  planName: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  planPrice: {
    color: Colors.primary,
    fontSize: 15,
    fontWeight: '700',
  },
  annualText: {
    color: Colors.accent,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  planDesc: {
    color: Colors.textSecondary,
    fontSize: 13,
    marginBottom: 6,
    lineHeight: 18,
  },
  planMeta: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginBottom: 4,
  },
  currentBadge: {
    marginTop: 10,
    alignSelf: 'flex-start',
    backgroundColor: Colors.primarySoft,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.sm,
  },
  currentBadgeText: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  planActions: {
    marginTop: 10,
    gap: 8,
  },
  planBtn: {
    minHeight: 44,
  },
  planSecondaryBtn: {
    minHeight: 42,
  },
  footnote: {
    color: Colors.textSecondary,
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 16,
    marginTop: 4,
  },
});
