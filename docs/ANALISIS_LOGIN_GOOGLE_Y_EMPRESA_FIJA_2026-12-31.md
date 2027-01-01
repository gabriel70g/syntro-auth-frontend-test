# Análisis: login con Google, empresa fija y dirección única

> 2026-12-31. Sólo análisis: no hay código en esta rama. Front leído en `origin/main` (`0685a1d`). syntroAuth leído en
> `develop` (`5471017`), con los mismos archivos que `main` (`ccdff64`), que es lo publicado.
> Las rutas que empiezan con `SyntroAuth.` son de `syntroAuth/src/`. «Empresa» es lo que syntroAuth llama *tenant*.

## 1. Resumen

| # | Problema | Causa | Arreglo |
|---|---|---|---|
| 1 | Google no anda | El front arma solo la URL de Google y no manda `state` a syntroAuth, que lo exige | Empezar por `POST /api/auth/oauth/start` y devolver su `state` en `oauth/login` |
| 2 | El campo Empresa da error | Busca el id en `by-name`, una ruta que ya no existe | La empresa sale de la configuración del servidor; se va el campo |
| 3 | Por la dirección vieja, Google da `oauth_state` | La cookie queda en un dominio y Google vuelve al otro | Mandar las páginas de la dirección vieja a `APP_ORIGIN` |

**Hay que decidir antes de publicar:**

- **Con la empresa fija, el dueño de cualquier otra empresa deja de poder entrar por acá.** Eso incluye a quien se
  registre o cree su empresa desde este mismo front (§4.3).
- **Al arreglar Google, cualquier persona con cuenta de Google puede crearse una cuenta en la empresa fija,** salvo que esa
  empresa sea «sólo por invitación». La de fábrica nace abierta y la API no permite cambiarlo (§4.4).

## 2. Google

### 2.1 Cómo está hoy

| Paso | Dónde | Qué hace |
|---|---|---|
| Botón | `src/flows/login/general/hooks/useLoginPageController.ts:41-53` | Navega a `/api/bff/oauth/start?provider=google`, con `&tenant=` si hay una empresa guardada en el navegador |
| Empezar | `app/api/bff/oauth/start/route.ts:36-48` | Pide `oauth/config`, inventa un `state` y arma la URL. Nunca llama a `oauth/start` |
| URL | `src/server/oauth.ts:32-42` | Sin `nonce` ni PKCE, y con `access_type=offline`, que ya no hace falta (ficha E19) |
| Cookie | `src/server/oauth.ts:14-18`, `src/server/cookies.ts:16,24` | `__Host-sa_oauth`: `provider`, `state` propio y `tenantId` o `null`. Dura 10 minutos |
| Vuelta | `app/auth/callback/route.ts:33-41` | Compara el `state` con la cookie y manda sólo `provider`, `code` y `redirectUri` |
| Error | `app/auth/callback/route.ts:45` | Todo rechazo termina en `error=oauth`, sin dejar nada en el log |

syntroAuth valida que el `state` venga (`SyntroAuth.Application/Validation/OAuthLoginRequestValidator.cs`) y contesta
`400 VALIDATION_ERROR` antes de hablar con Google. Por eso hoy falla siempre.

**El E2E no lo detecta.** `scripts/e2e/bff.sh:107` manda un código falso y espera `error=oauth`. Ese resultado sale igual
por el 400, así que está verde con Google roto.

### 2.2 El contrato de syntroAuth

**Empezar: `POST /api/auth/oauth/start`** (`SyntroAuth.Api/Endpoints/OAuthEndpoints.cs:216-252`), anónimo.

```
X-Tenant-Id: <empresa>
{ "provider": "google", "redirectUri": "https://cuenta.syntropysoft.com/auth/callback" }

200 { "success": true, "statusCode": 200,
      "data": { "authorizationUrl": "https://accounts.google.com/…", "state": "…", "expiresAt": "…" } }
```

