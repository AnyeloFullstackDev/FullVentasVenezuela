import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Colors, Radius } from '@/constants/colors';
import Button from './Button';

type FeedbackState = {
  type: 'ok' | 'err';
  text: string;
} | null;

type Props = {
  visible: boolean;
  mode: 'single' | 'continuous';
  title?: string;
  subtitle?: string;
  itemsCount?: number;
  onClose: () => void;
  /**
   * En modo `single`, recibe el código y el modal se cierra automáticamente.
   * En modo `continuous` (Ventas), puede devolver un mensaje de feedback (`{ ok, message }`)
   * síncrono o asíncrono para mostrar en vivo sobre la cámara sin cerrar el escáner.
   */
  onScanned: (
    code: string
  ) =>
    | { ok: boolean; message: string }
    | void
    | Promise<{ ok: boolean; message: string } | void>;
};

const SUPPORTED_BARCODE_TYPES: (
  | 'ean13'
  | 'ean8'
  | 'upc_a'
  | 'upc_e'
  | 'code128'
  | 'code39'
  | 'code93'
  | 'itf14'
  | 'qr'
)[] = ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'code93', 'itf14', 'qr'];

export default function BarcodeScannerModal({
  visible,
  mode,
  title = 'Escanear código de barras',
  subtitle = 'Apunta la cámara al código de barras del producto.',
  itemsCount,
  onClose,
  onScanned,
}: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState>(null);

  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const lockedSingleRef = useRef(false);
  const inFlightContinuousRef = useRef(false);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (visible) {
      lockedSingleRef.current = false;
      inFlightContinuousRef.current = false;
      lastScanRef.current = { code: '', at: 0 };
      setFeedback(null);
      setTorch(false);
    }
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, [visible]);

  const handleBarcodeScanned = async (result: BarcodeScanningResult) => {
    const rawCode = String(result.data || '').trim();
    if (!rawCode) return;

    const now = Date.now();
    if (mode === 'single') {
      if (lockedSingleRef.current) return;
      lockedSingleRef.current = true;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      await Promise.resolve(onScanned(rawCode));
      onClose();
      return;
    }

    // Modo continuo (Ventas): evitar lecturas repetidas en ráfaga del mismo código (1.4s cooldown)
    if (inFlightContinuousRef.current) return;
    const cooldownMs = lastScanRef.current.code === rawCode ? 1400 : 750;
    if (now - lastScanRef.current.at < cooldownMs) return;
    lastScanRef.current = { code: rawCode, at: now };
    inFlightContinuousRef.current = true;

    try {
      const outcome = await Promise.resolve(onScanned(rawCode));
      if (outcome) {
        void Haptics.notificationAsync(
          outcome.ok
            ? Haptics.NotificationFeedbackType.Success
            : Haptics.NotificationFeedbackType.Warning
        ).catch(() => undefined);

        setFeedback({ type: outcome.ok ? 'ok' : 'err', text: outcome.message });
        if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = setTimeout(() => setFeedback(null), 2400);
      } else {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
      }
    } finally {
      inFlightContinuousRef.current = false;
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        {/* Cabecera */}
        <View style={styles.header}>
          <View style={styles.headerTextWrap}>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.subtitle}>{subtitle}</Text>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.8}>
            <Ionicons name="close" size={22} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        {Platform.OS === 'web' ? (
          <View style={styles.permissionBox}>
            <Ionicons name="barcode-outline" size={48} color={Colors.accent} />
            <Text style={styles.permTitle}>Escáner nativo móvil</Text>
            <Text style={styles.permDesc}>
              El lector de códigos de barras con cámara funciona en la app móvil Android/iOS. En
              navegador web puedes escribir o usar un lector USB en el campo de código.
            </Text>
            <Button title="Cerrar" onPress={onClose} style={styles.permBtn} />
          </View>
        ) : !permission ? (
          <View style={styles.permissionBox}>
            <Text style={styles.permDesc}>Verificando permisos de cámara...</Text>
          </View>
        ) : !permission.granted ? (
          <View style={styles.permissionBox}>
            <Ionicons name="camera-outline" size={48} color={Colors.accent} />
            <Text style={styles.permTitle}>Permiso de cámara requerido</Text>
            <Text style={styles.permDesc}>
              Autoriza el uso de la cámara para escanear códigos de barras al registrar productos y
              agilizar tus ventas.
            </Text>
            <Button
              title="Permitir cámara"
              onPress={() => {
                void requestPermission();
              }}
              style={styles.permBtn}
            />
            <Button title="Cancelar" variant="outline" onPress={onClose} style={styles.permBtn} />
          </View>
        ) : (
          <View style={styles.cameraWrap}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              enableTorch={torch}
              barcodeScannerSettings={{
                barcodeTypes: SUPPORTED_BARCODE_TYPES,
              }}
              onBarcodeScanned={handleBarcodeScanned}
            />

            {/* Marco de enfoque */}
            <View style={styles.overlay} pointerEvents="none">
              <View style={styles.reticle}>
                <View style={[styles.corner, styles.cornerTL]} />
                <View style={[styles.corner, styles.cornerTR]} />
                <View style={[styles.corner, styles.cornerBL]} />
                <View style={[styles.corner, styles.cornerBR]} />
                <View style={styles.scanLine} />
              </View>
              <Text style={styles.hintText}>
                {mode === 'continuous'
                  ? 'Escanea varios productos seguidos — se suman automáticamente'
                  : 'Centra el código de barras dentro del recuadro'}
              </Text>
            </View>

            {/* Feedback en vivo (modo continuo) */}
            {feedback && (
              <View
                style={[
                  styles.feedbackPill,
                  feedback.type === 'ok' ? styles.feedbackOk : styles.feedbackErr,
                ]}
              >
                <Ionicons
                  name={feedback.type === 'ok' ? 'checkmark-circle' : 'alert-circle'}
                  size={18}
                  color="#FFFFFF"
                />
                <Text style={styles.feedbackText}>{feedback.text}</Text>
              </View>
            )}

            {/* Barra inferior: linterna + botón Listo */}
            <View style={styles.footer}>
              <TouchableOpacity
                style={[styles.torchBtn, torch && styles.torchBtnActive]}
                onPress={() => setTorch((t) => !t)}
                activeOpacity={0.8}
              >
                <Ionicons
                  name={torch ? 'flash' : 'flash-outline'}
                  size={20}
                  color="#FFFFFF"
                />
                <Text style={styles.torchText}>{torch ? 'Linterna ON' : 'Linterna'}</Text>
              </TouchableOpacity>

              {mode === 'continuous' && (
                <TouchableOpacity style={styles.doneBtn} onPress={onClose} activeOpacity={0.85}>
                  <Ionicons name="checkmark-done" size={18} color="#FFFFFF" />
                  <Text style={styles.doneBtnText}>
                    Listo{typeof itemsCount === 'number' ? ` (${itemsCount})` : ''}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0A1210',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Platform.OS === 'ios' ? 54 : 38,
    paddingHorizontal: 18,
    paddingBottom: 14,
    backgroundColor: '#0E1C19',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.1)',
  },
  headerTextWrap: {
    flex: 1,
    paddingRight: 12,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  subtitle: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraWrap: {
    flex: 1,
    position: 'relative',
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  reticle: {
    width: '100%',
    maxWidth: 300,
    height: 175,
    borderRadius: Radius.md,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.08)',
  },
  corner: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderColor: '#5EEAD4',
    borderWidth: 4,
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderRightWidth: 0,
    borderBottomWidth: 0,
    borderTopLeftRadius: 12,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderLeftWidth: 0,
    borderBottomWidth: 0,
    borderTopRightRadius: 12,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderRightWidth: 0,
    borderTopWidth: 0,
    borderBottomLeftRadius: 12,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderLeftWidth: 0,
    borderTopWidth: 0,
    borderBottomRightRadius: 12,
  },
  scanLine: {
    width: '88%',
    height: 2,
    backgroundColor: '#F97316',
    opacity: 0.9,
  },
  hintText: {
    marginTop: 22,
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.md,
    overflow: 'hidden',
  },
  feedbackPill: {
    position: 'absolute',
    top: 18,
    left: 18,
    right: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: Radius.md,
  },
  feedbackOk: {
    backgroundColor: 'rgba(31, 122, 83, 0.95)',
  },
  feedbackErr: {
    backgroundColor: 'rgba(198, 54, 46, 0.95)',
  },
  feedbackText: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: Platform.OS === 'ios' ? 34 : 22,
    backgroundColor: 'rgba(10, 18, 16, 0.88)',
  },
  torchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: Radius.md,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  torchBtnActive: {
    backgroundColor: Colors.accent,
  },
  torchText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  doneBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: Radius.md,
    backgroundColor: Colors.primary,
  },
  doneBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  permissionBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 12,
  },
  permTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  permDesc: {
    color: 'rgba(255,255,255,0.78)',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 8,
  },
  permBtn: {
    width: '100%',
    maxWidth: 300,
  },
});
