import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Image,
} from 'react-native';
import { useRouter, Link } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { getMonedasActivas, MONEDAS_FALLBACK } from '@/services/monedasService';
import { Moneda } from '@/types/database.types';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import { notifyMessage } from '@/components/ui/confirmAction';
import { Colors, Radius, Shadows } from '@/constants/colors';

const LogoImage = require('@/assets/logos/logo.png');

export default function RegisterOwnerScreen() {
  const { signUp, signUpWithInvitation, loading } = useAuth();
  const router = useRouter();

  const [modoRegistro, setModoRegistro] = useState<'owner' | 'invitado'>('owner');
  const [codigoInvitacion, setCodigoInvitacion] = useState('');

  // Monedas dinámicas desde la BD
  const [monedas, setMonedas] = useState<Moneda[]>(MONEDAS_FALLBACK);
  const [cargandoMonedas, setCargandoMonedas] = useState(true);

  // Datos de la Empresa
  const [nombreEmpresa, setNombreEmpresa] = useState('');
  const [identificacionFiscal, setIdentificacionFiscal] = useState('');
  const [telefono, setTelefono] = useState('');
  const [direccion, setDireccion] = useState('');
  const [monedaPrincipal, setMonedaPrincipal] = useState('USD');

  // Datos del Usuario Owner / Administrador
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Estados de validación
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    async function cargarMonedas() {
      try {
        const lista = await getMonedasActivas();
        setMonedas(lista);
        if (lista.length > 0) {
          setMonedaPrincipal((prev) =>
            lista.some((m) => m.codigo === prev) ? prev : lista[0].codigo
          );
        }
      } catch {
        // Fallback silencioso a MONEDAS_FALLBACK
      } finally {
        setCargandoMonedas(false);
      }
    }
    cargarMonedas();
  }, []);

  const handleRegister = async () => {
    if (modoRegistro === 'invitado') {
      if (!codigoInvitacion.trim()) {
        setErrorMsg('Ingresa el código de invitación (ej. INV-XXXXXX) que te dio tu administrador.');
        return;
      }
      if (!email.trim()) {
        setErrorMsg('El correo electrónico es obligatorio.');
        return;
      }
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email.trim())) {
        setErrorMsg('Por favor ingresa un correo electrónico válido.');
        return;
      }
      if (!password || password.length < 6) {
        setErrorMsg('La contraseña debe tener al menos 6 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Las contraseñas no coinciden.');
        return;
      }

      setErrorMsg('');
      const { error, successMessage } = await signUpWithInvitation({
        email: email.trim(),
        password,
        codigoInvitacion: codigoInvitacion.trim().toUpperCase(),
      });

      if (error) {
        setErrorMsg(error.message || 'No se pudo completar el registro con invitación.');
      } else if (successMessage) {
        notifyMessage('Verifica tu correo', successMessage, {
          confirmText: 'Ir a Iniciar Sesión',
          tone: 'accent',
          onClose: () => router.replace('/(auth)/login'),
        });
      } else {
        notifyMessage('¡Bienvenido al equipo!', 'Tu cuenta quedó vinculada a la empresa.', {
          confirmText: 'Comenzar',
          tone: 'success',
          onClose: () => router.replace('/(tabs)'),
        });
      }
      return;
    }

    if (!nombreEmpresa.trim()) {
      setErrorMsg('El nombre de la empresa es obligatorio.');
      return;
    }

    if (!email.trim()) {
      setErrorMsg('El correo del administrador es obligatorio.');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      setErrorMsg('Por favor ingresa un correo electrónico válido.');
      return;
    }

    if (!password) {
      setErrorMsg('Debes ingresar una contraseña.');
      return;
    }

    if (password.length < 6) {
      setErrorMsg('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg('Las contraseñas no coinciden.');
      return;
    }

    setErrorMsg('');

    const { error, successMessage } = await signUp({
      nombreEmpresa: nombreEmpresa.trim(),
      identificacionFiscal: identificacionFiscal.trim() || undefined,
      telefono: telefono.trim() || undefined,
      direccion: direccion.trim() || undefined,
      monedaPrincipal,
      email: email.trim(),
      password,
    });

    if (error) {
      setErrorMsg(error.message || 'Error al registrar empresa y propietario.');
    } else if (successMessage) {
      notifyMessage('Verifica tu correo', successMessage, {
        confirmText: 'Ir a Iniciar Sesión',
        tone: 'accent',
        onClose: () => router.replace('/(auth)/login'),
      });
    } else {
      notifyMessage(
        '¡Registro Exitoso!',
        'Tu empresa y cuenta de Administrador (Owner) han sido creadas exitosamente.',
        {
          confirmText: 'Comenzar',
          tone: 'success',
          onClose: () => router.replace('/(tabs)'),
        }
      );
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.container}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Image source={LogoImage} style={styles.logo} resizeMode="contain" />
          <Text style={styles.brandTitle}>Full Ventas Venezuela</Text>
          <Text style={styles.title}>
            {modoRegistro === 'owner' ? 'Registrar Empresa & Owner' : 'Unirme a un Equipo'}
          </Text>
          <Text style={styles.subtitle}>
            {modoRegistro === 'owner'
              ? 'Crea tu espacio de trabajo y asume el rol de Administrador principal'
              : 'Usa el código de invitación que generó tu administrador para ingresar como Cajero / Encargado'}
          </Text>
        </View>

        <View style={styles.modeSwitch}>
          <TouchableOpacity
            style={[styles.modeTab, modoRegistro === 'owner' && styles.modeTabActive]}
            onPress={() => {
              setModoRegistro('owner');
              setErrorMsg('');
            }}
          >
            <Text style={[styles.modeTabText, modoRegistro === 'owner' && styles.modeTabTextActive]}>
              Crear empresa
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.modeTab, modoRegistro === 'invitado' && styles.modeTabActive]}
            onPress={() => {
              setModoRegistro('invitado');
              setErrorMsg('');
            }}
          >
            <Text
              style={[styles.modeTabText, modoRegistro === 'invitado' && styles.modeTabTextActive]}
            >
              Unirme con código
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.formCard}>
          {modoRegistro === 'invitado' ? (
            <>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionBadge}>1</Text>
                <Text style={styles.sectionTitle}>Código de Invitación</Text>
              </View>

              <Input
                label="Código entregado por tu Administrador *"
                placeholder="Ej: INV-7K4M2P"
                value={codigoInvitacion}
                onChangeText={setCodigoInvitacion}
                autoCapitalize="characters"
                autoCorrect={false}
              />

              <View style={[styles.sectionHeader, { marginTop: 18 }]}>
                <Text style={styles.sectionBadge}>2</Text>
                <Text style={styles.sectionTitle}>Tu Cuenta de Cajero / Encargado</Text>
              </View>
            </>
          ) : (
            <>
              {/* SECCIÓN 1: DATOS DE LA EMPRESA */}
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionBadge}>1</Text>
                <Text style={styles.sectionTitle}>Datos de tu Empresa</Text>
              </View>

              <Input
                label="Nombre de la Empresa *"
                placeholder="Ej: Distribuidora Central C.A."
                value={nombreEmpresa}
                onChangeText={setNombreEmpresa}
              />

              <Input
                label="Identificación Fiscal (RIF / RFC / RUT / CIF)"
                placeholder="Ej: J-12345678-9"
                value={identificacionFiscal}
                onChangeText={setIdentificacionFiscal}
                autoCapitalize="characters"
              />

              <Input
                label="Teléfono de Contacto"
                placeholder="Ej: +58 412 1234567"
                value={telefono}
                onChangeText={setTelefono}
                keyboardType="phone-pad"
              />

              <Input
                label="Dirección Comercial"
                placeholder="Ej: Av. Principal, Edificio Central, Local 1"
                value={direccion}
                onChangeText={setDireccion}
                multiline
                numberOfLines={2}
              />

              {/* Selector Dinámico de Moneda Principal desde la BD */}
              <View style={styles.currencySection}>
                <View style={styles.currencyHeader}>
                  <Text style={styles.currencyLabel}>Moneda Principal de la Empresa:</Text>
                  {cargandoMonedas && <ActivityIndicator size="small" color={Colors.primary} />}
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.currencyList}>
                  {monedas.map((m) => (
                    <TouchableOpacity
                      key={m.codigo}
                      style={[
                        styles.currencyChip,
                        monedaPrincipal === m.codigo && styles.currencyChipActive,
                      ]}
                      onPress={() => setMonedaPrincipal(m.codigo)}
                    >
                      <Text
                        style={[
                          styles.currencyChipText,
                          monedaPrincipal === m.codigo && styles.currencyChipTextActive,
                        ]}
                      >
                        {m.codigo} ({m.simbolo})
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>

              {/* SECCIÓN 2: CUENTA DEL ADMINISTRADOR */}
              <View style={[styles.sectionHeader, { marginTop: 24 }]}>
                <Text style={styles.sectionBadge}>2</Text>
                <Text style={styles.sectionTitle}>Cuenta del Dueño / Admin</Text>
              </View>
            </>
          )}

          <Input
            label={modoRegistro === 'owner' ? 'Correo Electrónico (Owner) *' : 'Tu Correo Electrónico *'}
            placeholder={modoRegistro === 'owner' ? 'owner@tuempresa.com' : 'cajero@tuempresa.com'}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
          />

          <Input
            label="Contraseña *"
            placeholder="Mínimo 6 caracteres"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
          />

          <Input
            label="Confirmar Contraseña *"
            placeholder="Repite tu contraseña"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry
          />

          {errorMsg ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          ) : null}

          <Button
            title={
              modoRegistro === 'owner'
                ? 'Crear Empresa y Registrarme'
                : 'Unirme a la Empresa'
            }
            onPress={handleRegister}
            loading={loading}
            style={styles.registerBtn}
          />

          <View style={styles.footer}>
            <Text style={styles.footerText}>¿Ya tienes una cuenta? </Text>
            <Link href="/(auth)/login" style={styles.link}>
              Iniciar Sesión
            </Link>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 36,
    paddingBottom: 40,
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
  },
  logo: {
    width: 90,
    height: 90,
    marginBottom: 10,
  },
  brandTitle: {
    color: Colors.primary,
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 0.3,
    marginBottom: 4,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
  },
  subtitle: {
    color: Colors.textSecondary,
    fontSize: 14,
    marginTop: 6,
    textAlign: 'center',
    maxWidth: 320,
    lineHeight: 20,
  },
  formCard: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: 22,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.subtle,
  },
  modeSwitch: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 4,
    marginBottom: 14,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radius.sm,
    alignItems: 'center',
  },
  modeTabActive: {
    backgroundColor: Colors.primary,
  },
  modeTabText: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  modeTabTextActive: {
    color: Colors.onPrimary,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  sectionBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: Colors.primarySoft,
    color: Colors.primary,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 24,
    marginRight: 8,
    overflow: 'hidden',
  },
  sectionTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  currencySection: {
    marginBottom: 16,
  },
  currencyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  currencyLabel: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  currencyList: {
    flexDirection: 'row',
  },
  currencyChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.sm,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    marginRight: 8,
  },
  currencyChipActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  currencyChipText: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  currencyChipTextActive: {
    color: Colors.onPrimary,
    fontWeight: '700',
  },
  errorBox: {
    backgroundColor: Colors.dangerSoft,
    borderWidth: 1,
    borderColor: Colors.danger,
    borderRadius: Radius.sm,
    padding: 12,
    marginBottom: 16,
  },
  errorText: {
    color: Colors.danger,
    fontSize: 13,
    textAlign: 'center',
    fontWeight: '500',
  },
  registerBtn: {
    marginTop: 8,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 20,
  },
  footerText: {
    color: Colors.textSecondary,
    fontSize: 14,
  },
  link: {
    color: Colors.primary,
    fontSize: 14,
    fontWeight: '700',
  },
});
