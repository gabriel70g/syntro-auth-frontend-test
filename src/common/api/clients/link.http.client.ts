import { bffFetch } from '@common/api/clients/http.helpers';
import type { LinkKind } from '@common/lib/link-kinds';

/** Why: entrega al BFF el token del fragmento del link; el BFF lo guarda en una cookie HttpOnly y no lo devuelve. */
export async function postBffLink(link: { kind: LinkKind; token: string; tenantId: string | null }): Promise<boolean> {
    const res = await bffFetch('/api/bff/link', { method: 'POST', body: JSON.stringify(link) });
    return res.ok;
}
