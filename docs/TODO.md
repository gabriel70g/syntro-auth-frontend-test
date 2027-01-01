# TODO — frontend de SyntroAuth

> Fuente de verdad del estado (ver `.claude/rules/00-sf-gate.md`). Verificado el 2026-09-15; links del correo, 2026-12-17.
> **Bug** = impacto observable con fail-path. **Gap** = falta algo que un producto real necesita.
> **Sugerencia** = limpieza sin impacto hoy. Las decisiones de producto se marcan como tales.

## Antes de mergear el BFF (lo tiene que hacer el usuario)

- [x] **Cargar `APP_ORIGIN` en Railway** (servicio `syntro-auth-frontend-test`, entorno `production`):
      `https://syntro-auth-frontend-test-production.up.railway.app`, cargada el 2026-09-15 a pedido del usuario.
      Verificado en producción: `/api/bff/oauth/start` redirige a Google con ese `redirect_uri`, la cookie de `state`
      es HttpOnly, la CSP suma `upgrade-insecure-requests` y un callback con `state` falso vuelve a
      `/login?error=oauth_state`.
- [x] **`SYNTROAUTH_API_URL`** = `http://syntroauth.railway.internal:8080` (red privada), cargada el 2026-09-19 a pedido
      del usuario. Verificado: el backend ve la IP real del usuario a través del BFF.
- [ ] **Puerto:** la imagen escucha en `PORT` (8080 por defecto). Revisar que Railway no tenga fijado el 80 de nginx.
- [ ] **Una sola réplica** del servicio del front: el lock del refresh vive en memoria (`src/server/session.ts`).
- [ ] **Probar en el navegador el login con password, el login con Google y el 2FA.** El E2E los cubre por HTTP
      contra la imagen AOT, pero ese entorno no tiene clave RSA y la pantalla de login no puede cifrar ahí.

## Decisiones de producto abiertas (las toma el usuario)

- [ ] **Qué listado ve cada rol al entrar.** Dirección acordada (2026-09-15): ir directo "al listado".
      Candidatos: admin global → Usuarios (`/admin/users`); dueño de empresa → Aplicaciones (hoy un panel
      dentro de `/tenant`). ¿El dueño ve los usuarios de su empresa? Hoy el backend no lo permite
      (listar usuarios es solo admin global desde C1).
- [ ] **El dashboard pasa a ser una pantalla de características** (acordado). Abierto: ¿pública o detrás
      del login? ¿Solo lo que funciona hoy, o también lo que está en camino marcado como tal?
- [ ] **Identidad:** nombre, dominio propio, nombre del repo (`frontend-test`).
- [ ] **Grupos de aplicaciones** (`syntroAuth/_docs/DISENO_GRUPOS_APLICACIONES.md` §7): `/tenant` pasa a
      grilla de grupos → detalle del grupo → grilla de apps. El rediseño tiene que contemplarlo. El secreto de
      grupo, cuando exista, pasa por el BFF: entra a `src/server/routes.ts` y no se guarda.

## Bugs

- [ ] **El dashboard dice algo falso sobre dónde vive el token.** El banner "Demo" de
      `src/flows/dashboard/general/components/DashboardScreen.tsx` dice que el access token se guarda en
      `sessionStorage`. Desde el BFF vive en una cookie HttpOnly del servidor. Es copy: lo decide el usuario (borrarlo
      o reescribirlo).
- [ ] **La pantalla de características promete lo que el backend no hace.**
      `src/flows/dashboard/general/data/security-features.data.ts:24-46`. Falso o parcial según
      `syntroAuth/_docs/AUDITORIA_SEGURIDAD_2026-09-15.md`: binding IP/UA (PEN-2) y `pv` (PEN-5) no funcionan en el
      binario AOT (AT-9/M16); rate limit "5 intentos por IP" falla abierto y puede ser global (M1–M3); "Auditoría"
      vive solo en logs; "clave en KMS/S3" con la privada cacheada en claro en Redis (K5). Sin verificar: SSO
      cross-app y CSP por app. (Desde el BFF, `/dashboard` ya no se sirve sin sesión.)


