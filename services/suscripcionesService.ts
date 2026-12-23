import { supabase } from './supabase';
import { isNetworkError, OFFLINE_ERROR_MESSAGE } from './networkErrors';
import { EstadoSuscripcion, PlanComercial } from '@/types/database.types';

/**
 * Obtiene el estado real de suscripción, vigencia y cuotas calculado en el servidor (reloj UTC).
 */
export async function getEstadoSuscripcion(empresaId: string): Promise<EstadoSuscripcion> {
  if (!empresaId) {
    throw new Error('Se requiere una empresa activa para consultar la suscripción.');
  }

  const { data, error } = await supabase.rpc('obtener_estado_suscripcion', {
    p_empresa_id: empresaId,
  });

  if (error) throw error;
  return data as EstadoSuscripcion;
}

/**
 * Lista los planes activos directamente desde `public.planes` (sin precios hardcodeados en cliente).
 */
export async function getPlanesActivos(): Promise<PlanComercial[]> {
  const { data, error } = await supabase
    .from('planes')
    .select('*')
    .eq('activo', true)
    .order('orden', { ascending: true });

  if (error) throw error;

  return (data || []).map((row: Record<string, unknown>) => ({
    ...(row as PlanComercial),
    precio_mensual: Number(row.precio_mensual ?? 0),
    precio_anual: row.precio_anual !== null && row.precio_anual !== undefined
      ? Number(row.precio_anual)
      : null,
  }));
}

/**
 * Extrae y limpia el mensaje real de errores de Supabase (`PostgrestError` es un objeto plano,
 * no `instanceof Error`), quitando prefijos técnicos (`SUBSCRIPTION_EXPIRED:`, `QUOTA_EXCEEDED:`).
 */
export function formatearErrorSuscripcion(error: unknown, fallback: string): string {
  if (isNetworkError(error)) {
    return OFFLINE_ERROR_MESSAGE;
  }
  let raw = '';
  if (error instanceof Error) {
    raw = error.message;
  } else if (typeof error === 'string') {
    raw = error;
  } else if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof (error as { message?: unknown }).message === 'string'
  ) {
    raw = (error as { message: string }).message;
  }
  const clean = raw
    .trim()
    .replace(/^SUBSCRIPTION_(EXPIRED|PAST_DUE|MISSING|INVALID):\s*/i, '')
    .replace(/^QUOTA_EXCEEDED:\s*/i, '');
  if (!clean) return fallback;

  const lower = clean.toLowerCase();
  if (lower.includes('stock insuficiente') || lower.includes('existencias insuficientes')) {
    return `Cantidad no disponible en inventario. ${clean}`;
  }
  return clean;
}

export const OFFICIAL_WHATSAPP_VENTAS_PHONE = (
  process.env.EXPO_PUBLIC_WHATSAPP_VENTAS_PHONE || '584126902061'
).replace(/\D/g, '');

/**
 * Construye la lista completa de bondades reales de cada plan comercial
 * a partir de los atributos devueltos por PostgreSQL (`public.planes`).
 */
export function buildPlanHighlights(plan: PlanComercial): string[] {
  const items: string[] = [];
  items.push(
    plan.es_ilimitado_comercial
      ? 'Capacidad ampliada multi-sucursal (artículos, depósitos y usuarios)'
      : `Hasta ${plan.max_productos.toLocaleString()} artículos · ${plan.max_depositos} depósito(s) · ${plan.max_usuarios} usuario(s)`
  );
  items.push('Módulo de ventas, caja, kardex e historial de movimientos');
  items.push(
    plan.permite_escaner_barras !== false
      ? 'Escáner de código de barras con cámara (Productos y Ventas)'
      : 'Registro rápido de productos'
  );
  items.push('Tienda web pública con QR en tiempo real y pedidos web');
  items.push(
    plan.permite_multimoneda
      ? 'Multimoneda USD / Bolívares (Bs.)'
      : 'Moneda principal configurada'
  );
  items.push(
    plan.permite_tasa_bcv_auto
      ? 'Tasa BCV automática diaria (sin actualizar a mano)'
      : 'Tasa BCV manual'
  );
  items.push(
    plan.permite_ia_voz
      ? `Asistente IA por Telegram Texto + Voz (${plan.cuota_ia_mensual.toLocaleString()}/mes)`
      : plan.permite_ia_texto
        ? `Asistente IA por Telegram Texto (${plan.cuota_ia_mensual.toLocaleString()}/mes)`
        : 'Asistente IA disponible en planes Premium'
  );
  if (!plan.es_trial) {
    items.push('3 días de gracia al vencer para ponerte al día sin pausar tu tienda');
  }
  return items;
}

