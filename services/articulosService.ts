import { supabase } from './supabase';
import { Articulo, MovimientoInventario } from '@/types/database.types';
import { encolarMovimientoOffline } from './offlineQueue';
import NetInfo from '@react-native-community/netinfo';

/**
 * Obtener todos los artículos de la empresa del usuario actual
 */
export async function getArticulos(): Promise<Articulo[]> {
  const { data, error } = await supabase
    .from('articulos')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error al obtener artículos:', error.message);
    throw error;
  }
  return data || [];
}

/**
 * Crear un artículo nuevo con verificación de límite (Plan prueba: máx 50)
 */
export async function crearArticulo(
  articulo: Omit<Articulo, 'id' | 'created_at'>,
  limiteArticulos: number = 50
): Promise<Articulo> {
  // 1. Contar artículos actuales de la empresa
  const { count, error: countError } = await supabase
    .from('articulos')
    .select('*', { count: 'exact', head: true });

  if (countError) throw countError;

  if (count !== null && count >= limiteArticulos) {
    throw new Error(`Has alcanzado el límite de ${limiteArticulos} artículos para el plan de prueba.`);
  }

  // 2. Insertar artículo
  const { data, error } = await supabase
    .from('articulos')
    .insert([articulo])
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
