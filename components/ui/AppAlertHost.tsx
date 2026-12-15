import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  AppAlertRequest,
  AppAlertTone,
  subscribeAppAlerts,
} from './confirmAction';
import { Colors, Radius, Shadows } from '@/constants/colors';

function getTonePalette(tone: AppAlertTone) {
  switch (tone) {
    case 'danger':
      return {
        accent: Colors.danger,
        softBg: Colors.dangerSoft,
        onAccent: Colors.onDanger,
        icon: 'alert-circle-outline' as const,
      };
    case 'success':
      return {
        accent: Colors.success,
        softBg: Colors.successSoft,
        onAccent: Colors.onPrimary,
        icon: 'checkmark-circle-outline' as const,
      };
    case 'accent':
      return {
        accent: Colors.accent,
        softBg: Colors.accentSoft,
        onAccent: Colors.onAccent,
        icon: 'information-circle-outline' as const,
      };
    default:
      return {
        accent: Colors.primary,
        softBg: Colors.primarySoft,
        onAccent: Colors.onPrimary,
        icon: 'help-circle-outline' as const,
      };
  }
}

/**
 * Host global de diálogos y alertas personalizadas con la paleta natural
 * centralizada en constants/colors.ts.
 */
export default function AppAlertHost() {
  const [queue, setQueue] = useState<AppAlertRequest[]>([]);
  const [runningConfirm, setRunningConfirm] = useState(false);

  useEffect(() => {
    return subscribeAppAlerts((req) => {
      setQueue((prev) => [...prev, req]);
    });
  }, []);

  const current = queue[0] ?? null;

  const dismissCurrent = () => {
    setQueue((prev) => prev.slice(1));
  };

  const handleCloseNotify = () => {
    if (!current || current.mode !== 'notify') return;
    const cb = current.onClose;
    dismissCurrent();
    cb?.();
  };

  const handleCancelConfirm = () => {
    if (runningConfirm) return;
    dismissCurrent();
  };

  const handleAcceptConfirm = async () => {
    if (!current || current.mode !== 'confirm' || runningConfirm) return;
    const action = current.onConfirm;
    setRunningConfirm(true);
    try {
      await action();
    } finally {
      setRunningConfirm(false);
      dismissCurrent();
    }
  };

  if (!current) return null;

  const palette = getTonePalette(current.tone);

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={current.mode === 'notify' ? handleCloseNotify : handleCancelConfirm}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          {/* Franja superior de identidad */}
          <View style={[styles.topStrip, { backgroundColor: palette.accent }]} />

          <View style={styles.body}>
            <View style={[styles.iconCircle, { backgroundColor: palette.softBg }]}>
              <Ionicons name={palette.icon} size={28} color={palette.accent} />
            </View>

            <Text style={styles.title}>{current.title}</Text>
            <Text style={styles.message}>{current.message}</Text>

            {current.mode === 'notify' ? (
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
                activeOpacity={0.85}
                onPress={handleCloseNotify}
              >
                <Text style={[styles.primaryBtnText, { color: palette.onAccent }]}>
                  {current.confirmText}
                </Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.actionsRow}>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  activeOpacity={0.8}
                  disabled={runningConfirm}
                  onPress={handleCancelConfirm}
                >
                  <Text style={styles.cancelBtnText}>{current.cancelText}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.confirmBtn,
                    { backgroundColor: palette.accent },
                    runningConfirm && styles.btnDisabled,
                  ]}
                  activeOpacity={0.85}
                  disabled={runningConfirm}
                  onPress={() => {
                    void handleAcceptConfirm();
                  }}
                >
                  {runningConfirm ? (
                    <ActivityIndicator size="small" color={palette.onAccent} />
                  ) : (
                    <Text style={[styles.primaryBtnText, { color: palette.onAccent }]}>
                      {current.confirmText}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 22,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
    ...Shadows.modal,
  },
  topStrip: {
    height: 5,
    width: '100%',
  },
  body: {
    padding: 22,
    alignItems: 'center',
  },
  iconCircle: {
    width: 54,
    height: 54,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.textPrimary,
    textAlign: 'center',
    marginBottom: 8,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginBottom: 22,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  cancelBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  confirmBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  primaryBtn: {
    width: '100%',
    minHeight: 46,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
  btnDisabled: {
    opacity: 0.7,
  },
});
