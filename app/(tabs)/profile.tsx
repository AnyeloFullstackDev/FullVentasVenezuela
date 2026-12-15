import React from 'react';
import { View, Text, StyleSheet, Image, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { obtenerResumenCola } from '@/services/offlineQueue';
import Button from '@/components/ui/Button';
import { confirmAction } from '@/components/ui/confirmAction';
import { Colors, Radius, Shadows } from '@/constants/colors';

const LogoImage = require('@/assets/logos/logo.png');

export default function ProfileScreen() {
  const { user, empresaId, nombreEmpresa, empresa, rol, suscripcion, signOut, loading } = useAuth();
  const router = useRouter();

  const handleLogout = async () => {
    let mensaje = '¿Estás seguro de que deseas salir?';

    if (user?.id && empresaId) {
      const resumen = await obtenerResumenCola(user.id, empresaId);
      const totalLocal = resumen.pendientes + resumen.conflictos;
      if (totalLocal > 0) {
        mensaje =
          `Tienes ${totalLocal} movimiento(s) offline locales sin sincronizar. ` +
          'Al cerrar sesión se limpiará tu cola local privada por seguridad. ¿Deseas continuar?';
      }
    }

    confirmAction({
      title: 'Cerrar Sesión',
      message: mensaje,
      confirmText: 'Salir',
      destructive: true,
      onConfirm: () => signOut(),
    });
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.card}>
        <Image source={LogoImage} style={styles.logo} resizeMode="contain" />

        <Text style={styles.email}>{user?.email}</Text>

        <View style={styles.divider} />

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Empresa:</Text>
          <Text style={styles.infoValue}>{nombreEmpresa || 'No asignada'}</Text>
        </View>

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Rol:</Text>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {rol === 'admin' ? 'Owner / Administrador' : 'Cajero / Encargado'}
            </Text>
          </View>
        </View>

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Moneda Principal:</Text>
          <Text style={styles.infoValue}>{empresa?.moneda_principal || 'USD'}</Text>
        </View>

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Plan actual:</Text>
          <Text style={styles.infoValue}>
            {suscripcion?.plan_nombre || 'Verificando...'}
            {suscripcion?.es_trial && !suscripcion.vencida
              ? ` (${suscripcion.dias_restantes}d)`
              : ''}
          </Text>
        </View>

        {rol === 'admin' && (
          <Button
            title="Equipo y Cajeros"
            variant="secondary"
            onPress={() => router.push('/equipo')}
            style={styles.aboutBtn}
          />
        )}

        <Button
          title="Ver Plan y Cuotas"
          onPress={() => router.push('/planes')}
          style={rol === 'admin' ? styles.logoutBtn : styles.aboutBtn}
        />

        <Button
          title="Privacidad y Cuenta"
          variant="outline"
          onPress={() => router.push('/privacidad')}
          style={styles.logoutBtn}
        />

        <Button
          title="Acerca de FullVentasVenezuela"
          variant="outline"
          onPress={() => router.push('/about')}
          style={styles.logoutBtn}
        />

        <Button
          title="Cerrar Sesión"
          variant="danger"
          onPress={handleLogout}
          loading={loading}
          style={styles.logoutBtn}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  container: {
    flexGrow: 1,
    backgroundColor: Colors.background,
    padding: 20,
    paddingBottom: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    backgroundColor: Colors.surface,
    width: '100%',
    maxWidth: 420,
    borderRadius: Radius.lg,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.subtle,
  },
  logo: {
    width: 68,
    height: 68,
    marginBottom: 12,
  },
  email: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.textPrimary,
    marginBottom: 12,
  },
  divider: {
    width: '100%',
    height: 1,
    backgroundColor: Colors.border,
    marginVertical: 14,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    marginBottom: 12,
  },
  infoLabel: {
    color: Colors.textSecondary,
    fontSize: 14,
  },
  infoValue: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  infoValueSmall: {
    color: Colors.textSecondary,
    fontSize: 12,
    maxWidth: 160,
  },
  badge: {
    backgroundColor: Colors.primarySoft,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.sm,
  },
  badgeText: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  aboutBtn: {
    marginTop: 20,
  },
  logoutBtn: {
    marginTop: 12,
  },
});
