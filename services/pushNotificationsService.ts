import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { supabase } from './supabase';

export const PEDIDOS_WEB_CHANNEL_ID = 'pedidos-web-v1';
export const PEDIDOS_WEB_SOUND_FILE = 'venta_chime.wav';

let handlerConfigured = false;
let currentRegisteredToken: string | null = null;
const handledResponseIds = new Set<string>();

/**
 * Configura el comportamiento de notificaciones push cuando la app está abierta en primer plano.
 * Cuando la APK está cerrada o en segundo plano, Android gestiona el push nativamente mediante
 * el canal `pedidos-web-v1` y reproduce `venta_chime.wav` directamente desde `res/raw/`.
 */
export function configurarManejadorNotificacionesPush(): void {
  if (Platform.OS === 'web' || handlerConfigured) return;
  handlerConfigured = true;

  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const data = notification.request.content.data as Record<string, unknown> | undefined;
      const isPedidoWeb = data?.type === 'pedido_web';

      // En primer plano, PedidosWebContext ya muestra el toast y reproduce el sonido por Realtime;
      // evitamos doble timbre dejando el aviso silencioso en la bandeja del sistema.
      if (isPedidoWeb) {
        return {
          shouldShowBanner: false,
          shouldShowList: true,
          shouldPlaySound: false,
          shouldSetBadge: true,
        };
      }

      return {
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
      };
    },
  });
}

/**
 * Crea/actualiza el canal de notificación Android con prioridad máxima y sonido personalizado.
 * Debe ejecutarse antes de solicitar permisos en Android 13+.
 */
export async function configurarCanalPedidosAndroid(): Promise<void> {
  if (Platform.OS !== 'android') return;

  try {
    await Notifications.setNotificationChannelAsync(PEDIDOS_WEB_CHANNEL_ID, {
      name: 'Pedidos Web',
      description: 'Alertas instantáneas cuando un cliente realiza una compra en tu tienda web.',
      importance: Notifications.AndroidImportance.MAX,
      sound: PEDIDOS_WEB_SOUND_FILE,
      vibrationPattern: [0, 250, 180, 250],
      lightColor: '#2E6F5E',
      enableVibrate: true,
      enableLights: true,
      showBadge: true,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  } catch {
    // No interrumpir arranque si el entorno no soporta canales nativos (p. ej. simulador/web)
  }
}

function getEasProjectId(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  const fromExpoConfig = extra?.eas?.projectId;
  const fromEasConfig = (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig?.projectId;
  return (fromExpoConfig || fromEasConfig || '').trim() || null;
}

/**
 * Solicita permiso de notificaciones en dispositivo físico, obtiene el Expo Push Token (FCM/APNs)
 * y lo registra de forma segura en Supabase (`registrar_dispositivo_push`).
 * Nunca registra el token en consola ni falla el login si el usuario rechaza el permiso.
 */
export async function registrarPushDispositivoActual(): Promise<{ registered: boolean }> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
    return { registered: false };
  }

  configurarManejadorNotificacionesPush();
  await configurarCanalPedidosAndroid();

  if (!Device.isDevice) {
    return { registered: false };
  }

  try {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      return { registered: false };
    }

    const projectId = getEasProjectId();
    if (!projectId) {
      return { registered: false };
    }

    const tokenRes = await Notifications.getExpoPushTokenAsync({ projectId });
    const expoPushToken = tokenRes.data?.trim();
    if (!expoPushToken) {
      return { registered: false };
    }

    const deviceName = [Device.brand, Device.modelName].filter(Boolean).join(' ').slice(0, 120) || null;

    const { error } = await supabase.rpc('registrar_dispositivo_push', {
      p_expo_push_token: expoPushToken,
      p_plataforma: Platform.OS,
      p_dispositivo_nombre: deviceName,
    });

    if (error) {
      return { registered: false };
    }

    currentRegisteredToken = expoPushToken;
    return { registered: true };
  } catch {
    // En Expo Go o builds sin google-services.json aún configurado, degradar sin romper la app
    return { registered: false };
  }
}

/**
 * Desactiva/elimina el token push de este dispositivo en Supabase antes de cerrar sesión,
 * evitando que un teléfono compartido siga recibiendo alertas de otra empresa.
 */
export async function desactivarPushDispositivoActual(): Promise<void> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return;

  try {
    let token = currentRegisteredToken;

    if (!token && Device.isDevice) {
      const projectId = getEasProjectId();
      if (projectId) {
        const res = await Notifications.getExpoPushTokenAsync({ projectId }).catch(() => null);
        token = res?.data?.trim() || null;
      }
    }

    if (!token) return;

    await supabase.rpc('desactivar_dispositivo_push', {
      p_expo_push_token: token,
    });
  } catch {
    // No bloquear el cierre de sesión si no hay red
  } finally {
    currentRegisteredToken = null;
  }
}

function esNotificacionPedidoWeb(response: Notifications.NotificationResponse | null): boolean {
  if (!response) return false;
  const id = response.notification.request.identifier;
  if (handledResponseIds.has(id)) return false;

  const data = response.notification.request.content.data as Record<string, unknown> | undefined;
  const isPedido = data?.type === 'pedido_web' || data?.route === '/pedidos-web';
  if (!isPedido) return false;

  handledResponseIds.add(id);
  return true;
}

/**
 * Escucha cuando el usuario toca una notificación push (app en segundo plano o arranque en frío
 * con la APK completamente cerrada) y dispara la navegación hacia `/pedidos-web`.
 */
export function suscribirAperturaNotificacionPedidos(onOpenPedidosWeb: () => void): () => void {
  if (Platform.OS === 'web') return () => {};

  try {
    const last = Notifications.getLastNotificationResponse();
    if (esNotificacionPedidoWeb(last)) {
      Notifications.clearLastNotificationResponse();
      onOpenPedidosWeb();
    }
  } catch {
    // Ignorar en entornos sin soporte nativo
  }

  const sub = Notifications.addNotificationResponseReceivedListener((response) => {
    if (esNotificacionPedidoWeb(response)) {
      onOpenPedidosWeb();
    }
  });

  return () => {
    sub.remove();
  };
}