- Genera `state`, `nonce` y el secreto de PKCE, y los guarda 10 minutos junto con la empresa y el `redirectUri`
  (`SyntroAuth.Infrastructure/Services/OAuthFlowService.cs:40-51`). El `nonce` y el secreto de PKCE no salen en la respuesta
  como campos: el `nonce` y el resumen del secreto viajan dentro de la URL.
- El origen del `redirectUri` tiene que estar en `CORS_ALLOWED_ORIGINS` o ser de una aplicación activa de esa empresa
  (`OAuthEndpoints.cs:258-271`).
- Tiene límite por IP: 60 por hora (`RateLimitMiddleware.cs:140`, `appsettings.json:48-49`). `oauth/login` no tiene.

**Terminar: `POST /api/auth/oauth/login`** (`OAuthEndpoints.cs:95-157`), anónimo.

```
X-Tenant-Id: <la misma empresa>
{ "provider": "google", "code": "…", "state": "<el de start>", "redirectUri": "<idéntico al de start>" }
```

- El `state` se borra al leerlo, **coincida o no** (`OAuthFlowService.cs:74-84`). No hay segundo intento con el mismo.
- Empresa y `redirectUri` se comparan con lo guardado; el `redirectUri`, letra por letra.
- Sale bien de dos formas: la sesión, o `{ result: "mfa_required", tempToken, message }`. Si `message` es
  `SETUP_REQUIRED`, la persona todavía tiene que configurar el segundo factor.

syntroAuth no puede saber si el navegador que vuelve es el que empezó. Eso lo sigue comprobando la cookie del front
(`_docs/SSO_SUITE_GUIDE.md` §9, E15, paso 2).

### 2.3 Diseño

**Empezar (`app/api/bff/oauth/start/route.ts`):**

1. Sin `APP_ORIGIN`, sin empresa configurada o con otro proveedor: `error=oauth_config`.
2. `POST /api/auth/oauth/start` con `redirectUri = callbackUrl(APP_ORIGIN)` y `X-Tenant-Id` **puesto a mano**. En una
   navegación completa el navegador no manda ese encabezado, así que `clientHeaders` no lo trae.
3. Leer la respuesta con una función pura que devuelve `{ url, state }` o `null`. Exige `https://accounts.google.com` como
   origen de la URL: el front no redirige a cualquier dirección que le llegue.
4. Guardar la cookie y redirigir con 303.

`/api/auth/oauth/start` **no** se agrega a `src/server/routes.ts`. Lo llama sólo el servidor, como a `oauth/login`.

**Qué guarda `__Host-sa_oauth`:** los mismos tres campos.

| Campo | De dónde sale | Para qué |
|---|---|---|
| `provider` | `google` | Va en la segunda llamada |
| `state` | El de syntroAuth, ya no uno propio | Se compara a la vuelta y va en la segunda llamada |
| `tenantId` | La empresa usada en `start`, nunca `null` | Garantiza la misma empresa en las dos llamadas, aunque la configuración cambie en el medio |

El `redirectUri` no se guarda: las dos llamadas lo arman con la misma función y `APP_ORIGIN`. Si esa variable cambia con
alguien a mitad de camino, recibe `401` y empieza de nuevo.

**Volver (`app/auth/callback/route.ts`):** igual que hoy, más el `state` en el cuerpo y la traducción de errores de §2.4. El
paso de segundo factor ya está bien escrito (`:47-52`) y no cambia.

**Elegir la cuenta.** Hoy la URL lleva `prompt=select_account` y la de syntroAuth no. Sin él, Google puede entrar directo
con la única cuenta abierta: a quien se le rechaza esa cuenta, «probá de nuevo» le repite el rechazo sin dejarlo elegir
otra. Se puede agregar ese parámetro a la URL recibida sin tocar `state`, `nonce` ni PKCE (decisión D6).

### 2.4 Qué ve la persona en cada rechazo

La traducción es una función pura, `oauthErrorFor(estado, código)`: mira primero el código y, si no lo conoce, el estado.
La persona ve un mensaje de la lista cerrada `oauth-errors.data.ts` y el código corto del front. Los textos son propuestas.

