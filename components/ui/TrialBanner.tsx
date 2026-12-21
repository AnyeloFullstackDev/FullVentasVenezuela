import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { Colors, Radius } from '@/constants/colors';

/**
 * Aviso preventivo en:
 *  1. Período de gracia de 3 días tras vencer un plan pago (`en_gracia = true`).
 *  2. Últimos 5 días de la prueba gratis.
 *  3. Últimos 3 días antes del vencimiento de un plan pago.
 * Todos los cálculos provienen exclusivamente del reloj UTC del servidor.
 */
export default function TrialBanner() {
  const { suscripcion, membershipStatus } = useAuth();
  const router = useRouter();

  if (
    membershipStatus !== 'active' ||
    !suscripcion ||
    suscripcion.vencida ||
    (!suscripcion.en_gracia && !suscripcion.mostrar_aviso_vencimiento)
  ) {
    return null;
  }

  if (suscripcion.en_gracia) {
    const diasGracia = suscripcion.dias_gracia_restantes ?? 1;
    const textoGracia = diasGracia <= 1 ? 'menos de 1 día' : `${diasGracia} días`;
    return (
      <View style={[styles.banner, styles.graceBanner]}>
        <Text style={[styles.text, styles.graceText]} numberOfLines={3}>
          Tu plan venció. Tienes {textoGracia} de gracia para ponerte al día antes de pausar tu app y tu tienda web.
        </Text>
        <TouchableOpacity
          style={[styles.ctaBtn, styles.graceCtaBtn]}
          onPress={() => router.push('/planes')}
        >
          <Text style={styles.ctaText}>Renovar</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const dias = suscripcion.dias_restantes;
  const textoDias = dias <= 1 ? 'menos de 1 día' : `${dias} días`;
  const mensaje = suscripcion.es_trial
    ? `Tu prueba gratis vence en ${textoDias}. Tus datos se conservarán; revisa los planes disponibles.`
    : `Tu plan ${suscripcion.plan_nombre || ''} vence en ${textoDias}. Renuévalo a tiempo para mantener tu tienda web activa.`;

  return (
    <View style={styles.banner}>
      <Text style={styles.text} numberOfLines={2}>
        {mensaje}
      </Text>
      <TouchableOpacity
        style={styles.ctaBtn}
        onPress={() => router.push('/planes')}
      >
        <Text style={styles.ctaText}>Ver planes</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: Colors.accentSoft,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    paddingVertical: 10,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  graceBanner: {
    backgroundColor: '#FEF2F2',
    borderBottomColor: '#FECACA',
  },
  text: {
    color: Colors.textPrimary,
    fontSize: 12,
    flex: 1,
    lineHeight: 17,
  },
  graceText: {
    color: '#991B1B',
    fontWeight: '600',
  },
  ctaBtn: {
    backgroundColor: Colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.sm,
  },
  graceCtaBtn: {
    backgroundColor: '#DC2626',
  },
  ctaText: {
    color: Colors.onAccent,
    fontSize: 12,
    fontWeight: '600',
  },
});
