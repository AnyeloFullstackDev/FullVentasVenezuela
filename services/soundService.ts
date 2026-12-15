import { Platform, Vibration } from 'react-native';
import { AudioPlayer, createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import * as Haptics from 'expo-haptics';

const VENTA_CHIME_ASSET = require('@/assets/sounds/venta-chime.wav');

type WebAudioContextCtor = new () => AudioContext;

let sharedAudioCtx: AudioContext | null = null;
let unlockListenerBound = false;
let nativePlayer: AudioPlayer | null = null;
let nativeAudioModeConfigured = false;

function getWebAudioContext(): AudioContext | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: WebAudioContextCtor;
    webkitAudioContext?: WebAudioContextCtor;
  };
  const Ctor = win.AudioContext || win.webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
}

function getNativePlayer(): AudioPlayer | null {
  if (Platform.OS === 'web') return null;
  if (!nativePlayer) {
    nativePlayer = createAudioPlayer(VENTA_CHIME_ASSET);
  }
  return nativePlayer;
}

/**
 * Prepara el subsistema de audio:
 * - En Web: desbloquea Web Audio API en la primera interacción del usuario.
 * - En Android/iOS: precarga el player nativo de `venta-chime.wav` y configura el modo de audio.
 */
export function prepararAudioNotificaciones(): void {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || unlockListenerBound) return;
    unlockListenerBound = true;

    const unlock = () => {
      const ctx = getWebAudioContext();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined);
      }
    };

    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return;
  }

  try {
    getNativePlayer();
    if (!nativeAudioModeConfigured) {
      nativeAudioModeConfigured = true;
      void setAudioModeAsync({
        playsInSilentMode: true,
        interruptionMode: 'mixWithOthers',
      }).catch(() => undefined);
    }
  } catch {
    // Fallback seguro si el dispositivo bloquea inicialización temprana
  }
}

/**
 * Reproduce el sonido característico único de FullVentas (acorde ascendente cálido
 * C6 -> E6 -> G6 tipo campanita de caja):
 * - En Web: Web Audio API.
 * - En Android/iOS: `expo-audio` (`assets/sounds/venta-chime.wav`) + háptica y vibración.
 */
export async function reproducirSonidoPedidoWeb(): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      const ctx = getWebAudioContext();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const now = ctx.currentTime;
      const notes = [
        { offset: 0.0, freq: 1046.5, dur: 0.24, gain: 0.16 }, // C6
        { offset: 0.11, freq: 1318.51, dur: 0.28, gain: 0.16 }, // E6
        { offset: 0.22, freq: 1567.98, dur: 0.44, gain: 0.2 }, // G6
      ];

      for (const n of notes) {
        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const gainNode = ctx.createGain();
        const overtoneGain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.freq, now + n.offset);

        overtone.type = 'triangle';
        overtone.frequency.setValueAtTime(n.freq * 2, now + n.offset);

        gainNode.gain.setValueAtTime(0.0001, now + n.offset);
        gainNode.gain.exponentialRampToValueAtTime(n.gain, now + n.offset + 0.012);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, now + n.offset + n.dur);

        overtoneGain.gain.setValueAtTime(0.0001, now + n.offset);
        overtoneGain.gain.exponentialRampToValueAtTime(n.gain * 0.28, now + n.offset + 0.01);
        overtoneGain.gain.exponentialRampToValueAtTime(0.0001, now + n.offset + n.dur * 0.7);

        osc.connect(gainNode);
        overtone.connect(overtoneGain);
        gainNode.connect(ctx.destination);
        overtoneGain.connect(ctx.destination);

        osc.start(now + n.offset);
        overtone.start(now + n.offset);
        osc.stop(now + n.offset + n.dur + 0.02);
        overtone.stop(now + n.offset + n.dur + 0.02);
      }
    } catch {
      // Silencio seguro si el navegador bloqueó el audio
    }
    return;
  }

  // En Android/iOS: reproducir timbre único `venta-chime.wav` por altavoz + vibración distintiva
  try {
    if (!nativeAudioModeConfigured) {
      nativeAudioModeConfigured = true;
      await setAudioModeAsync({
        playsInSilentMode: true,
        interruptionMode: 'mixWithOthers',
      });
    }
    const player = getNativePlayer();
    if (player) {
      player.volume = 1.0;
      await player.seekTo(0);
      player.play();
    }
  } catch {
    // Continuar con háptica/vibración si el subsistema de audio falló
  }

  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    Vibration.vibrate([0, 120, 70, 180, 70, 240]);
  } catch {
    // Dispositivo sin vibración o permisos restringidos
  }
}
