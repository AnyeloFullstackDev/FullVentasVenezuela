import { supabase } from './supabase';
import { MEDIA_SERVER_BASE_URL } from './mediaService';

export type PedidoWebItem = {
  producto_id: string;
  nombre: string;
  unidad_medida: string;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
};

export type PedidoWeb = {
  id: string;
  empresa_id: string;
  codigo_pedido: string;
  estado: 'pendiente' | 'aprobado' | 'rechazado';
  cliente_nombre: string | null;
  cliente_telefono: string | null;
  metodo_pago: 'pago_movil' | 'transferencia' | 'binance' | 'zinli' | 'efectivo' | 'otro';
  banco_origen: string | null;
  referencia_pago: string | null;
  moneda: string;
  tasa_ves: number | null;
  total_moneda: number;
  total_ves: number | null;
  items: PedidoWebItem[];
  comprobante_path: string | null;
  motivo_rechazo: string | null;
  created_at: string;
  aprobado_at: string | null;
};

export async function listarPedidosWeb(
  empresaId: string,
  estado?: 'pendiente' | 'aprobado' | 'rechazado'
): Promise<PedidoWeb[]> {
  if (!empresaId) return [];

  let query = supabase
    .from('pedidos_web')
    .select(
      'id, empresa_id, codigo_pedido, estado, cliente_nombre, cliente_telefono, metodo_pago, banco_origen, referencia_pago, moneda, tasa_ves, total_moneda, total_ves, items, comprobante_path, motivo_rechazo, created_at, aprobado_at'
    )
    .eq('empresa_id', empresaId)
    .order('created_at', { ascending: false })
    .limit(60);

  if (estado) {
    query = query.eq('estado', estado);
  }

  const { data, error } = await query;
  if (error) throw error;

  return (data || []).map((row) => ({
    ...(row as PedidoWeb),
    total_moneda: Number(row.total_moneda ?? 0),
    total_ves: row.total_ves !== null && row.total_ves !== undefined ? Number(row.total_ves) : null,
    tasa_ves: row.tasa_ves !== null && row.tasa_ves !== undefined ? Number(row.tasa_ves) : null,
    items: Array.isArray(row.items) ? (row.items as PedidoWebItem[]) : [],
  }));
}

export async function contarPedidosWebPendientes(empresaId: string): Promise<number> {
  if (!empresaId) return 0;
  const { count, error } = await supabase
    .from('pedidos_web')
    .select('id', { count: 'exact', head: true })
    .eq('empresa_id', empresaId)
    .eq('estado', 'pendiente');

  if (error) return 0;
  return count ?? 0;
}

export async function resolverPedidoWeb(params: {
  empresaId: string;
  pedidoId: string;
  accion: 'aprobar' | 'rechazar';
  depositoId?: string | null;
  motivoRechazo?: string | null;
}): Promise<{
  ok: boolean;
  estado: string;
  codigo_pedido: string;
  venta_id?: string | null;
  numero_venta?: string | null;
  idempotent_replay?: boolean;
  ya_procesado_por_otro?: boolean;
}> {
  const { data, error } = await supabase.rpc('resolver_pedido_web', {
    p_empresa_id: params.empresaId,
    p_pedido_id: params.pedidoId,
    p_accion: params.accion,
    p_deposito_id: params.depositoId ?? null,
    p_motivo_rechazo: params.motivoRechazo ?? null,
  });

  if (error) throw error;
  return data as {
    ok: boolean;
    estado: string;
    codigo_pedido: string;
    venta_id?: string | null;
    numero_venta?: string | null;
    idempotent_replay?: boolean;
    ya_procesado_por_otro?: boolean;
  };
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('No se pudo decodificar la imagen del comprobante.'));
    };
    reader.onerror = () => reject(new Error('Error al leer el comprobante descargado.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Descarga de forma autenticada (JWT en cabecera Authorization) el comprobante privado WebP
 * desde `media-server` y devuelve un Data URL en memoria para mostrarlo en el visor.
 */
export async function descargarComprobantePedidoWeb(
  empresaId: string,
  pedidoId: string
): Promise<string> {
  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    throw new Error('Debes tener una sesión activa para ver el comprobante.');
  }

  const res = await fetch(
    `${MEDIA_SERVER_BASE_URL}/api/pedidos-web/comprobante/${encodeURIComponent(empresaId)}/${encodeURIComponent(pedidoId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(
      errBody.error ||
        'No se pudo cargar el comprobante. Verifica que media-server esté encendido.'
    );
  }

  const blob = await res.blob();
  return blobToDataUrl(blob);
}
