import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { sincronizarColaOffline } from '@/services/offlineQueue';
import { Colors } from '@/constants/colors';

export default function OfflineBanner() {
  const [isOffline, setIsOffline] = useState(false);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const offline = !state.isConnected || !state.isInternetReachable;
      setIsOffline(offline);

      // Si recuperó la conexión, intentamos sincronizar
      if (!offline) {
        setSyncing(true);
        sincronizarColaOffline().finally(() => {
          setSyncing(false);
        });
      }
    });

    return () => unsubscribe();
  }, []);

  if (!isOffline && !syncing) return null;

  return (
    <View style={[styles.banner, syncing && styles.syncingBanner]}>
      <Text style={styles.text}>
        {syncing
          ? '🔄 Sincronizando movimientos pendientes con el servidor...'
          : '⚠️ Modo sin conexión: los movimientos se guardarán en tu dispositivo.'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: Colors.secondary,
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  syncingBanner: {
    backgroundColor: Colors.primary,
  },
  text: {
    color: '#070C1A',
    fontSize: 12,
    fontWeight: 'bold',
    textAlign: 'center',
  },
});
