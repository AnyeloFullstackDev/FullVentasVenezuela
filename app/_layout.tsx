import React, { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { PedidosWebProvider } from '@/context/PedidosWebContext';
import { ActivityIndicator, View, Text, StyleSheet } from 'react-native';
import OfflineBanner from '@/components/ui/OfflineBanner';
import TrialBanner from '@/components/ui/TrialBanner';
import PaywallModal from '@/components/ui/PaywallModal';
import PedidosWebToast from '@/components/ui/PedidosWebToast';
import AppAlertHost from '@/components/ui/AppAlertHost';
import Button from '@/components/ui/Button';
import { Colors, Radius, Shadows } from '@/constants/colors';
import {
  configurarManejadorNotificacionesPush,
  suscribirAperturaNotificacionPedidos,
} from '@/services/pushNotificationsService';

configurarManejadorNotificacionesPush();

function InitialLayout() {
  const { session, initializing, membershipStatus, authError, refrescarEmpresa, signOut } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (initializing) return;

    const firstSegment = segments[0];
    const inAuthGroup = firstSegment === '(auth)';
    const isRootIndex = !firstSegment;
    const isPublicRoute = firstSegment === 'privacidad';

    if (!session && !inAuthGroup && !isPublicRoute) {
      router.replace('/(auth)/login');
    } else if (session && membershipStatus === 'active' && (inAuthGroup || isRootIndex)) {
      router.replace('/(tabs)');
    }
  }, [session, initializing, membershipStatus, segments, router]);

  useEffect(() => {
    if (initializing || !session || membershipStatus !== 'active') return;
    return suscribirAperturaNotificacionPedidos(() => {
      router.push('/pedidos-web');
    });
  }, [initializing, session, membershipStatus, router]);

  if (initializing || (session && membershipStatus === 'loading')) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  // Bloqueo seguro: nunca mostrar pantallas protegidas si el usuario autenticado
  // no posee membresía activa validada en servidor
  if (session && membershipStatus !== 'active') {
    const isOfflineError = authError === 'No hay conexión a internet.';
    return (
      <View style={styles.blockedContainer}>
        <View style={styles.blockedCard}>
          <Text style={styles.blockedTitle}>
            {isOfflineError ? 'No hay conexión a internet.' : 'Acceso restringido'}
          </Text>
          {!isOfflineError && (
            <Text style={styles.blockedMessage}>
              {authError ||
                'No se pudo validar tu membresía activa de empresa. Contacta al administrador o vuelve a intentarlo.'}
            </Text>
          )}
          <Button
            title={isOfflineError ? 'Reintentar' : 'Reintentar validación'}
            onPress={() => {
              refrescarEmpresa();
            }}
            style={styles.blockedBtn}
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
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />
      <OfflineBanner />
      <PedidosWebToast />
      <TrialBanner />
      <PaywallModal />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: Colors.surface },
          headerTintColor: Colors.textPrimary,
          headerShadowVisible: false,
          headerTitleStyle: { fontWeight: '700', fontSize: 17 },
          contentStyle: { backgroundColor: Colors.background },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="ventas" options={{ title: 'Ventas y Caja' }} />
        <Stack.Screen name="tasas" options={{ title: 'Monedas y Tasas' }} />
        <Stack.Screen name="bot" options={{ title: 'Asistente IA (Telegram)' }} />
        <Stack.Screen name="equipo" options={{ title: 'Equipo y Cajeros' }} />
        <Stack.Screen name="mi-tienda" options={{ title: 'Mi Página Web' }} />
        <Stack.Screen name="pedidos-web" options={{ title: 'Pedidos Web' }} />
        <Stack.Screen name="planes" options={{ title: 'Plan y Cuotas' }} />
        <Stack.Screen name="privacidad" options={{ title: 'Privacidad y Cuenta' }} />
        <Stack.Screen name="about" options={{ title: 'Acerca de' }} />
        <Stack.Screen name="+not-found" options={{ title: 'Página no encontrada' }} />
      </Stack>
    </View>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <PedidosWebProvider>
        <InitialLayout />
        <AppAlertHost />
      </PedidosWebProvider>
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.background,
  },
  blockedContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.background,
    padding: 24,
  },
  blockedCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: 24,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.subtle,
  },
  blockedTitle: {
    color: Colors.textPrimary,
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 10,
    textAlign: 'center',
  },
  blockedMessage: {
    color: Colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 20,
  },
  blockedBtn: {
    marginBottom: 12,
  },
});
