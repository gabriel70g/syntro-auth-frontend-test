import { timingSafeEqual } from 'node:crypto';
import { isRecord } from '@server/envelope';

/**
 * Why: OAuth completo del lado del servidor. SyntroAuth arma el flujo (`state`, `nonce`, PKCE); el `state` viaja en una
 * cookie HttpOnly atada a este navegador y se compara a la vuelta. El `code` nunca pasa por JavaScript de la página.
 */

const AUTHORIZE_ORIGINS = { google: 'https://accounts.google.com' } as const;

export type OAuthProvider = keyof typeof AUTHORIZE_ORIGINS;

export interface OAuthStateCookie {
    readonly provider: OAuthProvider;
    readonly state: string;
}

export function isOAuthProvider(value: string | null | undefined): value is OAuthProvider {
    return !!value && Object.prototype.hasOwnProperty.call(AUTHORIZE_ORIGINS, value);
}

export function callbackUrl(origin: string): string {
    return `${origin}/auth/callback`;
}

/** Respuesta de `oauth/start` → adónde redirigir y qué `state` guardar. null si falta algo o la URL no es del proveedor. */
export function authorizationFrom(provider: OAuthProvider, body: unknown): { url: string; state: string } | null {
    if (!isRecord(body) || !isRecord(body.data)) return null;
    const { authorizationUrl: url, state } = body.data;
    if (typeof url !== 'string' || typeof state !== 'string' || !state) return null;
    if (!URL.canParse(url) || new URL(url).origin !== AUTHORIZE_ORIGINS[provider]) return null;
    return { url, state };
}

export function backendErrorCode(body: unknown): string | null {
    return isRecord(body) && isRecord(body.error) && typeof body.error.code === 'string' ? body.error.code : null;
}

/** Clave de `oauth-errors.data.ts` para un rechazo de SyntroAuth. `status` o `body` null = no respondió o se cortó. */
export function oauthErrorFor(status: number | null, body: unknown): string {
    if (status === null || body === null || status === 429 || status >= 500) return 'oauth_unavailable';
    if (status === 400) return 'oauth_config';
    if (status === 401 && backendErrorCode(body) === 'OAUTH_STATE_INVALID') return 'oauth_state';
    return 'oauth';
}

export function encodeOAuthState(value: OAuthStateCookie): string {
    return Buffer.from(JSON.stringify(value)).toString('base64url');
}

export function decodeOAuthState(value: string | undefined): OAuthStateCookie | null {
    if (!value) return null;
    try {
        const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as Partial<OAuthStateCookie>;
        if (!isOAuthProvider(parsed.provider) || typeof parsed.state !== 'string' || !parsed.state) return null;
        return { provider: parsed.provider, state: parsed.state };
    } catch {
        return null;
    }
}

/** Comparación en tiempo constante. */
export function statesMatch(expected: string, received: string): boolean {
    const a = Buffer.from(expected);
    const b = Buffer.from(received);
    return a.length === b.length && timingSafeEqual(a, b);
}
