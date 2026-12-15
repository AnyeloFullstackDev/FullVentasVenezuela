import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useAuth } from '@/context/AuthContext';
import {
  obtenerResumenCola,
  sincronizarColaOffline,
  suscribirCambiosCola,
} from '@/services/offlineQueue';
import { Colors } from '@/constants/colors';

export default function OfflineBanner() {
  const { user, empresaId, membershipStatus } = useAuth();
  const [isOffline, setIsOffline] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [conflictos, setConflictos] = useState(0);
  const [syncedCount, setSyncedCount] = useState(0);
  const syncedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const userId = user?.id ?? null;
  const canSync = Boolean(userId && empresaId && membershipStatus === 'active');

  useEffect(() => {
    if (!canSync || !userId || !empresaId) {
      return;
    }

    let active = true;

    const mostrarSincronizados = (count: number) => {
      if (!active || count <= 0) return;
      setSyncedCount(count);
      if (syncedTimerRef.current) clearTimeout(syncedTimerRef.current);
      syncedTimerRef.current = setTimeout(() => {
        if (active) setSyncedCount(0);
      }, 4500);
    };

    obtenerResumenCola(userId, empresaId).then((res) => {
      if (active) setConflictos(res.conflictos);
    });

    const unsubQueue = suscribirCambiosCola((ev) => {
      if (!active || ev.userId !== userId || ev.empresaId !== empresaId) return;
      if (typeof ev.conflictos === 'number') {
        setConflictos(ev.conflictos);
      } else {
        obtenerResumenCola(userId, empresaId).then((res) => {
          if (active) setConflictos(res.conflictos);
        });
      }
      if (ev.sincronizados && ev.sincronizados > 0) {
        mostrarSincronizados(ev.sincronizados);
      }
    });

    const unsubscribe = NetInfo.addEventListener((state) => {
      const offline = !state.isConnected || state.isInternetReachable === false;
      if (!active) return;
      setIsOffline(offline);

      if (!offline) {
        setSyncing(true);
        sincronizarColaOffline(userId, empresaId)
          .then((res) => {
            if (!active) return;
            setConflictos(res.conflictos);
            if (res.sincronizados > 0) {
              mostrarSincronizados(res.sincronizados);
            }
          })
          .finally(() => {
            if (active) setSyncing(false);
          });
      }
    });

    return () => {
      active = false;
      unsubQueue();
      unsubscribe();
      if (syncedTimerRef.current) clearTimeout(syncedTimerRef.current);
    };
  }, [canSync, userId, empresaId]);

  const effectiveSyncing = canSync ? syncing : false;
  const effectiveConflictos = canSync ? conflictos : 0;
  const effectiveSynced = canSync ? syncedCount : 0;

  if (!isOffline && !effectiveSyncing && effectiveConflictos === 0 && effectiveSynced === 0) {
    return null;
  }

  const isSuccessOnly = !isOffline && !effectiveSyncing && effectiveConflictos === 0 && effectiveSynced > 0;
  const isConflictOnly = !isOffline && !effectiveSyncing && effectiveConflictos > 0;

  return (
    <View
      style={[
        styles.banner,
        effectiveSyncing && styles.syncingBanner,
        isConflictOnly && styles.conflictBanner,
        isSuccessOnly && styles.successBanner,
      ]}
    >
      <Text
        style={[
          styles.text,
          (effectiveSyncing || isConflictOnly) && styles.textOnSolid,
          isSuccessOnly && styles.successText,
        ]}
      >
        {effectiveSyncing
          ? 'Sincronizando movimientos pendientes con el servidor...'
          : isOffline
            ? 'Modo sin conexión: los movimientos se guardarán de forma local para tu cuenta.'
            : isConflictOnly
              ? `Hay ${effectiveConflictos} movimiento(s) offline en conflicto rechazados por el servidor.`
              : `${effectiveSynced} movimiento(s) sincronizado(s) automáticamente con el servidor.`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: Colors.accentSoft,
    borderBottomWidth: 1,
    borderBottomColor: Colors.accent,
    paddingVertical: 9,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  syncingBanner: {
    backgroundColor: Colors.primary,
    borderBottomColor: Colors.primary,
  },
  conflictBanner: {
    backgroundColor: Colors.danger,
    borderBottomColor: Colors.danger,
  },
  successBanner: {
    backgroundColor: Colors.successSoft,
    borderBottomColor: Colors.secondary,
  },
  text: {
    color: Colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  textOnSolid: {
    color: Colors.onPrimary,
  },
  successText: {
    color: Colors.success,
  },
});