## Gaps

- [ ] **Probar en el navegador los cuatro links del correo** (reset, verificar email, baja de 2FA, invitación) con
      un mail real de producción: que la URL quede sin `#token=` y que la acción ande. El E2E cubre el BFF por HTTP,
      no el JavaScript de la página.
- [ ] **La rama `?token=` de `proxy.ts` es del formato viejo.** Queda mientras pueda haber links viejos vivos (el
      más largo vence en 72 h, la invitación); después se borra junto con su chequeo en `scripts/e2e/bff.sh`.

- [ ] **Step-up 2FA de la consola de admin sin E2E.** El BFF captura el token elevado (`capture: 'access'` en
      `/api/auth/step-up/verify`), pero `scripts/e2e/bff.sh` no crea un admin global. Verificado en código, no
      ejecutado.
- [ ] **Vulnerabilidades en devDependencies:** `pnpm audit` (sin `--prod`) reporta 16 high y 9 moderate, todas de
      build y lint (2026-09-15). No viajan al servidor ni al navegador. Revisar en cada upgrade.
- [ ] **Sin tests unitarios.** El BFF tiene funciones puras (`toBackendPath`, `matchRoute`, `stripTokens`,
      `refreshFromSetCookie`, `statesMatch`) que conviene cubrir con vitest; hoy las cubre solo el E2E.
- [ ] **`docs/MAPA_PANTALLAS.md` es anterior al BFF**: guards, API y "HTML servido" cambiaron. Actualizarlo con el
      rediseño de estructura.
- [ ] **Sin dominio propio.**

## Sugerencias

- [ ] **Restos de demo en el copy:** placeholder `demo12345678` en la password del login
      (`LoginCredentialForm.tsx:111`); README "Demo / Maqueta"; `package.json` `frontend_test`.
- [ ] **~30 exports sin uso fuera de su archivo**, casi todos tipos (búsqueda en `src/` y `app/`, 2026-09-15,
      anterior al BFF).

## Hecho

- 2026-12-31 — **Login con Google y front sin empresa** (`docs/ANALISIS_LOGIN_GOOGLE_Y_EMPRESA_FIJA_2026-12-31.md`).
  Google empieza por `oauth/start` de syntroAuth y la vuelta manda su `state`. El front no pide ni manda la empresa.
  El dominio de Railway redirige a `APP_ORIGIN`.
- 2026-12-18 — **Mínimo de 12 caracteres a la vista.** Registro, reset e invitación lo muestran debajo del campo y lo
  validan antes de enviar. Hasta ahora solo se enteraba quien enviaba una corta y recibía `WEAK_PASSWORD`; el copy
  decía «cualquier valor no vacío», que dejó de ser cierto cuando el backend sumó su política.
- 2026-12-17 — **Links del correo con el token en el fragmento (E18 del backend).** El backend dejó de mandar
  `?token=` y manda `#token=…`, que el navegador no envía al servidor: los links de reset, verificar email y baja
  de 2FA iban a llegar siempre «sin token». Ahora la página lee el fragmento una sola vez (`useLinkToken`), limpia
  la URL con `history.replaceState` y lo entrega a `POST /api/bff/link` (same-origin obligatorio), que lo guarda
  en la cookie HttpOnly del link de siempre. Excepción aprobada por el usuario a «el token nunca al alcance del JS
  de la página»: lo toca un instante, no lo guarda en estado ni en storage, y la respuesta del BFF no lo devuelve.
- 2026-12-17 — **Pantalla para aceptar una invitación** (`/accept-invitation`): la persona invitada por una app de
  la suite elige su contraseña (cifrada como en login); el BFF agrega el token desde la cookie
  (`POST /api/auth/invitations/accept`, `inject: 'link:invite'`). Al terminar no la manda al login de esta consola:
  entra por la app que la invitó. Copy nuevo, a revisar por el usuario.
