# 🚀 Expo + Supabase + Offline Boilerplate

Plantilla base universal y modular lista para producción construida con **React Native (Expo SDK 54)**, **Expo Router**, **Supabase (Auth & Database con SecureStore)**, **Sistema Offline-First** y **Componentes de UI Reutilizables**.

---

## 🌟 Características Principales

* ⚡ **Expo SDK 54 + React 19 + React Native 0.81**: Entorno moderno, rápido y compatible con TypeScript.
* 🗂️ **Expo Router (File-based Routing)**: Arquitectura organizada con grupos protegidos `(auth)` y `(tabs)`.
* 🔐 **Autenticación con Supabase**:
  * Registro y Login con validación y estados de carga.
  * Persistencia segura de tokens de sesión con `expo-secure-store`.
  * Contexto global [`AuthContext`](file:///c:/Users/innov/proyectos/StickerSmash/context/AuthContext.tsx) con métodos de sesión y perfil.
* 📶 **Arquitectura Offline-First**:
  * Detección de conectividad en tiempo real (`@react-native-community/netinfo`).
  * Banner global animado de estado de red ([`OfflineBanner`](file:///c:/Users/innov/proyectos/StickerSmash/components/ui/OfflineBanner.tsx)).
  * Cola genérica persistente de acciones offline ([`offlineQueue`](file:///c:/Users/innov/proyectos/StickerSmash/services/offlineQueue.ts)).
* 🎨 **Sistema de Diseño y UI Components**:
  * Paleta de colores centralizada con modo oscuro ([`colors.ts`](file:///c:/Users/innov/proyectos/StickerSmash/constants/colors.ts)).
  * Componentes reutilizables listos para usar: [`Button`](file:///c:/Users/innov/proyectos/StickerSmash/components/ui/Button.tsx), [`Input`](file:///c:/Users/innov/proyectos/StickerSmash/components/ui/Input.tsx), etc.
* 📦 **Script SQL Base de Supabase**:
  * Esquema inicial con tabla `profiles`, trigger automático al registrarse y políticas RLS en [`db.sql`](file:///c:/Users/innov/proyectos/StickerSmash/db.sql).

---

## 📁 Estructura del Proyecto

```text
├── app/                      # Rutas y vistas (Expo Router)
│   ├── (auth)/               # Pantallas de autenticación (Login, Registro)
│   ├── (tabs)/               # Pantallas principales con barra de navegación
│   ├── _layout.tsx           # Layout raíz con AuthProvider y redirección protegida
│   └── +not-found.tsx        # Pantalla 404
├── assets/                   # Iconos e imágenes del sistema
├── components/               # Componentes compartidos
│   └── ui/                   # Button, Input, OfflineBanner
├── constants/                # Constantes globales (colores y temas)
├── context/                  # Contextos de React (AuthContext)
├── services/                 # Clientes y servicios (Supabase, offlineQueue)
├── types/                    # Definiciones TypeScript y tipos de Supabase
├── db.sql                    # Script SQL para inicializar Supabase
├── .env.example              # Variables de entorno de plantilla
├── app.json                  # Configuración de Expo
└── package.json
```

---

## 🛠️ Cómo Iniciar un Nuevo Proyecto desde esta Rama

### 1. Clonar la rama `boilerplate` para tu nuevo proyecto

```bash
# Clona únicamente la rama boilerplate en una carpeta nueva:
git clone -b boilerplate <URL_DE_TU_REPOSITORIO> mi-nuevo-proyecto

# Entra en la carpeta del nuevo proyecto
cd mi-nuevo-proyecto

# (Opcional) Inicializa un nuevo repositorio git limpio
rm -rf .git
git init
```

### 2. Instalar dependencias

```bash
npm install
```

### 3. Configurar variables de entorno

Copia el archivo [`.env.example`](file:///c:/Users/innov/proyectos/StickerSmash/.env.example) a `.env`:

```bash
cp .env.example .env
```

Edita `.env` con tus credenciales de Supabase:
```env
EXPO_PUBLIC_SUPABASE_URL=https://tu-proyecto.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=tu-anon-key-de-supabase
```

### 4. Configurar la Base de Datos

1. Abre tu panel de [Supabase](https://supabase.com).
2. Ve al **SQL Editor**.
3. Copia y ejecuta el contenido del archivo [`db.sql`](file:///c:/Users/innov/proyectos/StickerSmash/db.sql).

### 5. Iniciar la aplicación

```bash
# Iniciar servidor de desarrollo
npm run start

# O directamente en tu plataforma preferida
npm run android
npm run ios
npm run web
```
