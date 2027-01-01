# Análisis: login con Google y sin empresa

> 2026-12-31. Sólo análisis, sin código. Este front es **de prueba**: el objetivo es el cambio mínimo para probar syntroAuth
> desde `https://cuenta.syntropysoft.com`. Front leído en `0685a1d`; syntroAuth, en `develop` (`5471017`), con los mismos
> archivos que lo publicado (`ccdff64`).

**Decidido por Gabriel (2026-12-31): el front va sin empresa.** No la pide ni la manda; la resuelve syntroAuth.

Entra en **un solo PR**, que deja el front con menos código. No toca syntroAuth ni el contrato del token.

## 1. Google

**Hoy.** `app/api/bff/oauth/start/route.ts:36-48` arma solo la URL de Google con un `state` propio.
`app/auth/callback/route.ts:40` manda `provider`, `code` y `redirectUri`, sin `state`. syntroAuth contesta
`400 VALIDATION_ERROR` y la persona ve el error genérico.

**Lo que pide syntroAuth** (`OAuthEndpoints.cs:95-252`, `OAuthFlowService.cs:32-87`):

| Llamada | Se manda | Vuelve |
|---|---|---|
| `POST /api/auth/oauth/start` | `{ provider, redirectUri }` | `data: { authorizationUrl, state, expiresAt }` |
| `POST /api/auth/oauth/login` | `{ provider, code, state, redirectUri }` | La sesión, o `mfa_required` |

El `state` dura 10 minutos y sirve una sola vez, coincida o no. La empresa y el `redirectUri` tienen que ser idénticos en las dos
llamadas.

**Cambio:**

1. `start` llama a syntroAuth, comprueba que la URL sea de `https://accounts.google.com`, guarda la cookie y redirige.
2. La cookie `__Host-sa_oauth` guarda `provider` y el `state` **de syntroAuth**. La vuelta lo compara, como hoy, y lo manda.
3. **Ninguna de las dos manda empresa,** así que syntroAuth resuelve la misma en ambas. Las dos arman el `redirectUri` con
   `callbackUrl(APP_ORIGIN)`.
4. Se borran `newOAuthState` y `buildAuthorizeUrl` de `src/server/oauth.ts`, el `tenantId` de la cookie y el parámetro `tenant`.

**Errores.** Alcanzan los cuatro mensajes que ya existen (`oauth-errors.data.ts`). Una función pura elige cuál:

| Respuesta de syntroAuth | La persona ve |
|---|---|
| `400` | `oauth_config`: no está disponible |
| `401 OAUTH_STATE_INVALID` | `oauth_state`: no se pudo validar, probá de nuevo |
| `429`, `5xx` o sin respuesta | `oauth_unavailable`: el servicio no responde |
| Lo demás: otros `401`, `403` sólo por invitación, `423`/`410` cuenta bloqueada o borrada | `oauth`: no se pudo iniciar sesión |

Al log del servidor van el estado y el código de syntroAuth, que distinguen esos casos. Nunca `code`, `state` ni email. El segundo
factor ya está resuelto en la vuelta (`route.ts:47-52`) y no cambia.

## 2. Sin empresa

**Hoy.** El campo Empresa busca el id en `by-name` (`useLoginPageController.ts:71-82`), una ruta que syntroAuth borró. Si está vacío,
el front manda la de `NEXT_PUBLIC_TENANT_ID`, y una guardada en el navegador le gana (`src/common/lib/config.ts:16`).

**Qué hace syntroAuth si no recibe empresa** (`TenantContextMiddleware.cs:33-58`): con sesión usa la del token. Sin sesión usa la
configurada por defecto (`SyntroAuth_DEFAULT_TENANT_ID` o `SyntroAuth:DefaultTenantId`) y, si no hay, la de fábrica
(`a0000000-0000-0000-0000-000000000001`). El admin inicial se crea en la de fábrica, salvo `SEED_ADMIN_TENANT_ID`
(`DatabaseInitializer.cs:150`).

**Cambio: borrar.**

- El campo de `LoginCredentialForm.tsx`, la búsqueda, su traducción y la regla de `src/server/routes.ts:50`.
- `tenant.storage.ts` y sus escrituras (`useRegisterPageController.ts:61`, `useTenantController.ts:40,75`). Lo que haya quedado en el
  navegador no molesta: nadie lo lee.
- `X-Tenant-Id` de `getDefaultHeaders`, `DEFAULT_TENANT_ID` y `defaultTenantId()`.
- `NEXT_PUBLIC_TENANT_ID` del `Dockerfile` y del `README.md`. Después de publicar se puede sacar de Railway.

Queda una sola empresa en el camino: la del link del mail (§4). `clientHeaders` (`src/server/backend.ts:16-17`) sigue aceptando el
encabezado, aunque las pantallas ya no lo manden: lo usa el E2E para elegir empresa.

**Efectos:**