- 2026-12-17 — **next 16.3.5 → 16.4.6** (y `eslint-config-next`). `pnpm audit --prod --audit-level high` estaba en
  rojo sin tocar nada: avisos publicados después de septiembre (next: 3 critical y 3 high; `sharp` y
  `source-map-js` vía next). Ahora 0 high y 0 critical; `source-map-js` se fuerza a `^1.2.2` con un override porque
  `postcss` (que trae next) todavía pide la 1.2.1. Queda 1 moderate: `semver` 6.3.1 vía `styled-jsx` → `@babel/core`.
  El lint nuevo de `react-hooks` (7.1.1) marcaba como setState síncrono los efectos de carga de `/tenant`: ahora el
  efecto trae el dato y lo guarda en el `.then`, mismo comportamiento.
- 2026-09-15 — Ficha del repo (`.claude/rules/00-sf-gate.md`), este TODO y el mapa de pantallas
  (`docs/MAPA_PANTALLAS.md`).
- 2026-09-15 — **Dependencias:** next 16.3.5, react 19.3.0, Node 22, overrides de `browserslist`,
  `baseline-browser-mapping` y `@babel/core`. `pnpm audit --prod`: de 2 critical + 21 high a **0**.
  `packageManager` y `.nvmrc` fijan el toolchain.
