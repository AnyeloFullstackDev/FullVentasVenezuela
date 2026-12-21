import { supabase } from './supabase';
import { generarMutationId } from './offlineQueue';
import { formatearErrorSuscripcion } from './suscripcionesService';
import {
  MetodoPagoVenta,
  RegistrarVentaItemInput,
  ResumenVentas,
  VentaConDetalles,
  VentaDetalle,
} from '@/types/database.types';

export const METODOS_PAGO_OPCIONES: { codigo: MetodoPagoVenta; label: string }[] = [
  { codigo: 'PAGO_MOVIL', label: 'Pago Móvil' },
  { codigo: 'EFECTIVO_USD', label: 'Efectivo USD' },
  { codigo: 'PUNTO_VENTA', label: 'Punto de Venta' },
  { codigo: 'EFECTIVO_VES', label: 'Efectivo Bs.' },
  { codigo: 'ZELLE', label: 'Zelle' },
  { codigo: 'TRANSFERENCIA', label: 'Transferencia' },
  { codigo: 'BINANCE', label: 'Binance Pay' },
  { codigo: 'ZINLI', label: 'Zinli' },
  { codigo: 'OTRO', label: 'Otro método' },
  { codigo: 'MIXTO', label: 'Mixto' },
];

export const METODO_PAGO_LABEL: Record<MetodoPagoVenta, string> = {
  PAGO_MOVIL: 'Pago Móvil',
  EFECTIVO_USD: 'Efectivo USD',
  PUNTO_VENTA: 'Punto de Venta',
  EFECTIVO_VES: 'Efectivo Bs.',
  ZELLE: 'Zelle',
  TRANSFERENCIA: 'Transferencia',
  BINANCE: 'Binance Pay',
  ZINLI: 'Zinli',
  OTRO: 'Otro método',
  MIXTO: 'Mixto',
};

function unwrapSingle<T>(value: unknown): T | null {
  if (!value) return null;
  if (Array.isArray(value)) return (value[0] as T) ?? null;
  return value as T;
}

export async function registrarVenta(params: {
  empresaId: string;
  depositoId: string;
  metodoPago: MetodoPagoVenta;
  items: RegistrarVentaItemInput[];
  tasaCambioUsada: number;
  clienteNombre?: string | null;
  clienteIdentificacion?: string | null;
  observaciones?: string | null;
  clientMutationId?: string;
}): Promise<{
  id: string;
  numero_venta: string;
  total: number;
  total_ves: number;
  idempotent_replay: boolean;
}> {
  if (!params.empresaId || !params.depositoId) {
    throw new Error('Empresa y depósito son obligatorios para registrar la venta.');
  }
  if (!params.items || params.items.length === 0) {
    throw new Error('Agrega al menos un producto al carrito.');
  }
  if (!Number.isFinite(params.tasaCambioUsada) || params.tasaCambioUsada <= 0) {
    throw new Error('La tasa de cambio debe ser mayor a cero.');
  }

  const mutationId = params.clientMutationId || generarMutationId();

  const { data, error } = await supabase.rpc('registrar_venta', {
    p_empresa_id: params.empresaId,
    p_deposito_id: params.depositoId,
    p_metodo_pago: params.metodoPago,
    p_items: params.items.map((i) => ({
      producto_id: i.producto_id,
      presentacion_id: i.presentacion_id ?? null,
      cantidad: i.cantidad,
    })),
    p_tasa_cambio_usada: params.tasaCambioUsada,
    p_cliente_nombre: params.clienteNombre?.trim() || null,
    p_cliente_identificacion: params.clienteIdentificacion?.trim() || null,
    p_observaciones: params.observaciones?.trim() || null,
    p_client_mutation_id: mutationId,
  });

  if (error) {
    throw new Error(formatearErrorSuscripcion(error, 'No se pudo registrar la venta.'));
  }

  const res = data as {
    id: string;
    numero_venta: string;
    total: number;
    total_ves: number;
    idempotent_replay: boolean;
  };
  return {
    ...res,
    total: Number(res.total ?? 0),
    total_ves: Number(res.total_ves ?? 0),
  };
}

function mapVentaRow(row: Record<string, unknown>): VentaConDetalles {
  const rawDetalles = Array.isArray(row.detalles)
    ? (row.detalles as Record<string, unknown>[])
    : [];
  const detalles: VentaDetalle[] = rawDetalles.map((d) => ({
    ...(d as VentaDetalle),
    cantidad: Number(d.cantidad ?? 0),
    factor_conversion_usado: Number(d.factor_conversion_usado ?? 1),
    cantidad_base: Number(d.cantidad_base ?? 0),
    precio_unitario: Number(d.precio_unitario ?? 0),
    costo_unitario_base: Number(d.costo_unitario_base ?? 0),
    subtotal: Number(d.subtotal ?? 0),
    costo_total: Number(d.costo_total ?? 0),
  }));

  return {
    ...(row as VentaConDetalles),
    tasa_cambio_usada: Number(row.tasa_cambio_usada ?? 1),
    subtotal: Number(row.subtotal ?? 0),
    total: Number(row.total ?? 0),
    total_ves: Number(row.total_ves ?? 0),
    costo_total: Number(row.costo_total ?? 0),
    margen_bruto: Number(row.margen_bruto ?? 0),
    deposito: unwrapSingle(row.deposito),
    detalles,
  };
}