- Sólo entra quien tenga su cuenta en la empresa por defecto. Vale también para el super admin.
- **Un Google ya vinculado a una cuenta de otra empresa se rechaza.** La causa es `PROVIDER_LINK_TENANT_MISMATCH`, pero syntroAuth no
  la muestra afuera: contesta `401 OAUTH_AUTH_FAILED` (`OAuthEndpoints.cs:182-208`) y la persona ve `oauth`. El motivo está sólo en
  el log de syntroAuth.
- **Un Google nuevo crea una cuenta,** sin permisos, en la empresa por defecto, salvo que esa empresa sea sólo por invitación.
- **No usar «Registrate» ni «Crear empresa» con una cuenta que se quiera conservar.** La dejan en otra empresa, y por acá no vuelve
  a entrar.

## 3. Dirección de Railway

Son pocas líneas, así que **entra**. En `proxy.ts`, después de la rama que deja pasar `/api/*`, `/auth/callback` y `/health`:

- Si el pedido es `GET`, su dominio termina en `.up.railway.app` y no es el de `APP_ORIGIN`, responde 307 al mismo camino y la misma
  consulta en `APP_ORIGIN`.
- El destino se arma asignando `pathname` y `search` sobre `APP_ORIGIN`. Con `new URL(camino, origen)`, el camino
  `//evil.example` se iría a otro sitio (comprobado en Node).

Los chequeos de salud no cambian. Una pestaña vieja ya abierta puede seguir dando `oauth_state`: se recarga.

## 4. Links de los mails

**El cambio no los toca.** La empresa del link va por otro camino: la página la lee del link, `/api/bff/link` la guarda en la cookie
y `src/server/proxy-handler.ts:76` la pone en el pedido. Nada de eso se borra.

| Link | ¿Trae empresa? | Con este cambio |
|---|---|---|
| Invitación (`/accept-invitation`) | Sí (`InvitationService.cs:285`) | La sigue mandando |
| Verificar mail (`/verify-email`) | Sí (`RedisEmailVerificationService.cs:44`) | La sigue mandando |
| Contraseña nueva (`/reset-password`) | No (`RedisPasswordRecoveryService.cs:199`) | Sale sin empresa y anda igual |
| Desactivar segundo factor | No (`RedisMfaDisableEmailChallengeService.cs:49`) | Sale sin empresa y anda igual |

En los cuatro, syntroAuth saca la persona del token y no lee el encabezado, así que sirven para cualquier empresa.

- **Si el link apunta a la dirección vieja,** ahora pasa por la redirección. El token va en `#token=…`, que el navegador conserva al
  redirigir (RFC 9110 §10.2.2). Hay que probarlo.
- **Pedir el mail de contraseña nueva** desde acá (`/forgot-password`) sirve sólo para la empresa por defecto. Para otra, la pantalla
  dice que lo envió y el mail no llega.

## 5. Tests primero

En `scripts/e2e/bff.sh`, que corre contra la imagen real de syntroAuth. Los nuevos se ven en rojo antes del código, salvo
los dos últimos, que ya pasan hoy y cuidan que nada se rompa:

- `start` redirige a Google con `state`, `nonce` y `code_challenge`.
- Un código falso con el `state` correcto da `oauth`. Hoy también, pero por el `400`; con la tabla de §1, ese `400` daría
  `oauth_config`, y el test pasa a distinguirlos.
- Repetir la vuelta con el mismo `state` y la misma cookie da `oauth_state`.
- Con un dominio `.up.railway.app`: `/login` da 307 a `APP_ORIGIN`, `/health` da 200 y `//evil.example` no sale del sitio.
- El HTML de `/login` no tiene el campo Empresa.
- Una cuenta de la empresa por defecto entra con contraseña **sin** `X-Tenant-Id`.
- Un link con empresa la manda a syntroAuth; los chequeos de invitación que ya existen tienen que seguir verdes.

Hay que indicarle al script dónde está syntroAuth con `SYNTROAUTH_REPO`.

## 6. Prueba en producción

| Qué | Quién |
|---|---|
| `start` redirige a Google; la dirección vieja redirige a `cuenta`; `/health` da 200 | Ventana principal, con `curl` |
| Entrar con Google | Gabriel |
| Entrar con contraseña como super admin, en un navegador que tenga otra empresa guardada | Gabriel |
| Abrir un link de mail, también cambiándole el dominio por el viejo | Gabriel |

## 7. No comprobado

- **Que Google acepte PKCE con este cliente.** syntroAuth lo tiene como hipótesis (`_docs/INCOGNITAS.md`, Q-1). Si no lo acepta, Google
  sigue sin andar y el arreglo es en syntroAuth.
- Qué dominio ve `proxy.ts` detrás de Railway. Si no es el del pedido, no redirige; queda usar siempre `cuenta`.
- **Que la cuenta de super admin esté en la empresa por defecto de producción,** ni si esa empresa es sólo por invitación. No se leyeron
  datos ni variables. Para saber lo primero, hoy: entrar en `cuenta` con contraseña y el campo Empresa vacío. Vale mientras
  `NEXT_PUBLIC_TENANT_ID` y la empresa por defecto de syntroAuth sean la misma.

## 8. Decisiones

No queda ninguna abierta. Gabriel decidió que el front vaya sin empresa.