- 2026-09-15 — **BFF con el servidor de Next** (`docs/PLAN_BFF.md`). Cierra los Bugs:
  - **Sin headers de seguridad** → CSP con nonce, HSTS, nosniff, `no-referrer`, `X-Frame-Options`,
    `Permissions-Policy` desde `proxy.ts`.
  - **OAuth sin `state`** → `state` aleatorio en cookie HttpOnly, verificado en `/auth/callback` (servidor).
  - **Tokens de un solo uso en la URL** → `proxy.ts` los pasa a cookie y redirige a la URL limpia.
  - **Access token en `sessionStorage`** → todos los tokens en cookies `__Host-` HttpOnly.
  - **Login con 2FA manda a la consola de admin a cualquier rol** y **destinos inconsistentes** →
    `homePathForRole` en 2FA, OAuth, verify-email y 2FA de cuenta.
  - **`console.error` en `VerifyEmailScreen`** → fuera.
  - **Gate en rojo y `Dockerfile` sin lint** → 0 errores y 0 warnings; el `Dockerfile` corre `lint && build`.

  Cierra también estos Gaps:
  - **Refresh entre pestañas** → single-flight por token en el servidor.
  - **Sin CI** → `.github/workflows/ci.yml`.
  - **Toolchain sin fijar.**
  - **Rutas inexistentes con 200** → 404.
  - **Build args** → `NEXT_PUBLIC_TENANT_ID` pasa a `ARG`; `NEXT_PUBLIC_REDIRECT_URI` ya no se usa.
  - **Código muerto** → `users.http.client.ts`, `register-result.mapper.ts`, `postAuthRefresh`, el callback cliente
    y el storage de tokens.

  Evidencia: `scripts/e2e/bff.sh` contra la imagen AOT del backend (resultado en el PR #5).
- 2026-09-15 — **Bug en producción tras #5: sin `APP_ORIGIN`, "Continuar con Google" redirigía a
  `https://0.0.0.0:8080/login?error=oauth_config`.** En los route handlers del servidor standalone,
  `req.nextUrl.origin` es el origen interno. Reproducido en rojo con la imagen de #5 y corregido con
  `src/server/redirect.ts`, que arma una `Location` relativa cuando falta `APP_ORIGIN`. En `proxy.ts` no aplica:
  ahí `req.nextUrl` trae el host real, y una `Location` relativa da 500. Nuevo escenario en `scripts/e2e/bff.sh`: 74/74.
- 2026-09-15 — **Legibilidad: contraste WCAG AA y fondos carbón** (pedido del usuario: "muy negro, cuesta leer";
  eligió "AA + fondos más claros").
  - **Problema, medido sobre la tarjeta:**
    - `text-dim` daba 3.65:1 y `text-disabled` 2.10:1. Los dos se usaban en las etiquetas y aclaraciones del
      dashboard, con 10–11 px y en itálica.
    - Las pantallas de 2FA, la baja de 2FA y verify-email usaban otra paleta escrita a mano (slate/neutral).
    - El azul de acción, `#3b82f6`, con texto blanco daba 3.68:1.
  - **Ahora:**
    - Superficies carbón (`#17181c`→`#212227`, tarjeta `#28292f`).
    - Todo token de texto con ≥4.5:1 sobre fondo, tarjeta, panel interno e input: `dim` 6.0 y `muted` 7.6.
    - `text-disabled` (4.3) queda solo para placeholders y controles deshabilitados.
    - Tokens nuevos: `surface-raised`, `action` (blanco 5.17:1).
    - Esas pantallas pasan a los tokens.
    - Piso de 12 px para el texto; sin itálica en las aclaraciones.
  - **Verificado** en la imagen local sin sesión (login, registro, baja de 2FA, verify-email): la consola no mostró errores.
  - **Sin verificar en navegador:** dashboard, admin, empresa y 2FA de cuenta, que piden sesión.
- 2026-09-15 — **Modo claro.** Decisión del usuario: sigue al sistema, se puede fijar con un selector, arranca en
  claro si no hay preferencia, y se hace ahora sobre las pantallas actuales.
  - **Tokens:** cada token es `light-dark(claro, oscuro)` y `color-scheme` elige el modo.
  - **Selector:** Sistema / Claro / Oscuro, abajo a la izquierda, con `aria-pressed`. Guarda la cookie `sa_theme`
    y el servidor pinta `data-theme` en `<html>`, sin parpadeo.
  - **Paleta clara:** marfil con oro profundo. El oro de la marca como texto sobre blanco daba ~2:1.
  - **Colores literales pasados a tokens:** verdes/ámbar/rojos de 2FA, `#fff` sobre fondos grises, blanco de los
    títulos con degradé, etiquetas del dashboard y verify-email (con `dark:`). Solo quedan blancos sobre azul, verde
    o rojo sólidos y el fondo del QR.
  - **Verificación repetible:** `scripts/check-contrast.py` controla AA para los dos modos y va en CI. Encontró
    `gold-soft` (4.13) y `ok-fg` (4.01) en claro, que se corrigieron.
  - **Verificado en la imagen local:** los tres modos del selector, la persistencia tras recargar, el modo sistema
    con el sistema emulado oscuro, y 6 rutas sin sesión sin errores de render.
  - **Sin verificar en navegador:** las pantallas con sesión.
  - **Copy nuevo:** las etiquetas "Sistema", "Claro" y "Oscuro".
- 2026-09-19 — **La IP del usuario llega al backend (M3 de syntroAuth).** El BFF reenviaba el `X-Forwarded-For` que le
  llegaba, y ese header lo escribe el cliente. Ahora manda la IP de `X-Real-IP`, que pone el borde de Railway.
  El backend la acepta solo por la red privada. Rojo con la imagen de `main` contra el backend nuevo: la sesión guardó
  `6.6.6.6`, la IP que eligió el cliente. Nuevo escenario en `scripts/e2e/bff.sh`: 77/77.
- 2026-09-20 — **Código de recuperación en el login con 2FA (M13 de syntroAuth).** Debajo de las seis casillas hay un
  link que cambia a un campo de texto para un código `XXXXX-XXXXX`. Los códigos ahora se guardan hasheados en el
  backend y valen una sola vez. Escenario nuevo en `scripts/e2e/bff.sh`: 80/80. Copy nuevo: "¿Perdiste el acceso a tu
  aplicación? Usá un código de recuperación" y "Volver al código de la aplicación".
