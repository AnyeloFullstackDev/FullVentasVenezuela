# FullVentasVenezuela — App Móvil (Expo / Android)

Aplicación móvil multi-empresa (multi-tenant) para gestión de inventario, multi-depósito, presentaciones, monedas y tasas de cambio (USD/VES/EUR), ventas/caja, equipo de cajeros, catálogo público con QR, pedidos web en tiempo real, suscripciones y vinculación con asistente de Telegram.

## Stack principal

- **Expo SDK 58**, React Native, React 19, TypeScript y Expo Router.
- **Autenticación y datos en tiempo real** mediante variables públicas (`EXPO_PUBLIC_*`).
- **Soporte offline** con cola de operaciones sincronizable (`NetInfo` + `AsyncStorage`).
- **Compilación Android** con EAS Build (`preview` APK y `production` AAB).

## Configuración local

Crea un archivo `.env` local (ignorado por Git) con las variables públicas del cliente:

```env
EXPO_PUBLIC_SUPABASE_URL=https://tu-proyecto.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=tu-clave-publica
EXPO_PUBLIC_MEDIA_SERVER_URL=https://tu-media-server.ejemplo
EXPO_PUBLIC_WEB_STORE_URL=https://tu-tienda.ejemplo
```

> Nunca coloques llaves privilegiadas (`service_role`, `sb_secret_*`, tokens de bots ni secretos privados) en variables `EXPO_PUBLIC_*`.

## Comandos

```bash
npm install
npm run dev
npm run typecheck
npm run lint
```

### Empaquetado Android (EAS)

```bash
# APK interno de pruebas
npm run build:android:preview

# AAB firmado para Google Play Console
npm run build:android:production
```
