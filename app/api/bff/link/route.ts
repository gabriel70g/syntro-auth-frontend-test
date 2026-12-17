import type { NextRequest } from 'next/server';
import { COOKIE, TTL_SECONDS, encodeLink, setCookie } from '@server/cookies';
import { isSameOriginRequest } from '@server/csrf';
import { bffError, bffOk } from '@server/envelope';
import { MAX_LINK_BODY_BYTES, parseLinkCapture } from '@server/link-capture';

/**
 * Why: recibe el token del fragmento de un link del correo (E18) y lo guarda en la cookie HttpOnly del link, la misma
 * que escribe `proxy.ts` para los links con `?token=`. Desde acá el flujo es el de siempre: el proxy `/api/*` lo
 * inyecta en el pedido al backend. La respuesta no devuelve el token.
 * Same-origin obligatorio: si otro sitio pudiera escribir esta cookie, la persona aceptaría la invitación (o
 * resetearía la contraseña) de una cuenta ajena.
 */
export async function POST(req: NextRequest) {
    if (!isSameOriginRequest(req)) return bffError(403, 'CSRF_REJECTED', 'Pedido rechazado: el origen no está permitido.');

    const raw = await req.text();
    if (Buffer.byteLength(raw) > MAX_LINK_BODY_BYTES) {
        return bffError(413, 'PAYLOAD_TOO_LARGE', 'El pedido es demasiado grande.');
    }

    let body: unknown;
    try {
        body = JSON.parse(raw);
    } catch {
        return bffError(400, 'INVALID_REQUEST', 'El cuerpo del pedido no es JSON válido.');
    }

    const link = parseLinkCapture(body);
    if (!link) return bffError(400, 'INVALID_LINK', 'El enlace no es válido. Pedí uno nuevo.');

    const res = bffOk({ kind: link.kind });
    setCookie(res, COOKIE.link, encodeLink(link), TTL_SECONDS.link);
    return res;
}
