import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { usePedidosWeb } from '@/context/PedidosWebContext';
import { Colors, Radius, Shadows } from '@/constants/colors';

export default function PedidosWebToast() {
  const { alertaActiva, descartarAlerta } = usePedidosWeb();
  const router = useRouter();

  if (!alertaActiva) return null;

  const abrirPedidos = () => {
    descartarAlerta();
    router.push('/pedidos-web');
  };

  return (
    <View style={styles.wrapper}>
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.92}
        onPress={abrirPedidos}
      >
        <View style={styles.iconCircle}>
          <Ionicons name="notifications" size={20} color={Colors.onPrimary} />
        </View>

        <View style={styles.content}>
          <Text style={styles.title} numberOfLines={1}>
            Nueva compra web #{alertaActiva.codigoPedido}
          </Text>
          <Text style={styles.subtitle} numberOfLines={2}>
            {alertaActiva.clienteNombre || 'Cliente web'} ·{' '}
            {alertaActiva.totalMoneda.toFixed(2)} {alertaActiva.moneda} · Toca para revisar
          </Text>
        </View>

        <TouchableOpacity
          style={styles.closeBtn}
          onPress={descartarAlerta}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="close" size={18} color={Colors.onPrimary} />
        </TouchableOpacity>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: 14,
    paddingTop: 10,
    backgroundColor: Colors.background,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.primary,
    borderRadius: Radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: Colors.primaryPressed,
    ...Shadows.modal,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: Radius.pill,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
  },
  title: {
    color: Colors.onPrimary,
    fontSize: 14,
    fontWeight: '800',
  },
  subtitle: {
    color: Colors.primarySoft,
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    padding: 4,
  },
});
