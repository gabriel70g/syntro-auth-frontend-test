# SyntroAuth Frontend Demo / Maqueta

**Frontend de demostración para SyntroAuth** - Muestra cómo integrar el servicio de autenticación paso a paso.

## 🎯 Propósito

Esta es una **maqueta/demo** que demuestra:
- ✅ Integración completa con SyntroAuth API
- ✅ Flujo de login con email/password (RSA-OAEP handshake)
- ✅ Flujo OAuth (Google, Apple, Microsoft, etc.)
- ✅ Manejo de tokens JWT y refresh tokens
- ✅ Dashboard con información de seguridad
- ✅ Arquitectura limpia: SOLID, Guard Clauses, Programación Funcional

## ⚠️ Nota Importante

Al elegir una contraseña (registro, reset e invitación), el front pide **mínimo 12 caracteres** antes de cifrarla y enviarla. Es el mismo mínimo que `PasswordPolicy` del backend, que es quien decide: también rechaza las contraseñas filtradas. Si cambia allá, se cambia en `src/common/lib/password-validation.ts`.

## 🛡️ Consola de seguridad + 2FA autoservicio

Además del login/OAuth, la demo incluye una **consola de seguridad** (`/admin/users`, estilo "Diamante"):
listado de usuarios, estado y acciones admin (revocar / suspender / quitar) gateadas por rol y con
**step-up 2FA** en las acciones sensibles.

**Manejo de 2FA propio, dentro de la grilla (no en pantalla aparte).** En **tu propia fila** hay un botón
**"Activar 2FA" / "Gestionar 2FA"** que abre un modal Diamante con activar / **regenerar** / verificar /
desactivar. Reutiliza la lógica de cuenta (`useAccountMfaSettingsController`, endpoints `/api/account/mfa/*`);
solo cambia la piel y "listo" cierra + recarga la grilla.

- **Regenerar** corre el setup de nuevo: emite un secreto nuevo que **debería pisar el anterior**.
  ⚠️ **Bug conocido del backend (2026-08-15):** hoy syntroAuth activa el método nuevo **sin desactivar el
  viejo** (`MfaService.EnableAsync`) y el lookup del activo es `LIMIT 1` sin `ORDER BY` → tras regenerar
  el login puede seguir validando contra el secreto VIEJO (el QR nuevo no sirve). El **primer** enroll
  anda perfecto. Hasta el fix del IdP, para handoff conviene **DB fresca + enroll**, no regenerate.
- Es **autoservicio**: el botón 2FA se habilita **solo en tu fila**; las acciones admin destructivas sobre
  uno mismo siguen bloqueadas (no te podés auto-revocar).
- Archivos: `src/flows/admin/users/components/TwoFactorModal.tsx`, `UserActionsCell.tsx`, `AdminUsersScreen.tsx`.

## 🚀 Configuración para Railway

Este proyecto está **preparado para Railway** por defecto. Las URLs se configuran automáticamente:

- **API Backend**: `NEXT_PUBLIC_API_URL` (default: `https://syntroauth-production.up.railway.app`)
- **Origen público del front**: `APP_ORIGIN` (obligatoria). De acá sale el `redirect_uri` de OAuth, y los pedidos que llegan por otro dominio `.up.railway.app` se redirigen a este origen.

### Variables de Entorno (Railway)

```bash
NEXT_PUBLIC_API_URL=https://syntroauth-production.up.railway.app
APP_ORIGIN=https://cuenta.syntropysoft.com
```

**Sin empresa**: el front no pide ni manda la empresa; SyntroAuth usa la de por defecto. Por acá solo entran las cuentas de esa empresa: quien se registra con «Registrate» o «Crear empresa» queda en otra y no puede volver a entrar. La excepción son los links del correo que traen su empresa (invitación y verificación).

### Desarrollo Local (solo si es necesario)

Si necesitás probar localmente, configura:

```bash
NEXT_PUBLIC_API_URL=http://localhost:5018
APP_ORIGIN=http://localhost:3000
```

## 📚 Guía de Integración Paso a Paso

Esta maqueta muestra cómo integrar SyntroAuth en tu frontend. Cada paso está documentado con ejemplos de código.

