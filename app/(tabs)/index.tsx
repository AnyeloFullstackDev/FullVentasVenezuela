import React, { useCallback, useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  Image,
  RefreshControl,
  TouchableOpacity,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '@/context/AuthContext';
import { usePedidosWeb } from '@/context/PedidosWebContext';
import { getProductos } from '@/services/articulosService';
import { getCategorias } from '@/services/categoriasService';
import { getDepositos } from '@/services/depositosService';
import { getTasaVigente } from '@/services/tasasService';
import { obtenerResumenCola, sincronizarColaOffline } from '@/services/offlineQueue';
import { TasaVigente } from '@/types/database.types';
import Button from '@/components/ui/Button';
import { notifyMessage } from '@/components/ui/confirmAction';
import { Colors, Radius, Shadows } from '@/constants/colors';

const LogoImage = require('@/assets/logos/logo.png');

export default function Index() {
  const { user, nombreEmpresa, empresaId, empresa, rol, suscripcion, refrescarSuscripcion } =
    useAuth();
  const { pendientesCount, refrescarPendientes } = usePedidosWeb();
  const router = useRouter();

  const [refreshing, setRefreshing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [queueSummary, setQueueSummary] = useState({ pendientes: 0, conflictos: 0 });
  const [counts, setCounts] = useState({ productos: 0, categorias: 0, depositos: 0 });
  const [tasaVigente, setTasaVigente] = useState<TasaVigente | null>(null);
  const monedaPrincipal = empresa?.moneda_principal || 'USD';
  const parOrigen = monedaPrincipal === 'VES' ? 'USD' : monedaPrincipal;

  const userId = user?.id ?? null;

  const cargarResumen = useCallback(
    async (isRefresh = false) => {
      if (!userId || !empresaId) {
        setQueueSummary({ pendientes: 0, conflictos: 0 });
        setCounts({ productos: 0, categorias: 0, depositos: 0 });
        setTasaVigente(null);
        return;
      }

      if (isRefresh) setRefreshing(true);
      try {
        const [resumenCola, prods, cats, deps, tasa] = await Promise.all([
          obtenerResumenCola(userId, empresaId),
          getProductos(empresaId),
          getCategorias(empresaId, { soloActivas: true }),
          getDepositos(empresaId, { soloActivos: true }),
          getTasaVigente(empresaId, parOrigen, 'VES'),
          refrescarPendientes(),
          refrescarSuscripcion(),
        ]);
        setQueueSummary(resumenCola);
        setCounts({
          productos: prods.filter((p) => p.activo).length,
          categorias: cats.length,
          depositos: deps.length,
        });
        setTasaVigente(tasa);
      } catch {
        // Mantener los últimos contadores conocidos si no hay conexión
        const resumenCola = await obtenerResumenCola(userId, empresaId);
        setQueueSummary(resumenCola);
      } finally {
        setRefreshing(false);
      }
    },
    [userId, empresaId, parOrigen, refrescarPendientes, refrescarSuscripcion]
  );

  useFocusEffect(
    useCallback(() => {
      cargarResumen();
    }, [cargarResumen])
  );

  const handleSincronizarManual = async () => {
    if (!user?.id || !empresaId) {
      notifyMessage('Sesión requerida', 'Inicia sesión con una empresa activa para sincronizar.');
      return;
    }

    setSyncing(true);
    try {
      const res = await sincronizarColaOffline(user.id, empresaId);
      await cargarResumen();

      if (res.sincronizados === 0 && res.conflictos === 0 && res.erroresRed === 0) {
        notifyMessage('Cola al día', 'No hay movimientos offline pendientes por sincronizar.');
      } else {
        notifyMessage(
          'Resultado de sincronización',
          `Sincronizados: ${res.sincronizados}\nConflictos rechazados: ${res.conflictos}\nErrores temporales de red: ${res.erroresRed}`
        );
      }
    } catch (e: unknown) {
      notifyMessage(
        'Aviso',
        e instanceof Error ? e.message : 'Error al sincronizar cola offline.'
      );
    } finally {
      setSyncing(false);
    }
  };

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => cargarResumen(true)}
          tintColor={Colors.primary}
        />
      }
    >
      <View style={styles.headerCard}>
        {/* Campana de notificaciones de pedidos web en tiempo real */}
        <TouchableOpacity
          style={[
            styles.bellButton,
            pendientesCount > 0 && styles.bellButtonActive,
          ]}
          activeOpacity={0.8}
          onPress={() => router.push('/pedidos-web')}
          accessibilityLabel="Notificaciones de pedidos web"
        >
          <Ionicons
            name={pendientesCount > 0 ? 'notifications' : 'notifications-outline'}
            size={21}
            color={pendientesCount > 0 ? Colors.onPrimary : Colors.primary}
          />
          {pendientesCount > 0 ? (
            <View style={styles.bellBadge}>
              <Text style={styles.bellBadgeText}>
                {pendientesCount > 99 ? '99+' : pendientesCount}
              </Text>
            </View>
          ) : null}
        </TouchableOpacity>

        <Image source={LogoImage} style={styles.logo} resizeMode="contain" />
        <Text style={styles.welcomeText}>Panel de Control</Text>
        <Text style={styles.companyTitle}>{nombreEmpresa || 'FullVentasVenezuela'}</Text>
        <View style={styles.badgesRow}>
          <View style={styles.planBadge}>
            <Text style={styles.planText}>Moneda: {empresa?.moneda_principal || 'USD'}</Text>
          </View>
          <View style={styles.roleBadge}>
            <Text style={styles.roleText}>
              {rol === 'admin' ? 'Admin' : 'Cajero / Encargado'}
            </Text>
          </View>
        </View>
        {tasaVigente && (
          <TouchableOpacity
            style={styles.subChip}
            onPress={() => router.push('/tasas')}
          >
            <Text style={styles.subChipText}>
              Tasa vigente: 1 {tasaVigente.moneda_origen} = {tasaVigente.tasa.toFixed(2)}{' '}
              {tasaVigente.moneda_destino}
            </Text>
          </TouchableOpacity>
        )}
        {suscripcion && (
          <TouchableOpacity
            style={styles.planHighlightChip}
            onPress={() => router.push('/planes')}
          >
            <Ionicons name="ribbon-outline" size={14} color={Colors.primary} />
            <Text style={styles.planHighlightText}>
              {suscripcion.plan_nombre || 'Prueba Gratis'} ·{' '}
              {suscripcion.vencida
                ? 'Vencida'
                : `${suscripcion.dias_restantes} día(s) restantes`}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Resumen operativo */}
      <View style={styles.statsGrid}>
        <TouchableOpacity
          style={styles.statCard}
          onPress={() => router.push('/(tabs)/productos')}
        >
          <Ionicons name="cube-outline" size={22} color={Colors.primary} />
          <Text style={styles.statNumber}>{counts.productos}</Text>
          <Text style={styles.statLabel}>Productos</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.statCard}
          onPress={() => router.push('/(tabs)/productos')}
        >
          <Ionicons name="pricetags-outline" size={22} color={Colors.accent} />
          <Text style={styles.statNumber}>{counts.categorias}</Text>
          <Text style={styles.statLabel}>Categorías</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.statCard}
          onPress={() => router.push('/(tabs)/depositos')}
        >
          <Ionicons name="business-outline" size={22} color={Colors.secondary} />
          <Text style={styles.statNumber}>{counts.depositos}</Text>
          <Text style={styles.statLabel}>Depósitos</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        style={styles.statusCard}
        activeOpacity={0.85}
        onPress={() => router.push('/(tabs)/movimientos')}
      >
        <Text style={styles.statusTitle}>Estado de cola offline (cuenta actual)</Text>
        <View style={styles.statusRow}>
          <Text style={styles.statusLabel}>Pendientes por sincronizar:</Text>
          <Text style={styles.statusValue}>{queueSummary.pendientes}</Text>
        </View>
        <View style={styles.statusRow}>
          <Text style={styles.statusLabel}>Conflictos rechazados:</Text>
          <Text
            style={[
              styles.statusValue,
              queueSummary.conflictos > 0 && styles.statusValueDanger,
            ]}
          >
            {queueSummary.conflictos}
          </Text>
        </View>
      </TouchableOpacity>

      <View style={styles.actionsContainer}>
        <Button
          title="Ventas y Caja"
          onPress={() => router.push('/ventas')}
          style={styles.actionBtn}
        />
        <Button
          title={
            pendientesCount > 0
              ? `Pedidos Web (${pendientesCount} pendiente${pendientesCount === 1 ? '' : 's'})`
              : 'Pedidos Web y Comprobantes'
          }
          variant={pendientesCount > 0 ? 'primary' : 'outline'}
          onPress={() => router.push('/pedidos-web')}
          style={styles.actionBtn}
        />
        <Button
          title="Registrar / Ver Movimientos"
          variant="outline"
          onPress={() => router.push('/(tabs)/movimientos')}
          style={styles.actionBtn}
        />
        <Button
          title="Gestionar Productos y Categorías"
          variant="outline"
          onPress={() => router.push('/(tabs)/productos')}
          style={styles.actionBtn}
        />
        <Button
          title="Gestionar Depósitos y Sedes"
          variant="outline"
          onPress={() => router.push('/(tabs)/depositos')}
          style={styles.actionBtn}
        />
        <Button
          title="Monedas y Tasas de Cambio"
          variant="outline"
          onPress={() => router.push('/tasas')}
          style={styles.actionBtn}
        />
        <Button
          title="Asistente IA (Telegram)"
          variant="outline"
          onPress={() => router.push('/bot')}
          style={styles.actionBtn}
        />
        <Button
          title="Mi Página Web (Catálogo en Vivo)"
          variant="outline"
          onPress={() => router.push('/mi-tienda')}
          style={styles.actionBtn}
        />
        <Button
          title="Sincronizar cola offline"
          variant="secondary"
          onPress={handleSincronizarManual}
          loading={syncing}
          style={styles.actionBtn}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: Colors.background,
    alignItems: 'center',
    padding: 20,
    paddingBottom: 32,
  },
  headerCard: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: 22,
    marginBottom: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    position: 'relative',
    ...Shadows.subtle,
  },
  bellButton: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 42,
    height: 42,
    borderRadius: Radius.pill,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  bellButtonActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  bellBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: Radius.pill,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Colors.surface,
  },
  bellBadgeText: {
    color: Colors.onAccent,
    fontSize: 10,
    fontWeight: '800',
  },
  planHighlightChip: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.primarySoft,
    borderWidth: 1,
    borderColor: Colors.secondary,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: Radius.pill,
  },
  planHighlightText: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  logo: {
    width: 72,
    height: 72,
    marginBottom: 10,
  },
  welcomeText: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  companyTitle: {
    color: Colors.textPrimary,
    fontSize: 22,
    fontWeight: '700',
    marginVertical: 4,
    textAlign: 'center',
  },
  badgesRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  planBadge: {
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radius.sm,
  },
  planText: {
    color: Colors.accent,
    fontSize: 12,
    fontWeight: '700',
  },
  roleBadge: {
    backgroundColor: Colors.primarySoft,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radius.sm,
  },
  roleText: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  subChip: {
    marginTop: 10,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.sm,
  },
  subChipText: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    maxWidth: 460,
    marginBottom: 16,
  },
  statCard: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    paddingVertical: 14,
    paddingHorizontal: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.subtle,
  },
  statNumber: {
    color: Colors.textPrimary,
    fontSize: 22,
    fontWeight: '700',
    marginTop: 6,
  },
  statLabel: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  statusCard: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: 18,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.subtle,
  },
  statusTitle: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 12,
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  statusLabel: {
    color: Colors.textSecondary,
    fontSize: 14,
  },
  statusValue: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  statusValueDanger: {
    color: Colors.danger,
  },
  actionsContainer: {
    width: '100%',
    maxWidth: 460,
    marginTop: 4,
  },
  actionBtn: {
    marginBottom: 10,
  },
});
