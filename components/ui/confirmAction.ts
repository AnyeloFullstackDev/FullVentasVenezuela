import { Alert, Platform } from 'react-native';

export type AppAlertTone = 'primary' | 'success' | 'accent' | 'danger';

export type AppAlertRequest =
  | {
      id: number;
      mode: 'confirm';
      title: string;
      message: string;
      confirmText: string;
      cancelText: string;
      destructive: boolean;
      tone: AppAlertTone;
      onConfirm: () => void | Promise<void>;
    }
  | {
      id: number;
      mode: 'notify';
      title: string;
      message: string;
      confirmText: string;
      tone: AppAlertTone;
      onClose?: () => void;
    };

type AlertListener = (req: AppAlertRequest) => void;

const listeners = new Set<AlertListener>();
let nextAlertId = 1;

export function subscribeAppAlerts(listener: AlertListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function inferTone(title: string, message: string, destructive?: boolean): AppAlertTone {
  if (destructive) return 'danger';
  const text = `${title} ${message}`.toLowerCase();
  if (
    text.includes('error') ||
    text.includes('fallo') ||
    text.includes('falló') ||
    text.includes('no se pudo') ||
    text.includes('rechazado') ||
    text.includes('elimin')
  ) {
    return 'danger';
  }
  if (
    text.includes('éxito') ||
    text.includes('exitoso') ||
    text.includes('aprobado') ||
    text.includes('actualizada') ||
    text.includes('actualizado') ||
    text.includes('creado') ||
    text.includes('bienvenido') ||
    text.includes('sincronizad') ||
    text.includes('al día') ||
    text.includes('completado') ||
    text.includes('guardad')
  ) {
    return 'success';
  }
  if (text.includes('aviso') || text.includes('permiso') || text.includes('verifica')) {
    return 'accent';
  }
  return 'primary';
}

function dispatchAlert(req: AppAlertRequest): boolean {
  if (listeners.size === 0) return false;
  for (const listener of listeners) {
    listener(req);
  }
  return true;
}

/**
 * Confirmación personalizada con la identidad visual de FullVentasVenezuela
 * (compatible con Android, iOS y Web).
 */
export function confirmAction(params: {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
}) {
  const {
    title,
    message,
    confirmText = 'Confirmar',
    cancelText = 'Cancelar',
    destructive = false,
    onConfirm,
  } = params;

  const handled = dispatchAlert({
    id: nextAlertId++,
    mode: 'confirm',
    title,
    message,
    confirmText,
    cancelText,
    destructive,
    tone: destructive ? 'danger' : 'primary',
    onConfirm,
  });

  if (handled) return;

  // Fallback seguro si se invoca antes de montar AppAlertHost
  if (Platform.OS === 'web') {
    const accepted =
      typeof window !== 'undefined' && typeof window.confirm === 'function'
        ? window.confirm(`${title}\n\n${message}`)
        : true;
    if (accepted) {
      void onConfirm();
    }
    return;
  }

  Alert.alert(title, message, [
    { text: cancelText, style: 'cancel' },
    {
      text: confirmText,
      style: destructive ? 'destructive' : 'default',
      onPress: () => {
        void onConfirm();
      },
    },
  ]);
}

/**
 * Alerta informativa personalizada con los colores y tipografía de FullVentasVenezuela.
 */
export function notifyMessage(
  title: string,
  message: string,
  opts?: { confirmText?: string; onClose?: () => void; tone?: AppAlertTone }
) {
  const confirmText = opts?.confirmText || 'Entendido';
  const handled = dispatchAlert({
    id: nextAlertId++,
    mode: 'notify',
    title,
    message,
    confirmText,
    tone: opts?.tone || inferTone(title, message),
    onClose: opts?.onClose,
  });

  if (handled) return;

  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.alert === 'function') {
    window.alert(`${title}\n\n${message}`);
    opts?.onClose?.();
    return;
  }

  Alert.alert(title, message, [{ text: confirmText, onPress: () => opts?.onClose?.() }]);
}
