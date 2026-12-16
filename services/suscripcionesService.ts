import { supabase } from './supabase';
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
 * Limpia prefijos técnicos (`SUBSCRIPTION_EXPIRED:`, `QUOTA_EXCEEDED:`) para mostrar
 * mensajes claros y comprensibles al usuario sin ocultar la causa real.
 */
export function formatearErrorSuscripcion(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  if (!raw) return fallback;
  return raw
    .replace(/^SUBSCRIPTION_(EXPIRED|PAST_DUE|MISSING|INVALID):\s*/i, '')
    .replace(/^QUOTA_EXCEEDED:\s*/i, '');
}

/**
 * Genera un token temporal (15 min, SHA-256 en servidor) para abrir el checkout web
 * de suscripciones directo sin exigir al dueño volver a escribir su correo y contraseña.
 */
export async function crearEnlaceCheckoutSuscripcion(
  billingBaseUrl: string,
  planCodigo: string
): Promise<string> {
  const cleanBase = billingBaseUrl.trim().replace(/\/+$/, '');
  const fallbackUrl = `${cleanBase}/planes?plan=${encodeURIComponent(planCodigo)}`;
  try {
    const { data, error } = await supabase.rpc('crear_token_checkout_suscripcion', {
      p_plan_codigo: planCodigo,
    });
    const token =
      !error && data && typeof (data as { checkout_token?: unknown }).checkout_token === 'string'
        ? (data as { checkout_token: string }).checkout_token
        : null;
    if (!token) return fallbackUrl;
    return `${cleanBase}/planes?checkout=${encodeURIComponent(token)}&plan=${encodeURIComponent(planCodigo)}`;
  } catch {
    return fallbackUrl;
  }
}