| Respuesta | Cuándo | Código del front | Mensaje |
|---|---|---|---|
| `400` en cualquiera (`VALIDATION_ERROR`, `INVALID_REDIRECT_URI`, `UNSUPPORTED_PROVIDER`, `MISSING_TENANT`) | Error nuestro o de configuración | `oauth_config` | El inicio de sesión con Google no está disponible. |
| `429 RATE_LIMIT_EXCEEDED` en `start` | Más de 60 inicios por hora desde esa red | `oauth_limit` | Hubo demasiados intentos desde tu red. Esperá un rato y probá de nuevo. |
| `401 OAUTH_STATE_INVALID` u `OAUTH_NONCE_INVALID` | Venció, ya se usó, o no coincide la empresa o el `redirectUri` | `oauth_expired` | El inicio de sesión con Google venció o ya se usó. Empezá de nuevo. |
| `401 INVALID_TOKEN` u `OAUTH_AUTH_FAILED` | Google rechazó el código, o la cuenta no puede entrar en esta empresa | `oauth` | No se pudo iniciar sesión con Google. Probá con otra cuenta o de nuevo. |
| `403 SIGNUP_INVITATION_ONLY` | No tiene cuenta y la empresa es sólo por invitación | `oauth_invite` | Esta cuenta de Google no tiene acceso. Pedí una invitación. |
| `423 USER_BANNED` o `USER_SUSPENDED`, `410 USER_DELETED`, `401 USER_REVOKED` | Cuenta bloqueada, borrada o revocada | `oauth_blocked` | Tu cuenta no está habilitada. Hablá con quien la administra. |
| `503` (`OAUTH_FLOW_UNAVAILABLE`, `RATE_LIMIT_UNAVAILABLE`, `LOGIN_UNAVAILABLE`, `SIGNUP_UNAVAILABLE`, `SESSION_UNAVAILABLE`, `AUDIT_UNAVAILABLE`), otro `5xx` o sin respuesta | Algo no contestó | `oauth_unavailable` | El servicio de autenticación no responde. Probá de nuevo en unos segundos. |
| Google vuelve con `error=access_denied` | La persona canceló | `oauth_cancelled` | Cancelaste el inicio de sesión con Google. |
| La cookie falta o no coincide | Otro navegador, más de 10 minutos, recargar la vuelta | `oauth_state` | El de hoy. |
| `200 mfa_required` | Falta el segundo factor | Ninguno | Va a `/login/2fa`, o a `/mfa/setup` si es `SETUP_REQUIRED` |

- **El front no reintenta solo ante un `503` de `oauth/login`.** El `state` puede estar gastado. La persona toca el botón y
  empieza un flujo nuevo.
- **Una cuenta inactiva cae en `oauth`.** syntroAuth la contesta como `401 OAUTH_AUTH_FAILED`: `USER_INACTIVE` no está en su
  tabla (`OAuthEndpoints.cs:182-203`).
- **Dos pestañas a la vez:** la segunda pisa la cookie de la primera. Volver por la primera da `oauth_state` y borra la
  cookie, así que también falla la segunda. Ya es así hoy; se resuelve empezando de nuevo.

**Al log del servidor:** paso (`start` o `login`), estado, código de syntroAuth y, si viene, `x-correlation-id`. Nunca `code`, `state`,
URL de Google, email ni cuerpo. El detalle completo queda en el log de syntroAuth, y ese identificador permite encontrarlo.

## 3. Dirección única

### 3.1 Cómo está hoy

- Las dos direcciones sirven el mismo programa. `/login` en la vieja se muestra y se usa ahí.
- Las cookies `__Host-` valen para un solo dominio. La de Google se guarda en la vieja, Google vuelve a `cuenta` y no la
  encuentra: `error=oauth_state` (reproducido por Gabriel).
- `redirectTo` (`proxy.ts:60-62`) ya manda a `APP_ORIGIN`, pero sólo en algunos casos: sin sesión, y en los links viejos.
- **Los links viejos con `?token=` están rotos por la dirección vieja.** `proxy.ts:72-79` guarda la cookie en el dominio
  viejo y redirige al nuevo, donde no está. Los de hoy llevan `#token=` y no pasan por ahí.

