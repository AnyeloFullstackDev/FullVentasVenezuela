import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '@/context/AuthContext';
import {
  generarCodigoVinculacionBot,
  getCanalesBot,
  revocarCanalBot,
} from '@/services/botService';
import { CanalUsuarioBot, CodigoVinculacionBot } from '@/types/database.types';
import Button from '@/components/ui/Button';
import { confirmAction, notifyMessage } from '@/components/ui/confirmAction';
import { Colors, Radius, Shadows } from '@/constants/colors';

function formatearFechaHora(iso?: string | null): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('es-VE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatearHora(iso?: string | null): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleTimeString('es-VE', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function BotScreen() {
  const { user, empresaId, rol, suscripcion, refrescarSuscripcion } = useAuth();
  const router = useRouter();

  const [canales, setCanales] = useState<CanalUsuarioBot[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [codigoActivo, setCodigoActivo] = useState<CodigoVinculacionBot | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);

  const userId = user?.id ?? null;

  const cargarDatos = useCallback(
    async (isRefresh = false) => {
      if (!empresaId) {
        setCanales([]);
        setLoading(false);
        return;
      }

      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setErrorCarga(null);

      try {
        const [lista] = await Promise.all([
          getCanalesBot(empresaId),
          refrescarSuscripcion(),
        ]);
        setCanales(lista);
      } catch (e: unknown) {
        setErrorCarga(
          e instanceof Error
            ? e.message
            : 'No se pudieron cargar los canales vinculados. Verifica que la migración del Bot IA esté aplicada en Supabase.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [empresaId, refrescarSuscripcion]
  );

  useFocusEffect(
    useCallback(() => {
      cargarDatos();
    }, [cargarDatos])
  );

  const cuotaMensual = suscripcion?.limites?.cuota_ia_mensual ?? 0;
  const permiteIaTexto = Boolean(suscripcion?.limites?.permite_ia_texto);
  const permiteIaVoz = Boolean(suscripcion?.limites?.permite_ia_voz);
  const suscripcionVencida = Boolean(suscripcion?.vencida);
  const iaHabilitadaEnPlan = !suscripcionVencida && permiteIaTexto && cuotaMensual > 0;

  const handleGenerarCodigo = async () => {
    if (!empresaId) return;

    setGenerating(true);
    try {
      const generado = await generarCodigoVinculacionBot(empresaId, 'telegram');
      setCodigoActivo(generado);
    } catch (e: unknown) {
      notifyMessage(
        'No se pudo generar el código',
        e instanceof Error ? e.message : 'Intenta nuevamente en unos momentos.'
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleRevocar = (canal: CanalUsuarioBot) => {
    if (!empresaId) return;

    const etiquetaCuenta = canal.external_username
      ? `@${canal.external_username}`
      : `ID ${canal.external_user_id}`;

    confirmAction({
      title: 'Revocar canal de Telegram',
      message:
        `¿Deseas revocar inmediatamente el acceso de ${etiquetaCuenta}? ` +
        'No podrá consultar ni operar inventario hasta volver a vincularse con un código nuevo.',
      confirmText: 'Revocar acceso',
      destructive: true,
      onConfirm: async () => {
        setRevokingId(canal.id);
        try {
          await revocarCanalBot(empresaId, canal.id);
          await cargarDatos(true);
          notifyMessage('Canal revocado', `El acceso de ${etiquetaCuenta} fue revocado.`);
        } catch (e: unknown) {
          notifyMessage(
            'Error al revocar',
            e instanceof Error ? e.message : 'No se pudo revocar el canal.'
          );
        } finally {
          setRevokingId(null);
        }
      },
    });
  };

  const canalesActivos = canales.filter((c) => c.activo);
  const canalesRevocados = canales.filter((c) => !c.activo);

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => cargarDatos(true)}
          tintColor={Colors.primary}
        />
      }
    >
      {/* Estado del plan y cuota IA */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.iconCircle}>
            <Ionicons name="chatbubble-ellipses-outline" size={22} color={Colors.primary} />
          </View>
          <View style={styles.cardHeaderText}>
            <Text style={styles.cardTitle}>Asistente IA en Telegram</Text>
            <Text style={styles.cardSubtitle}>
              Plan actual: {suscripcion?.plan_nombre || 'Verificando...'}
            </Text>
          </View>
        </View>

        <View style={styles.metricsRow}>
          <View style={styles.metricBox}>
            <Text style={styles.metricLabel}>IA por texto</Text>
            <Text
              style={[
                styles.metricValue,
                permiteIaTexto ? styles.metricOk : styles.metricMuted,
              ]}
            >
              {permiteIaTexto ? 'Incluida' : 'No incluida'}
            </Text>
          </View>
          <View style={styles.metricBox}>
            <Text style={styles.metricLabel}>Notas de voz</Text>
            <Text
              style={[
                styles.metricValue,
                permiteIaVoz ? styles.metricOk : styles.metricMuted,
              ]}
            >
              {permiteIaVoz ? 'Incluidas' : 'No incluidas'}
            </Text>
          </View>
          <View style={styles.metricBox}>
            <Text style={styles.metricLabel}>Cuota mensual</Text>
            <Text style={styles.metricValue}>
              {cuotaMensual > 0 ? `${cuotaMensual} ops` : '0 ops'}
            </Text>
          </View>
        </View>

        {!iaHabilitadaEnPlan && (
          <View style={styles.noticeBox}>
            <Text style={styles.noticeTitle}>
              {suscripcionVencida
                ? 'Tu suscripción está vencida'
                : 'Tu plan actual no incluye cuota mensual de IA'}
            </Text>
            <Text style={styles.noticeText}>
              Puedes vincular Telegram desde ahora, pero el asistente bloqueará consultas IA
              hasta que actives un plan con cuota IA habilitada (Básico, Pro o Full).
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

      {/* Generador de código de vinculación */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Vincular cuenta de Telegram</Text>
        <Text style={styles.sectionDesc}>
          Genera un código temporal de un solo uso válido por 10 minutos y envíalo al bot de
          FullVentasVenezuela en Telegram para asociarlo a tu usuario y empresa.
        </Text>

        {codigoActivo && (
          <View style={styles.codeCard}>
            <Text style={styles.codeLabel}>Tu código de vinculación</Text>
            <Text selectable style={styles.codeValue}>
              {codigoActivo.codigo}
            </Text>
            <Text style={styles.codeCommand} selectable>
              /vincular {codigoActivo.codigo}
            </Text>
            <Text style={styles.codeExpiry}>
              Válido hasta las {formatearHora(codigoActivo.expira_at)} (un solo uso)
            </Text>
          </View>
        )}

        <Button
          title={
            codigoActivo
              ? 'Generar nuevo código de vinculación'
              : 'Generar código de vinculación'
          }
          onPress={handleGenerarCodigo}
          loading={generating}
          disabled={suscripcionVencida}
          style={styles.actionBtn}
        />

        <View style={styles.stepsBox}>
          <Text style={styles.stepsTitle}>Pasos para conectar:</Text>
          <Text style={styles.stepItem}>1. Genera un código con el botón superior.</Text>
          <Text style={styles.stepItem}>
            2. Abre el chat del bot de FullVentasVenezuela en Telegram.
          </Text>
          <Text style={styles.stepItem}>
            3. Envía el comando: /vincular FV-XXXXXX (usando tu código).
          </Text>
          <Text style={styles.stepItem}>
            4. Desliza hacia abajo esta pantalla para confirmar que tu cuenta aparece activa.
          </Text>
        </View>
      </View>

      {/* Lista de canales vinculados */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>
          Canales vinculados ({canalesActivos.length} activo{canalesActivos.length === 1 ? '' : 's'})
        </Text>
        <Text style={styles.sectionDesc}>
          {rol === 'admin'
            ? 'Como administrador puedes ver y revocar cualquier canal vinculado de tu empresa.'
            : 'Aquí ves los canales vinculados a tu cuenta de usuario.'}
        </Text>

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color={Colors.primary} />
            <Text style={styles.loadingText}>Cargando canales...</Text>
          </View>
        ) : errorCarga ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorCarga}</Text>
            <Button
              title="Reintentar"
              variant="outline"
              onPress={() => cargarDatos(true)}
              style={styles.retryBtn}
            />
          </View>
        ) : canales.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="link-outline" size={26} color={Colors.textSecondary} />
            <Text style={styles.emptyTitle}>Sin canales vinculados</Text>
            <Text style={styles.emptyText}>
              Genera tu primer código para conectar Telegram y consultar o registrar movimientos.
            </Text>
          </View>
        ) : (
          <View style={styles.channelList}>
            {[...canalesActivos, ...canalesRevocados].map((canal) => {
              const esPropio = userId !== null && canal.user_id === userId;
              const tituloCuenta = canal.external_username
                ? `@${canal.external_username}`
                : `Usuario ${canal.external_user_id}`;

              return (
                <View key={canal.id} style={styles.channelRow}>
                  <View style={styles.channelTop}>
                    <View style={styles.channelInfo}>
                      <Text style={styles.channelTitle}>
                        {canal.canal === 'telegram' ? 'Telegram' : 'WhatsApp'} · {tituloCuenta}
                      </Text>
                      <Text style={styles.channelMeta}>
                        ID externo: {canal.external_user_id}
                        {esPropio ? ' · Tu cuenta' : ' · Miembro del equipo'}
                      </Text>
                      <Text style={styles.channelMeta}>
                        Vinculado: {formatearFechaHora(canal.vinculado_at)}
                      </Text>
                      {!canal.activo && canal.revocado_at && (
                        <Text style={styles.channelMeta}>
                          Revocado: {formatearFechaHora(canal.revocado_at)}
                        </Text>
                      )}
                    </View>

                    <View
                      style={[
                        styles.statusPill,
                        canal.activo ? styles.statusActive : styles.statusRevoked,
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusPillText,
                          canal.activo ? styles.statusActiveText : styles.statusRevokedText,
                        ]}
                      >
                        {canal.activo ? 'Activo' : 'Revocado'}
                      </Text>
                    </View>
                  </View>

                  {canal.activo && (
                    <Button
                      title="Revocar acceso"
                      variant="danger"
                      onPress={() => handleRevocar(canal)}
                      loading={revokingId === canal.id}
                      style={styles.revokeBtn}
                    />
                  )}
                </View>
              );
            })}
          </View>
        )}
      </View>

      {/* Seguridad y controles */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Controles de seguridad del asistente</Text>
        <Text style={styles.securityItem}>
          • Aislamiento multi-tenant: el bot opera únicamente sobre la empresa vinculada a tu
          usuario.
        </Text>
        <Text style={styles.securityItem}>
          • Confirmación obligatoria: toda entrada, salida, transferencia, ajuste o venta
          requiere responder CONFIRMAR o CANCELAR antes de modificar el stock.
        </Text>
        <Text style={styles.securityItem}>
          • Permisos por rol: las operaciones administrativas respetan las mismas reglas que la
          app móvil.
        </Text>
        <Text style={styles.securityItem}>
          • Revocación inmediata: si pierdes tu teléfono o cambias de equipo, revoca el canal
          aquí al instante.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: Colors.background,
    padding: 16,
    paddingBottom: 32,
    alignItems: 'center',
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
  cardHeader: {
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
  cardHeaderText: {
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
  metricsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  metricBox: {
    flex: 1,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  metricLabel: {
    color: Colors.textSecondary,
    fontSize: 11,
    marginBottom: 4,
    textAlign: 'center',
  },
  metricValue: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  metricOk: {
    color: Colors.success,
  },
  metricMuted: {
    color: Colors.textSecondary,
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
  },
  codeValue: {
    color: Colors.primary,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 3,
  },
  codeCommand: {
    marginTop: 8,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 6,
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  codeExpiry: {
    marginTop: 8,
    color: Colors.textSecondary,
    fontSize: 12,
  },
  actionBtn: {
    marginBottom: 14,
  },
  stepsBox: {
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: 12,
  },
  stepsTitle: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 6,
  },
  stepItem: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 4,
  },
  loadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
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
  retryBtn: {
    marginTop: 10,
  },
  emptyBox: {
    backgroundColor: Colors.background,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 18,
    alignItems: 'center',
  },
  emptyTitle: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 8,
  },
  emptyText: {
    color: Colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
  },
  channelList: {
    gap: 12,
  },
  channelRow: {
    backgroundColor: Colors.background,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 12,
  },
  channelTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  channelInfo: {
    flex: 1,
  },
  channelTitle: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 4,
  },
  channelMeta: {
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
  statusRevoked: {
    backgroundColor: Colors.neutralSoft,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  statusActiveText: {
    color: Colors.success,
  },
  statusRevokedText: {
    color: Colors.textSecondary,
  },
  revokeBtn: {
    marginTop: 10,
  },
  securityItem: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 6,
  },
});
