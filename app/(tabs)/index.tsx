import React, { useState } from 'react';
import { StyleSheet, View, Text, ScrollView, Alert, Image } from 'react-native';
import { useAuth } from '@/context/AuthContext';
import { registrarSalidaInventario } from '@/services/articulosService';
import Button from '@/components/ui/Button';
import { Colors } from '@/constants/colors';

const LogoImage = require('@/assets/logos/logo.png');

export default function Index() {
  const { user, nombreEmpresa, empresaId, empresa } = useAuth();
  const [loadingAction, setLoadingAction] = useState(false);

  const handleTestSalidaOffline = async () => {
    setLoadingAction(true);
    try {
      const res = await registrarSalidaInventario({
        empresa_id: empresaId || 'empresa_demo',
        producto_id: 'prod_123',
        tipo_movimiento: 'SALIDA',
        cantidad: 1,
        costo_unitario: 0,
        tasa_cambio_usada: 1,
        referencia: 'Venta rápida (Prueba)',
        observaciones: 'Prueba de salida desde panel',
        usuario_id: user?.id || 'usr_demo',
      });

      if (res.offline) {
        Alert.alert(
          '💾 Guardado Offline',
          'No hay conexión a internet. La salida se guardó en la cola local de tu teléfono y se sincronizará automáticamente al reconectar.'
        );
      } else {
        Alert.alert('✅ Éxito', 'Salida registrada directamente en Supabase.');
      }
    } catch (e: any) {
      Alert.alert('Aviso', e.message || 'Error al procesar movimiento.');
    } finally {
      setLoadingAction(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.headerCard}>
        <Image source={LogoImage} style={styles.logo} resizeMode="contain" />
        <Text style={styles.welcomeText}>Panel de Control</Text>
        <Text style={styles.companyTitle}>{nombreEmpresa || 'FullVentasVenezuela'}</Text>
        <View style={styles.planBadge}>
          <Text style={styles.planText}>
            Moneda: {empresa?.moneda_principal || 'USD'}
          </Text>
        </View>
      </View>

      <View style={styles.actionsContainer}>
        <Button
          title="📦 Probar Registro de Salida"
          onPress={handleTestSalidaOffline}
          loading={loadingAction}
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
  },
  headerCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: Colors.surface,
    borderRadius: 20,
    padding: 24,
    marginBottom: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  logo: {
    width: 80,
    height: 80,
    marginBottom: 12,
  },
  welcomeText: {
    color: Colors.textMuted,
    fontSize: 14,
  },
  companyTitle: {
    color: Colors.primary,
    fontSize: 22,
    fontWeight: 'bold',
    marginVertical: 4,
    textAlign: 'center',
  },
  planBadge: {
    backgroundColor: Colors.surfaceLight,
    borderWidth: 1,
    borderColor: Colors.secondary,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
    marginTop: 8,
  },
  planText: {
    color: Colors.secondaryLight,
    fontSize: 13,
    fontWeight: '700',
  },
  actionsContainer: {
    width: '100%',
    maxWidth: 380,
    marginTop: 10,
  },
  actionBtn: {
    marginBottom: 10,
  },
});
