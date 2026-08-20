import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { supabase } from './supabase';
import { MovimientoInventario } from '@/types/database.types';

const QUEUE_KEY = '@offline_inventory_queue';

/**
 * Guarda un movimiento de inventario en la cola local si no hay conexión
 */
export async function encolarMovimientoOffline(movimiento: MovimientoInventario): Promise<void> {
  try {
    const colaActual = await obtenerColaPendiente();
    colaActual.push({ ...movimiento, sincronizado: false });
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(colaActual));
  } catch (error) {
    console.error('Error al guardar en cola offline:', error);
  }
}

/**
 * Obtiene todos los movimientos pendientes de sincronizar
 */
export async function obtenerColaPendiente(): Promise<MovimientoInventario[]> {
  try {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (error) {
    console.error('Error al leer cola offline:', error);
    return [];
  }
}

/**
 * Sincroniza la cola local enviando los registros pendientes a Supabase
 */
export async function sincronizarColaOffline(): Promise<{ sincronizados: number; errores: number }> {
  const cola = await obtenerColaPendiente();
  if (cola.length === 0) return { sincronizados: 0, errores: 0 };

  const pendientesRestantes: MovimientoInventario[] = [];
  let sincronizados = 0;
  let errores = 0;

  for (const item of cola) {
    try {
      const { error } = await supabase.from('movimientos_inventario').insert({
        empresa_id: item.empresa_id,
        producto_id: item.producto_id,
        deposito_origen_id: item.deposito_origen_id,
        deposito_destino_id: item.deposito_destino_id,
        usuario_id: item.usuario_id,
        tipo_movimiento: item.tipo_movimiento,
        cantidad: item.cantidad,
        costo_unitario: item.costo_unitario,
        tasa_cambio_usada: item.tasa_cambio_usada,
        referencia: item.referencia,
        observaciones: item.observaciones,
      });

      if (error) {
        pendientesRestantes.push(item);
        errores++;
      } else {
        sincronizados++;
      }
    } catch {
      pendientesRestantes.push(item);
      errores++;
    }
  }

  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(pendientesRestantes));
  return { sincronizados, errores };
}

/**
 * Listener que escucha cambios de red y sincroniza automáticamente al recuperar conexión
 */
export function inicializarListenerOffline(onSync?: (result: { sincronizados: number; errores: number }) => void) {
  return NetInfo.addEventListener(state => {
    if (state.isConnected && state.isInternetReachable) {
      sincronizarColaOffline().then(res => {
        if (res.sincronizados > 0 && onSync) {
          onSync(res);
        }
      });
    }
  });
}
