import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { Colors, Radius } from '@/constants/colors';

/**
 * Aviso preventivo en los últimos 5 días de la prueba gratis (días 10 a 14).
 * Los días restantes provienen exclusivamente del reloj UTC del servidor.
 */
export default function TrialBanner() {
  const { suscripcion, membershipStatus } = useAuth();
  const router = useRouter();

  if (
    membershipStatus !== 'active' ||
    !suscripcion ||
    suscripcion.vencida ||
    !suscripcion.mostrar_aviso_vencimiento
  ) {
    return null;
  }

  const dias = suscripcion.dias_restantes;
  const textoDias = dias <= 1 ? 'menos de 1 día' : `${dias} días`;

  return (
    <View style={styles.banner}>
      <Text style={styles.text} numberOfLines={2}>
        Tu prueba gratis vence en {textoDias}. Tus datos se conservarán; elige un plan para no
        interrumpir tu operación.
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
  text: {
    color: Colors.textPrimary,
    fontSize: 12,
    flex: 1,
    lineHeight: 17,
  },
  ctaBtn: {
    backgroundColor: Colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.sm,
  },
  ctaText: {
    color: Colors.onAccent,
    fontSize: 12,
    fontWeight: '600',
  },
});
