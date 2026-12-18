import { mapUnknownToErrorMessage } from '@common/api/mappers/error-message.mapper';
import { isRecord } from '@common/api/mappers/json-guards';

export type AcceptInvitationOutcome = { kind: 'success' } | { kind: 'error'; message: string };

const LINK_UNUSABLE =
    'El enlace no es válido, venció o ya se usó. Pídele a quien te invitó que te envíe una invitación nueva.';

function errorCode(body: unknown): string | null {
    return isRecord(body) && isRecord(body.error) && typeof body.error.code === 'string' ? body.error.code : null;
}

/**
 * Why: el backend responde el mismo `INVALID_TOKEN` para todo link que no sirve (vencido, usado, reemplazado, cuenta
 * ya activa), a propósito: la pantalla tampoco distingue.
 */
export function mapAcceptInvitationResponse(httpOk: boolean, body: unknown): AcceptInvitationOutcome {
    if (httpOk && isRecord(body) && body.success === true) return { kind: 'success' };

    switch (errorCode(body)) {
        // La cuenta ya quedó activa; lo que falta es la fila del rastro en el backend (G1). Reintentar con el mismo
        // link daría INVALID_TOKEN: para la persona, terminó.
        case 'AUDIT_UNAVAILABLE':
            return { kind: 'success' };
        case 'INVALID_TOKEN':
        case 'LINK_TOKEN_MISSING':
            return { kind: 'error', message: LINK_UNUSABLE };
        case 'INVITATIONS_UNAVAILABLE':
            return { kind: 'error', message: 'No pudimos completar la activación en este momento. Intenta de nuevo en unos minutos.' };
        default:
            return { kind: 'error', message: mapUnknownToErrorMessage(body, 'No se pudo activar la cuenta.') };
    }
}