La dirección vieja tiene que seguir activa: hay mails enviados que apuntan a ella
(`syntroAuth/_docs/PLAN_KIT_NEGOCIO_2026-12-18.md`, D6).

### 3.2 Diseño

Una función pura, `canonicalRedirect(pedido, configuración)`, que devuelve la URL de destino o `null`. Se evalúa primero en
`proxy.ts`. Cláusulas de guarda, en orden:

1. Sin `APP_ORIGIN`: `null`.
2. El dominio del pedido **no está en `REDIRECT_HOSTS`**: `null`.
3. El dominio es el de `APP_ORIGIN`: `null`. Una lista mal cargada no puede armar un círculo.
4. El método no es `GET` ni `HEAD`: `null`. Un envío no se reenvía a otro dominio.
5. Es `/health`, `/auth/callback` o `/api/*`: `null`, con una excepción, `GET /api/bff/oauth/start`. Una pestaña vieja
   todavía puede tocar el botón de Google.
6. Si no, el mismo camino y la misma consulta, sobre `APP_ORIGIN`, con **307**.

`REDIRECT_HOSTS` es una variable nueva, que el servidor lee al arrancar:
`syntro-auth-frontend-test-production.up.railway.app`. Vacía, no cambia nada.

**Por qué una lista y no «todo lo que no sea `APP_ORIGIN`»:** si el dominio llegara distinto de lo esperado, la segunda
opción dejaría el sitio entero dando vueltas. Con la lista, lo desconocido se atiende como hoy.

**Por qué 307 y no 308:** el navegador puede recordar el permanente, y volver atrás no dependería de nosotros.

**Redirección abierta.** El destino es siempre `APP_ORIGIN`; el pedido sólo aporta camino y consulta. Hay una trampa,
comprobada en Node 22:

| Camino pedido | `new URL(camino, origen)` | Asignar `pathname` sobre `APP_ORIGIN` |
|---|---|---|
| `//evil.example/x` | `https://evil.example/x` ❌ | `https://cuenta.syntropysoft.com//evil.example/x` ✔ |
| `/\evil.example` | `https://evil.example/` ❌ | `https://cuenta.syntropysoft.com//evil.example` ✔ |

Se usa la segunda forma, con esos casos como tests.

**Chequeos de salud:** `/health` queda afuera por camino, y el dominio que use Railway para chequear no está en la lista.

**Links de los mails:** el `#token=…` no llega al servidor, pero el navegador lo conserva al seguir una redirección que no
trae otro fragmento (RFC 9110 §10.2.2). Con `?token=` la consulta viaja al dominio nuevo y la cookie se escribe en el correcto.

**Costo:** quien tenga una sesión abierta en la dirección vieja vuelve a entrar una vez. En una pestaña vieja ya abierta, el
cambio de pantalla puede necesitar una recarga.

## 4. Empresa fija

### 4.1 Cómo está hoy

- **Por nombre.** `useLoginPageController.ts:71-82` pide `GET /api/tenants/by-name/{name}`, que no existe. syntroAuth
  contesta `401` porque exige sesión en toda ruta sin regla propia (`SyntroAuth.Api/Authorization/AuthorizationSetup.cs:28`).
- **Vacía.** Borra la empresa guardada y usa `DEFAULT_TENANT_ID` (`src/common/lib/config.ts:9-11`): `NEXT_PUBLIC_TENANT_ID` o
  la de fábrica.
- **La guardada en el navegador pisa la fija.** `config.ts:16` prefiere `localStorage`. La escriben el registro
  (`useRegisterPageController.ts:61`) y la pantalla de empresa (`useTenantController.ts:40,75`).
- **Además, el login la vuelve a poner en el campo** (`useLoginPageController.ts:33-35`). En ese caso no llama a `by-name`,
  porque el nombre coincide: por eso a algunas personas les anda y a otras no.
- **El servidor tiene su copia** (`src/server/config.ts:37-39`), que usa sólo la vuelta de Google.

