import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '@/context/AuthContext';
import { actualizarConfigTiendaPublica } from '@/services/tiendaPublicaService';
import type { MetodosPagoTienda } from '@/types/database.types';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import QrCodeView from '@/components/ui/QrCodeView';
import { notifyMessage } from '@/components/ui/confirmAction';
import { Colors, Radius, Shadows } from '@/constants/colors';

const WEB_STORE_BASE_URL = (
  process.env.EXPO_PUBLIC_WEB_STORE_URL || 'http://localhost:3000'
).replace(/\/+$/, '');

const DIAS_SEMANA: { id: number; label: string }[] = [
  { id: 1, label: 'Lun' },
  { id: 2, label: 'Mar' },
  { id: 3, label: 'Mié' },
  { id: 4, label: 'Jue' },
  { id: 5, label: 'Vie' },
  { id: 6, label: 'Sáb' },
  { id: 0, label: 'Dom' },
];

function normalizeHHMM(raw?: string | null): string | null {
  if (!raw) return null;
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hh = String(Number(match[1])).padStart(2, '0');
  const mm = match[2];
  return `${hh}:${mm}`;
}

function shiftHHMM(hhmm: string, deltaMinutes: number): string {
  const [hStr, mStr] = hhmm.split(':');
  const total = ((Number(hStr) * 60 + Number(mStr) + deltaMinutes) % 1440 + 1440) % 1440;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function format12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h24 = Number(hStr);
  const period = h24 >= 12 ? 'p. m.' : 'a. m.';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${mStr} ${period}`;
}

function defaultMetodosPago(raw?: MetodosPagoTienda | null): Required<MetodosPagoTienda> {
  return {
    mostrar_en_web: Boolean(raw?.mostrar_en_web),
    pago_movil: {
      activo: Boolean(raw?.pago_movil?.activo),
      banco: raw?.pago_movil?.banco || '',
      documento: raw?.pago_movil?.documento || '',
      telefono: raw?.pago_movil?.telefono || '',
      titular: raw?.pago_movil?.titular || '',
    },
    transferencia: {
      activo: Boolean(raw?.transferencia?.activo),
      banco: raw?.transferencia?.banco || '',
      numero_cuenta: raw?.transferencia?.numero_cuenta || '',
      documento: raw?.transferencia?.documento || '',
      titular: raw?.transferencia?.titular || '',
    },
    binance: {
      activo: Boolean(raw?.binance?.activo),
      pay_id: raw?.binance?.pay_id || '',
      titular: raw?.binance?.titular || '',
    },
    zinli: {
      activo: Boolean(raw?.zinli?.activo),
      correo: raw?.zinli?.correo || '',
      titular: raw?.zinli?.titular || '',
    },
    efectivo: {
      activo: raw?.efectivo?.activo !== undefined ? Boolean(raw.efectivo.activo) : true,
      nota: raw?.efectivo?.nota || '',
    },
    otro: {
      activo: Boolean(raw?.otro?.activo),
      nombre: raw?.otro?.nombre || '',
      detalles: raw?.otro?.detalles || '',
    },
  };
}

export default function MiTiendaScreen() {
  const { empresaId, empresa, rol, refrescarEmpresa } = useAuth();
  const isAdmin = rol === 'admin';

  const [activaDraft, setActivaDraft] = useState<boolean | null>(null);
  const [mostrarStockDraft, setMostrarStockDraft] = useState<boolean | null>(null);
  const [whatsappDraft, setWhatsappDraft] = useState<string | null>(null);
  const [horarioActivoDraft, setHorarioActivoDraft] = useState<boolean | null>(null);
  const [aperturaDraft, setAperturaDraft] = useState<string | null>(null);
  const [cierreDraft, setCierreDraft] = useState<string | null>(null);
  const [diasDraft, setDiasDraft] = useState<number[] | null>(null);
  const [metodosDraft, setMetodosDraft] = useState<Required<MetodosPagoTienda> | null>(null);
  const [saving, setSaving] = useState(false);

  const slug = (empresa?.slug || '').trim().toLowerCase();
  const activa = activaDraft ?? (empresa?.tienda_publica_activa ?? true);
  const mostrarStock = mostrarStockDraft ?? (empresa?.mostrar_stock_publico ?? true);
  const whatsapp = whatsappDraft ?? (empresa?.whatsapp_pedidos || empresa?.telefono || '');
  const metodosPago = metodosDraft ?? defaultMetodosPago(empresa?.metodos_pago_tienda);

  const updateMetodos = (updater: (prev: Required<MetodosPagoTienda>) => Required<MetodosPagoTienda>) => {
    setMetodosDraft((prev) => updater(prev ?? defaultMetodosPago(empresa?.metodos_pago_tienda)));
  };

  const aperturaGuardada = normalizeHHMM(empresa?.horario_apertura);
  const cierreGuardado = normalizeHHMM(empresa?.horario_cierre);
  const horarioActivo = horarioActivoDraft ?? Boolean(aperturaGuardada && cierreGuardado);
  const apertura = aperturaDraft ?? aperturaGuardada ?? '08:00';
  const cierre = cierreDraft ?? cierreGuardado ?? '18:00';
  const diasAtencion =
    diasDraft ??
    (Array.isArray(empresa?.dias_atencion) && empresa.dias_atencion.length > 0
      ? empresa.dias_atencion
      : [1, 2, 3, 4, 5, 6]);

  const urlPublica = slug ? `${WEB_STORE_BASE_URL}/tienda/${slug}` : null;

  const toggleDia = (diaId: number) => {
    if (!isAdmin) return;
    const existe = diasAtencion.includes(diaId);
    if (existe && diasAtencion.length <= 1) {
      notifyMessage('Horario de atención', 'Debes dejar al menos un día laboral activo.');
      return;
    }
    const next = existe
      ? diasAtencion.filter((d) => d !== diaId)
      : [...diasAtencion, diaId].sort((a, b) => a - b);
    setDiasDraft(next);
  };

  const handleGuardar = async () => {
    if (!empresaId) return;
    if (horarioActivo && apertura === cierre) {
      notifyMessage(
        'Horario inválido',
        'La hora de apertura y la hora de cierre no pueden ser iguales.'
      );
      return;
    }

    setSaving(true);
    try {
      const updated = await actualizarConfigTiendaPublica({
        empresaId,
        tiendaPublicaActiva: activa,
        mostrarStockPublico: mostrarStock,
        whatsappPedidos: whatsapp.trim(),
        horarioApertura: horarioActivo ? apertura : '',
        horarioCierre: horarioActivo ? cierre : '',
        diasAtencion: horarioActivo ? diasAtencion : null,
        metodosPagoTienda: metodosPago,
      });
      setActivaDraft(updated.tienda_publica_activa);
      setMostrarStockDraft(updated.mostrar_stock_publico);
      setWhatsappDraft(updated.whatsapp_pedidos || '');
      if (updated.metodos_pago_tienda) {
        setMetodosDraft(defaultMetodosPago(updated.metodos_pago_tienda));
      }
      const hasSchedule = Boolean(updated.horario_apertura && updated.horario_cierre);
      setHorarioActivoDraft(hasSchedule);
      if (updated.horario_apertura) setAperturaDraft(normalizeHHMM(updated.horario_apertura));
      if (updated.horario_cierre) setCierreDraft(normalizeHHMM(updated.horario_cierre));
      if (Array.isArray(updated.dias_atencion)) setDiasDraft(updated.dias_atencion);
      await refrescarEmpresa();
      notifyMessage(
        'Página web actualizada',
        hasSchedule
          ? `Configuración y horario (${format12h(updated.horario_apertura || apertura)} – ${format12h(updated.horario_cierre || cierre)}) guardados.`
          : `Configuración guardada para /tienda/${updated.slug}.`
      );
    } catch (e: unknown) {
      notifyMessage(
        'Error al guardar',
        e instanceof Error
          ? e.message
          : 'No se pudo actualizar la configuración. Verifica que la migración 018 esté aplicada.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAbrirPaginaWeb = async () => {
    if (!urlPublica) {
      notifyMessage(
        'Página web pendiente',
        'Aplica la migración 013 en Supabase para activar el enlace único de tu empresa.'
      );
      return;
    }
    try {
      await Linking.openURL(urlPublica);
    } catch {
      notifyMessage('Enlace de tu tienda', `Abre esta dirección en tu navegador:\n${urlPublica}`);
    }
  };

  const handleCompartir = async () => {
    if (!urlPublica) return;
    try {
      await Share.share({
        title: `Catálogo en vivo de ${empresa?.nombre || 'nuestra tienda'}`,
        message: `Consulta nuestros productos, precios y disponibilidad en vivo aquí: ${urlPublica}`,
        url: urlPublica,
      });
    } catch {
      notifyMessage('Enlace para compartir', urlPublica);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 80}
    >
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
      {/* Tarjeta de Código QR — disponible para Dueño y Cajero/Operador */}
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <View style={styles.iconCircle}>
            <Ionicons name="qr-code-outline" size={22} color={Colors.primary} />
          </View>
          <View style={styles.headerText}>
            <Text style={styles.title}>QR de Mi Página Web</Text>
            <Text style={styles.subtitle}>
              Muestra este código para que tus clientes escaneen y vean el catálogo en vivo
            </Text>
          </View>
        </View>

        <View style={styles.qrSection}>
          <Text style={styles.qrCompanyName}>{empresa?.nombre || 'Tu Empresa'}</Text>
          <View style={styles.qrHolder}>
            <QrCodeView value={urlPublica || ''} size={228} />
          </View>
          <Text selectable style={styles.urlValue}>
            {urlPublica || `${WEB_STORE_BASE_URL}/tienda/...`}
          </Text>
          <Text style={styles.urlHint}>
            El enlace se genera automáticamente desde el nombre único de la empresa y actualiza el
            stock o estado AGOTADO en tiempo real.
          </Text>
        </View>

        <View style={styles.qrActions}>
          <Button
            title="Compartir enlace"
            onPress={handleCompartir}
            disabled={!urlPublica}
            style={styles.actionHalf}
          />
          <Button
            title="Abrir web"
            variant="secondary"
            onPress={handleAbrirPaginaWeb}
            disabled={!urlPublica}
            style={styles.actionHalf}
          />
        </View>
      </View>

      {/* Configuración exclusiva de Administrador */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Configuración de la página web</Text>

        <Input
          label="WhatsApp para pedidos (opcional, con código de país)"
          placeholder="ej: +584121234567"
          value={whatsapp}
          onChangeText={setWhatsappDraft}
          keyboardType="phone-pad"
          editable={isAdmin}
        />

        <View style={styles.switchRow}>
          <View style={styles.switchInfo}>
            <Text style={styles.switchTitle}>Página web activa</Text>
            <Text style={styles.switchSub}>
              Permite que cualquier cliente consulte tu catálogo en vivo sin iniciar sesión.
            </Text>
          </View>
          <Switch
            value={activa}
            onValueChange={setActivaDraft}
            disabled={!isAdmin}
            trackColor={{ false: Colors.border, true: Colors.secondary }}
            thumbColor={activa ? Colors.primary : Colors.surface}
          />
        </View>

        <View style={styles.switchRow}>
          <View style={styles.switchInfo}>
            <Text style={styles.switchTitle}>Mostrar cantidad exacta disponible</Text>
            <Text style={styles.switchSub}>
              Si lo desactivas, tus clientes verán solo &quot;Disponible&quot; o &quot;AGOTADO&quot;.
            </Text>
          </View>
          <Switch
            value={mostrarStock}
            onValueChange={setMostrarStockDraft}
            disabled={!isAdmin}
            trackColor={{ false: Colors.border, true: Colors.secondary }}
            thumbColor={mostrarStock ? Colors.primary : Colors.surface}
          />
        </View>

        <View style={styles.switchRow}>
          <View style={styles.switchInfo}>
            <Text style={styles.switchTitle}>Horario de apertura y cierre</Text>
            <Text style={styles.switchSub}>
              Avisa a tus clientes si estás abierto o si su pedido será atendido dentro del horario
              establecido.
            </Text>
          </View>
          <Switch
            value={horarioActivo}
            onValueChange={setHorarioActivoDraft}
            disabled={!isAdmin}
            trackColor={{ false: Colors.border, true: Colors.secondary }}
            thumbColor={horarioActivo ? Colors.primary : Colors.surface}
          />
        </View>

        {horarioActivo ? (
          <View style={styles.scheduleBox}>
            <View style={styles.timeGrid}>
              <View style={styles.timeCol}>
                <Text style={styles.timeLabel}>Apertura</Text>
                <View style={styles.timeStepper}>
                  <TouchableOpacity
                    style={[styles.stepBtn, !isAdmin && styles.stepBtnDisabled]}
                    disabled={!isAdmin}
                    onPress={() => setAperturaDraft(shiftHHMM(apertura, -30))}
                  >
                    <Ionicons name="remove" size={16} color={Colors.primary} />
                  </TouchableOpacity>
                  <Text style={styles.timeValue}>{format12h(apertura)}</Text>
                  <TouchableOpacity
                    style={[styles.stepBtn, !isAdmin && styles.stepBtnDisabled]}
                    disabled={!isAdmin}
                    onPress={() => setAperturaDraft(shiftHHMM(apertura, 30))}
                  >
                    <Ionicons name="add" size={16} color={Colors.primary} />
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.timeCol}>
                <Text style={styles.timeLabel}>Cierre</Text>
                <View style={styles.timeStepper}>
                  <TouchableOpacity
                    style={[styles.stepBtn, !isAdmin && styles.stepBtnDisabled]}
                    disabled={!isAdmin}
                    onPress={() => setCierreDraft(shiftHHMM(cierre, -30))}
                  >
                    <Ionicons name="remove" size={16} color={Colors.primary} />
                  </TouchableOpacity>
                  <Text style={styles.timeValue}>{format12h(cierre)}</Text>
                  <TouchableOpacity
                    style={[styles.stepBtn, !isAdmin && styles.stepBtnDisabled]}
                    disabled={!isAdmin}
                    onPress={() => setCierreDraft(shiftHHMM(cierre, 30))}
                  >
                    <Ionicons name="add" size={16} color={Colors.primary} />
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            <Text style={styles.daysLabel}>Días de atención (hora de Venezuela)</Text>
            <View style={styles.daysRow}>
              {DIAS_SEMANA.map((dia) => {
                const selected = diasAtencion.includes(dia.id);
                return (
                  <TouchableOpacity
                    key={dia.id}
                    style={[styles.dayChip, selected && styles.dayChipActive]}
                    disabled={!isAdmin}
                    onPress={() => toggleDia(dia.id)}
                  >
                    <Text style={[styles.dayChipText, selected && styles.dayChipTextActive]}>
                      {dia.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* Métodos de pago de la tienda (control de privacidad por empresa) */}
        <View style={styles.switchRow}>
          <View style={styles.switchInfo}>
            <Text style={styles.switchTitle}>Mostrar datos de pago en el carrito web</Text>
            <Text style={styles.switchSub}>
              Si lo apagas, tus clientes coordinarán el pago solo por tu WhatsApp (cero datos
              bancarios en la web). Si lo activas, aparecerán solo dentro del carrito al confirmar.
            </Text>
          </View>
          <Switch
            value={metodosPago.mostrar_en_web}
            onValueChange={(val) => updateMetodos((p) => ({ ...p, mostrar_en_web: val }))}
            disabled={!isAdmin}
            trackColor={{ false: Colors.border, true: Colors.secondary }}
            thumbColor={metodosPago.mostrar_en_web ? Colors.primary : Colors.surface}
          />
        </View>

        {metodosPago.mostrar_en_web ? (
          <View style={styles.paymentBox}>
            <Text style={styles.paymentSectionHeading}>Métodos de pago aceptados</Text>

            {/* Pago Móvil */}
            <View style={styles.methodHeaderRow}>
              <Text style={styles.methodTitle}>Pago Móvil (Bs.)</Text>
              <Switch
                value={Boolean(metodosPago.pago_movil.activo)}
                onValueChange={(val) =>
                  updateMetodos((p) => ({ ...p, pago_movil: { ...p.pago_movil, activo: val } }))
                }
                disabled={!isAdmin}
                trackColor={{ false: Colors.border, true: Colors.secondary }}
                thumbColor={metodosPago.pago_movil.activo ? Colors.primary : Colors.surface}
              />
            </View>
            {metodosPago.pago_movil.activo ? (
              <View style={styles.methodFields}>
                <Input
                  label="Banco"
                  placeholder="ej: Banco de Venezuela (0102)"
                  value={metodosPago.pago_movil.banco || ''}
                  onChangeText={(t) =>
                    updateMetodos((p) => ({ ...p, pago_movil: { ...p.pago_movil, banco: t } }))
                  }
                  editable={isAdmin}
                />
                <Input
                  label="Cédula o RIF"
                  placeholder="ej: J-12345678-9 o V-12345678"
                  value={metodosPago.pago_movil.documento || ''}
                  onChangeText={(t) =>
                    updateMetodos((p) => ({ ...p, pago_movil: { ...p.pago_movil, documento: t } }))
                  }
                  editable={isAdmin}
                />
                <Input
                  label="Teléfono"
                  placeholder="ej: 04121234567"
                  keyboardType="phone-pad"
                  value={metodosPago.pago_movil.telefono || ''}
                  onChangeText={(t) =>
                    updateMetodos((p) => ({ ...p, pago_movil: { ...p.pago_movil, telefono: t } }))
                  }
                  editable={isAdmin}
                />
              </View>
            ) : null}

            {/* Transferencia bancaria */}
            <View style={styles.methodHeaderRow}>
              <Text style={styles.methodTitle}>Transferencia Bancaria</Text>
              <Switch
                value={Boolean(metodosPago.transferencia.activo)}
                onValueChange={(val) =>
                  updateMetodos((p) => ({
                    ...p,
                    transferencia: { ...p.transferencia, activo: val },
                  }))
                }
                disabled={!isAdmin}
                trackColor={{ false: Colors.border, true: Colors.secondary }}
                thumbColor={metodosPago.transferencia.activo ? Colors.primary : Colors.surface}
              />
            </View>
            {metodosPago.transferencia.activo ? (
              <View style={styles.methodFields}>
                <Input
                  label="Banco"
                  placeholder="ej: Banesco / Mercantil / BDV"
                  value={metodosPago.transferencia.banco || ''}
                  onChangeText={(t) =>
                    updateMetodos((p) => ({
                      ...p,
                      transferencia: { ...p.transferencia, banco: t },
                    }))
                  }
                  editable={isAdmin}
                />
                <Input
                  label="Número de cuenta"
                  placeholder="20 dígitos"
                  keyboardType="number-pad"
                  value={metodosPago.transferencia.numero_cuenta || ''}
                  onChangeText={(t) =>
                    updateMetodos((p) => ({
                      ...p,
                      transferencia: { ...p.transferencia, numero_cuenta: t },
                    }))
                  }
                  editable={isAdmin}
                />
                <Input
                  label="Cédula / RIF y Titular"
                  placeholder="ej: J-12345678-9 · Inversiones Demo"
                  value={metodosPago.transferencia.titular || ''}
                  onChangeText={(t) =>
                    updateMetodos((p) => ({
                      ...p,
                      transferencia: { ...p.transferencia, titular: t },
                    }))
                  }
                  editable={isAdmin}
                />
              </View>
            ) : null}

            {/* Binance Pay */}
            <View style={styles.methodHeaderRow}>
              <Text style={styles.methodTitle}>Binance Pay (USDT)</Text>
              <Switch
                value={Boolean(metodosPago.binance.activo)}
                onValueChange={(val) =>
                  updateMetodos((p) => ({ ...p, binance: { ...p.binance, activo: val } }))
                }
                disabled={!isAdmin}
                trackColor={{ false: Colors.border, true: Colors.secondary }}
                thumbColor={metodosPago.binance.activo ? Colors.primary : Colors.surface}
              />
            </View>
            {metodosPago.binance.activo ? (
              <View style={styles.methodFields}>
                <Input
                  label="Binance Pay ID o Correo"
                  placeholder="ej: 228432846 o correo@ejemplo.com"
                  value={metodosPago.binance.pay_id || ''}
                  onChangeText={(t) =>
                    updateMetodos((p) => ({ ...p, binance: { ...p.binance, pay_id: t } }))
                  }
                  editable={isAdmin}
                />
                <Input
                  label="Nombre / Titular"
                  placeholder="ej: Mi Comercio"
                  value={metodosPago.binance.titular || ''}
                  onChangeText={(t) =>
                    updateMetodos((p) => ({ ...p, binance: { ...p.binance, titular: t } }))
                  }
                  editable={isAdmin}
                />
              </View>
            ) : null}

            {/* Zinli */}
            <View style={styles.methodHeaderRow}>
              <Text style={styles.methodTitle}>Zinli (USD)</Text>
              <Switch
                value={Boolean(metodosPago.zinli.activo)}
                onValueChange={(val) =>
                  updateMetodos((p) => ({ ...p, zinli: { ...p.zinli, activo: val } }))
                }
                disabled={!isAdmin}
                trackColor={{ false: Colors.border, true: Colors.secondary }}
                thumbColor={metodosPago.zinli.activo ? Colors.primary : Colors.surface}
              />
            </View>
            {metodosPago.zinli.activo ? (
              <View style={styles.methodFields}>
                <Input
                  label="Correo Zinli"
                  placeholder="ej: pagos@micomercio.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  value={metodosPago.zinli.correo || ''}
                  onChangeText={(t) =>
                    updateMetodos((p) => ({ ...p, zinli: { ...p.zinli, correo: t } }))
                  }
                  editable={isAdmin}
                />
                <Input
                  label="Titular"
                  placeholder="Nombre del titular"
                  value={metodosPago.zinli.titular || ''}
                  onChangeText={(t) =>
                    updateMetodos((p) => ({ ...p, zinli: { ...p.zinli, titular: t } }))
                  }
                  editable={isAdmin}
                />
              </View>
            ) : null}

            {/* Efectivo */}
            <View style={styles.methodHeaderRow}>
              <Text style={styles.methodTitle}>Efectivo</Text>
              <Switch
                value={Boolean(metodosPago.efectivo.activo)}
                onValueChange={(val) =>
                  updateMetodos((p) => ({ ...p, efectivo: { ...p.efectivo, activo: val } }))
                }
                disabled={!isAdmin}
                trackColor={{ false: Colors.border, true: Colors.secondary }}
                thumbColor={metodosPago.efectivo.activo ? Colors.primary : Colors.surface}
              />
            </View>
            {metodosPago.efectivo.activo ? (
              <View style={styles.methodFields}>
                <Input
                  label="Indicaciones (opcional)"
                  placeholder="ej: Efectivo USD o Bs. al retirar en tienda o delivery"
                  value={metodosPago.efectivo.nota || ''}
                  onChangeText={(t) =>
                    updateMetodos((p) => ({ ...p, efectivo: { ...p.efectivo, nota: t } }))
                  }
                  editable={isAdmin}
                />
              </View>
            ) : null}

            {/* Otro método */}
            <View style={styles.methodHeaderRow}>
              <Text style={styles.methodTitle}>Otro método (Zelle, PayPal, etc.)</Text>
              <Switch
                value={Boolean(metodosPago.otro.activo)}
                onValueChange={(val) =>
                  updateMetodos((p) => ({ ...p, otro: { ...p.otro, activo: val } }))
                }
                disabled={!isAdmin}
                trackColor={{ false: Colors.border, true: Colors.secondary }}
                thumbColor={metodosPago.otro.activo ? Colors.primary : Colors.surface}
              />
            </View>
            {metodosPago.otro.activo ? (
              <View style={styles.methodFields}>
                <Input
                  label="Nombre del método"
                  placeholder="ej: Zelle / PayPal / Banesco Panamá"
                  value={metodosPago.otro.nombre || ''}
                  onChangeText={(t) =>
                    updateMetodos((p) => ({ ...p, otro: { ...p.otro, nombre: t } }))
                  }
                  editable={isAdmin}
                />
                <Input
                  label="Datos o instrucciones"
                  placeholder="Correo, cuenta o nota para el comprador"
                  value={metodosPago.otro.detalles || ''}
                  onChangeText={(t) =>
                    updateMetodos((p) => ({ ...p, otro: { ...p.otro, detalles: t } }))
                  }
                  editable={isAdmin}
                />
              </View>
            ) : null}
          </View>
        ) : null}

        {isAdmin ? (
          <Button
            title="Guardar configuración web"
            onPress={handleGuardar}
            loading={saving}
            style={styles.saveBtn}
          />
        ) : (
          <Text style={styles.readOnlyNote}>
            Como Cajero / Encargado puedes mostrar el código QR y compartir el enlace. Solo el
            administrador puede modificar la configuración.
          </Text>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Privacidad y seguridad</Text>
        <Text style={styles.securityItem}>
          • Tus costos base, márgenes, depósitos internos, ventas y usuarios jamás se exponen en
          la página pública.
        </Text>
        <Text style={styles.securityItem}>
          • Cada empresa queda aislada en su propia ruta pública (`/tienda/{slug || 'empresa'}`).
        </Text>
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
  card: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 18,
    marginBottom: 16,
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
    fontSize: 17,
    fontWeight: '700',
  },
  subtitle: {
    color: Colors.textSecondary,
    fontSize: 13,
    marginTop: 2,
  },
  qrSection: {
    backgroundColor: Colors.primarySoft,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: 16,
    alignItems: 'center',
    marginBottom: 14,
  },
  qrCompanyName: {
    color: Colors.primary,
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 12,
    textAlign: 'center',
  },
  qrHolder: {
    marginBottom: 12,
  },
  urlValue: {
    color: Colors.primary,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  urlHint: {
    color: Colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 6,
    textAlign: 'center',
  },
  qrActions: {
    flexDirection: 'row',
    gap: 10,
  },
  actionHalf: {
    flex: 1,
  },
  sectionTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 12,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  switchInfo: {
    flex: 1,
  },
  switchTitle: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  switchSub: {
    color: Colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  saveBtn: {
    marginTop: 14,
  },
  scheduleBox: {
    marginTop: 6,
    padding: 12,
    borderRadius: Radius.md,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  timeGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  timeCol: {
    flex: 1,
  },
  timeLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textSecondary,
    marginBottom: 6,
  },
  timeStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    padding: 4,
  },
  stepBtn: {
    width: 30,
    height: 30,
    borderRadius: Radius.sm,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnDisabled: {
    opacity: 0.45,
  },
  timeValue: {
    fontSize: 13,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  daysLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textSecondary,
    marginBottom: 8,
  },
  daysRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  dayChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  dayChipActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  dayChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  dayChipTextActive: {
    color: Colors.onPrimary,
  },
  paymentBox: {
    marginTop: 6,
    padding: 12,
    borderRadius: Radius.md,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  paymentSectionHeading: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primary,
    marginBottom: 8,
  },
  methodHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  methodTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textPrimary,
    flex: 1,
  },
  methodFields: {
    paddingBottom: 6,
  },
  readOnlyNote: {
    color: Colors.textSecondary,
    fontSize: 12,
    marginTop: 10,
    lineHeight: 18,
    fontStyle: 'italic',
  },
  securityItem: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 6,
  },
});
