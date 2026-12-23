import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '@/context/AuthContext';
import {
  actualizarMiembroEmpresa,
  crearInvitacionMiembro,
  getEquipoEmpresa,
  revocarInvitacionMiembro,
} from '@/services/equipoService';
import {
  CodigoInvitacionGenerado,
  InvitacionEquipo,
  MiembroEquipo,
} from '@/types/database.types';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { confirmAction, notifyMessage } from '@/components/ui/confirmAction';
import { Colors, Radius, Shadows } from '@/constants/colors';

function formatearFecha(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('es-VE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export default function EquipoScreen() {
  const { user, empresaId, rol, suscripcion, refrescarSuscripcion } = useAuth();
  const router = useRouter();
  const isAdmin = rol === 'admin';
  const currentUserId = user?.id ?? null;

  const [miembros, setMiembros] = useState<MiembroEquipo[]>([]);
  const [invitaciones, setInvitaciones] = useState<InvitacionEquipo[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);

  // Formulario nueva invitación
  const [emailInvitado, setEmailInvitado] = useState('');
  const [rolInvitado, setRolInvitado] = useState<'operador' | 'admin'>('operador');
  const [creating, setCreating] = useState(false);
  const [codigoGenerado, setCodigoGenerado] = useState<CodigoInvitacionGenerado | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const cargarEquipo = useCallback(
    async (isRefresh = false) => {
      if (!empresaId || !isAdmin) {
        setLoading(false);
        return;
      }

      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setErrorCarga(null);

      try {
        const [data] = await Promise.all([
          getEquipoEmpresa(empresaId),
          refrescarSuscripcion(),
        ]);
        setMiembros(data.miembros);
        setInvitaciones(data.invitaciones);
      } catch (e: unknown) {
        setErrorCarga(
          e instanceof Error
            ? e.message
            : 'No se pudo cargar el equipo. Verifica que la migración 011 esté aplicada en Supabase.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [empresaId, isAdmin, refrescarSuscripcion]
  );

  useFocusEffect(
    useCallback(() => {
      cargarEquipo();
    }, [cargarEquipo])
  );

  const maxUsuarios = suscripcion?.limites?.max_usuarios ?? 1;
  const usuariosActivos = miembros.filter((m) => m.activo).length || suscripcion?.uso?.usuarios || 1;
  const planPermiteEquipo = maxUsuarios > 1;
  const cupoDisponible = Math.max(0, maxUsuarios - usuariosActivos - invitaciones.length);

  const handleCrearInvitacion = async () => {
    if (!empresaId) return;

    const emailClean = emailInvitado.trim();
    if (emailClean && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean)) {
      notifyMessage('Correo inválido', 'Ingresa un correo electrónico válido o déjalo vacío.');
      return;
    }

    setCreating(true);
    try {
      const res = await crearInvitacionMiembro({
        empresaId,
        email: emailClean || undefined,
        rol: rolInvitado,
      });
      setCodigoGenerado(res);
      setEmailInvitado('');
      await cargarEquipo(true);
    } catch (e: unknown) {
      notifyMessage(
        'No se pudo crear la invitación',
        e instanceof Error ? e.message : 'Intenta nuevamente.'
      );
    } finally {
      setCreating(false);
    }
  };

  const handleRevocarInvitacion = (inv: InvitacionEquipo) => {
    if (!empresaId) return;
    confirmAction({
      title: 'Revocar invitación',
      message: `¿Revocar esta invitación${inv.email_invitado ? ` para ${inv.email_invitado}` : ''}? El código dejará de funcionar inmediatamente.`,
      confirmText: 'Revocar',
      destructive: true,
      onConfirm: async () => {
        setBusyId(inv.id);
        try {
          await revocarInvitacionMiembro(empresaId, inv.id);
          await cargarEquipo(true);
        } catch (e: unknown) {
          notifyMessage('Error', e instanceof Error ? e.message : 'No se pudo revocar.');
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const handleCambiarRol = (miembro: MiembroEquipo) => {
    if (!empresaId) return;
    const nuevoRol = miembro.rol === 'admin' ? 'operador' : 'admin';
    const etiquetaNuevoRol = nuevoRol === 'admin' ? 'Administrador' : 'Cajero / Encargado';

    confirmAction({
      title: 'Cambiar perfil de acceso',
      message: `¿Cambiar a ${miembro.email} al perfil ${etiquetaNuevoRol}?`,
      confirmText: 'Cambiar perfil',
      onConfirm: async () => {
        setBusyId(miembro.id);
        try {
          await actualizarMiembroEmpresa({
            empresaId,
            miembroId: miembro.id,
            rol: nuevoRol,
          });
          await cargarEquipo(true);
        } catch (e: unknown) {
          notifyMessage('Error', e instanceof Error ? e.message : 'No se pudo cambiar el rol.');
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const handleToggleActivo = (miembro: MiembroEquipo) => {
    if (!empresaId) return;
    const nuevoActivo = !miembro.activo;

    confirmAction({
      title: nuevoActivo ? 'Reactivar acceso' : 'Desactivar miembro',
      message: nuevoActivo
        ? `¿Reactivar el acceso de ${miembro.email} a la empresa?`
        : `¿Desactivar a ${miembro.email}? Perderá acceso a la app y se revocará inmediatamente su bot de Telegram.`,
      confirmText: nuevoActivo ? 'Reactivar' : 'Desactivar',
      destructive: !nuevoActivo,
      onConfirm: async () => {
        setBusyId(miembro.id);
        try {
          await actualizarMiembroEmpresa({
            empresaId,
            miembroId: miembro.id,
            activo: nuevoActivo,
          });
          await cargarEquipo(true);
        } catch (e: unknown) {
          notifyMessage('Error', e instanceof Error ? e.message : 'No se pudo actualizar el estado.');
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  if (!isAdmin) {
    return (
      <View style={styles.blockedWrapper}>
        <View style={styles.card}>
          <Ionicons name="shield-checkmark-outline" size={34} color={Colors.primary} />
          <Text style={styles.blockedTitle}>Sección exclusiva de Administrador</Text>
          <Text style={styles.blockedText}>
            Tu perfil actual es Cajero / Encargado. Solo el administrador puede invitar o gestionar
            miembros del equipo.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 80}
    >
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => cargarEquipo(true)}
            tintColor={Colors.primary}
          />
        }
      >
      {/* Resumen de cupo de usuarios del plan */}
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <View style={styles.iconCircle}>
            <Ionicons name="people-outline" size={22} color={Colors.primary} />
          </View>
          <View style={styles.headerText}>
            <Text style={styles.cardTitle}>Equipo y Cajeros</Text>
            <Text style={styles.cardSubtitle}>
              Plan: {suscripcion?.plan_nombre || 'Verificando...'} · Cupo: {usuariosActivos}/
              {maxUsuarios} usuario(s)
            </Text>
          </View>
        </View>

        <View style={styles.permissionsBox}>
          <Text style={styles.permissionsTitle}>¿Qué puede hacer un Cajero / Encargado?</Text>
          <Text style={styles.permissionItem}>
            • Registrar entradas, transferencias y ventas en caja.
          </Text>
          <Text style={styles.permissionItem}>
            • Trabajar sin internet y sincronizar su propia cola offline.
          </Text>
          <Text style={styles.permissionItem}>
            • Consultar catálogo, stock y usar el bot de Telegram con su rol.
          </Text>
          <Text style={styles.permissionDenied}>
            • Restringido: no puede crear/editar productos, cambiar precios ni tasas, registrar
            salidas manuales ni ajustes de inventario, anular ventas, ver costos/márgenes ni
            gestionar usuarios.
          </Text>
        </View>

        {!planPermiteEquipo && (
          <View style={styles.noticeBox}>
            <Text style={styles.noticeTitle}>Tu plan actual permite solo 1 usuario</Text>
            <Text style={styles.noticeText}>
              Actualiza a Premium Básico (hasta 3 usuarios), Pro (hasta 10) o Ultra para agregar
              cajeros y encargados a tu negocio.
            </Text>
            <Button
              title="Ver Planes y Cuotas"
              variant="secondary"
              onPress={() => router.push('/planes')}
              style={styles.noticeBtn}
            />
          </View>
        )}
      </View>

      {/* Invitar nuevo miembro */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Invitar Cajero o Administrador</Text>
        <Text style={styles.sectionDesc}>
          Genera un código temporal válido por 7 días. Tu encargado solo debe abrir la app →
          Regístrate → pestaña &quot;Unirme con código&quot; e ingresar el código.
        </Text>

        <View style={styles.roleSelector}>
          <TouchableOpacity
            style={[
              styles.roleOption,
              rolInvitado === 'operador' && styles.roleOptionActive,
            ]}
            onPress={() => setRolInvitado('operador')}
          >
            <Text
              style={[
                styles.roleOptionTitle,
                rolInvitado === 'operador' && styles.roleOptionTitleActive,
              ]}
            >
              Cajero / Encargado
            </Text>
            <Text style={styles.roleOptionSub}>Entradas, transferencias, ventas y sync offline</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.roleOption,
              rolInvitado === 'admin' && styles.roleOptionActive,
            ]}
            onPress={() => setRolInvitado('admin')}
          >
            <Text
              style={[
                styles.roleOptionTitle,
                rolInvitado === 'admin' && styles.roleOptionTitleActive,
              ]}
            >
              Administrador
            </Text>
            <Text style={styles.roleOptionSub}>Control total del negocio</Text>
          </TouchableOpacity>
        </View>

        <Input
          label="Correo del invitado (opcional, recomendado)"
          placeholder="cajero@tuempresa.com"
          value={emailInvitado}
          onChangeText={setEmailInvitado}
          autoCapitalize="none"
          keyboardType="email-address"
        />

        {codigoGenerado && (
          <View style={styles.codeCard}>
            <Text style={styles.codeLabel}>
              Código listo para compartir ({codigoGenerado.rol === 'admin' ? 'Administrador' : 'Cajero / Encargado'})
            </Text>
            <Text selectable style={styles.codeValue}>
              {codigoGenerado.codigo}
            </Text>
            {codigoGenerado.email_invitado ? (
              <Text style={styles.codeMeta}>
                Exclusivo para: {codigoGenerado.email_invitado}
              </Text>
            ) : null}
            <Text style={styles.codeMeta}>
              Válido hasta: {formatearFecha(codigoGenerado.expira_at)}
            </Text>
          </View>
        )}

        <Button
          title={`Generar código de invitación (${cupoDisponible} cupo${cupoDisponible === 1 ? '' : 's'} libre${cupoDisponible === 1 ? '' : 's'})`}
          onPress={handleCrearInvitacion}
          loading={creating}
          disabled={!planPermiteEquipo || cupoDisponible <= 0}
        />
      </View>

      {/* Invitaciones pendientes */}
      {invitaciones.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Invitaciones pendientes ({invitaciones.length})</Text>
          <View style={styles.list}>
            {invitaciones.map((inv) => (
              <View key={inv.id} style={styles.rowCard}>
                <View style={styles.rowTop}>
                  <View style={styles.rowInfo}>
                    <Text style={styles.rowTitle}>
                      {inv.email_invitado || 'Invitación abierta con código'}
                    </Text>
                    <Text style={styles.rowMeta}>
                      Perfil: {inv.rol === 'admin' ? 'Administrador' : 'Cajero / Encargado'} · Expira:{' '}
                      {formatearFecha(inv.expira_at)}
                    </Text>
                  </View>
                </View>
                <Button
                  title="Revocar invitación"
                  variant="danger"
                  onPress={() => handleRevocarInvitacion(inv)}
                  loading={busyId === inv.id}
                  style={styles.rowBtn}
                />
              </View>
            ))}
          </View>
        </View>
      )}

      {/* Miembros actuales */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Miembros de la empresa ({miembros.length})</Text>

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color={Colors.primary} />
            <Text style={styles.loadingText}>Cargando equipo...</Text>
          </View>
        ) : errorCarga ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorCarga}</Text>
            <Button
              title="Reintentar"
              variant="outline"
              onPress={() => cargarEquipo(true)}
              style={styles.rowBtn}
            />
          </View>
        ) : (
          <View style={styles.list}>
            {miembros.map((m) => {
              const esYo = currentUserId !== null && m.user_id === currentUserId;
              return (
                <View key={m.id} style={styles.rowCard}>
                  <View style={styles.rowTop}>
                    <View style={styles.rowInfo}>
                      <Text style={styles.rowTitle}>
                        {m.email}
                        {esYo ? ' (Tú)' : ''}
                      </Text>
                      <Text style={styles.rowMeta}>
                        Perfil: {m.rol === 'admin' ? 'Administrador' : 'Cajero / Encargado'} · Desde:{' '}
                        {formatearFecha(m.created_at)}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.statusPill,
                        m.activo ? styles.statusActive : styles.statusInactive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusText,
                          m.activo ? styles.statusActiveText : styles.statusInactiveText,
                        ]}
                      >
                        {m.activo ? 'Activo' : 'Inactivo'}
                      </Text>
                    </View>
                  </View>

                  {!esYo && (
                    <View style={styles.memberActions}>
                      <Button
                        title={m.rol === 'admin' ? 'Pasar a Cajero' : 'Hacer Admin'}
                        variant="outline"
                        onPress={() => handleCambiarRol(m)}
                        loading={busyId === m.id}
                        style={styles.halfBtn}
                      />
                      <Button
                        title={m.activo ? 'Desactivar' : 'Reactivar'}
                        variant={m.activo ? 'danger' : 'secondary'}
                        onPress={() => handleToggleActivo(m)}
                        loading={busyId === m.id}
                        style={styles.halfBtn}
                      />
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  container: {
    flexGrow: 1,
    backgroundColor: Colors.background,
    padding: 16,
    paddingBottom: 32,
    alignItems: 'center',
  },
  blockedWrapper: {
    flex: 1,
    backgroundColor: Colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  blockedTitle: {
    color: Colors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
    marginTop: 10,
    marginBottom: 6,
    textAlign: 'center',
  },
  blockedText: {
    color: Colors.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  card: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: 18,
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
  cardTitle: {
    color: Colors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  cardSubtitle: {
    color: Colors.textSecondary,
    fontSize: 13,
    marginTop: 2,
  },
  permissionsBox: {
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: 12,
  },
  permissionsTitle: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 6,
  },
  permissionItem: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 3,
  },
  permissionDenied: {
    color: Colors.accent,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
    fontWeight: '500',
  },
  noticeBox: {
    marginTop: 14,
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: 12,
  },
  noticeTitle: {
    color: Colors.accent,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 4,
  },
  noticeText: {
    color: Colors.textPrimary,
    fontSize: 13,
    lineHeight: 19,
  },
  noticeBtn: {
    marginTop: 10,
  },
  sectionTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 6,
  },
  sectionDesc: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 14,
  },
  roleSelector: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  roleOption: {
    flex: 1,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: 12,
  },
  roleOptionActive: {
    backgroundColor: Colors.primarySoft,
    borderColor: Colors.primary,
    borderWidth: 1.5,
  },
  roleOptionTitle: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 3,
  },
  roleOptionTitleActive: {
    color: Colors.primary,
  },
  roleOptionSub: {
    color: Colors.textSecondary,
    fontSize: 11,
    lineHeight: 15,
  },
  codeCard: {
    backgroundColor: Colors.primarySoft,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: 16,
    alignItems: 'center',
    marginBottom: 14,
  },
  codeLabel: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
    textAlign: 'center',
  },
  codeValue: {
    color: Colors.primary,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 3,
  },
  codeMeta: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 6,
  },
  list: {
    gap: 12,
  },
  rowCard: {
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: 12,
  },
  rowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  rowInfo: {
    flex: 1,
  },
  rowTitle: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 4,
  },
  rowMeta: {
    color: Colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.pill,
  },
  statusActive: {
    backgroundColor: Colors.successSoft,
  },
  statusInactive: {
    backgroundColor: Colors.neutralSoft,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  statusActiveText: {
    color: Colors.success,
  },
  statusInactiveText: {
    color: Colors.textSecondary,
  },
  memberActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  halfBtn: {
    flex: 1,
  },
  rowBtn: {
    marginTop: 10,
  },
  loadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    gap: 10,
  },
  loadingText: {
    color: Colors.textSecondary,
    fontSize: 13,
  },
  errorBox: {
    backgroundColor: Colors.dangerSoft,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 12,
  },
  errorText: {
    color: Colors.danger,
    fontSize: 13,
    lineHeight: 19,
  },
});