**Qué llamadas dependen de la empresa.** Con sesión manda la del token, no el encabezado
(`SyntroAuth.Api/Middleware/TenantContextMiddleware.cs:33-38`). Buscando `GetTenantId()` en `SyntroAuth.Api`, las anónimas que
usa este front son cuatro: `login`, `oauth/start`, `oauth/login` y `forgot-password`.

### 4.2 Diseño

**La empresa la pone el servidor, no el navegador.**

- Variable nueva, `LOGIN_TENANT_ID`, que el servidor lee al arrancar.
- `clientHeaders` (`src/server/backend.ts:14-27`) deja de copiar el `X-Tenant-Id` del navegador y pone la fija.
- `prepareRequest` (`src/server/proxy-handler.ts:76`) sigue poniendo la del link del mail, si el link la trae.
- Si falta o no es un UUID, no se llama a syntroAuth y queda en el log: `login` y `forgot-password` contestan
  `503 LOGIN_TENANT_NOT_CONFIGURED`, y Google vuelve con `oauth_config`. Caer en la de fábrica en silencio se vería como «contraseña incorrecta». Es el mismo criterio que `APP_ORIGIN`.
- Se van: el campo, `tenant.storage.ts`, `DEFAULT_TENANT_ID`, `getTenantByName`, su traducción, la regla `by-name`
  (`src/server/routes.ts:50`), el parámetro `tenant` de `oauth/start` y `NEXT_PUBLIC_TENANT_ID`.

Lo que haya quedado en `localStorage` no molesta: nadie lo lee.

**Por qué no seguir con `NEXT_PUBLIC_TENANT_ID`.** Next reemplaza toda variable `NEXT_PUBLIC_*` por su valor **al construir**,
también en el código del servidor (guía de variables de entorno de Next 16.4.6). El `Dockerfile` la recibe como argumento de
construcción. Cambiarla en Railway no tiene efecto hasta construir la imagen otra vez; reiniciar o volver a una imagen
anterior deja el valor viejo. Con `LOGIN_TENANT_ID` alcanza con reiniciar.

**No es una barrera de seguridad.** Quien llame a mano puede mandar `tenantName` en el cuerpo del login, o ir directo a
syntroAuth. No gana nada: necesita una cuenta válida en esa empresa. Fijarla ordena la pantalla; no da ni quita permisos.

### 4.3 A quién le cambia

| Persona | Qué pasa |
|---|---|
| Con cuenta en la empresa fija | Entra sin elegir nada |
| **Super admin** | Su permiso es global, pero syntroAuth busca la cuenta **dentro de una empresa**. Entra sólo si su cuenta está en la fija. La cuenta inicial se crea en la de fábrica, salvo que se haya indicado `SEED_ADMIN_TENANT_ID` (`DatabaseInitializer.cs:150`) |
| De otra empresa, con contraseña | `401`, «email o contraseña incorrectos», aunque sean correctos |
| De otra empresa, con Google ya vinculado | `401 OAUTH_AUTH_FAILED`. Cada cuenta de Google se vincula a una sola cuenta en todo syntroAuth (`V1__init_janus.sql:108`), y si es de otra empresa se rechaza (`OAuthAuthenticationService.cs:277-278`) |
| De otra empresa, con Google sin vincular | Se le crea **una cuenta nueva y separada** en la fija, si está abierta. Desde ahí ese Google ya no sirve para la otra |
| De otra empresa, con sesión abierta | Sigue hasta que venza, porque manda el token. Después no vuelve a entrar |

**Dos pantallas de este front dejan a la persona afuera:**

- **`/register`** crea una empresa nueva y a su dueño, y termina en «iniciar sesión». Ese dueño no está en la fija.
- **«Crear empresa» en `/tenant`** mueve a la persona a la empresa nueva (`TenantProvisioningService.cs`, paso 2). En el
  próximo ingreso ya no está en la fija, ni con contraseña ni con Google.

No pueden quedar abiertas con la empresa fija y sin otra entrada (decisión D2).

### 4.4 Cuentas nuevas con Google

