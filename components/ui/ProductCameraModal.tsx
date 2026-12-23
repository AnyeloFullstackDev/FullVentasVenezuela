import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Image as ExpoImage } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Colors, Radius } from '@/constants/colors';
import Button from './Button';

export type CapturedProductPhoto = {
  base64: string;
  uri: string;
  mimeType: string;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  onCaptured: (photo: CapturedProductPhoto) => void;
};

/**
 * Selecciona una resolución segura (máx. 1600 px por lado) para evitar picos de RAM (OOM)
 * en sensores Android de 48-108 MP y acelerar la subida a Cloudflare R2.
 */
function elegirResolucionSegura(sizes: string[]): string | undefined {
  const parsed = sizes
    .map((raw) => {
      const m = raw.match(/^(\d+)x(\d+)$/i);
      if (!m) return null;
      const w = Number(m[1]);
      const h = Number(m[2]);
      const maxSide = Math.max(w, h);
      const minSide = Math.min(w, h);
      if (!Number.isFinite(maxSide) || maxSide <= 0) return null;
      return { raw, maxSide, minSide };
    })
    .filter((item): item is { raw: string; maxSide: number; minSide: number } => item !== null);

  if (parsed.length === 0) return undefined;

  // Preferir entre 900 y 1600 px (nítido para e-commerce y ~150-350 KB en JPEG)
  const ideales = parsed
    .filter((p) => p.maxSide >= 900 && p.maxSide <= 1600)
    .sort((a, b) => b.maxSide - a.maxSide);
  if (ideales.length > 0) return ideales[0].raw;

  // Si no hay en ese rango, elegir la más cercana por debajo de 2000 px o la más pequeña disponible
  const menores = parsed
    .filter((p) => p.maxSide <= 2000)
    .sort((a, b) => b.maxSide - a.maxSide);
  if (menores.length > 0) return menores[0].raw;

  parsed.sort((a, b) => a.maxSide - b.maxSide);
  return parsed[0].raw;
}

/**
 * Cámara integrada dentro de la app (Expo CameraView) para fotografiar productos.
 * Evita lanzar la Activity externa de cámara de Android, previniendo que el sistema
 * mate el proceso en segundo plano (LMK) o falle por memoria al pulsar el check ✓.
 */
