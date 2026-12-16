import { Colors, Radius, Shadows } from '@/constants/colors';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';

const LogoImage = require('@/assets/logos/logo.png');

type FeatureItem = {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
};

const CAPABILITIES: FeatureItem[] = [
  {
    icon: 'cube-outline',
    title: 'Catálogo de productos y categorías',
    description:
      'Registra, edita y organiza tus artículos con SKU, unidad de medida base, costos y precios, además de búsqueda y filtros rápidos.',
  },
  {
    icon: 'layers-outline',
    title: 'Presentaciones y conversiones',
    description:
      'Configura bultos, cajas o fracciones por producto (ej. 1 bulto = 12 unidades) con conversión automática y precisa hacia tu stock base.',
  },
  {
    icon: 'business-outline',
    title: 'Multi-depósito y sedes',
    description:
      'Administra múltiples sedes y almacenes, consulta las existencias desglosadas por depósito e identifica alertas de stock bajo.',
  },
  {
    icon: 'swap-horizontal-outline',
    title: 'Movimientos trazables de inventario',
    description:
      'Registra entradas, salidas, transferencias entre depósitos y ajustes con validación de existencias y registro histórico.',
  },
  {
    icon: 'receipt-outline',
    title: 'Ventas, caja y reportes',
    description:
      'Registra ventas multi-producto con descuento automático de stock, control de caja diaria, reportes de margen y facturación.',
  },
  {
    icon: 'cash-outline',
    title: 'Multi-moneda y tasas de cambio',
    description:
      'Configura la moneda principal de tu empresa, lleva el historial de tasas USD/VES y visualiza conversiones automáticas en precios y movimientos.',
  },
  {
    icon: 'cloud-offline-outline',
    title: 'Operación sin conexión (Offline)',
    description:
      'Continúa registrando movimientos sin internet: se guardan de forma aislada para tu cuenta y se sincronizan automáticamente al reconectar.',
  },
  {
    icon: 'chatbubbles-outline',
    title: 'Asistente inteligente por Telegram y WhatsApp',
    description:
      'Consulta stock y registra operaciones mediante texto o notas de voz, siempre con confirmación previa antes de modificar tu inventario.',
  },
  {
    icon: 'shield-checkmark-outline',
    title: 'Seguridad multi-empresa y roles',
    description:
      'Tus datos permanecen estrictamente aislados por empresa, con permisos diferenciados para Administradores y Operadores.',
  },
  {
    icon: 'ribbon-outline',
    title: 'Control de plan y cuotas',
    description:
      'Inicia con 30 días de prueba gratuita (con ventas y escáner de código de barras incluidos) y monitorea en todo momento tu plan, vencimiento y uso de artículos, depósitos y usuarios.',
  },
];

export default function AboutScreen() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.scroll}>
      <View style={styles.container}>
        <View style={styles.heroCard}>
          <Image source={LogoImage} style={styles.logo} resizeMode="contain" />
          <Text style={styles.title}>Full Ventas Venezuela</Text>
          <View style={styles.versionBadge}>
            <Text style={styles.versionText}>Versión 1.0.0</Text>
          </View>
          <Text style={styles.subtitle}>
            Plataforma móvil y web para gestionar inventario multi-depósito, ventas, tasas de
            cambio y operación diaria de empresas venezolanas.
          </Text>
        </View>

        <Text style={styles.sectionTitle}>Todo lo que puedes hacer</Text>
        <View style={styles.listCard}>
          {CAPABILITIES.map((item, idx) => (
            <View
              key={item.title}
              style={[
                styles.featureRow,
                idx < CAPABILITIES.length - 1 && styles.featureDivider,
              ]}
            >
              <View style={styles.iconWrap}>
                <Ionicons name={item.icon} size={20} color={Colors.primary} />
              </View>
              <View style={styles.featureTextWrap}>
                <Text style={styles.featureTitle}>{item.title}</Text>
                <Text style={styles.featureDesc}>{item.description}</Text>
              </View>
            </View>
          ))}
        </View>

        <Text style={styles.footerNote}>
          Tus datos siempre te pertenecen y se conservan de forma segura en tu espacio de empresa.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scroll: {
    padding: 16,
    paddingBottom: 36,
  },
  container: {
    width: '100%',
    maxWidth: 620,
    alignSelf: 'center',
  },
  heroCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 20,
    ...Shadows.subtle,
  },
  logo: {
    width: 82,
    height: 82,
    marginBottom: 14,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  versionBadge: {
    backgroundColor: Colors.primarySoft,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: Radius.sm,
    marginBottom: 14,
  },
  versionText: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  subtitle: {
    color: Colors.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 21,
  },
  sectionTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 10,
  },
  listCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 20,
    ...Shadows.subtle,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 14,
  },
  featureDivider: {
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: Radius.sm,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  featureTextWrap: {
    flex: 1,
  },
  featureTitle: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 3,
  },
  featureDesc: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  footerNote: {
    color: Colors.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 12,
  },
});
