import { supabase } from './supabase';
import {
  CodigoInvitacionGenerado,
  EquipoEmpresaResponse,
} from '@/types/database.types';
import { formatearErrorSuscripcion } from './suscripcionesService';

export async function getEquipoEmpresa(empresaId: string): Promise<EquipoEmpresaResponse> {
  if (!empresaId) {
    throw new Error('Se requiere una empresa activa para consultar el equipo.');
  }

  const { data, error } = await supabase.rpc('listar_equipo_empresa', {
    p_empresa_id: empresaId,
  });

  if (error) {
    throw new Error(
      formatearErrorSuscripcion(error, 'No se pudo cargar el equipo de la empresa.')
    );
  }

  const parsed = data as Partial<EquipoEmpresaResponse> | null;
  return {
    miembros: Array.isArray(parsed?.miembros) ? parsed.miembros : [],
    invitaciones: Array.isArray(parsed?.invitaciones) ? parsed.invitaciones : [],
  };
}

export async function crearInvitacionMiembro(params: {
  empresaId: string;
  email?: string;
  rol: 'admin' | 'operador';
}): Promise<CodigoInvitacionGenerado> {
  const { data, error } = await supabase.rpc('crear_invitacion_miembro', {
    p_empresa_id: params.empresaId,
    p_email: params.email?.trim() || null,
    p_rol: params.rol,
  });

  if (error) {
    throw new Error(
      formatearErrorSuscripcion(error, 'No se pudo generar la invitación.')
    );
  }

  return data as CodigoInvitacionGenerado;
}

export async function revocarInvitacionMiembro(
  empresaId: string,
  invitacionId: string
): Promise<void> {
  const { error } = await supabase.rpc('revocar_invitacion_miembro', {
    p_empresa_id: empresaId,
    p_invitacion_id: invitacionId,
  });

  if (error) {
    throw new Error(
      formatearErrorSuscripcion(error, 'No se pudo revocar la invitación.')
    );
  }
}

export async function actualizarMiembroEmpresa(params: {
  empresaId: string;
  miembroId: string;
  rol?: 'admin' | 'operador';
  activo?: boolean;
}): Promise<void> {
  const { error } = await supabase.rpc('actualizar_miembro_empresa', {
    p_empresa_id: params.empresaId,
    p_miembro_id: params.miembroId,
    p_rol: params.rol ?? null,
    p_activo: params.activo ?? null,
  });

  if (error) {
    throw new Error(
      formatearErrorSuscripcion(error, 'No se pudo actualizar el miembro del equipo.')
    );
  }
}

export async function aceptarInvitacionEmpresa(codigo: string): Promise<{
  empresa_id: string;
  empresa_nombre: string;
  rol: 'admin' | 'operador';
}> {
  const { data, error } = await supabase.rpc('aceptar_invitacion_empresa', {
    p_codigo: codigo.trim().toUpperCase(),
  });

  if (error) {
    throw new Error(
      formatearErrorSuscripcion(error, 'No se pudo aceptar el código de invitación.')
    );
  }

  return data as {
    empresa_id: string;
    empresa_nombre: string;
    rol: 'admin' | 'operador';
  };
}
