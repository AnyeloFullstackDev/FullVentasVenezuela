import { supabase } from './supabase';
import {
  CatalogoPublicoRealtimeRow,
  MetodosPagoTienda,
  TiendaPublicaData,
} from '@/types/database.types';

/**
 * Carga el catálogo público de una empresa específica por su `slug` (accesible sin login).
 * Nunca incluye costos, márgenes ni información interna.
 */
export async function getCatalogoPublicoPorSlug(slug: string): Promise<TiendaPublicaData> {
  const cleanSlug = slug.trim().toLowerCase();
  if (!cleanSlug) {
    return { encontrada: false };
  }

  const { data, error } = await supabase.rpc('obtener_catalogo_publico_empresa', {
    p_slug: cleanSlug,
  });

  if (error) {
    throw new Error(error.message || 'No se pudo cargar el catálogo de esta tienda.');
  }

  const parsed = (data || { encontrada: false }) as TiendaPublicaData;
  if (!parsed.encontrada) {
    return { encontrada: false };
  }

  return {
    ...parsed,
    tasa_ves: parsed.tasa_ves !== null && parsed.tasa_ves !== undefined ? Number(parsed.tasa_ves) : null,
    productos: (parsed.productos || []).map((p) => ({
      ...p,
      precio_base: Number(p.precio_base ?? 0),
      stock_disponible:
        p.stock_disponible !== null && p.stock_disponible !== undefined
          ? Number(p.stock_disponible)
          : null,
      presentaciones: (p.presentaciones || []).map((pr) => ({
        ...pr,
        factor_conversion: Number(pr.factor_conversion ?? 1),
        precio_venta:
          pr.precio_venta !== null && pr.precio_venta !== undefined
            ? Number(pr.precio_venta)
            : null,
      })),
    })),
  };
}

export type RealtimeInventoryEvent = {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  row: CatalogoPublicoRealtimeRow | null;
  oldProductoId: string | null;
};

/**
 * Servicio en tiempo real (Supabase Realtime WebSocket):
 * Escucha cambios en `public.catalogo_publico_items` filtrados estrictamente por `empresa_slug`
 * para reflejar al segundo cuando un producto queda agotado o cambia su stock/precio.
 */
export function suscribirInventarioPublicoRealtime(
  slug: string,
  onChange: (event: RealtimeInventoryEvent) => void,
  onStatus?: (connected: boolean) => void
): () => void {
  const cleanSlug = slug.trim().toLowerCase();
  if (!cleanSlug) return () => {};

  const channel = supabase
    .channel(`tienda-publica:${cleanSlug}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'catalogo_publico_items',
        filter: `empresa_slug=eq.${cleanSlug}`,
      },
      (payload) => {
        const eventType = payload.eventType as 'INSERT' | 'UPDATE' | 'DELETE';
        const rawNew = payload.new as Record<string, unknown> | null;
        const rawOld = payload.old as Record<string, unknown> | null;

        const row: CatalogoPublicoRealtimeRow | null =
          rawNew && typeof rawNew.producto_id === 'string'
            ? {
                producto_id: String(rawNew.producto_id),
                empresa_id: String(rawNew.empresa_id || ''),
                empresa_slug: String(rawNew.empresa_slug || cleanSlug),
                categoria_id: rawNew.categoria_id ? String(rawNew.categoria_id) : null,
                categoria_nombre: rawNew.categoria_nombre ? String(rawNew.categoria_nombre) : null,
                nombre: String(rawNew.nombre || ''),
                descripcion: rawNew.descripcion ? String(rawNew.descripcion) : null,
                sku: rawNew.sku ? String(rawNew.sku) : null,
                unidad_medida: String(rawNew.unidad_medida || 'UND'),
                precio_base: Number(rawNew.precio_base ?? 0),
                stock_disponible:
                  rawNew.stock_disponible !== null && rawNew.stock_disponible !== undefined
                    ? Number(rawNew.stock_disponible)
                    : null,
                agotado: Boolean(rawNew.agotado),
                activo: Boolean(rawNew.activo),
                updated_at: String(rawNew.updated_at || new Date().toISOString()),
              }
            : null;

        const oldProductoId =
          rawOld && typeof rawOld.producto_id === 'string' ? rawOld.producto_id : null;

        onChange({ eventType, row, oldProductoId });
      }
    )
    .subscribe((status) => {
      onStatus?.(status === 'SUBSCRIBED');
    });

  return () => {
    void supabase.removeChannel(channel);
  };
}

/**
 * Permite al administrador configurar visibilidad y WhatsApp de su tienda pública.
 * El `slug` es inmutable y corresponde siempre al nombre registrado de la empresa.
 */
export async function actualizarConfigTiendaPublica(params: {
  empresaId: string;
  tiendaPublicaActiva?: boolean;
  mostrarStockPublico?: boolean;
  whatsappPedidos?: string;
  horarioApertura?: string | null;
  horarioCierre?: string | null;
  diasAtencion?: number[] | null;
  metodosPagoTienda?: MetodosPagoTienda | null;
}): Promise<{
  slug: string;
  tienda_publica_activa: boolean;
  mostrar_stock_publico: boolean;
  whatsapp_pedidos: string | null;
  horario_apertura: string | null;
  horario_cierre: string | null;
  dias_atencion: number[];
  zona_horaria: string;
  metodos_pago_tienda?: MetodosPagoTienda;
}> {
  const { data, error } = await supabase.rpc('actualizar_config_tienda_publica', {
    p_empresa_id: params.empresaId,
    p_tienda_publica_activa: params.tiendaPublicaActiva ?? null,
    p_mostrar_stock_publico: params.mostrarStockPublico ?? null,
    p_whatsapp_pedidos: params.whatsappPedidos ?? null,
    p_horario_apertura: params.horarioApertura !== undefined ? params.horarioApertura : null,
    p_horario_cierre: params.horarioCierre !== undefined ? params.horarioCierre : null,
    p_dias_atencion: params.diasAtencion !== undefined ? params.diasAtencion : null,
    p_metodos_pago_tienda: params.metodosPagoTienda !== undefined ? params.metodosPagoTienda : null,
  });

  if (error) {
    throw new Error(error.message || 'No se pudo actualizar la configuración de tu tienda web.');
  }

  return data as {
    slug: string;
    tienda_publica_activa: boolean;
    mostrar_stock_publico: boolean;
    whatsapp_pedidos: string | null;
    horario_apertura: string | null;
    horario_cierre: string | null;
    dias_atencion: number[];
    zona_horaria: string;
    metodos_pago_tienda?: MetodosPagoTienda;
  };
}
