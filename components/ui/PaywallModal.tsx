import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '@/context/AuthContext';
import {
  buildPlanHighlights,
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

/**
 * Modal bloqueante al vencer el período de prueba o suscripción (+ margen de gracia).
 * - Es una capa de UX: el bloqueo autoritativo vive en PostgreSQL/RPC.
 * - Conserva los datos y siempre permite verificar estado o cerrar sesión.
 */
export default function PaywallModal() {
  const { session, empresa, membershipStatus, suscripcion, refrescarSuscripcion, signOut } = useAuth();
  const [planes, setPlanes] = useState<PlanComercial[] | null>(null);
  const [checking, setChecking] = useState(false);

  const visible = Boolean(
    session && membershipStatus === 'active' && suscripcion?.vencida === true
  );
  const loadingPlanes = visible && planes === null;

  useEffect(() => {
    if (!visible) return;
    let active = true;
    getPlanesActivos()
      .then((lista) => {
        if (active) setPlanes(lista.filter((p) => !p.es_trial));
      })
      .catch(() => {
        if (active) setPlanes([]);
      });

    return () => {
      active = false;
    };
  }, [visible]);

  if (!visible || !suscripcion) return null;

  const tituloPrincipal = suscripcion.es_trial
    ? 'Tu período de prueba terminó. Elige un plan para continuar.'
    : 'Tu suscripción no está activa. Elige o renueva un plan para continuar.';

  const handleSeleccionarPlan = (plan: PlanComercial) => {
    const waUrl = crearEnlaceWhatsAppSuscripcion({
      plan,
      empresaNombre: empresa?.nombre,
      empresaRif: empresa?.identificacion_fiscal,
    });
    Linking.openURL(waUrl).catch(() => {
      notifyMessage(
        'No se pudo abrir WhatsApp',
        `Escríbenos directamente a nuestro WhatsApp oficial para activar ${plan.nombre}:\n${waUrl}`
      );
    });
  };

  const handleEnlaceSeguro = async (plan: PlanComercial) => {
    const res = await crearEnlaceCheckoutSuscripcion(BILLING_WEB_URL, plan.codigo);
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
  };

  const handleVerificar = async () => {
    setChecking(true);
    try {
      await refrescarSuscripcion();
    } finally {
      setChecking(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent={false}
      onRequestClose={() => {
        // Modal bloqueante: no cerrar accidentalmente; el usuario puede elegir plan o cerrar sesión.
      }}
    >
      <View style={styles.screen}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.container}>
            <View style={styles.header}>
              <View style={styles.iconCircle}>
                <Ionicons name="lock-closed-outline" size={28} color={Colors.accent} />
              </View>
              <Text style={styles.title}>{tituloPrincipal}</Text>
              <Text style={styles.safeNotice}>
                Todos los datos de tu empresa (productos, depósitos e historial) permanecen
                guardados y seguros.
              </Text>
            </View>

            {/* Resumen del estado actual */}
            <View style={styles.summaryCard}>
              <View style={styles.row}>
                <Text style={styles.label}>Plan actual:</Text>
                <Text style={styles.value}>{suscripcion.plan_nombre || 'Prueba Gratis'}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.label}>Vencimiento:</Text>
                <Text style={styles.value}>{formatFechaLocal(suscripcion.vence_at)}</Text>
              </View>
              {suscripcion.uso && suscripcion.limites && (
                <>
                  <View style={styles.row}>
                    <Text style={styles.label}>Artículos guardados:</Text>
                    <Text style={styles.value}>
                      {suscripcion.uso.productos} / {suscripcion.limites.max_productos}
                    </Text>
                  </View>
                  <View style={styles.row}>
                    <Text style={styles.label}>Depósitos activos:</Text>
                    <Text style={styles.value}>
                      {suscripcion.uso.depositos} / {suscripcion.limites.max_depositos}
                    </Text>
                  </View>
                </>
              )}
            </View>

            <Text style={styles.sectionTitle}>Planes disponibles</Text>

            {loadingPlanes ? (
              <ActivityIndicator color={Colors.primary} style={styles.loader} />
            ) : (
              (planes || []).map((plan) => (
                <View key={plan.codigo} style={styles.planCard}>
                  <View style={styles.planHeader}>
                    <Text style={styles.planName}>{plan.nombre}</Text>
                    <Text style={styles.planPrice}>
                      ${plan.precio_mensual.toFixed(0)}/{plan.moneda} mes
                    </Text>
                  </View>
                  {plan.descripcion ? (
                    <Text style={styles.planDesc}>{plan.descripcion}</Text>
                  ) : null}
                  {buildPlanHighlights(plan).map((item) => (
                    <Text key={item} style={styles.planLimits}>
                      • {item}
                    </Text>
                  ))}
                  <Button
                    title={`Activar ${plan.nombre} por WhatsApp`}
                    onPress={() => handleSeleccionarPlan(plan)}
                    style={styles.planBtn}
                  />
                  {BILLING_WEB_URL ? (
                    <Button
                      title="Pagar con enlace seguro (15 min)"
                      variant="outline"
                      onPress={() => {
                        void handleEnlaceSeguro(plan);
                      }}
                      style={styles.planSecondaryBtn}
                    />
                  ) : null}
                </View>
              ))
            )}

            <View style={styles.footerActions}>
              <Button
                title="Verificar suscripción"
                variant="outline"
                onPress={handleVerificar}
                loading={checking}
                style={styles.footerBtn}
              />
              <Button
                title="Cerrar Sesión"
                variant="danger"
                onPress={() => {
                  signOut();
                }}
              />
            </View>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scroll: {
    flexGrow: 1,
    padding: 20,
    paddingTop: 36,
    paddingBottom: 40,
  },
  container: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  header: {
    alignItems: 'center',
    marginBottom: 20,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 27,
  },
  safeNotice: {
    color: Colors.success,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 19,
  },
  summaryCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 20,
    gap: 8,
    ...Shadows.subtle,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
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
  sectionTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 12,
  },
  loader: {
    marginVertical: 20,
  },
  planCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 12,
    ...Shadows.subtle,
  },
  planHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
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
  planDesc: {
    color: Colors.textSecondary,
    fontSize: 13,
    marginBottom: 6,
    lineHeight: 18,
  },
  planLimits: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginBottom: 12,
  },
  planBtn: {
    minHeight: 44,
    marginTop: 8,
  },
  planSecondaryBtn: {
    minHeight: 42,
    marginTop: 8,
  },
  footerActions: {
    marginTop: 12,
  },
  footerBtn: {
    marginBottom: 10,
  },
});
