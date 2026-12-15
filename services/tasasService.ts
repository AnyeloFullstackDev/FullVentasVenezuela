import { supabase } from './supabase';
import { formatearErrorSuscripcion } from './suscripcionesService';
import { TasaCambioEmpresa, TasaVigente } from '@/types/database.types';

function mapTasa(row: Record<string, unknown>): TasaCambioEmpresa {
  return {
    ...(row as TasaCambioEmpresa),
    tasa: Number(row.tasa ?? 1),
  };
}

export async function getTasasEmpresa(
  empresaId: string,
  opts?: { limite?: number }
): Promise<TasaCambioEmpresa[]> {
  if (!empresaId) {
    throw new Error('Se requiere una empresa activa para consultar tasas de cambio.');
  }

  const { data, error } = await supabase
    .from('tasas_cambio_empresa')
    .select('*')
    .eq('empresa_id', empresaId)
    .order('fecha_efectiva', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(opts?.limite ?? 50);

  if (error) throw error;
  return (data || []).map((row) => mapTasa(row as Record<string, unknown>));
}

/**
 * Obtiene la tasa vigente para un par de monedas (ej. USD -> VES):
 * 1. Más reciente registrada por la empresa (directa).
 * 2. Inversa registrada por la empresa (1 / tasa).
 * 3. Tasa global de referencia (`tasas_cambio_globales`) si existe.
 */
export async function getTasaVigente(
  empresaId: string,
  monedaOrigen: string,
  monedaDestino: string
): Promise<TasaVigente | null> {
  const origen = monedaOrigen.trim().toUpperCase();
  const destino = monedaDestino.trim().toUpperCase();

  if (!empresaId || !origen || !destino || origen === destino) {
    return null;
  }

  // 1. Directa de la empresa
  const { data: directa } = await supabase
    .from('tasas_cambio_empresa')
    .select('moneda_origen, moneda_destino, tasa, fecha_efectiva')
    .eq('empresa_id', empresaId)
    .eq('moneda_origen', origen)
    .eq('moneda_destino', destino)
    .order('fecha_efectiva', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (directa && Number(directa.tasa) > 0) {
    return {
      moneda_origen: origen,
      moneda_destino: destino,
      tasa: Number(directa.tasa),
      fecha_efectiva: directa.fecha_efectiva,
      origen: 'empresa',
    };
  }

  // 2. Inversa de la empresa
  const { data: inversa } = await supabase
    .from('tasas_cambio_empresa')
    .select('moneda_origen, moneda_destino, tasa, fecha_efectiva')
    .eq('empresa_id', empresaId)
    .eq('moneda_origen', destino)
    .eq('moneda_destino', origen)
    .order('fecha_efectiva', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (inversa && Number(inversa.tasa) > 0) {
    return {
      moneda_origen: origen,
      moneda_destino: destino,
      tasa: Number((1 / Number(inversa.tasa)).toFixed(6)),
      fecha_efectiva: inversa.fecha_efectiva,
      origen: 'inversa',
    };
  }

  // 3. Global de respaldo
  const { data: globalRow } = await supabase
    .from('tasas_cambio_globales')
    .select('moneda_origen, moneda_destino, tasa, fecha')
    .eq('moneda_origen', origen)
    .eq('moneda_destino', destino)
    .order('fecha', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (globalRow && Number(globalRow.tasa) > 0) {
    return {
      moneda_origen: origen,
      moneda_destino: destino,
      tasa: Number(globalRow.tasa),
      fecha_efectiva: globalRow.fecha,
      origen: 'global',
    };
  }

  return null;
}

export async function registrarTasaEmpresa(params: {
  empresaId: string;
  moneda_origen: string;
  moneda_destino: string;
  tasa: number;
  fecha_efectiva?: string;
}): Promise<TasaCambioEmpresa> {
  const origen = params.moneda_origen.trim().toUpperCase();
  const destino = params.moneda_destino.trim().toUpperCase();

  if (!params.empresaId) {
    throw new Error('Se requiere una empresa activa.');
  }
  if (!origen || !destino || origen === destino) {
    throw new Error('La moneda de origen y destino deben ser distintas.');
  }
  if (!Number.isFinite(params.tasa) || params.tasa <= 0) {
    throw new Error('La tasa de cambio debe ser un número mayor a cero.');
  }

  const { data, error } = await supabase
    .from('tasas_cambio_empresa')
    .insert([
      {
        empresa_id: params.empresaId,
        moneda_origen: origen,
        moneda_destino: destino,
        tasa: params.tasa,
        fecha_efectiva: params.fecha_efectiva || new Date().toISOString(),
      },
    ])
    .select()
    .single();

  if (error) {
    throw new Error(formatearErrorSuscripcion(error, 'No se pudo registrar la tasa de cambio.'));
  }
  return mapTasa(data as Record<string, unknown>);
}

export function convertirMonto(monto: number, tasa: number): number {
  if (!Number.isFinite(monto) || !Number.isFinite(tasa) || tasa <= 0) return 0;
  return Math.round(monto * tasa * 100) / 100;
}