Si alguien entra con Google y no tiene cuenta, syntroAuth **se la crea** en la empresa del pedido, salvo que sea sólo por
invitación (`OAuthAuthenticationService.cs:417-439`). Esa marca nace apagada (`V18__tenant_invitation_only.sql`), se elige al
crear la empresa y no hay ruta para cambiarla después (`KitMarkdown.cs:24`).

Mientras Google está roto, este camino está cerrado de hecho. Arreglarlo lo abre. La cuenta nueva no tiene permisos de
administración, y el alta con contraseña por la API ya sigue la misma regla (`SelfSignup.cs`). No es un agujero nuevo, pero sí
un botón público que crea cuentas (decisión D3).

### 4.5 Links de los mails

Ninguno se rompe: syntroAuth saca la persona del token y no mira el encabezado.

| Link | ¿Trae empresa? | Con la empresa fija |
|---|---|---|
| Aceptar invitación | Sí | Anda. Al terminar manda a la aplicación que invitó, no a este login |
| Verificar email | Sí | Anda. Puede dejar una sesión abierta de otra empresa, que funciona hasta que venza |
| Restablecer contraseña | No | Anda |
| Desactivar segundo factor | No | Anda |

**Lo que falla es el paso siguiente,** para alguien de otra empresa:

- Después de restablecer, la pantalla y el mail de confirmación ofrecen «Iniciar sesión» acá. Recibe un `401`.
- Con el link vencido, la pantalla ofrece pedir otro en `/forgot-password`. Ese pedido sale con la empresa fija: dice que lo
  envió y **el mail no llega nunca**. Hoy pasa lo mismo si el navegador no tiene una empresa guardada.

Se arregla con texto: «Volvé a la aplicación donde usás esta cuenta», sin nombrar la empresa (PR 4). El mail de confirmación es
de syntroAuth y queda fuera de este trabajo.

## 5. Casos que fallan

| Caso | Qué se ve |
|---|---|
| `LOGIN_TENANT_ID` sin cargar o mal escrita | Nadie entra: «no está configurado». El detalle, en el log. `/health` sigue bien |
| `LOGIN_TENANT_ID` con una empresa que no existe | Contraseña: `401` para todos. Google: `401`, `oauth` |
| `REDIRECT_HOSTS` sin cargar | Como hoy: la dirección vieja se usa y Google falla ahí |
| `REDIRECT_HOSTS` incluye la dirección nueva | Se ignora, sin círculo |
| `APP_ORIGIN` no está en `CORS_ALLOWED_ORIGINS` de syntroAuth | `400 INVALID_REDIRECT_URI`: `oauth_config` |
| La dirección de vuelta no está registrada en Google | Error de Google, antes de volver al front |
| Google no acepta PKCE en este tipo de cliente | `401 OAUTH_AUTH_FAILED`: `oauth`. El arreglo sería en syntroAuth |
| Redis caído en syntroAuth | `503`: `oauth_unavailable`, y nadie entra |
| Publicación con alguien a mitad del ingreso | `oauth_expired`: empieza de nuevo |

## 6. Tests primero

No hay tests unitarios en el repo; `docs/TODO.md` ya propone vitest. Cada test se escribe y se ve en rojo antes del código.

**Funciones puras**

| Función | Casos |
|---|---|
| `parseOAuthStart(cuerpo)` | Válido; sin `state`; sin URL; URL de otro dominio; URL `http`; cuerpo vacío |
| `oauthErrorFor(estado, código)` | Una fila por respuesta de §2.4; código desconocido con 4xx y con 5xx; sin respuesta |
| `canonicalRedirect(pedido, config)` | Cada guarda de §3.2; camino y consulta conservados; los dos caminos maliciosos; `/health`; `POST` |
| `loginTenantId(valor)` | UUID; vacío; con espacios; cualquier otra cosa |
| `decodeOAuthState` | Cookie sin empresa (formato anterior): inválida, empieza de nuevo |

**Rutas con syntroAuth simulado.** Se llama al manejador y se mira qué pidió y qué contestó:

