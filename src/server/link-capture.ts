import { isLinkKind } from '@common/lib/link-kinds';
import { uuidOrNull } from '@server/config';
import { isRecord } from '@server/envelope';
import type { LinkToken } from '@server/cookies';

/**
 * Why: desde E18 el token de los links del correo viene en el fragmento (`#token=…`), que el navegador no manda al
 * servidor. La página lo lee y lo entrega acá una sola vez; lo que no tiene la forma de un token se rechaza antes de
 * escribir la cookie. Mismo tope que la rama de la query en `proxy.ts`.
 */

export const MAX_LINK_TOKEN_LENGTH = 2048;
export const MAX_LINK_BODY_BYTES = 4096;

/** Los tokens del backend son hex o base64url: caracteres no reservados de una URL, sin espacios ni controles. */
const TOKEN_SHAPE = /^[A-Za-z0-9._~-]+$/;

export function parseLinkCapture(body: unknown): LinkToken | null {
    if (!isRecord(body) || !isLinkKind(body.kind) || typeof body.token !== 'string') return null;
    const token = body.token.trim();
    if (!token || token.length > MAX_LINK_TOKEN_LENGTH || !TOKEN_SHAPE.test(token)) return null;
    const tenantId = typeof body.tenantId === 'string' ? uuidOrNull(body.tenantId) : null;
    return { kind: body.kind, token, tenantId };
}
