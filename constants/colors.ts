/**
 * Sistema centralizado de tokens de diseño — FullVentasVenezuela
 *
 * Identidad visual natural, sobria y profesional:
 * - primary:        #24443F (acciones principales y navegación)
 * - secondary:      #7F9B8C (elementos secundarios e indicadores)
 * - background:     #F6F5F1 (fondo general cálido)
 * - surface:        #FFFFFF (tarjetas, modales y formularios)
 * - accent:         #C47A5A (acciones destacadas y detalles cálidos)
 * - text-primary:   #252B28 (títulos y textos principales)
 * - text-secondary: #777D78 (descripciones y textos secundarios)
 * - border:         #E5E3DC (bordes y separadores)
 */

export const Colors = {
  // Tokens principales obligatorios (nombres semánticos)
  primary: '#24443F',
  secondary: '#7F9B8C',
  background: '#F6F5F1',
  surface: '#FFFFFF',
  accent: '#C47A5A',
  textPrimary: '#252B28',
  textSecondary: '#777D78',
  border: '#E5E3DC',

  // Estados de interacción y superficies sutiles derivadas
  primaryPressed: '#1B3531',
  primarySoft: '#EAF0EE',
  secondarySoft: '#EEF3F0',
  accentPressed: '#AD6748',
  accentSoft: '#F8EFEA',
  surfaceSubtle: '#F0EFEA',
  borderFocus: '#24443F',

  // Contrastes garantizados sobre fondos de color
  onPrimary: '#FFFFFF',
  onSecondary: '#252B28',
  onAccent: '#FFFFFF',
  onDanger: '#FFFFFF',

  // Semántica de estados (naturales, sin tonos fluorescentes)
  success: '#2E6F5E',
  successSoft: '#E8F3EF',
  danger: '#B84A39',
  dangerPressed: '#9E3D2E',
  dangerSoft: '#FAECE9',
  neutralSoft: '#EFECE6',
  overlay: 'rgba(37, 43, 40, 0.42)',
  shadow: '#252B28',

  // Alias retrocompatibles con código previo (apuntan a tokens semánticos)
  text: '#252B28',
  textMuted: '#777D78',
  surfaceLight: '#F0EFEA',
  borderActive: '#24443F',
  primaryTextOn: '#FFFFFF',
  secondaryLight: '#C47A5A',
  secondaryTextOn: '#FFFFFF',
} as const;

export const Radius = {
  sm: 10,
  md: 12,
  lg: 16,
  pill: 999,
} as const;

export const Spacing = {
  xs: 6,
  sm: 10,
  md: 16,
  lg: 20,
  xl: 24,
} as const;

/**
 * Sombras discretas únicamente donde aportan profundidad real (tarjetas elevadas y modales).
 */
export const Shadows = {
  subtle: {
    shadowColor: Colors.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  modal: {
    shadowColor: Colors.shadow,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 6,
  },
} as const;