- `start` manda empresa y `redirectUri`, y la cookie guarda el `state` de la respuesta.
- La vuelta manda el **mismo** `state`, la misma empresa y el mismo `redirectUri`.
- Si el `state` no coincide, **no se llama** a syntroAuth.
- `mfa_required` lleva a `/login/2fa`; con `SETUP_REQUIRED`, a `/mfa/setup`; con sesión, a la pantalla del rol.
- El log no contiene `code`, `state` ni email.
- Un `X-Tenant-Id` del navegador no cambia la empresa; la del link del mail sí se respeta.

**E2E (`scripts/e2e/bff.sh`), contra la imagen real de syntroAuth**

- `start` redirige a Google con `state`, `nonce` y `code_challenge`.
- Código falso: el log de syntroAuth muestra que **pasó la validación del `state`**. Sin eso, el test sigue verde con Google
  roto (§2.1).
- Empezar dos veces y volver con el `state` ya usado: `oauth_expired`.
- Dirección vieja: `/login` da 307, `/health` da 200, `POST` no redirige.
- **Hay que rehacer parte del script en el PR 5.** Hoy crea tres empresas y elige una con `X-Tenant-Id`
  (`bff.sh:30-34,111-139,227-243`). Con la empresa fija, eso deja de funcionar. Las cuentas de prueba pasan a una sola empresa
  y el front arranca con `LOGIN_TENANT_ID` apuntando a ella.

El ingreso completo con Google **no se puede probar de punta a punta** sin una cuenta real. Queda para producción.

## 7. PR, en orden

| PR | Qué lleva | Antes de publicarlo |
|---|---|---|
| **1. Tests** | vitest (sólo desarrollo), un paso en CI, y tests de las funciones puras que se van a tocar. Sin cambios para la persona | Nada |
| **2. Dirección única** | §3 | `REDIRECT_HOSTS` en Railway |
| **3. Google** | §2. Cierra E15 y E19. Sigue usando la empresa de hoy | D3, D5 y D6 |
| **4. Cerrar las salidas sin regreso** | `/register` y «Crear empresa» según D2, y los textos de §4.5 | D2 |
| **5. Empresa fija** | §4.2, sin el campo. Cierra E17 | D1 y `LOGIN_TENANT_ID` en Railway |

- **El 2 va antes que el 3** para que al probar Google el resultado no dependa de por dónde entró cada uno.
- **El 4 va antes que el 5:** al revés, durante un rato el registro crea dueños que no pueden entrar.
- **Cada PR actualiza** `docs/TODO.md` y la ficha `.claude/rules/00-sf-gate.md`, que todavía dice que no hay dominio propio y
  que la empresa sale del navegador. El 5 actualiza también `README.md` y `OAUTH_INTEGRATION_EXAMPLE.md`.
- **Para volver atrás** alcanza con publicar la versión anterior. No hay cambios en la base ni en syntroAuth. Después del 5,
  no borrar `NEXT_PUBLIC_TENANT_ID` de Railway hasta darlo por bueno.

## 8. Qué se prueba en producción, y quién

| Después de | Qué | Quién |
|---|---|---|
| 2 | `/health` da 200 en las dos direcciones; `/login` en la vieja da 307 a `cuenta`; en `cuenta` no redirige | Ventana principal, con `curl` |
| 2 | Abrir un link de mail cambiando a mano el dominio por el viejo: conserva el token y anda | Gabriel |
| 3 | `start` redirige a Google con `state` y `code_challenge` | Ventana principal, con `curl` |
| 3 | **Entrar con Google de verdad.** Es la prueba de que Google acepta PKCE | Gabriel |
| 3 | Entrar con Google en una cuenta con segundo factor | Gabriel |
| 3 | Cancelar en Google, y elegir una cuenta sin acceso: ver los dos mensajes | Gabriel |
| 4 | `/register` queda como se decidió | Ventana principal |
| 5 | Super admin con contraseña, en un navegador que tenga otra empresa guardada | Gabriel |
| 5 | Recuperar contraseña: llega el mail y el link anda | Gabriel |
| 5 | Aceptar una invitación de otra empresa | Gabriel, con una cuenta de prueba |

## 9. Lo no comprobado

