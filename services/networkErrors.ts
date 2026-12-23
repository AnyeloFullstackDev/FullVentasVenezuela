export const OFFLINE_ERROR_MESSAGE = 'No hay conexión a internet.';

function extractErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message || '';
  if (typeof error === 'string') return error;
  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof (error as { message?: unknown }).message === 'string'
  ) {
    return (error as { message: string }).message;
  }
  return '';
}

/**
 * Detecta errores de red/DNS/offline en React Native Android/iOS (OkHttp/NSURLSession)
 * y web, evitando filtrar mensajes técnicos como `java.net.UnknownHostException` o hostnames.
 */
export function isNetworkError(error: unknown): boolean {
  const msg = extractErrorMessage(error).toLowerCase();
  if (!msg) return false;
  return (
    msg.includes('no hay conexión a internet') ||
    msg.includes('network request failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('fetch failed') ||
    msg.includes('unknownhostexception') ||
    msg.includes('unable to resolve host') ||
    msg.includes('no address associated') ||
    msg.includes('sockettimeoutexception') ||
    msg.includes('connectexception') ||
    msg.includes('econnrefused') ||
    msg.includes('enotfound') ||
    msg.includes('eai_again') ||
    msg.includes('network error') ||
    msg.includes('internet') ||
    msg.includes('offline') ||
    msg.includes('timeout') ||
    msg.includes('aborted')
  );
}

export function formatAppError(error: unknown, fallback: string): string {
  if (isNetworkError(error)) {
    return OFFLINE_ERROR_MESSAGE;
  }
  const msg = extractErrorMessage(error).trim();
  return msg || fallback;
}
