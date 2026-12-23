import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/services/supabase';
import { isNetworkError, OFFLINE_ERROR_MESSAGE } from '@/services/networkErrors';
import { limpiarColaUsuario, purgarColaHeredada } from '@/services/offlineQueue';
import { desactivarPushDispositivoActual } from '@/services/pushNotificationsService';
import { getEstadoSuscripcion } from '@/services/suscripcionesService';
import {
  Empresa,
  EstadoSuscripcion,
  RegistroInvitadoParams,
  RegistroOwnerParams,
} from '@/types/database.types';

WebBrowser.maybeCompleteAuthSession();

export type MembershipStatus = 'loading' | 'active' | 'missing' | 'error';

type AuthContextType = {
  user: User | null;
  session: Session | null;
  empresaId: string | null;
  nombreEmpresa: string | null;
  empresa: Empresa | null;
  rol: 'admin' | 'operador' | null;
  suscripcion: EstadoSuscripcion | null;
  initializing: boolean;
  loading: boolean;
  membershipStatus: MembershipStatus;
  authError: string | null;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signInWithGoogle: () => Promise<{ error: Error | null }>;
  resetPassword: (email: string) => Promise<{ error: Error | null }>;
  signUp: (params: RegistroOwnerParams) => Promise<{ error: Error | null; successMessage?: string }>;
  signUpWithInvitation: (
    params: RegistroInvitadoParams
  ) => Promise<{ error: Error | null; successMessage?: string }>;
  signOut: () => Promise<void>;
  refrescarEmpresa: () => Promise<void>;
  refrescarSuscripcion: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

function isAuthSessionError(error: { code?: string; status?: number; message?: string } | null): boolean {
  if (!error) return false;
  if (error.status === 401) return true;
  if (error.code === 'PGRST301' || error.code === 'PGRST303') return true;
  const msg = (error.message || '').toLowerCase();
  return msg.includes('jwt') || msg.includes('invalid refresh token') || msg.includes('session_not_found');
}

function isNetworkOrOfflineError(error: { message?: string } | null): boolean {
  return isNetworkError(error);
}

function traducirErrorAuth(error: { message?: string } | null, fallback: string): Error {
  if (isNetworkError(error)) {
    return new Error(OFFLINE_ERROR_MESSAGE);
  }
  const raw = (error?.message || '').trim();
  const lower = raw.toLowerCase();
  if (!raw) return new Error(fallback);
  if (lower.includes('provider is not enabled') || lower.includes('unsupported provider')) {
    return new Error(
      'El acceso con Google aún no está activado en Supabase. Usa tu correo y contraseña o actívalo en Authentication → Providers → Google.'
    );
  }
  if (lower.includes('already registered') || lower.includes('user already exists')) {
    return new Error(
      'Este correo electrónico ya se encuentra registrado en nuestro sistema. Inicia sesión con tu contraseña o consulta con soporte técnico.'
    );
  }
  if (lower.includes('invalid login credentials')) {
    return new Error('Correo o contraseña incorrectos.');
  }
  if (lower.includes('rate limit')) {
    return new Error('Has realizado demasiados intentos seguidos. Espera un minuto y vuelve a intentar.');
  }
  if (lower.includes('email address') && lower.includes('invalid')) {
    return new Error('El formato del correo electrónico no es válido.');
  }
  if (lower.includes('password should be at least')) {
    return new Error('La contraseña debe tener al menos 6 caracteres.');
  }
  return new Error(raw);
}

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [empresaId, setEmpresaId] = useState<string | null>(null);
  const [nombreEmpresa, setNombreEmpresa] = useState<string | null>(null);
  const [empresa, setEmpresa] = useState<Empresa | null>(null);
  const [rol, setRol] = useState<'admin' | 'operador' | null>(null);
  const [suscripcion, setSuscripcion] = useState<EstadoSuscripcion | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [loading, setLoading] = useState(false);
  const [membershipStatus, setMembershipStatus] = useState<MembershipStatus>('loading');
  const [authError, setAuthError] = useState<string | null>(null);

  // Evita condiciones de carrera entre getSession(), onAuthStateChange() y el onboarding de signUp()
  const requestIdRef = useRef(0);
  const activeIdentityRef = useRef<{ userId: string | null; empresaId: string | null }>({
    userId: null,
    empresaId: null,
  });
  const onboardingInProgressRef = useRef(false);

  const limpiarEstadoTenant = useCallback(() => {
    setEmpresaId(null);
    setNombreEmpresa(null);
    setEmpresa(null);
    setRol(null);
    setSuscripcion(null);
    activeIdentityRef.current = { userId: null, empresaId: null };
  }, []);

  const cargarSuscripcion = useCallback(async (targetEmpresaId: string) => {
    try {
      const estado = await getEstadoSuscripcion(targetEmpresaId);
      setSuscripcion(estado);
    } catch {
      // Si la migración 003 aún no está aplicada o no hay red, no bloquear el arranque
      // (el servidor siempre aplicará el enforcement real en escritura).
      setSuscripcion(null);
    }
  }, []);

  const cargarDatosEmpresa = useCallback(
    async (userId: string) => {
      const reqId = ++requestIdRef.current;
      setMembershipStatus('loading');
      setAuthError(null);

      try {
        const netState = await NetInfo.fetch().catch(() => null);
        if (netState && (!netState.isConnected || netState.isInternetReachable === false)) {
          limpiarEstadoTenant();
          setMembershipStatus('error');
          setAuthError('No hay conexión a internet.');
          return;
        }

        const { data: usuarioEmpresa, error: errRelacion } = await supabase
          .from('usuarios_empresa')
          .select('empresa_id, rol, activo')
          .eq('user_id', userId)
          .eq('activo', true)
          .maybeSingle();

        if (reqId !== requestIdRef.current) return;

        if (errRelacion) {
          if (isAuthSessionError(errRelacion)) {
            await supabase.auth.signOut({ scope: 'local' });
            setSession(null);
            setUser(null);
            limpiarEstadoTenant();
            setMembershipStatus('missing');
            setAuthError('Tu sesión expiró o fue revocada. Inicia sesión nuevamente.');
            return;
          }

          limpiarEstadoTenant();
          setMembershipStatus('error');
          setAuthError(
            isNetworkOrOfflineError(errRelacion)
              ? 'No hay conexión a internet.'
              : 'No se pudo verificar tu membresía de empresa. Verifica tu conexión e intenta nuevamente.'
          );
          return;
        }

        if (!usuarioEmpresa?.empresa_id) {
          limpiarEstadoTenant();
          setMembershipStatus('missing');
          setAuthError('Tu cuenta no tiene una empresa activa asignada.');
          return;
        }

        const { data: datosEmpresa, error: errEmpresa } = await supabase
          .from('empresa')
          .select('*')
          .eq('id', usuarioEmpresa.empresa_id)
          .eq('activa', true)
          .maybeSingle();

        if (reqId !== requestIdRef.current) return;

        if (errEmpresa) {
          if (isAuthSessionError(errEmpresa)) {
            await supabase.auth.signOut({ scope: 'local' });
            setSession(null);
            setUser(null);
            limpiarEstadoTenant();
            setMembershipStatus('missing');
            setAuthError('Tu sesión expiró o fue revocada. Inicia sesión nuevamente.');
            return;
          }

          limpiarEstadoTenant();
          setMembershipStatus('error');
          setAuthError(
            isNetworkOrOfflineError(errEmpresa)
              ? 'No hay conexión a internet.'
              : 'No se pudieron cargar los datos de tu empresa.'
          );
          return;
        }

        if (!datosEmpresa) {
          limpiarEstadoTenant();
          setMembershipStatus('missing');
          setAuthError('La empresa asociada se encuentra inactiva o no disponible.');
          return;
        }

        const rolValidado = usuarioEmpresa.rol === 'admin' ? 'admin' : 'operador';
        setEmpresaId(datosEmpresa.id);
        setNombreEmpresa(datosEmpresa.nombre);
        setEmpresa(datosEmpresa);
        setRol(rolValidado);
        activeIdentityRef.current = { userId, empresaId: datosEmpresa.id };
        await cargarSuscripcion(datosEmpresa.id);
        if (reqId !== requestIdRef.current) return;
        setMembershipStatus('active');
      } catch {
        if (reqId !== requestIdRef.current) return;
        limpiarEstadoTenant();
        setMembershipStatus('error');
        setAuthError('No hay conexión a internet.');
      } finally {
        if (reqId === requestIdRef.current) {
          setInitializing(false);
          setLoading(false);
        }
      }
    },
    [cargarSuscripcion, limpiarEstadoTenant]
  );

  useEffect(() => {
    let mounted = true;

    // Eliminar cualquier cola offline heredada sin aislamiento por usuario/empresa
    purgarColaHeredada().catch(() => {});

    supabase.auth
      .getSession()
      .then(({ data: { session: initialSession }, error }) => {
        if (!mounted) return;

        if (error) {
          if (isNetworkOrOfflineError(error)) {
            limpiarEstadoTenant();
            setMembershipStatus('error');
            setAuthError(OFFLINE_ERROR_MESSAGE);
            setInitializing(false);
            setLoading(false);
            return;
          }
          setSession(null);
          setUser(null);
          limpiarEstadoTenant();
          setMembershipStatus('missing');
          setAuthError('No se pudo restaurar la sesión. Inicia sesión nuevamente.');
          setInitializing(false);
          setLoading(false);
          return;
        }

        setSession(initialSession);
        setUser(initialSession?.user ?? null);
        if (initialSession?.user) {
          cargarDatosEmpresa(initialSession.user.id);
        } else {
          limpiarEstadoTenant();
          setMembershipStatus('missing');
          setInitializing(false);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!mounted) return;
        setSession(null);
        setUser(null);
        limpiarEstadoTenant();
        setMembershipStatus('error');
        setInitializing(false);
        setLoading(false);
      });

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      // Mientras signUp/signUpWithInvitation ejecuta el RPC de creación de empresa/invitación,
      // no interrumpir ni desmontar la pantalla de registro.
      if (onboardingInProgressRef.current) return;

      if (event === 'SIGNED_OUT' || !nextSession?.user) {
        requestIdRef.current++;
        const prev = activeIdentityRef.current;
        if (prev.userId && prev.empresaId) {
          limpiarColaUsuario(prev.userId, prev.empresaId).catch(() => {});
        }
        setSession(null);
        setUser(null);
        limpiarEstadoTenant();
        setMembershipStatus('missing');
        setLoading(false);
        return;
      }

      setSession(nextSession);
      setUser(nextSession.user);

      // Recargar membresía al iniciar sesión, refrescar token o cambiar de usuario
      if (
        event === 'SIGNED_IN' ||
        event === 'TOKEN_REFRESHED' ||
        event === 'USER_UPDATED' ||
        activeIdentityRef.current.userId !== nextSession.user.id
      ) {
        cargarDatosEmpresa(nextSession.user.id);
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [cargarDatosEmpresa, limpiarEstadoTenant]);

  const currentUserId = user?.id ?? null;

  const refrescarEmpresa = useCallback(async () => {
    if (currentUserId) {
      setLoading(true);
      await cargarDatosEmpresa(currentUserId);
    }
  }, [cargarDatosEmpresa, currentUserId]);

  const refrescarSuscripcion = useCallback(async () => {
    if (empresaId) {
      await cargarSuscripcion(empresaId);
    }
  }, [cargarSuscripcion, empresaId]);

  const signIn = async (email: string, password: string) => {
    setLoading(true);
    setAuthError(null);

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error) {
      setLoading(false);
      return { error: traducirErrorAuth(error, 'Credenciales incorrectas.') };
    }
    return { error: null };
  };

  const signUp = async (params: RegistroOwnerParams) => {
    setLoading(true);
    setAuthError(null);
    onboardingInProgressRef.current = true;

    const {
      email,
      password,
      nombreEmpresa,
      identificacionFiscal,
      telefono,
      emailEmpresa,
      direccion,
      monedaPrincipal = 'USD',
    } = params;
    const cleanEmail = email.trim().toLowerCase();

    try {
      // 1. Registrar usuario en Supabase Auth SIN colocar roles privilegiados en user_metadata
      let activeSession: Session | null = null;
      let activeUser: User | null = null;

      const { data: authData, error: authErrorRes } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
      });

      if (authErrorRes) {
        const alreadyExists = (authErrorRes.message || '').toLowerCase().includes('already registered');
        if (alreadyExists) {
          // Si el usuario quedó creado en un intento anterior donde falló el nombre/RIF de empresa,
          // validamos contraseña y solo permitimos continuar si todavía NO tiene empresa activa.
          const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
            email: cleanEmail,
            password,
          });
          if (signInErr || !signInData.session || !signInData.user) {
            return { error: traducirErrorAuth(authErrorRes, 'Este correo ya está registrado.') };
          }
          const { data: memExist } = await supabase
            .from('usuarios_empresa')
            .select('empresa_id')
            .eq('user_id', signInData.user.id)
            .eq('activo', true)
            .limit(1)
            .maybeSingle();
          if (memExist?.empresa_id) {
            await supabase.auth.signOut({ scope: 'local' });
            return {
              error: new Error(
                'Este correo electrónico ya se encuentra registrado con una empresa en nuestro sistema. Inicia sesión o consulta con soporte técnico.'
              ),
            };
          }
          activeSession = signInData.session;
          activeUser = signInData.user;
        } else {
          return { error: traducirErrorAuth(authErrorRes, 'No se pudo crear la cuenta.') };
        }
      } else {
        activeSession = authData.session ?? null;
        activeUser = authData.user ?? null;
      }

      if (!activeUser) {
        return { error: new Error('No se pudo crear el usuario.') };
      }

      // Si Supabase requiere verificación de correo, aún no hay sesión para ejecutar el RPC
      if (!activeSession) {
        return {
          error: null,
          successMessage:
            'Cuenta creada. Confirma tu correo electrónico e inicia sesión para finalizar la creación de tu empresa.',
        };
      }

      // 2. Onboarding atómico en servidor vía RPC SECURITY DEFINER
      const { data: empresaCreada, error: rpcError } = await supabase.rpc('registrar_empresa_owner', {
        p_nombre_empresa: nombreEmpresa.trim(),
        p_identificacion_fiscal: identificacionFiscal?.trim() || null,
        p_telefono: telefono?.trim() || null,
        p_email_empresa: emailEmpresa?.trim() || cleanEmail,
        p_direccion: direccion?.trim() || null,
        p_moneda_principal: monedaPrincipal.trim().toUpperCase(),
      });

      if (rpcError || !empresaCreada) {
        // Evitar dejar una sesión huérfana bloqueada en "Acceso restringido"
        await supabase.auth.signOut({ scope: 'local' });
        setSession(null);
        setUser(null);
        limpiarEstadoTenant();
        setMembershipStatus('missing');
        const rawRpcMsg = (rpcError?.message || '').trim();
        const lowerRpc = rawRpcMsg.toLowerCase();
        let friendlyMsg = rawRpcMsg || 'No se pudo completar el registro de la empresa.';
        if (lowerRpc.includes('nombre de empresa') || lowerRpc.includes('slug')) {
          friendlyMsg =
            'El nombre de empresa no está disponible porque ya se encuentra registrado. Por favor elige otro nombre comercial.';
        } else if (lowerRpc.includes('identificación fiscal') || lowerRpc.includes('rif')) {
          friendlyMsg =
            'Esta identificación fiscal (RIF / Cédula) ya se encuentra registrada en nuestro sistema. Verifica el dato o consulta con soporte técnico.';
        }
        return {
          error: new Error(friendlyMsg),
        };
      }

      const empresaRow = empresaCreada as Empresa;
      setSession(activeSession);
      setUser(activeUser);
      setEmpresaId(empresaRow.id);
      setNombreEmpresa(empresaRow.nombre);
      setEmpresa(empresaRow);
      setRol('admin');
      activeIdentityRef.current = { userId: activeUser.id, empresaId: empresaRow.id };
      await cargarSuscripcion(empresaRow.id);
      setMembershipStatus('active');
      return { error: null };
    } catch (err: unknown) {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
      setSession(null);
      setUser(null);
      limpiarEstadoTenant();
      setMembershipStatus('missing');
      return {
        error: err instanceof Error ? err : new Error('Error durante la configuración inicial de la empresa.'),
      };
    } finally {
      onboardingInProgressRef.current = false;
      setLoading(false);
    }
  };

  const signUpWithInvitation = async (params: RegistroInvitadoParams) => {
    setLoading(true);
    setAuthError(null);
    onboardingInProgressRef.current = true;
    const { email, password, codigoInvitacion } = params;
    const cleanEmail = email.trim().toLowerCase();

    try {
      const { data: authData, error: authErrorRes } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
      });

      if (authErrorRes) {
        return { error: traducirErrorAuth(authErrorRes, 'No se pudo crear la cuenta.') };
      }

      if (!authData.user) {
        return { error: new Error('No se pudo crear la cuenta de usuario.') };
      }

      if (!authData.session) {
        return {
          error: null,
          successMessage:
            'Cuenta creada. Confirma tu correo electrónico, inicia sesión e ingresa el código de invitación para unirte a la empresa.',
        };
      }

      const { error: rpcError } = await supabase.rpc('aceptar_invitacion_empresa', {
        p_codigo: codigoInvitacion.trim().toUpperCase(),
      });

      if (rpcError) {
        await supabase.auth.signOut({ scope: 'local' });
        setSession(null);
        setUser(null);
        limpiarEstadoTenant();
        setMembershipStatus('missing');
        return { error: new Error(rpcError.message || 'Código de invitación inválido.') };
      }

      setSession(authData.session);
      setUser(authData.user);
      await cargarDatosEmpresa(authData.user.id);
      return { error: null };
    } catch (err: unknown) {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
      setSession(null);
      setUser(null);
      limpiarEstadoTenant();
      setMembershipStatus('missing');
      return {
        error:
          err instanceof Error
            ? err
            : new Error('No se pudo completar la incorporación a la empresa.'),
      };
    } finally {
      onboardingInProgressRef.current = false;
      setLoading(false);
    }
  };

  const resetPassword = async (email: string) => {
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      return { error: new Error('Ingresa tu correo electrónico para recuperar tu contraseña.') };
    }

    const redirectTo =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? `${window.location.origin}/login`
        : Linking.createURL('/login');

    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, { redirectTo });
    return { error: error ? new Error(error.message) : null };
  };

  const signInWithGoogle = async () => {
    try {
      // Verificar primero si Google está habilitado en Supabase Auth para evitar abrir
      // una ventana de navegador con JSON de error 400 ("provider is not enabled").
      const supaUrl = (process.env.EXPO_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
      const supaKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';
      if (supaUrl && supaKey) {
        const settingsRes = await fetch(`${supaUrl}/auth/v1/settings`, {
          headers: { apikey: supaKey },
        }).catch(() => null);
        if (settingsRes?.ok) {
          const settingsJson = (await settingsRes.json().catch(() => null)) as {
            external?: { google?: boolean };
          } | null;
          if (settingsJson?.external && settingsJson.external.google === false) {
            return {
              error: new Error(
                'El inicio de sesión con Google aún no está activado en Supabase. Actívalo en Supabase → Authentication → Providers → Google o ingresa con tu correo y contraseña.'
              ),
            };
          }
        }
      }

      const redirectTo =
        Platform.OS === 'web' && typeof window !== 'undefined'
          ? window.location.origin
          : Linking.createURL('/');

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: Platform.OS !== 'web',
        },
      });

      if (error) {
        return { error: traducirErrorAuth(error, 'No se pudo iniciar sesión con Google.') };
      }

      if (Platform.OS !== 'web' && data?.url) {
        const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
        if (result.type === 'success' && result.url) {
          const parsedUrl = new URL(result.url);
          const code = parsedUrl.searchParams.get('code');
          if (code) {
            const { error: exchangeErr } = await supabase.auth.exchangeCodeForSession(code);
            if (exchangeErr) return { error: new Error(exchangeErr.message) };
            return { error: null };
          }
          const hashParams = new URLSearchParams(parsedUrl.hash.replace(/^#/, ''));
          const accessToken = hashParams.get('access_token');
          const refreshToken = hashParams.get('refresh_token');
          if (accessToken && refreshToken) {
            const { error: sessionErr } = await supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            });
            if (sessionErr) return { error: new Error(sessionErr.message) };
          }
        }
      }

      return { error: null };
    } catch (err: unknown) {
      return {
        error:
          err instanceof Error
            ? err
            : new Error('No se pudo iniciar sesión con Google en este momento.'),
      };
    }
  };

  const signOut = async () => {
    setLoading(true);
    const currentUserId = user?.id ?? activeIdentityRef.current.userId;
    const currentEmpresaId = empresaId ?? activeIdentityRef.current.empresaId;

    try {
      // Desactivar notificaciones push de este teléfono antes de invalidar el JWT
      await desactivarPushDispositivoActual();
      // Limpiar cola privada local del usuario en dispositivos compartidos
      if (currentUserId && currentEmpresaId) {
        await limpiarColaUsuario(currentUserId, currentEmpresaId);
      }
      await purgarColaHeredada();
      await supabase.auth.signOut({ scope: 'local' });
    } finally {
      requestIdRef.current++;
      setSession(null);
      setUser(null);
      limpiarEstadoTenant();
      setMembershipStatus('missing');
      setAuthError(null);
      setLoading(false);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        empresaId,
        nombreEmpresa,
        empresa,
        rol,
        suscripcion,
        initializing,
        loading,
        membershipStatus,
        authError,
        signIn,
        signInWithGoogle,
        resetPassword,
        signUp,
        signUpWithInvitation,
        signOut,
        refrescarEmpresa,
        refrescarSuscripcion,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
