import { bffFetch, type HttpResult } from '@common/api/clients/http.helpers';

/**
 * Why: activa la cuenta invitada con la contraseña elegida (cifrada como en login). El token del link lo agrega el BFF
 * desde su cookie.
 */
export function postAcceptInvitation(body: { password: string }): Promise<HttpResult> {
    return bffFetch('/api/auth/invitations/accept', { method: 'POST', body: JSON.stringify(body) });
}
