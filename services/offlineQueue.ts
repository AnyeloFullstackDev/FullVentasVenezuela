import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { QueueAction } from '@/types/database.types';

const QUEUE_KEY = '@offline_action_queue';

/**
 * Encola una acción offline genérica para sincronizar más tarde
 */
export async function enqueueOfflineAction(action: Omit<QueueAction, 'id' | 'createdAt' | 'synced'>): Promise<void> {
  try {
    const queue = await getOfflineQueue();
    const newItem: QueueAction = {
      ...action,
      id: `offline_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
      createdAt: new Date().toISOString(),
      synced: false,
    };
    queue.push(newItem);
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch (error) {
    console.error('Error al encolar acción offline:', error);
  }
}

/**
 * Obtiene todas las acciones pendientes de sincronización
 */
export async function getOfflineQueue(): Promise<QueueAction[]> {
  try {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (error) {
    console.error('Error al leer cola offline:', error);
    return [];
  }
}

/**
 * Limpia o actualiza la cola tras procesar las acciones
 */
export async function setOfflineQueue(queue: QueueAction[]): Promise<void> {
  try {
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch (error) {
    console.error('Error al actualizar cola offline:', error);
  }
}

/**
 * Listener que detecta reconexión a Internet
 */
export function initializeOfflineListener(onOnline?: () => void) {
  return NetInfo.addEventListener(state => {
    if (state.isConnected && state.isInternetReachable) {
      if (onOnline) {
        onOnline();
      }
    }
  });
}
