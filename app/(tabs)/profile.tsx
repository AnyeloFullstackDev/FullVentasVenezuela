import React from 'react';
import { View, Text, StyleSheet, Alert, Image } from 'react-native';
import { useAuth } from '@/context/AuthContext';
import Button from '@/components/ui/Button';
import { Colors } from '@/constants/colors';

const LogoImage = require('@/assets/logos/logo.png');

export default function ProfileScreen() {
  const { user, empresaId, nombreEmpresa, empresa, rol, signOut, loading } = useAuth();

  const handleLogout = () => {
    Alert.alert(
      'Cerrar Sesión',
      '¿Estás seguro de que deseas salir?',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Salir', style: 'destructive', onPress: () => signOut() },
      ]
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Image source={LogoImage} style={styles.logo} resizeMode="contain" />

        <Text style={styles.email}>{user?.email}</Text>

        <View style={styles.divider} />

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Empresa:</Text>
          <Text style={styles.infoValue}>{nombreEmpresa || 'No asignada'}</Text>
        </View>

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Rol:</Text>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{rol === 'admin' ? 'Owner / Administrador' : 'Operador'}</Text>
          </View>
        </View>

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Moneda Principal:</Text>
          <Text style={styles.infoValue}>{empresa?.moneda_principal || 'USD'}</Text>
        </View>

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>ID Empresa:</Text>
          <Text style={styles.infoValueSmall} numberOfLines={1}>{empresaId || 'Sin ID'}</Text>
        </View>

        <Button
          title="Cerrar Sesión"
          variant="danger"
          onPress={handleLogout}
          loading={loading}
          style={styles.logoutBtn}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
    padding: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    backgroundColor: Colors.surface,
    width: '100%',
    maxWidth: 420,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  logo: {
    width: 72,
    height: 72,
    marginBottom: 12,
  },
  email: {
    fontSize: 17,
    fontWeight: 'bold',
    color: Colors.text,
    marginBottom: 16,
  },
  divider: {
    width: '100%',
    height: 1,
    backgroundColor: Colors.border,
    marginVertical: 16,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    marginBottom: 12,
  },
  infoLabel: {
    color: Colors.textMuted,
    fontSize: 14,
  },
  infoValue: {
    color: Colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  infoValueSmall: {
    color: Colors.textMuted,
    fontSize: 12,
    maxWidth: 160,
  },
  badge: {
    backgroundColor: Colors.surfaceLight,
    borderWidth: 1,
    borderColor: Colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeText: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  logoutBtn: {
    marginTop: 24,
  },
});
