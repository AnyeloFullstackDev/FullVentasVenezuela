import { supabase } from './supabase';

export type SolicitudEliminacionResponse = {
  solicitud_id: string;
  estado: 'pending' | 'completed' | 'canceled';
  purga_programada_at: string;
};

/**
 * Registra la solicitud auditable de eliminación de cuenta en el servidor,
 * desactiva de inmediato las membresías del usuario y revoca canales de bot.
 */
export async function solicitarEliminacionCuenta(
  motivo?: string
): Promise<SolicitudEliminacionResponse> {
  const { data, error } = await supabase.rpc('solicitar_eliminacion_cuenta', {
    p_motivo: motivo?.trim() || null,
  });

  if (error) {
    throw new Error(error.message || 'No se pudo procesar tu solicitud de eliminación.');
  }

  return data as SolicitudEliminacionResponse;
}
