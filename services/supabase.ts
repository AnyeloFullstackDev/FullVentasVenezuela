import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Adaptador de almacenamiento seguro para SSR (Node.js), Web y Móvil (iOS/Android)
const SafeStorageAdapter = {
  getItem: async (key: string): Promise<string | null> => {
    // Si estamos en entorno servidor / SSR (Node.js sin window), no hacer nada
    if (typeof window === 'undefined' && Platform.OS === 'web') {
      return null;
    }
    try {
      return await AsyncStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: async (key: string, value: string): Promise<void> => {
    if (typeof window === 'undefined' && Platform.OS === 'web') {
      return;
    }
    try {
      await AsyncStorage.setItem(key, value);
    } catch {}
  },
  removeItem: async (key: string): Promise<void> => {
    if (typeof window === 'undefined' && Platform.OS === 'web') {
      return;
    }
    try {
      await AsyncStorage.removeItem(key);
    } catch {}
  },
};

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://tu-proyecto.supabase.co';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'tu-clave-anon-publica-aqui';

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: SafeStorageAdapter,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
