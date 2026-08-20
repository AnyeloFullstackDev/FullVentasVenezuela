import React, { createContext, useContext, useEffect, useState } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/services/supabase';
import { Empresa, RegistroOwnerParams } from '@/types/database.types';

type AuthContextType = {
  user: User | null;
  session: Session | null;
  empresaId: string | null;
  nombreEmpresa: string | null;
  empresa: Empresa | null;
  rol: 'admin' | 'operador' | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUp: (params: RegistroOwnerParams) => Promise<{ error: Error | null; successMessage?: string }>;
  signOut: () => Promise<void>;
  refrescarEmpresa: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [empresaId, setEmpresaId] = useState<string | null>(null);
  const [nombreEmpresa, setNombreEmpresa] = useState<string | null>(null);
  const [empresa, setEmpresa] = useState<Empresa | null>(null);
  const [rol, setRol] = useState<'admin' | 'operador' | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // 1. Obtener sesión inicial
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        cargarDatosEmpresa(session.user.id);
      } else {
        setLoading(false);
      }
    });

    // 2. Escuchar cambios de Auth (Login, Logout, Token Refresh)
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        cargarDatosEmpresa(session.user.id);
      } else {
        setEmpresaId(null);
        setNombreEmpresa(null);
        setEmpresa(null);
        setRol(null);
        setLoading(false);
      }
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, []);

  const cargarDatosEmpresa = async (userId: string) => {
    try {
      // Consultar la relación de usuario con su empresa
      const { data: usuarioEmpresa, error: errRelacion } = await supabase
        .from('usuarios_empresa')
        .select('empresa_id, rol, activo')
        .eq('user_id', userId)
        .eq('activo', true)
        .maybeSingle();

      if (errRelacion) {
        console.warn('Error al consultar usuarios_empresa:', errRelacion.message);
      }

      if (usuarioEmpresa?.empresa_id) {
        setEmpresaId(usuarioEmpresa.empresa_id);
        setRol(usuarioEmpresa.rol as 'admin' | 'operador');

        // Consultar los datos de la empresa
        const { data: datosEmpresa, error: errEmpresa } = await supabase
          .from('empresa')
          .select('*')
          .eq('id', usuarioEmpresa.empresa_id)
          .maybeSingle();

        if (datosEmpresa && !errEmpresa) {
          setEmpresa(datosEmpresa);
          setNombreEmpresa(datosEmpresa.nombre);
        }
      }
    } catch (e) {
      console.warn('Excepción al cargar empresa:', e);
    } finally {
      setLoading(false);
    }
  };

  const refrescarEmpresa = async () => {
    if (user?.id) {
      await cargarDatosEmpresa(user.id);
    }
  };

  const signIn = async (email: string, password: string) => {
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setLoading(false);
    }
    return { error };
  };

  const signUp = async (params: RegistroOwnerParams) => {
    setLoading(true);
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

    // 1. Registro de usuario (Owner) en Supabase Auth
    const { data: authData, error: authError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          nombre_empresa: nombreEmpresa.trim(),
          rol: 'admin',
        },
      },
    });

    if (authError) {
      setLoading(false);
      return { error: authError };
    }

    const newUser = authData.user;
    if (!newUser) {
      setLoading(false);
      return { error: new Error('No se pudo crear el usuario.') };
    }

    try {
      // 2. Crear el registro en la tabla `empresa`
      const { data: empresaCreada, error: errorEmpresa } = await supabase
        .from('empresa')
        .insert([
          {
            nombre: nombreEmpresa.trim(),
            identificacion_fiscal: identificacionFiscal?.trim() || null,
            telefono: telefono?.trim() || null,
            email: emailEmpresa?.trim() || email.trim(),
            direccion: direccion?.trim() || null,
            moneda_principal: monedaPrincipal.trim().toUpperCase(),
            activa: true,
          },
        ])
        .select()
        .single();

      if (errorEmpresa) {
        console.error('Error al insertar en tabla empresa:', errorEmpresa);
        setLoading(false);
        return { error: errorEmpresa };
      }

      // 3. Vincular al Owner como administrador en `usuarios_empresa`
      const { error: errorUsuarioEmpresa } = await supabase
        .from('usuarios_empresa')
        .insert([
          {
            user_id: newUser.id,
            empresa_id: empresaCreada.id,
            rol: 'admin',
            activo: true,
          },
        ]);

      if (errorUsuarioEmpresa) {
        console.error('Error al vincular en usuarios_empresa:', errorUsuarioEmpresa);
      }

      // 4. Crear ubicación principal por defecto (para depósitos)
      const { data: ubicacionCreada } = await supabase
        .from('ubicacion_depositos')
        .insert([
          {
            empresa_id: empresaCreada.id,
            nombre: 'Sede Principal',
            direccion: direccion?.trim() || null,
            activa: true,
          },
        ])
        .select()
        .single();

      // 5. Crear depósito principal por defecto
      if (ubicacionCreada) {
        await supabase.from('depositos').insert([
          {
            empresa_id: empresaCreada.id,
            ubicacion_id: ubicacionCreada.id,
            nombre: 'Depósito General',
            codigo: 'DEP-01',
            descripcion: 'Depósito principal inicial de la empresa',
            activo: true,
          },
        ]);
      }

      // Actualizar estado local
      setEmpresaId(empresaCreada.id);
      setNombreEmpresa(empresaCreada.nombre);
      setEmpresa(empresaCreada);
      setRol('admin');

      setLoading(false);
      return { error: null };
    } catch (err: any) {
      console.error('Error durante la configuración inicial de la empresa:', err);
      setLoading(false);
      return { error: err };
    }
  };

  const signOut = async () => {
    setLoading(true);
    await supabase.auth.signOut();
    setEmpresaId(null);
    setNombreEmpresa(null);
    setEmpresa(null);
    setRol(null);
    setLoading(false);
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
        loading,
        signIn,
        signUp,
        signOut,
        refrescarEmpresa,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