export default function ProductCameraModal({ visible, onClose, onCaptured }: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView | null>(null);

  const [torch, setTorch] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [pictureSize, setPictureSize] = useState<string | undefined>(undefined);
  const [preview, setPreview] = useState<CapturedProductPhoto | null>(null);
  const [cameraError, setCameraError] = useState('');

  useEffect(() => {
    if (visible) {
      setPreview(null);
      setCameraError('');
      setCapturing(false);
      setTorch(false);
      setCameraReady(false);
      setPictureSize(undefined);
    }
  }, [visible]);

  const handleCameraReady = async () => {
    setCameraReady(true);
    if (Platform.OS === 'web' || !cameraRef.current) return;
    try {
      const sizes = await cameraRef.current.getAvailablePictureSizesAsync();
      if (Array.isArray(sizes) && sizes.length > 0) {
        const best = elegirResolucionSegura(sizes);
        if (best) setPictureSize(best);
      }
    } catch {
      // Continuar con resolución por defecto si el dispositivo no expone tamaños
    }
  };

  const handleTakePhoto = async () => {
    if (!cameraRef.current || capturing) return;
    setCapturing(true);
    setCameraError('');
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.6,
        base64: true,
        exif: false,
        skipProcessing: false,
      });

      if (!photo?.base64 || !photo.uri) {
        setCameraError('No se pudo capturar la imagen. Intenta nuevamente.');
        return;
      }

      if (photo.base64.length * 0.75 > 3 * 1024 * 1024) {
        setCameraError('La foto superó los 3 MB permitidos. Intenta de nuevo.');
        return;
      }

      setPreview({
        base64: photo.base64,
        uri: photo.uri,
        mimeType: photo.format === 'png' ? 'image/png' : 'image/jpeg',
      });
    } catch (err: unknown) {
      setCameraError(
        err instanceof Error ? err.message : 'No se pudo tomar la foto. Intenta nuevamente.'
      );
    } finally {
      setCapturing(false);
    }
  };

  const handleConfirmPhoto = () => {
    if (!preview) return;
    const selected = preview;
    setPreview(null);
    onCaptured(selected);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        {/* Barra superior */}
        <View style={styles.topBar}>
          <TouchableOpacity
            onPress={onClose}
            style={styles.iconBtn}
            accessibilityLabel="Cerrar cámara"
          >
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={styles.title}>Foto del producto</Text>
          {!preview ? (
            <TouchableOpacity
              onPress={() => setTorch((prev) => !prev)}
              style={[styles.iconBtn, torch && styles.iconBtnActive]}
              accessibilityLabel="Activar o desactivar linterna"
            >
              <Ionicons
                name={torch ? 'flash' : 'flash-outline'}
                size={21}
                color={torch ? '#0D1E19' : '#FFFFFF'}
              />
            </TouchableOpacity>
          ) : (
            <View style={styles.iconPlaceholder} />
          )}
        </View>

        {/* Contenido principal */}
        {!permission ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#FFFFFF" />
          </View>
        ) : !permission.granted ? (
          <View style={styles.centerBox}>
            <Ionicons name="camera-outline" size={48} color="#FFFFFF" />
            <Text style={styles.permTitle}>Permiso de cámara requerido</Text>
            <Text style={styles.permText}>
              Autoriza el acceso a la cámara para tomar fotografías de tus productos sin salir de la
              aplicación.
            </Text>
            <Button
              title="Permitir cámara"
              onPress={() => void requestPermission()}
              style={styles.permBtn}
            />
            <Button title="Cancelar" variant="secondary" onPress={onClose} style={styles.permBtn} />
          </View>
        ) : preview ? (
          <View style={styles.previewWrap}>
            <ExpoImage
              source={{ uri: preview.uri }}
              style={styles.previewImage}
              contentFit="contain"
              transition={120}
            />
            <View style={styles.previewFooter}>
              <Text style={styles.previewHint}>¿Se ve bien la foto del producto?</Text>
              <View style={styles.previewActions}>
                <TouchableOpacity
                  style={styles.retakeBtn}
                  onPress={() => {
                    setPreview(null);
                    setCameraError('');
                  }}
                >
                  <Ionicons name="refresh-outline" size={20} color="#FFFFFF" />
                  <Text style={styles.retakeBtnText}>Repetir</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.confirmBtn} onPress={handleConfirmPhoto}>
                  <Ionicons name="checkmark" size={22} color="#FFFFFF" />
                  <Text style={styles.confirmBtnText}>Usar foto</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.cameraWrap}>
            <CameraView
              ref={cameraRef}
              style={styles.camera}
              facing="back"
              enableTorch={torch}
              pictureSize={pictureSize}
              animateShutter
              onCameraReady={() => void handleCameraReady()}
            />

            {/* Marco guía centrado para encuadrar el producto */}
            <View pointerEvents="none" style={styles.overlay}>
              <View style={styles.guideFrame} />
              <Text style={styles.guideHint}>Centra el producto dentro del recuadro</Text>
            </View>

            {cameraError ? (
              <View style={styles.errorPill}>
                <Text style={styles.errorPillText}>{cameraError}</Text>
              </View>
            ) : null}

            {/* Botón disparador */}
            <View style={styles.bottomBar}>
              <TouchableOpacity
                style={[styles.shutterOuter, (!cameraReady || capturing) && styles.shutterDisabled]}
                onPress={() => void handleTakePhoto()}
                disabled={!cameraReady || capturing}
                activeOpacity={0.8}
                accessibilityLabel="Tomar foto"
              >
                {capturing ? (
                  <ActivityIndicator size="small" color={Colors.primary} />
                ) : (
                  <View style={styles.shutterInner} />
                )}
              </TouchableOpacity>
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
    backgroundColor: '#0B1210',
  },
  topBar: {
    paddingTop: Platform.OS === 'ios' ? 54 : 36,
    paddingHorizontal: 16,
    paddingBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(11, 18, 16, 0.92)',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnActive: {
    backgroundColor: '#FDE68A',
  },
  iconPlaceholder: {
    width: 40,
    height: 40,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 12,
  },
  permTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  permText: {
    color: '#CBD5E1',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 8,
  },
  permBtn: {
    width: '100%',
    maxWidth: 280,
  },
  cameraWrap: {
    flex: 1,
    position: 'relative',
  },
  camera: {
    flex: 1,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 90,
  },
  guideFrame: {
    width: 260,
    height: 260,
    borderRadius: Radius.lg,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.75)',
    backgroundColor: 'transparent',
  },
  guideHint: {
    marginTop: 14,
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    backgroundColor: 'rgba(0,0,0,0.48)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: Radius.pill,
    overflow: 'hidden',
  },
  errorPill: {
    position: 'absolute',
    bottom: 128,
    left: 20,
    right: 20,
    backgroundColor: 'rgba(185, 28, 28, 0.92)',
    borderRadius: Radius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  errorPillText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 18,
    paddingBottom: Platform.OS === 'ios' ? 40 : 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(11, 18, 16, 0.8)',
  },
  shutterOuter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  shutterDisabled: {
    opacity: 0.5,
  },
  shutterInner: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#FFFFFF',
  },
  previewWrap: {
    flex: 1,
    justifyContent: 'space-between',
    backgroundColor: '#0B1210',
  },
  previewImage: {
    flex: 1,
    width: '100%',
  },
  previewFooter: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: Platform.OS === 'ios' ? 38 : 24,
    backgroundColor: 'rgba(11, 18, 16, 0.96)',
    gap: 14,
  },
  previewHint: {
    color: '#E2E8F0',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  previewActions: {
    flexDirection: 'row',
    gap: 12,
  },
  retakeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  retakeBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  confirmBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: Radius.md,
    backgroundColor: Colors.primary,
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