### 🚀 ¿Querés integrar OAuth Google rápido?

**👉 Ver [OAUTH_INTEGRATION_EXAMPLE.md](./OAUTH_INTEGRATION_EXAMPLE.md)** - Guía copy & paste para desarrolladores.

**Incluye:**
- ✅ Código listo para copiar y pegar
- ✅ 3 archivos que necesitás copiar
- ✅ Ejemplo de botón en login
- ✅ Configuración de Railway
- ✅ Troubleshooting común

### Estructura del Proyecto

```
app/                          # Rutas Next (páginas finas → pantallas en flows)
  ├── login/page.tsx
  ├── auth/callback/page.tsx
  └── dashboard/page.tsx

src/common/                   # Compartido: API, dominio, utilidades puras
  ├── api/
  │   ├── clients/            # fetch sin lógica de negocio
  │   ├── mappers/            # API cruda → modelos de UI (funciones puras)
  │   └── raw/                # tipos de envelope del backend
  ├── domain/                 # tipos de dominio / vista
  └── lib/                    # crypto, jwt, oauth, config, storage, etc.

src/flows/                    # Un directorio por flujo (login, oauth-callback, …)
  └── <flujo>/
      └── general/            # hooks/, components/, data/, *.css del flujo
```

Reglas detalladas: `.cursor/rules/frontend-architecture.mdc`.

### Paso 1: Login con Email/Password

**Archivos:** `app/login/page.tsx`, `src/flows/login/general/`, `src/common/api/clients/auth.http.client.ts`, mappers en `src/common/api/mappers/`

**Flujo:**
1. Usuario ingresa email/password
2. Frontend cifra contraseña con RSA-OAEP (handshake)
3. Backend valida y devuelve tokens JWT
4. Frontend guarda tokens

**Código clave:**
```typescript
// Cifrar antes de enviar
const encryptedPassword = await encryptPassword(password);

// Login (el flujo usa el cliente HTTP + mapper; ver `src/flows/login/`)
```

### Paso 2: OAuth (Google, Apple, etc.)

**Archivos:** `app/api/bff/oauth/start/route.ts`, `app/auth/callback/route.ts`, `src/server/oauth.ts`

**Flujo:**
1. Usuario hace clic en "Continuar con Google"
2. El servidor del front llama a `POST /api/auth/oauth/start` con `{ provider, redirectUri }`, guarda el `state` en una cookie HttpOnly y redirige a la `authorizationUrl` que devuelve SyntroAuth
3. Google redirige a `/auth/callback?code=...&state=...`
4. El servidor compara el `state` con la cookie y llama a `POST /api/auth/oauth/login` con `{ provider, code, state, redirectUri }`

### Paso 3: Manejo de Tokens

**Archivos:** `src/common/lib/storage/auth-session.storage.ts`, flujos que consumen la sesión

- Guardar tokens en localStorage (o HttpOnly cookies en producción)
- Refresh token automático (implementar según necesidad)
- Logout limpia tokens

### Paso 4: Dashboard/Protección de Rutas

**Archivos:** `app/dashboard/page.tsx`, `src/flows/dashboard/general/`

**Ejemplo de protección:**
```typescript
useEffect(() => {
    const token = localStorage.getItem('auth_token');
    if (!token) {
        window.location.href = '/login';
        return;
    }
    // Decodificar y mostrar información
}, []);
```

## 🏗️ Arquitectura

Este proyecto sigue principios **SOLID** y **Programación Funcional**:

- **Guard Clauses**: Validación temprana (fail fast)
- **Funciones Puras**: mappers y `src/common/lib/*` (oauth, crypto, jwt) sin efectos donde aplique
- **Single Responsibility**: Cada función/componente hace una cosa
- **Dependency Inversion**: Servicios dependen de abstracciones

## 🚢 Deploy en Railway

1. Conecta tu repo a Railway
2. Configura variables de entorno:
   - `NEXT_PUBLIC_API_URL`: URL del backend SyntroAuth
   - `APP_ORIGIN`: origen público de tu frontend
3. Railway detecta Next.js automáticamente
4. Deploy y listo

**Nota:** El proyecto está configurado para Railway por defecto. Localhost solo se usa como fallback si es necesario.

---

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
