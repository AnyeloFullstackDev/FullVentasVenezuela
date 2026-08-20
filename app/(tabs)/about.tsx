import React from 'react';
import { StyleSheet, Text, View, Image } from 'react-native';
import { Colors } from '@/constants/colors';

const LogoImage = require('@/assets/logos/logo.png');

export default function AboutScreen() {
  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Image source={LogoImage} style={styles.logo} resizeMode="contain" />
        <Text style={styles.title}>FullVentasVenezuela</Text>
        <Text style={styles.version}>Versión 1.0.0</Text>
        <Text style={styles.description}>
          Plataforma moderna de gestión de ventas, facturación e inventario multi-depósito para empresas venezolanas.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: Colors.surface,
    width: '100%',
    maxWidth: 400,
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  logo: {
    width: 96,
    height: 96,
    marginBottom: 16,
  },
  title: {
    color: Colors.text,
    fontSize: 22,
    fontWeight: 'bold',
    marginBottom: 4,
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
    lineHeight: 20,
  },
});
