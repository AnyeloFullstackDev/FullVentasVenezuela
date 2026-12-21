import { supabase } from './supabase';
import { formatearErrorSuscripcion } from './suscripcionesService';
import { Presentacion } from '@/types/database.types';

function mapPresentacion(row: Record<string, unknown>): Presentacion {
  return {
    ...(row as Presentacion),
    factor_conversion: Number(row.factor_conversion ?? 1),
    precio_venta:
      row.precio_venta !== null && row.precio_venta !== undefined
        ? Number(row.precio_venta)
        : null,
  };
}

export async function getPresentacionesEmpresa(
  empresaId: string,
  opts?: { soloActivas?: boolean }
): Promise<Presentacion[]> {
  if (!empresaId) {
    throw new Error('Se requiere una empresa activa para consultar presentaciones.');
  }

  let query = supabase
    .from('presentaciones')
    .select('*')
    .eq('empresa_id', empresaId)
    .order('es_predeterminada', { ascending: false })
    .order('nombre', { ascending: true });

  if (opts?.soloActivas) {
    query = query.eq('activa', true);
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map((row) => mapPresentacion(row as Record<string, unknown>));
}

export async function getPresentacionesPorProductos(
  empresaId: string,
  productoIds: string[],
  opts?: { soloActivas?: boolean }
): Promise<Presentacion[]> {
  if (!empresaId || productoIds.length === 0) return [];

  const uniqueIds = Array.from(new Set(productoIds));
  let query = supabase
    .from('presentaciones')
    .select('*')
    .eq('empresa_id', empresaId)
    .in('producto_id', uniqueIds)
    .order('es_predeterminada', { ascending: false })
    .order('nombre', { ascending: true });

  if (opts?.soloActivas) {
    query = query.eq('activa', true);
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map((row) => mapPresentacion(row as Record<string, unknown>));
}

export async function getPresentacionesPorProducto(
  empresaId: string,
  productoId: string,
  opts?: { soloActivas?: boolean }
): Promise<Presentacion[]> {
  if (!empresaId || !productoId) return [];

  let query = supabase
    .from('presentaciones')
    .select('*')
    .eq('empresa_id', empresaId)
    .eq('producto_id', productoId)
    .order('es_predeterminada', { ascending: false })
    .order('nombre', { ascending: true });

  if (opts?.soloActivas) {
    query = query.eq('activa', true);
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map((row) => mapPresentacion(row as Record<string, unknown>));
}

export async function crearPresentacion(params: {
  empresaId: string;
  producto_id: string;
  nombre: string;
  factor_conversion: number;
  precio_venta?: number | null;
  codigo_barras?: string | null;
  es_predeterminada?: boolean;
}): Promise<Presentacion> {
  const nombreLimpio = params.nombre.trim();
  if (!params.empresaId || !params.producto_id) {
    throw new Error('Empresa y producto son obligatorios.');
  }
  if (nombreLimpio.length < 2) {
    throw new Error('El nombre de la presentación debe tener al menos 2 caracteres.');
  }
  if (!Number.isFinite(params.factor_conversion) || params.factor_conversion <= 0) {
    throw new Error('El factor de conversión debe ser un número mayor a cero.');
  }
  if (
    params.precio_venta !== undefined &&
    params.precio_venta !== null &&
    (!Number.isFinite(params.precio_venta) || params.precio_venta < 0)
  ) {
    throw new Error('El precio de venta debe ser mayor o igual a cero.');
  }

  const { data, error } = await supabase
    .from('presentaciones')
    .insert([
      {
        empresa_id: params.empresaId,
        producto_id: params.producto_id,
        nombre: nombreLimpio,
        factor_conversion: params.factor_conversion,
        precio_venta: params.precio_venta ?? null,
        codigo_barras: params.codigo_barras?.trim() || null,
        es_predeterminada: Boolean(params.es_predeterminada),
        activa: true,
      },
    ])
    .select()
    .single();

  if (error) {
    throw new Error(formatearErrorSuscripcion(error, 'No se pudo crear la presentación.'));
  }
  return mapPresentacion(data as Record<string, unknown>);
}

export async function actualizarPresentacion(
  empresaId: string,
  presentacionId: string,
  cambios: {
    nombre?: string;
    factor_conversion?: number;
    precio_venta?: number | null;
    codigo_barras?: string | null;
    es_predeterminada?: boolean;
    activa?: boolean;
  }
): Promise<Presentacion> {
  if (!empresaId || !presentacionId) {
    throw new Error('Datos insuficientes para actualizar la presentación.');
  }

  const payload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (cambios.nombre !== undefined) {
    const limpio = cambios.nombre.trim();
    if (limpio.length < 2) {
      throw new Error('El nombre de la presentación debe tener al menos 2 caracteres.');
    }
    payload.nombre = limpio;
  }
  if (cambios.factor_conversion !== undefined) {
    if (!Number.isFinite(cambios.factor_conversion) || cambios.factor_conversion <= 0) {
      throw new Error('El factor de conversión debe ser mayor a cero.');
    }
    payload.factor_conversion = cambios.factor_conversion;
  }
  if (cambios.precio_venta !== undefined) {
    if (
      cambios.precio_venta !== null &&
      (!Number.isFinite(cambios.precio_venta) || cambios.precio_venta < 0)
    ) {
      throw new Error('El precio de venta debe ser mayor o igual a cero.');
    }
    payload.precio_venta = cambios.precio_venta;
  }
  if (cambios.codigo_barras !== undefined) {
    payload.codigo_barras = cambios.codigo_barras?.trim() || null;
  }
  if (cambios.es_predeterminada !== undefined) {
    payload.es_predeterminada = cambios.es_predeterminada;
  }
  if (cambios.activa !== undefined) {
    payload.activa = cambios.activa;
  }

  const { data, error } = await supabase
    .from('presentaciones')
    .update(payload)
    .eq('id', presentacionId)
    .eq('empresa_id', empresaId)
    .select()
    .single();

  if (error) {
    throw new Error(formatearErrorSuscripcion(error, 'No se pudo actualizar la presentación.'));
  }
  return mapPresentacion(data as Record<string, unknown>);
}

export async function cambiarEstadoPresentacion(
  empresaId: string,
  presentacionId: string,
  activa: boolean
): Promise<Presentacion> {
  return actualizarPresentacion(empresaId, presentacionId, { activa });
}
