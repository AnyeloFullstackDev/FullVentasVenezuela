import NetInfo from '@react-native-community/netinfo';
import { supabase } from './supabase';
import { encolarMovimientoOffline, generarMutationId } from './offlineQueue';
import { formatearErrorSuscripcion } from './suscripcionesService';
import {
  MovimientoInventarioPayload,
  Presentacion,
  Producto,
  ProductoConDetalles,
} from '@/types/database.types';

function mapProductoConDetalles(row: Record<string, unknown>): ProductoConDetalles {
  const rawCat = row.categoria;
  const categoria = Array.isArray(rawCat) ? rawCat[0] ?? null : rawCat ?? null;
  const stocks = Array.isArray(row.inventario_stock)
    ? (row.inventario_stock as { cantidad?: number | string | null }[])
    : [];
  const stock_total = stocks.reduce((acc, item) => acc + Number(item.cantidad ?? 0), 0);

  const { inventario_stock: _ignored, ...rest } = row;
  return {
    ...(rest as Producto),
    precio_base: Number(rest.precio_base ?? 0),
    costo_base: Number(rest.costo_base ?? 0),
    categoria,
    stock_total,
  } as ProductoConDetalles;
}

function sanitizarTerminoPostgrest(raw: string): string {
  // Evita caracteres que rompen la sintaxis de filtros `.or(...)` en PostgREST
  return raw
    .trim()
    .replace(/[,()*%\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export type PaginatedProductosResult = {
  items: ProductoConDetalles[];
  total: number;
  hasMore: boolean;
};

/**
 * Obtener productos activos (no eliminados lógicamente) de la empresa autorizada.
 */
export async function getProductos(empresaId: string): Promise<Producto[]> {
  if (!empresaId) {
    throw new Error('Se requiere una empresa activa para consultar productos.');
  }

  const { data, error } = await supabase
    .from('productos')
    .select('*')
    .eq('empresa_id', empresaId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(
      formatearErrorSuscripcion(error, 'No se pudieron consultar los productos.')
    );
  }
  return (data || []) as Producto[];
}

/**
 * Obtener productos junto con su categoría y el stock total agregado entre depósitos.
 */
export async function getProductosConStock(
  empresaId: string,
  opts?: { soloActivos?: boolean }
): Promise<ProductoConDetalles[]> {
  if (!empresaId) {
    throw new Error('Se requiere una empresa activa para consultar productos.');
  }

  let query = supabase
    .from('productos')
    .select('*, categoria:categorias(id, nombre, activa), inventario_stock(cantidad)')
    .eq('empresa_id', empresaId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false });

  if (opts?.soloActivos) {
    query = query.eq('activo', true);
  }

  const { data, error } = await query;
  if (error) throw error;

  return (data || []).map((row) => mapProductoConDetalles(row as Record<string, unknown>));
}

/**
 * Consulta paginada y con búsqueda en servidor (soporta catálogos de 5.000+ productos
 * sin superar el límite de 1.000 filas por consulta de PostgREST ni colgar el dispositivo).
 */
export async function getProductosConStockPaginados(
  empresaId: string,
  opts?: {
    limit?: number;
    offset?: number;
    busqueda?: string;
    categoriaId?: string;
    soloActivos?: boolean;
  }
): Promise<PaginatedProductosResult> {
  if (!empresaId) {
    throw new Error('Se requiere una empresa activa para consultar productos.');
  }

  const limit = Math.max(1, Math.min(opts?.limit ?? 30, 100));
  const offset = Math.max(0, opts?.offset ?? 0);

  let query = supabase
    .from('productos')
    .select('*, categoria:categorias(id, nombre, activa), inventario_stock(cantidad)', {
      count: 'exact',
    })
    .eq('empresa_id', empresaId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (opts?.soloActivos) {
    query = query.eq('activo', true);
  }

  if (opts?.categoriaId === 'NONE') {
    query = query.is('categoria_id', null);
  } else if (opts?.categoriaId && opts.categoriaId !== 'ALL') {
    query = query.eq('categoria_id', opts.categoriaId);
  }

  const term = sanitizarTerminoPostgrest(opts?.busqueda || '');
  if (term) {
    query = query.or(
      `nombre.ilike.%${term}%,sku.ilike.%${term}%,codigo_barras.ilike.%${term}%`
    );
  }

  const { data, error, count } = await query;
  if (error) throw error;

  const items = (data || []).map((row) => mapProductoConDetalles(row as Record<string, unknown>));
  const total = typeof count === 'number' ? count : offset + items.length;
  return {
    items,
    total,
    hasMore: offset + items.length < total,
  };
}

/**
 * Busca directamente en servidor un producto o presentación activa por código de barras o SKU.
 * Permite que el escáner encuentre el artículo #4.500 aunque solo haya 30 cargados en memoria.
 */
export async function buscarProductoPorCodigoBarras(
  empresaId: string,
  rawCode: string
): Promise<{ producto: Producto; presentacion: Presentacion | null } | null> {
  const code = rawCode.trim().toUpperCase();
  if (!empresaId || !code) return null;

  const safeCode = sanitizarTerminoPostgrest(code);
  if (!safeCode) return null;

  // 1. Coincidencia exacta en presentaciones activas
  const { data: presRows, error: presErr } = await supabase
    .from('presentaciones')
    .select('*')
    .eq('empresa_id', empresaId)
    .eq('activa', true)
    .ilike('codigo_barras', safeCode)
    .limit(1);

  if (!presErr && presRows && presRows.length > 0) {
    const rawPres = presRows[0] as Record<string, unknown>;
    const presentacion: Presentacion = {
      ...(rawPres as Presentacion),
      factor_conversion: Number(rawPres.factor_conversion ?? 1),
      precio_venta:
        rawPres.precio_venta !== null && rawPres.precio_venta !== undefined
          ? Number(rawPres.precio_venta)
          : null,
    };
    const { data: prodRow } = await supabase
      .from('productos')
      .select('*')
      .eq('empresa_id', empresaId)
      .eq('id', presentacion.producto_id)
      .eq('activo', true)
      .is('deleted_at', null)
      .maybeSingle();

    if (prodRow) {
      const p = prodRow as Producto;
      return {
        producto: {
          ...p,
          precio_base: Number(p.precio_base ?? 0),
          costo_base: Number(p.costo_base ?? 0),
        },
        presentacion,
      };
    }
  }

  // 2. Coincidencia exacta en productos por codigo_barras o sku
  const { data: prodRows, error: prodErr } = await supabase
    .from('productos')
    .select('*')
    .eq('empresa_id', empresaId)
    .eq('activo', true)
    .is('deleted_at', null)
    .or(`codigo_barras.ilike.${safeCode},sku.ilike.${safeCode}`)
    .limit(1);

  if (prodErr || !prodRows || prodRows.length === 0) return null;

  const prod = prodRows[0] as Producto;
  return {
    producto: {
      ...prod,
      precio_base: Number(prod.precio_base ?? 0),
      costo_base: Number(prod.costo_base ?? 0),
    },
    presentacion: null,
  };
}

/**
 * Descarga el catálogo completo en lotes de 1.000 para exportación CSV/Excel
 * sin sufrir truncamiento en tiendas de 5.000+ productos.
 */
export async function exportarTodosProductosConStock(
  empresaId: string,
  opts?: { maxRows?: number }
): Promise<ProductoConDetalles[]> {
  if (!empresaId) {
    throw new Error('Se requiere una empresa activa para exportar productos.');
  }

  const pageSize = 1000;
  const maxRows = Math.max(1000, Math.min(opts?.maxRows ?? 25000, 50000));
  const acumulado: ProductoConDetalles[] = [];

  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const { data, error } = await supabase
      .from('productos')
      .select('*, categoria:categorias(id, nombre, activa), inventario_stock(cantidad)')
      .eq('empresa_id', empresaId)
      .is('deleted_at', null)
      .order('nombre', { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (error) throw error;
    const rows = (data || []).map((row) =>
      mapProductoConDetalles(row as Record<string, unknown>)
    );
    acumulado.push(...rows);
    if (rows.length < pageSize) break;
  }

  return acumulado;
}

function validarDatosProducto(input: {
  nombre?: string;
  unidad_medida?: string;
  precio_base?: number;
  costo_base?: number;
}) {
  if (input.nombre !== undefined && input.nombre.trim().length < 2) {
    throw new Error('El nombre del producto debe tener al menos 2 caracteres.');
  }
  if (input.unidad_medida !== undefined && input.unidad_medida.trim().length === 0) {
    throw new Error('La unidad de medida es obligatoria (ej. UND, KG, LT).');
  }
  if (
    input.precio_base !== undefined &&
    (!Number.isFinite(input.precio_base) || input.precio_base < 0)
  ) {
    throw new Error('El precio base debe ser un número mayor o igual a 0.');
  }
  if (
    input.costo_base !== undefined &&
    (!Number.isFinite(input.costo_base) || input.costo_base < 0)
  ) {
    throw new Error('El costo base debe ser un número mayor o igual a 0.');
  }
}

/**
 * Crear un producto nuevo (requiere rol admin y suscripción/cuota válida en servidor).
 * El enforcement transaccional de cuotas (`max_productos`) lo realiza PostgreSQL
 * con bloqueo `FOR UPDATE` en `enforce_suscripcion_productos`.
 */
export async function crearProducto(
  producto: Omit<Producto, 'id' | 'created_at' | 'updated_at'>
): Promise<Producto> {
  if (!producto.empresa_id) {
    throw new Error('Se requiere una empresa válida para crear el producto.');
  }

  validarDatosProducto({
    nombre: producto.nombre,
    unidad_medida: producto.unidad_medida,
    precio_base: producto.precio_base,
    costo_base: producto.costo_base,
  });

  const { data, error } = await supabase
    .from('productos')
    .insert([
      {
        empresa_id: producto.empresa_id,
        categoria_id: producto.categoria_id || null,
        sku: producto.sku?.trim().toUpperCase() || null,
        codigo_barras: producto.codigo_barras?.trim().toUpperCase() || null,
        nombre: producto.nombre.trim(),
        descripcion: producto.descripcion?.trim() || null,
        unidad_medida: producto.unidad_medida.trim().toUpperCase(),
        precio_base: producto.precio_base,
        costo_base: producto.costo_base,
        activo: producto.activo ?? true,
      },
    ])
    .select()
    .single();

  if (error) {
    throw new Error(formatearErrorSuscripcion(error, 'No se pudo crear el producto.'));
  }
  return data as Producto;
}

export async function actualizarProducto(
  empresaId: string,
  productoId: string,
  cambios: {
    categoria_id?: string | null;
    sku?: string | null;
    codigo_barras?: string | null;
    nombre?: string;
    descripcion?: string | null;
    unidad_medida?: string;
    precio_base?: number;
    costo_base?: number;
    activo?: boolean;
  }
): Promise<Producto> {
  if (!empresaId || !productoId) {
    throw new Error('Datos insuficientes para actualizar el producto.');
  }

  validarDatosProducto({
    nombre: cambios.nombre,
    unidad_medida: cambios.unidad_medida,
    precio_base: cambios.precio_base,
    costo_base: cambios.costo_base,
  });

  const payload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (cambios.categoria_id !== undefined) payload.categoria_id = cambios.categoria_id || null;
  if (cambios.sku !== undefined) payload.sku = cambios.sku?.trim().toUpperCase() || null;
  if (cambios.codigo_barras !== undefined) {
    payload.codigo_barras = cambios.codigo_barras?.trim().toUpperCase() || null;
  }
  if (cambios.nombre !== undefined) payload.nombre = cambios.nombre.trim();
  if (cambios.descripcion !== undefined) {
    payload.descripcion = cambios.descripcion?.trim() || null;
  }
  if (cambios.unidad_medida !== undefined) {
    payload.unidad_medida = cambios.unidad_medida.trim().toUpperCase();
  }
  if (cambios.precio_base !== undefined) payload.precio_base = cambios.precio_base;
  if (cambios.costo_base !== undefined) payload.costo_base = cambios.costo_base;
  if (cambios.activo !== undefined) payload.activo = cambios.activo;

  const { data, error } = await supabase
    .from('productos')
    .update(payload)
    .eq('id', productoId)
    .eq('empresa_id', empresaId)
    .is('deleted_at', null)
    .select()
    .single();

  if (error) throw error;
  return data as Producto;
}

export async function cambiarEstadoProducto(
  empresaId: string,
  productoId: string,
  activo: boolean
): Promise<Producto> {
  return actualizarProducto(empresaId, productoId, { activo });
}

/**
 * Eliminación lógica para preservar integridad referencial con movimientos históricos.
 */
export async function eliminarProductoLogico(
  empresaId: string,
  productoId: string
): Promise<void> {
  if (!empresaId || !productoId) {
    throw new Error('Datos insuficientes para eliminar el producto.');
  }

  const now = new Date().toISOString();
  const { error } = await supabase
    .from('productos')
    .update({
      activo: false,
      deleted_at: now,
      updated_at: now,
    })
    .eq('id', productoId)
    .eq('empresa_id', empresaId)
    .is('deleted_at', null);

  if (error) throw error;
}

function isNetworkFailure(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code && /^[0-9A-Z]{5}$/.test(error.code)) {
    return false;
  }
  const msg = (error.message || '').toLowerCase();
  return msg.includes('network') || msg.includes('failed to fetch') || msg.includes('timeout');
}

/**
 * Registra un movimiento de inventario usando el RPC transaccional e idempotente
 * `registrar_movimiento_inventario`, con soporte offline aislado por usuario/empresa.
 */
export async function registrarMovimientoInventario(params: {
  userId: string;
  empresaId: string;
  payload: MovimientoInventarioPayload;
}): Promise<{ offline: boolean; success: boolean; clientMutationId: string }> {
  const { userId, empresaId, payload } = params;

  if (!userId || !empresaId) {
    throw new Error('Debes tener una sesión y empresa activas para registrar movimientos.');
  }

  if (payload.empresa_id !== empresaId) {
    throw new Error('La empresa del movimiento no coincide con tu empresa activa.');
  }

  const clientMutationId = generarMutationId();
  const netState = await NetInfo.fetch();
  const isOffline = !netState.isConnected || netState.isInternetReachable === false;

  if (isOffline) {
    await encolarMovimientoOffline({
      userId,
      empresaId,
      payload,
      clientMutationId,
    });
    return { offline: true, success: true, clientMutationId };
  }

  const { error } = await supabase.rpc('registrar_movimiento_inventario', {
    p_empresa_id: payload.empresa_id,
    p_producto_id: payload.producto_id,
    p_tipo_movimiento: payload.tipo_movimiento,
    p_cantidad: payload.cantidad,
    p_deposito_origen_id: payload.deposito_origen_id ?? null,
    p_deposito_destino_id: payload.deposito_destino_id ?? null,
    p_costo_unitario: payload.costo_unitario ?? 0,
    p_tasa_cambio_usada: payload.tasa_cambio_usada ?? 1,
    p_referencia: payload.referencia ?? null,
    p_observaciones: payload.observaciones ?? null,
    p_client_mutation_id: clientMutationId,
    p_presentacion_id: payload.presentacion_id ?? null,
  });

  if (error) {
    // Si la falla es estrictamente de conectividad, encolar con el mismo clientMutationId
    if (isNetworkFailure(error)) {
      await encolarMovimientoOffline({
        userId,
        empresaId,
        payload,
        clientMutationId,
      });
      return { offline: true, success: true, clientMutationId };
    }
    throw new Error(
      formatearErrorSuscripcion(error, 'No se pudo registrar el movimiento de inventario.')
    );
  }

  return { offline: false, success: true, clientMutationId };
}
