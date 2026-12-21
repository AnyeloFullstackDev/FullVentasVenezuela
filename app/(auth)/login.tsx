import React, { useState } from 'react';
import {
  // ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  // Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Link } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '@/context/AuthContext';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import { Colors, Radius, Shadows } from '@/constants/colors';

const LogoImage = require('@/assets/logos/logo.png');

export default function LoginScreen() {
  const { signIn, /* signInWithGoogle, */ resetPassword, loading } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  // const [googleLoading, setGoogleLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      setErrorMsg('Por favor ingresa tu correo y contraseña.');
      setInfoMsg('');
      return;
    }
    setErrorMsg('');
    setInfoMsg('');

    const { error } = await signIn(email.trim(), password);
    if (error) {
      setErrorMsg(error.message || 'Credenciales incorrectas.');
    }
  };

  const handleForgotPassword = async () => {
    setErrorMsg('');
    setInfoMsg('');
    if (!email.trim()) {
      setErrorMsg('Escribe tu correo electrónico arriba para enviarte el enlace de recuperación.');
      return;
    }
    setResetLoading(true);
    try {
      const { error } = await resetPassword(email.trim());
      if (error) {
        setErrorMsg(error.message);
      } else {
        setInfoMsg('Te enviamos un enlace para restablecer tu contraseña. Revisa tu correo.');
      }
    } finally {
      setResetLoading(false);
    }
  };

  /* Inicio de sesión con Google desactivado temporalmente hasta configurar OAuth en Supabase
  const handleGoogleLogin = async () => {
    setErrorMsg('');
    setInfoMsg('');
    setGoogleLoading(true);
    try {
      const { error } = await signInWithGoogle();
      if (error) {
        setErrorMsg(error.message);
      }
    } finally {
      setGoogleLoading(false);
    }
  };
  */

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.container}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.content}>
          {/* Marca superior centrada: logo arriba, FULL VENTAS abajo y VENEZUELA debajo */}
          <View style={styles.brandRow}>
            <Image source={LogoImage} style={styles.logo} resizeMode="contain" />
            <View style={styles.brandTextGroup}>
              <Text style={styles.brandPrimary}>FULL VENTAS</Text>
              <Text style={styles.brandAccent}>VENEZUELA</Text>
            </View>
          </View>

          {/* Título y subtítulo */}
          <View style={styles.welcomeBlock}>
            <Text style={styles.title}>Bienvenido</Text>
            <Text style={styles.subtitle}>Ingresa tus datos para continuar</Text>
          </View>

          {/* Formulario limpio */}
          <View style={styles.formBlock}>
            <Input
              leftIcon="mail-outline"
              placeholder="Email"
              accessibilityLabel="Email"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="emailAddress"
              inputWrapperStyle={styles.fieldWrapper}
            />

            <Input
              leftIcon="lock-closed-outline"
              placeholder="Contraseña"
              accessibilityLabel="Contraseña"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              textContentType="password"
              containerStyle={styles.passwordContainer}
              inputWrapperStyle={styles.fieldWrapper}
              rightElement={
                <TouchableOpacity
                  onPress={() => setShowPassword((prev) => !prev)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={Colors.textSecondary}
                  />
                </TouchableOpacity>
              }
            />

            <View style={styles.forgotRow}>
              <TouchableOpacity
                onPress={handleForgotPassword}
                disabled={resetLoading}
                hitSlop={8}
              >
                <Text style={styles.forgotText}>
                  {resetLoading ? 'Enviando enlace...' : '¿Olvidaste tu contraseña?'}
                </Text>
              </TouchableOpacity>
            </View>

            {errorMsg ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            ) : null}

            {infoMsg ? (
              <View style={styles.infoBox}>
                <Text style={styles.infoText}>{infoMsg}</Text>
              </View>
            ) : null}

            <Button
              title="Iniciar Sesión"
              onPress={handleLogin}
              loading={loading}
              style={styles.loginBtn}
            />

            {/* Inicio de sesión con Google comentado temporalmente hasta habilitar OAuth en Supabase
            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerLabel}>o</Text>
              <View style={styles.dividerLine} />
            </View>

            <Pressable
              style={({ pressed }) => [
                styles.googleBtn,
                pressed && styles.googleBtnPressed,
                (googleLoading || loading) && styles.googleBtnDisabled,
              ]}
              onPress={handleGoogleLogin}
              disabled={googleLoading || loading}
              accessibilityRole="button"
              accessibilityLabel="Continuar con Google"
            >
              {googleLoading ? (
                <ActivityIndicator color={Colors.primary} />
              ) : (
                <View style={styles.googleInner}>
                  <Ionicons name="logo-google" size={20} color={Colors.accent} />
                  <Text style={styles.googleText}>Continuar con Google</Text>
                </View>
              )}
            </Pressable>
            */}

            {/* Registro */}
            <View style={styles.footer}>
              <Text style={styles.footerText}>¿No tienes cuenta? </Text>
              <Link href="/(auth)/register" style={styles.link}>
                Regístrate
              </Link>
            </View>

            <View style={styles.privacyFooter}>
              <Link href="/privacidad" style={styles.privacyLink}>
                Política de Privacidad
              </Link>
            </View>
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
    justifyContent: 'center',
    paddingHorizontal: 26,
    paddingVertical: 36,
  },
  content: {
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
  },
  brandRow: {
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 34,
    gap: 10,
  },
  logo: {
    width: 84,
    height: 84,
  },
  brandTextGroup: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandPrimary: {
    color: Colors.primary,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 0.8,
    lineHeight: 26,
    textAlign: 'center',
  },
  brandAccent: {
    color: Colors.accent,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 1.6,
    lineHeight: 20,
    marginTop: 2,
    textAlign: 'center',
  },
  welcomeBlock: {
    alignItems: 'center',
    marginBottom: 30,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 30,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  subtitle: {
    color: Colors.textSecondary,
    fontSize: 15,
    marginTop: 8,
    textAlign: 'center',
  },
  formBlock: {
    width: '100%',
  },
  fieldWrapper: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    minHeight: 54,
    paddingHorizontal: 16,
  },
  passwordContainer: {
    marginBottom: 10,
  },
  forgotRow: {
    alignItems: 'flex-end',
    marginBottom: 22,
  },
  forgotText: {
    color: Colors.textSecondary,
    fontSize: 14,
    fontWeight: '500',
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
  infoBox: {
    backgroundColor: Colors.successSoft,
    borderWidth: 1,
    borderColor: Colors.success,
    borderRadius: Radius.sm,
    padding: 12,
    marginBottom: 16,
  },
  infoText: {
    color: Colors.success,
    fontSize: 13,
    textAlign: 'center',
    fontWeight: '500',
  },
  loginBtn: {
    minHeight: 54,
    borderRadius: Radius.md,
    ...Shadows.subtle,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 22,
    gap: 14,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: Colors.border,
  },
  dividerLabel: {
    color: Colors.textSecondary,
    fontSize: 14,
    fontWeight: '500',
  },
  googleBtn: {
    width: '100%',
    minHeight: 54,
    borderRadius: Radius.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.subtle,
  },
  googleBtnPressed: {
    backgroundColor: Colors.surfaceSubtle,
  },
  googleBtnDisabled: {
    opacity: 0.5,
  },
  googleInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  googleText: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 26,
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
  privacyFooter: {
    alignItems: 'center',
    marginTop: 14,
  },
  privacyLink: {
    color: Colors.textSecondary,
    fontSize: 12,
    textDecorationLine: 'underline',
  },
});
