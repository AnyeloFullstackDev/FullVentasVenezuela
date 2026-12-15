import { supabase } from './supabase';
import {
  CanalBot,
  CanalUsuarioBot,
  CodigoVinculacionBot,
} from '@/types/database.types';
import { formatearErrorSuscripcion } from './suscripcionesService';

/**
 * Lista los canales de mensajería vinculados para la empresa activa.
 * RLS garantiza que un operador solo vea sus propios canales y un admin vea los de su empresa.
 */
export async function getCanalesBot(empresaId: string): Promise<CanalUsuarioBot[]> {
  if (!empresaId) {
    throw new Error('Se requiere una empresa activa para consultar canales vinculados.');
  }

  const { data, error } = await supabase
    .from('canales_usuario')
    .select(
      'id, empresa_id, user_id, canal, external_user_id, external_username, etiqueta, activo, vinculado_at, revocado_at, created_at'
    )
    .eq('empresa_id', empresaId)
    .order('activo', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data || []) as CanalUsuarioBot[];
}

/**
 * Genera un código corto temporal (10 min, un solo uso) en el servidor
 * para vincular Telegram u otro canal soportado.
 */
export async function generarCodigoVinculacionBot(
  empresaId: string,
  canal: CanalBot = 'telegram'
): Promise<CodigoVinculacionBot> {
  if (!empresaId) {
    throw new Error('Se requiere una empresa activa para generar un código de vinculación.');
  }

  const { data, error } = await supabase.rpc('generar_codigo_vinculacion_bot', {
    p_empresa_id: empresaId,
    p_canal: canal,
  });

  if (error) {
    throw new Error(
      formatearErrorSuscripcion(
        error,
        'No se pudo generar el código de vinculación en el servidor.'
      )
    );
  }

  const row = data as CodigoVinculacionBot | null;
  if (!row || !row.codigo || !row.expira_at) {
    throw new Error('Respuesta incompleta del servidor al generar el código de vinculación.');
  }

  return row;
}

/**
 * Revoca de inmediato un canal vinculado para impedir futuros mensajes o acciones desde esa cuenta.
 */
export async function revocarCanalBot(empresaId: string, canalId: string): Promise<void> {
  if (!empresaId || !canalId) {
    throw new Error('Datos incompletos para revocar el canal.');
  }

  const { error } = await supabase.rpc('revocar_canal_bot', {
    p_empresa_id: empresaId,
    p_canal_id: canalId,
  });

  if (error) {
    throw new Error(
      formatearErrorSuscripcion(error, 'No se pudo revocar el acceso del canal seleccionado.')
    );
  }
}