export async function getVentas(
  empresaId: string,
  opts?: { limite?: number; offset?: number; desdeIso?: string; hastaIso?: string }
): Promise<VentaConDetalles[]> {
  if (!empresaId) {
    throw new Error('Se requiere una empresa activa para consultar ventas.');
  }

  const limite = Math.max(1, Math.min(opts?.limite ?? 60, 500));
  const offset = Math.max(0, opts?.offset ?? 0);

  let query = supabase
    .from('ventas')
    .select(
      `
      *,
      deposito:depositos(id, nombre, codigo),
      detalles:ventas_detalle(*)
    `
    )
    .eq('empresa_id', empresaId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limite - 1);

  if (opts?.desdeIso) {
    query = query.gte('created_at', opts.desdeIso);
  }
  if (opts?.hastaIso) {
    query = query.lte('created_at', opts.hastaIso);
  }

  const { data, error } = await query;
  if (error) throw error;

  return (data || []).map((row) => mapVentaRow(row as Record<string, unknown>));
}

export async function getVentasPaginadas(
  empresaId: string,
  opts?: { limit?: number; offset?: number; desdeIso?: string; hastaIso?: string }
): Promise<{ items: VentaConDetalles[]; total: number; hasMore: boolean }> {
  if (!empresaId) {
    throw new Error('Se requiere una empresa activa para consultar ventas.');
  }

  const limit = Math.max(1, Math.min(opts?.limit ?? 30, 100));
  const offset = Math.max(0, opts?.offset ?? 0);

  let query = supabase
    .from('ventas')
    .select(
      `
      *,
      deposito:depositos(id, nombre, codigo),
      detalles:ventas_detalle(*)
    `,
      { count: 'exact' }
    )
    .eq('empresa_id', empresaId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (opts?.desdeIso) {
    query = query.gte('created_at', opts.desdeIso);
  }
  if (opts?.hastaIso) {
    query = query.lte('created_at', opts.hastaIso);
  }

  const { data, error, count } = await query;
  if (error) throw error;

  const items = (data || []).map((row) => mapVentaRow(row as Record<string, unknown>));
  const total = typeof count === 'number' ? count : offset + items.length;
  return {
    items,
    total,
    hasMore: offset + items.length < total,
  };
}

/**
 * Descarga todas las ventas de un período en lotes de 500 para exportación CSV/Excel.
 */
export async function exportarVentasPeriodo(
  empresaId: string,
  desdeIso: string,
  hastaIso: string,
  opts?: { maxRows?: number }
): Promise<VentaConDetalles[]> {
  if (!empresaId) {
    throw new Error('Se requiere una empresa activa para exportar ventas.');
  }

  const pageSize = 500;
  const maxRows = Math.max(500, Math.min(opts?.maxRows ?? 10000, 20000));
  const acumulado: VentaConDetalles[] = [];

  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const batch = await getVentas(empresaId, {
      limite: pageSize,
      offset,
      desdeIso,
      hastaIso,
    });
    acumulado.push(...batch);
    if (batch.length < pageSize) break;
  }

  return acumulado;
}

export async function anularVenta(
  empresaId: string,
  ventaId: string,
  motivo?: string | null
): Promise<void> {
  if (!empresaId || !ventaId) {
    throw new Error('Datos insuficientes para anular la venta.');
  }

  const { error } = await supabase.rpc('anular_venta', {
    p_empresa_id: empresaId,
    p_venta_id: ventaId,
    p_motivo: motivo?.trim() || null,
  });

  if (error) {
    throw new Error(formatearErrorSuscripcion(error, 'No se pudo anular la venta.'));
  }
}

export async function getResumenVentas(
  empresaId: string,
  desdeIso: string,
  hastaIso: string
): Promise<ResumenVentas> {
  if (!empresaId) {
    throw new Error('Se requiere una empresa activa para consultar reportes.');
  }

  const { data, error } = await supabase.rpc('obtener_resumen_ventas', {
    p_empresa_id: empresaId,
    p_desde: desdeIso,
    p_hasta: hastaIso,
  });

  if (error) throw error;

  const raw = data as ResumenVentas;
  return {
    cantidad_ventas: Number(raw.cantidad_ventas ?? 0),
    cantidad_anuladas: Number(raw.cantidad_anuladas ?? 0),
    total_vendido: Number(raw.total_vendido ?? 0),
    total_ves: Number(raw.total_ves ?? 0),
    costo_total:
      raw.costo_total !== null && raw.costo_total !== undefined
        ? Number(raw.costo_total)
        : null,
    margen_bruto:
      raw.margen_bruto !== null && raw.margen_bruto !== undefined
        ? Number(raw.margen_bruto)
        : null,
    desglose_metodos_pago: (raw.desglose_metodos_pago || []).map((m) => ({
      ...m,
      cantidad: Number(m.cantidad ?? 0),
      total: Number(m.total ?? 0),
      total_ves: Number(m.total_ves ?? 0),
    })),
    top_productos: (raw.top_productos || []).map((p) => ({
      ...p,
      unidades_base: Number(p.unidades_base ?? 0),
      total: Number(p.total ?? 0),
    })),
  };
}
