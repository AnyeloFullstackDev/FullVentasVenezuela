import { supabase } from './supabase';
import { Moneda } from '@/types/database.types';

// Lista de respaldo por si aún no se han insertado registros en la BD
export const MONEDAS_FALLBACK: Moneda[] = [
  { codigo: 'USD', nombre: 'Dólar Estadounidense', simbolo: '$', activa: true },
  { codigo: 'EUR', nombre: 'Euro', simbolo: '€', activa: true },
  { codigo: 'VES', nombre: 'Bolívar Digital', simbolo: 'Bs.', activa: true },
  { codigo: 'COP', nombre: 'Peso Colombiano', simbolo: '$', activa: true },
  { codigo: 'MXN', nombre: 'Peso Mexicano', simbolo: '$', activa: true },
  { codigo: 'ARS', nombre: 'Peso Argentino', simbolo: '$', activa: true },
  { codigo: 'CLP', nombre: 'Peso Chileno', simbolo: '$', activa: true },
  { codigo: 'PEN', nombre: 'Sol Peruano', simbolo: 'S/', activa: true },
];

/**
 * Obtiene la lista de monedas activas desde la base de datos Supabase
 */
export async function getMonedasActivas(): Promise<Moneda[]> {
  try {
    const { data, error } = await supabase
      .from('monedas')
      .select('*')
      .eq('activa', true)
      .order('codigo', { ascending: true });

    if (error || !data || data.length === 0) {
      return MONEDAS_FALLBACK;
    }

    return data;
  } catch (err) {
    console.warn('Error al cargar monedas desde Supabase, usando respaldo:', err);
    return MONEDAS_FALLBACK;
  }
}