/**
 * Genera el enlace directo al WhatsApp Business oficial con mensaje prellenado
 * para solicitar o renovar un plan sin exponer datos bancarios en formularios abiertos.
 */
export function crearEnlaceWhatsAppSuscripcion(params: {
  plan: PlanComercial;
  empresaNombre?: string | null;
  empresaRif?: string | null;
  periodo?: 'mensual' | 'anual';
}): string {
  const periodo = params.periodo || 'mensual';
  const monto =
    periodo === 'anual' && params.plan.precio_anual
      ? `$${params.plan.precio_anual.toFixed(0)} ${params.plan.moneda}/año`
      : `$${params.plan.precio_mensual.toFixed(0)} ${params.plan.moneda}/mes`;

  const lines = [
    'Hola FullVentas, quiero información para activar o renovar mi plan.',
  ];
  if (params.empresaNombre) {
    lines.push(
      `Empresa: ${params.empresaNombre}${params.empresaRif ? ` (${params.empresaRif})` : ''}`
    );
  }
  lines.push(`Plan de interés: ${params.plan.nombre} (${monto})`);
  lines.push('Por favor indícame los pasos oficiales para completar la activación.');

  const digits = OFFICIAL_WHATSAPP_VENTAS_PHONE || '584126902061';
  return `https://wa.me/${digits}?text=${encodeURIComponent(lines.join('\n'))}`;
}

/**
 * Construye un resumen limpio y compartible/descargable con todos los planes y bondades.
 */
export function construirResumenPlanesCompartible(planes: PlanComercial[]): string {
  const lines = ['PLANES OFICIALES — FULLVENTAS', ''];
  for (const plan of planes) {
    const precio =
      plan.precio_mensual === 0
        ? `Gratis (${plan.duracion_dias} días)`
        : `$${plan.precio_mensual.toFixed(0)} ${plan.moneda}/mes${plan.precio_anual ? ` · Anual: $${plan.precio_anual.toFixed(0)} ${plan.moneda}` : ''}`;
    lines.push(`• ${plan.nombre} — ${precio}`);
    for (const h of buildPlanHighlights(plan)) {
      lines.push(`  - ${h}`);
    }
    lines.push('');
  }
  lines.push(`Atención oficial por WhatsApp: https://wa.me/${OFFICIAL_WHATSAPP_VENTAS_PHONE}`);
  return lines.join('\n');
}

/**
 * Genera un token temporal (15 min, SHA-256 en servidor) para abrir el portal privado
 * `/planes?checkout=<token>`. Nunca devuelve un enlace sin firmar porque `/planes`
 * bloquea accesos directos por URL sin token válido.
 */
export async function crearEnlaceCheckoutSuscripcion(
  billingBaseUrl: string,
  planCodigo: string
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const cleanBase = billingBaseUrl.trim().replace(/\/+$/, '');
  if (!cleanBase) {
    return { ok: false, error: 'Portal web de pagos no configurado en la app.' };
  }
  try {
    const { data, error } = await supabase.rpc('crear_token_checkout_suscripcion', {
      p_plan_codigo: planCodigo,
    });
    if (error) {
      return {
        ok: false,
        error: error.message || 'No se pudo generar tu enlace privado de pago.',
      };
    }
    const token =
      data && typeof (data as { checkout_token?: unknown }).checkout_token === 'string'
        ? (data as { checkout_token: string }).checkout_token
        : null;
    if (!token) {
      return {
        ok: false,
        error: 'No se pudo emitir el enlace seguro de pago. Usa WhatsApp oficial.',
      };
    }
    return {
      ok: true,
      url: `${cleanBase}/planes?checkout=${encodeURIComponent(token)}&plan=${encodeURIComponent(planCodigo)}`,
    };
  } catch {
    return {
      ok: false,
      error: 'Error de conexión generando tu enlace seguro. Intenta de nuevo o usa WhatsApp.',
    };
  }
}
