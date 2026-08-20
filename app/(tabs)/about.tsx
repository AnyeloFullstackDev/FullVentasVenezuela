import React from 'react';
import { StyleSheet, Text, View, ScrollView } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Colors } from '@/constants/colors';

export default function AboutScreen() {
  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.card}>
        <View style={styles.iconCircle}>
          <Ionicons name="information-circle" size={48} color={Colors.primary} />
        </View>
        <Text style={styles.title}>Expo + Supabase Boilerplate</Text>
        <Text style={styles.version}>Versión 1.0.0</Text>
        <Text style={styles.description}>
          Plantilla base universal de React Native con soporte Offline, autenticación con Supabase, Expo Router y componentes de interfaz reutilizables.
        </Text>
      </View>

      <View style={styles.infoCard}>
        <Text style={styles.infoTitle}>Tecnologías utilizadas:</Text>
        <Text style={styles.infoItem}>• Expo SDK 54</Text>
        <Text style={styles.infoItem}>• React 19 & React Native 0.81</Text>
        <Text style={styles.infoItem}>• Supabase JS Client & SecureStore</Text>
        <Text style={styles.infoItem}>• NetInfo & Async-Storage para sincronización Offline</Text>
        <Text style={styles.infoItem}>• TypeScript & Expo Router</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: Colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: Colors.surface,
    width: '100%',
    maxWidth: 420,
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 16,
  },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: Colors.surfaceLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    color: Colors.text,
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 4,
    textAlign: 'center',
  },
  version: {
    color: Colors.primary,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 16,
  },
  description: {
    color: Colors.textMuted,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 22,
  },
  infoCard: {
    backgroundColor: Colors.surface,
    width: '100%',
    maxWidth: 420,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  infoTitle: {
    color: Colors.text,
    fontSize: 15,
    fontWeight: 'bold',
    marginBottom: 10,
  },
  infoItem: {
    color: Colors.textMuted,
    fontSize: 13,
    lineHeight: 22,
  },
});
