import { Platform } from 'react-native';
import { isNetworkError, OFFLINE_ERROR_MESSAGE } from './networkErrors';
import { supabase } from './supabase';

export const MEDIA_SERVER_BASE_URL = (
  process.env.EXPO_PUBLIC_MEDIA_SERVER_URL || 'http://localhost:4100'
).replace(/\/+$/, '');

/**
 * Resuelve la URL de una imagen del servidor de archivos (`media-server`):
 * - En móvil (Android/iOS): solicita al servidor una variante optimizada (`?w=200` o `400`)
 *   para ahorrar RAM, batería y datos, y deja a `expo-image` decodificarla en hilo nativo con caché en disco.
 * - En web: sirve el WebP original comprimido + gzip para que el navegador descomprima nativamente.
 */
export function resolveMediaUrl(
  imagenUrl?: string | null,
  opts?: { width?: 200 | 400 }
): string | null {
  if (!imagenUrl) return null;
  if (/^https?:\/\//i.test(imagenUrl)) return imagenUrl;
  const normalized = imagenUrl.startsWith('/') ? imagenUrl : `/${imagenUrl}`;
  const baseUrl = `${MEDIA_SERVER_BASE_URL}${normalized}`;

  if (Platform.OS !== 'web' && opts?.width && normalized.startsWith('/media/')) {
    return `${baseUrl}?w=${opts.width}`;
  }
  return baseUrl;
}

/**
 * Sube la foto de un producto al servidor de archivos (`media-server`) usando el JWT real
 * de Supabase Auth del administrador. El servidor valida rol `admin`, comprime a WebP ligero
 * en `empresa/categoria/producto/<nombre>.webp` y actualiza `productos.imagen_url`.
 */
export async function subirFotoProducto(params: {
  empresaId: string;
  productoId: string;
  imageBase64: string;
}): Promise<{ imagen_url: string; size_bytes: number }> {
  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    throw new Error('Debes tener una sesión activa para subir imágenes.');
  }

  let res: Response;
  try {
    res = await fetch(`${MEDIA_SERVER_BASE_URL}/api/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        empresa_id: params.empresaId,
        producto_id: params.productoId,
        image_base64: params.imageBase64,
      }),
    });
  } catch (err: unknown) {
    if (isNetworkError(err)) {
      throw new Error(OFFLINE_ERROR_MESSAGE);
    }
    throw err;
  }

  const body = (await res.json().catch(() => ({}))) as {
    imagen_url?: string;
    size_bytes?: number;
    error?: string;
  };

  if (!res.ok || !body.imagen_url) {
    throw new Error(
      body.error ||
        'No se pudo subir la imagen al servidor de archivos. Verifica que media-server esté encendido.'
    );
  }

  return {
    imagen_url: body.imagen_url,
    size_bytes: Number(body.size_bytes ?? 0),
  };
}