- **Que Google acepte PKCE con este cliente.** syntroAuth lo tiene anotado como hipótesis (`_docs/INCOGNITAS.md`, Q-1). Es el
  riesgo principal: si no lo acepta, el PR 3 queda bien y Google sigue sin andar.
- **En qué empresa está la cuenta del super admin,** si la de fábrica está abierta, y si hay dueños de otras empresas que usen
  este front. No se leyeron datos de producción.
- **Los valores actuales de Railway.** El de `NEXT_PUBLIC_TENANT_ID` es el que indicó el pedido. El plan del kit da por
  hechos el dominio, `APP_ORIGIN`, CORS y el registro en Google.
- **Si al cambiar una variable Railway reconstruye o reusa la imagen.** El diseño no depende de eso.
- **Qué dominio ve `proxy.ts` detrás de Railway.** El código afirma que es el del pedido, verificado cuando había una sola
  dirección. Lo confirma la primera prueba del PR 2; si no fuera así, simplemente no redirige.
- **Que una pestaña vieja se recupere sola** al cambiar de dominio.
- **Nada de esto se ejecutó,** salvo la comparación de URL de §3.2. El 400 y el `oauth_state` los reprodujeron la ventana
  principal y Gabriel.

## 10. Decisiones de Gabriel

**D1. ¿Qué empresa queda fija?**

| Opción | A favor | En contra |
|---|---|---|
| **a. La de fábrica** (`a0000000-…-0001`) | Es la de hoy. La cuenta inicial del super admin se crea ahí, salvo configuración distinta | No se puede hacer «sólo por invitación» por la API |
| b. Una propia, nueva | Puede nacer sólo por invitación | Hay que crear ahí otra cuenta de super admin, con otro alta y otro segundo factor |
| c. Una que ya existe | Sirve si este front es para la gente de esa empresa | El super admin no entra, si su cuenta no está ahí |

**Recomendación: a**, si tu cuenta de super admin está ahí. Se comprueba sin mirar datos: entrar hoy en `cuenta` con el campo
Empresa **vacío**. Si entrás, está en la que usa el front hoy.

**D2. ¿Qué hacemos con `/register` y «Crear empresa»?**

- **a. Cerrarlas en este front** (recomendada): se sacan el link, la pantalla y el permiso del servidor intermedio. Las empresas
  nuevas se crean por otra vía.
- b. Dejarlas y sumar una entrada aparte para otras empresas, que mande el nombre en `tenantName`. Contradice sacar el campo.
- c. Dejarlas como están. No: la persona crea su empresa y queda afuera.

Si hoy algún dueño de otra empresa administra sus aplicaciones desde acá, **a** lo deja sin entrada y conviene **b**.

**D3. ¿Puede cualquiera crearse una cuenta entrando con Google?** Hace falta antes del PR 3.

- **a. No, sólo invitados** (recomendada). En la de fábrica hay que prender la marca directamente en la base: lo hacés vos, o se
  pide una ruta a syntroAuth. Las cuentas que ya existen siguen entrando.
- b. Sí. Aparecen cuentas sin permisos, que no pueden hacer casi nada si se elige D2-a.

**D4. ¿Mandamos toda la dirección vieja a `cuenta`?**

- **a. Sí, todas las páginas, y la vieja sigue activa** (recomendada). Quien tenga sesión ahí entra una vez más.
- b. Sólo el botón de Google. Quedan dos direcciones con sesiones separadas.
- c. Apagar la vieja. Rompe los links de mails ya enviados.

**D5. ¿Qué le decimos a una cuenta bloqueada, borrada o revocada?**

- **a. Un solo mensaje** (recomendada): «Tu cuenta no está habilitada. Hablá con quien la administra».
- b. Uno distinto por caso. Da más detalle y revela el motivo.

**D6. ¿Google pregunta siempre qué cuenta usar?**

- **a. Sí, como hoy** (recomendada). Permite corregir si entró con la cuenta equivocada.
- b. No. Un paso menos, pero quien fue rechazado puede no tener cómo elegir otra.

Los textos de §2.4 y §4.5 también los aprueba Gabriel, al revisar cada PR.
