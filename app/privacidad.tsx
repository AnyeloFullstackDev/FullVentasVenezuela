import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '@/context/AuthContext';
import { solicitarEliminacionCuenta } from '@/services/privacidadService';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { confirmAction, notifyMessage } from '@/components/ui/confirmAction';
import { Colors, Radius, Shadows } from '@/constants/colors';

export default function PrivacidadScreen() {
  const { session, user, signOut } = useAuth();
  const router = useRouter();
  const [motivo, setMotivo] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSolicitarEliminacion = () => {
    confirmAction({
      title: 'Solicitar eliminación de cuenta',
      message:
        'Esta acción desactivará inmediatamente tu acceso a la aplicación, revocará tus canales de Telegram vinculados y programará la eliminación definitiva de tu cuenta en un plazo máximo de 30 días. ¿Deseas continuar?',
      confirmText: 'Sí, solicitar baja',
      destructive: true,
      onConfirm: async () => {
        setSubmitting(true);
        try {
          await solicitarEliminacionCuenta(motivo);
          await signOut();
          notifyMessage(
            'Solicitud registrada',
            'Tu acceso fue desactivado de inmediato y la eliminación definitiva de tu cuenta quedó programada en un máximo de 30 días.'
          );
          router.replace('/(auth)/login');
        } catch (e: unknown) {
          notifyMessage(
            'No se pudo procesar la solicitud',
            e instanceof Error ? e.message : 'Intenta nuevamente o contacta a soporte.'
          );
        } finally {
          setSubmitting(false);
        }
      },
    });
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 80}
    >
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <View style={styles.iconCircle}>
            <Ionicons name="shield-checkmark-outline" size={22} color={Colors.primary} />
          </View>
          <View style={styles.headerText}>
            <Text style={styles.title}>Política de Privacidad</Text>
            <Text style={styles.subtitle}>FullVentas · Vigente 2026</Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>1. Datos que recopilamos</Text>
        <Text style={styles.paragraph}>
          Recopilamos únicamente la información necesaria para operar tu negocio: correo electrónico
          de acceso, datos comerciales de tu empresa (nombre, RIF, teléfono, dirección, moneda),
          catálogo de productos, presentaciones, depósitos, tasas de cambio, movimientos de
          inventario y ventas registradas por tu equipo.
        </Text>

        <Text style={styles.sectionTitle}>2. Cómo protegemos tus datos</Text>
        <Text style={styles.paragraph}>
          • Aislamiento multi-empresa (Row Level Security) en base de datos PostgreSQL (Supabase).{'\n'}
          • Cifrado en tránsito mediante HTTPS/TLS y tokens de sesión protegidos en almacenamiento
          seguro del dispositivo (Expo SecureStore en móvil).{'\n'}
          • No incluimos SDKs de publicidad ni vendemos datos personales o comerciales a terceros.
        </Text>

        <Text style={styles.sectionTitle}>3. Asistente IA (Telegram y Voz)</Text>
        <Text style={styles.paragraph}>
          Solo si vinculas voluntariamente tu cuenta de Telegram, procesamos los comandos que envíes
          para consultar stock o preparar operaciones que requieren tu confirmación explícita. Los
          audios temporales se eliminan inmediatamente tras su transcripción y no se almacenan
          indefinidamente.
        </Text>

        <Text style={styles.sectionTitle}>4. Retención y eliminación</Text>
        <Text style={styles.paragraph}>
          Puedes revocar canales de Telegram en cualquier momento desde la app y solicitar la
          eliminación de tu cuenta. Al solicitarla, tu acceso se desactiva de inmediato y tus datos
          de identidad se depuran en un plazo máximo de 30 días; los registros contables de
          inventario o ventas de la empresa pueden conservarse anonimizados cuando exista una
          obligación legal o fiscal aplicable.
        </Text>

        <Text style={styles.sectionTitle}>5. Contacto y soporte</Text>
        <Text style={styles.paragraph}>
          Para consultas de privacidad, exportación o eliminación de datos fuera de la app, escribe
          al correo de soporte oficial indicado en la ficha de Google Play Store.
        </Text>
      </View>

      {session && user ? (
        <View style={styles.card}>
          <Text style={styles.dangerTitle}>Eliminación de cuenta</Text>
          <Text style={styles.paragraph}>
            Cuenta activa: {user.email}. Al confirmar, tu acceso a la empresa y tus canales de
            Telegram se revocarán de inmediato y tu cola offline local se limpiará.
          </Text>

          <Input
            label="Motivo (opcional)"
            placeholder="Ej: Ya no utilizo la aplicación"
            value={motivo}
            onChangeText={setMotivo}
            multiline
            numberOfLines={2}
          />

          <Button
            title="Solicitar eliminación de mi cuenta"
            variant="danger"
            onPress={handleSolicitarEliminacion}
            loading={submitting}
          />
        </View>
      ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  container: {
    flexGrow: 1,
    backgroundColor: Colors.background,
    padding: 16,
    paddingBottom: 60,
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.subtle,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  headerText: {
    flex: 1,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  subtitle: {
    color: Colors.textSecondary,
    fontSize: 13,
    marginTop: 2,
  },
  sectionTitle: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    marginTop: 14,
    marginBottom: 6,
  },
  dangerTitle: {
    color: Colors.danger,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 8,
  },
  paragraph: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 6,
  },
});
