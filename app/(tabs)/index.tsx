import React, { useState } from 'react';
import { StyleSheet, View, Text, ScrollView, Alert } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '@/context/AuthContext';
import { enqueueOfflineAction, getOfflineQueue } from '@/services/offlineQueue';
import Button from '@/components/ui/Button';
import { Colors } from '@/constants/colors';

export default function HomeScreen() {
  const { user, profile } = useAuth();
  const [loadingAction, setLoadingAction] = useState(false);
  const [queueCount, setQueueCount] = useState<number | null>(null);

  const handleTestOfflineQueue = async () => {
    setLoadingAction(true);
    try {
      await enqueueOfflineAction({
        type: 'DEMO_ACTION',
        payload: {
          timestamp: new Date().toISOString(),
          userId: user?.id || 'demo_user',
          note: 'Acción de prueba desde el panel de inicio',
        },
      });

      const queue = await getOfflineQueue();
      setQueueCount(queue.length);

      Alert.alert(
        '💾 Cola Offline Actualizada',
        `Se ha guardado una acción en la cola local. Total elementos en cola: ${queue.length}`
      );
    } catch (e: any) {
      Alert.alert('Aviso', e.message || 'Error al procesar acción.');
    } finally {
      setLoadingAction(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.headerCard}>
        <View style={styles.iconContainer}>
          <Ionicons name="rocket-outline" size={48} color={Colors.primary} />
        </View>
        <Text style={styles.welcomeText}>¡Bienvenido al Boilerplate!</Text>
        <Text style={styles.userTitle}>{profile?.full_name || user?.email || 'Usuario'}</Text>
        
        <View style={styles.badge}>
          <Ionicons name="shield-checkmark-outline" size={14} color={Colors.secondaryLight} />
          <Text style={styles.badgeText}>Sesión Activa & Protegida</Text>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>🛠️ Módulos Preconfigurados</Text>
        <View style={styles.featureRow}>
          <Ionicons name="checkmark-circle" size={18} color={Colors.success} />
          <Text style={styles.featureText}>Expo SDK 54 + Expo Router</Text>
        </View>
        <View style={styles.featureRow}>
          <Ionicons name="checkmark-circle" size={18} color={Colors.success} />
          <Text style={styles.featureText}>Supabase Auth con SecureStore</Text>
        </View>
        <View style={styles.featureRow}>
          <Ionicons name="checkmark-circle" size={18} color={Colors.success} />
          <Text style={styles.featureText}>Detección de red y cola Offline</Text>
        </View>
        <View style={styles.featureRow}>
          <Ionicons name="checkmark-circle" size={18} color={Colors.success} />
          <Text style={styles.featureText}>Componentes UI y tema oscuro</Text>
        </View>
      </View>

      <View style={styles.actionsContainer}>
        <Button
          title="⚡ Probar Cola Offline"
          onPress={handleTestOfflineQueue}
          loading={loadingAction}
          style={styles.actionBtn}
        />
        {queueCount !== null && (
          <Text style={styles.queueInfoText}>
            Elementos pendientes en cola local: {queueCount}
          </Text>
        )}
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
    marginBottom: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  iconContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: Colors.surfaceLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  welcomeText: {
    color: Colors.textMuted,
    fontSize: 14,
  },
  userTitle: {
    color: Colors.text,
    fontSize: 20,
    fontWeight: 'bold',
    marginVertical: 4,
    textAlign: 'center',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(92, 107, 192, 0.15)',
    borderWidth: 1,
    borderColor: Colors.secondary,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
    marginTop: 8,
  },
  badgeText: {
    color: Colors.secondaryLight,
    fontSize: 12,
    fontWeight: '600',
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  sectionTitle: {
    color: Colors.text,
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 12,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginVertical: 4,
  },
  featureText: {
    color: Colors.textMuted,
    fontSize: 14,
  },
  actionsContainer: {
    width: '100%',
    maxWidth: 420,
    marginTop: 4,
  },
  actionBtn: {
    marginBottom: 8,
  },
  queueInfoText: {
    color: Colors.primaryLight,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 4,
  },
});
