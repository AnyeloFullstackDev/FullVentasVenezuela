import { supabase } from './supabase';
import { Producto, MovimientoInventario } from '@/types/database.types';
import { encolarMovimientoOffline } from './offlineQueue';
import NetInfo from '@react-native-community/netinfo';

/**
 * Obtener todos los productos de la empresa del usuario actual
 */
export async function getProductos(): Promise<Producto[]> {
  const { data, error } = await supabase
    .from('productos')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error al obtener productos:', error.message);
    throw error;
  }
  return data || [];
}

/**
 * Crear un producto nuevo con verificación de límite (Plan prueba: máx 50)
 */
export async function crearProducto(
  producto: Omit<Producto, 'id' | 'created_at' | 'updated_at'>,
  limiteProductos: number = 50
): Promise<Producto> {
  // 1. Contar productos actuales de la empresa
  const { count, error: countError } = await supabase
    .from('productos')
    .select('*', { count: 'exact', head: true });

  if (countError) throw countError;

  if (count !== null && count >= limiteProductos) {
    throw new Error(`Has alcanzado el límite de ${limiteProductos} productos para el plan de prueba.`);
  }

  // 2. Insertar producto
  const { data, error } = await supabase
    .from('productos')
    .insert([producto])
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Registrar salida de inventario con soporte Offline automático
 */
export async function registrarSalidaInventario(
  movimiento: Omit<MovimientoInventario, 'id' | 'sincronizado'>
): Promise<{ offline: boolean; success: boolean }> {
  const netState = await NetInfo.fetch();

  // Si no hay conexión, guardamos en la cola local
  if (!netState.isConnected || !netState.isInternetReachable) {
    const idLocal = `offline_${Date.now()}`;
    await encolarMovimientoOffline({
      ...movimiento,
      id: idLocal,
      sincronizado: false,
    });
    return { offline: true, success: true };
  }

  // Si hay conexión, guardamos directo en Supabase
  const { error } = await supabase
    .from('movimientos_inventario')
    .insert([movimiento]);

  if (error) throw error;
  return { offline: false, success: true };
}
