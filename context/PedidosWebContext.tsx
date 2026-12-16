import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { supabase } from '@/services/supabase';
import { contarPedidosWebPendientes } from '@/services/pedidosWebService';
import {
  prepararAudioNotificaciones,
  reproducirSonidoPedidoWeb,
} from '@/services/soundService';
import {
  configurarManejadorNotificacionesPush,
  registrarPushDispositivoActual,
} from '@/services/pushNotificationsService';

export type AlertaPedidoWeb = {
  id: string;
  codigoPedido: string;
  clienteNombre: string | null;
  totalMoneda: number;
  moneda: string;
  createdAt: string;
};

type PedidosWebContextType = {
  pendientesCount: number;
  alertaActiva: AlertaPedidoWeb | null;
  realtimeVersion: number;
  descartarAlerta: () => void;
  refrescarPendientes: () => Promise<void>;
};

const PedidosWebContext = createContext<PedidosWebContextType>({
  pendientesCount: 0,
  alertaActiva: null,
  realtimeVersion: 0,
  descartarAlerta: () => {},
  refrescarPendientes: async () => {},
});

export function PedidosWebProvider({ children }: { children: React.ReactNode }) {
  const { session, user, empresaId, membershipStatus } = useAuth();
  const [pendientesCount, setPendientesCount] = useState(0);
  const [alertaActiva, setAlertaActiva] = useState<AlertaPedidoWeb | null>(null);
  const [realtimeVersion, setRealtimeVersion] = useState(0);
  const seenInsertIdsRef = useRef<Set<string>>(new Set());

  const activo = Boolean(session && empresaId && membershipStatus === 'active');

  const refrescarPendientes = useCallback(async () => {
    if (!activo || !empresaId) {
      setPendientesCount(0);
      return;
    }
    const total = await contarPedidosWebPendientes(empresaId);
    setPendientesCount(total);
  }, [activo, empresaId]);

  useEffect(() => {
    prepararAudioNotificaciones();
    configurarManejadorNotificacionesPush();
  }, []);

  // Registrar dispositivo en Supabase para recibir notificaciones push nativas con la APK cerrada
  useEffect(() => {
    if (!activo || !empresaId || !user?.id) return;
    void registrarPushDispositivoActual();
  }, [activo, empresaId, user?.id]);

  useEffect(() => {
    if (!activo || !empresaId) {
      return;
    }

    let cancelled = false;
    void contarPedidosWebPendientes(empresaId).then((total) => {
      if (!cancelled) setPendientesCount(total);
    });

    const channel = supabase
      .channel(`pedidos-web-empresa:${empresaId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'pedidos_web',
          filter: `empresa_id=eq.${empresaId}`,
        },
        (payload) => {
          const eventType = payload.eventType;
          const rawNew = payload.new as Record<string, unknown> | null;

          // Actualizar contador real desde servidor y avisar a la bandeja de Pedidos Web
          setRealtimeVersion((v) => v + 1);
          void contarPedidosWebPendientes(empresaId).then((total) => {
            if (!cancelled) setPendientesCount(total);
          });

          if (eventType === 'INSERT' && rawNew && typeof rawNew.id === 'string') {
            if (seenInsertIdsRef.current.has(rawNew.id)) return;
            seenInsertIdsRef.current.add(rawNew.id);

            const estado = String(rawNew.estado || 'pendiente');
            if (estado === 'pendiente') {
              setAlertaActiva({
                id: rawNew.id,
                codigoPedido: String(rawNew.codigo_pedido || 'NUEVO'),
                clienteNombre: rawNew.cliente_nombre ? String(rawNew.cliente_nombre) : null,
                totalMoneda: Number(rawNew.total_moneda ?? 0),
                moneda: String(rawNew.moneda || 'USD'),
                createdAt: String(rawNew.created_at || new Date().toISOString()),
              });
              void reproducirSonidoPedidoWeb();
            }
          }

          // Si otro usuario (dueño/operador) aprobó o rechazó el pedido mostrado en la alerta, cerrarla
          if (eventType === 'UPDATE' && rawNew && typeof rawNew.id === 'string') {
            const nuevoEstado = String(rawNew.estado || '');
            if (nuevoEstado !== 'pendiente') {
              setAlertaActiva((prev) => (prev && prev.id === rawNew.id ? null : prev));
            }
          }
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [activo, empresaId]);

  const descartarAlerta = useCallback(() => {
    setAlertaActiva(null);
  }, []);

  return (
    <PedidosWebContext.Provider
      value={{
        pendientesCount: activo ? pendientesCount : 0,
        alertaActiva: activo ? alertaActiva : null,
        realtimeVersion,
        descartarAlerta,
        refrescarPendientes,
      }}
    >
      {children}
    </PedidosWebContext.Provider>
  );
}

export function usePedidosWeb() {
  return useContext(PedidosWebContext);
}
