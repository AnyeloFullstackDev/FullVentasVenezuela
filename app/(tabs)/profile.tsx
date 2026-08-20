import React from 'react';
import { View, Text, StyleSheet, Alert } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '@/context/AuthContext';
import Button from '@/components/ui/Button';
import { Colors } from '@/constants/colors';

export default function ProfileScreen() {
  const { user, profile, signOut, loading } = useAuth();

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
        <View style={styles.avatarCircle}>
          <Ionicons name="person" size={44} color={Colors.primary} />
        </View>

        <Text style={styles.userName}>{profile?.full_name || 'Usuario'}</Text>
        <Text style={styles.email}>{user?.email}</Text>

        <View style={styles.divider} />

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>ID de Usuario:</Text>
          <Text style={styles.infoValueSmall} numberOfLines={1}>
            {user?.id || 'No disponible'}
          </Text>
        </View>

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Rol:</Text>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{profile?.role?.toUpperCase() || 'USER'}</Text>
          </View>
        </View>

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Estado:</Text>
          <Text style={styles.infoValue}>Activo</Text>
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
  avatarCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: Colors.surfaceLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  userName: {
    fontSize: 20,
    fontWeight: 'bold',
    color: Colors.text,
    marginBottom: 2,
  },
  email: {
    fontSize: 14,
    color: Colors.textMuted,
    marginBottom: 14,
  },
  divider: {
    width: '100%',
    height: 1,
    backgroundColor: Colors.border,
    marginVertical: 14,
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
    fontSize: 14,
    fontWeight: '600',
  },
  infoValueSmall: {
    color: Colors.textMuted,
    fontSize: 12,
    maxWidth: 180,
  },
  badge: {
    backgroundColor: 'rgba(92, 107, 192, 0.15)',
    borderWidth: 1,
    borderColor: Colors.secondary,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 8,
  },
  badgeText: {
    color: Colors.secondaryLight,
    fontSize: 12,
    fontWeight: '700',
  },
  logoutBtn: {
    marginTop: 20,
    width: '100%',
  },
});
