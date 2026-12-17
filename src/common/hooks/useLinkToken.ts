'use client';

import { useEffect, useRef, useState } from 'react';
import { postBffLink } from '@common/api/clients/link.http.client';
import type { LinkKind } from '@common/lib/link-kinds';

/** checking: leyendo el link · ready: el BFF tiene el token en su cookie · missing: no hay token que usar. */
export type LinkTokenState = 'checking' | 'ready' | 'missing';

/**
 * Why: desde E18 el token de los links del correo viene en el fragmento (`#token=…&tenantId=…`), que el servidor
 * nunca ve. Este hook es el único código de página que lo toca, y solo el tiempo justo:
 * 1. lo lee de `location.hash` y saca el fragmento de la URL antes de cualquier otra cosa (historial, copiar el link);
 * 2. lo entrega a `/api/bff/link`, que lo guarda en la cookie HttpOnly del link;
 * 3. no lo guarda en el estado de React ni en ningún storage: queda en una variable local que se descarta.
 * Sin fragmento, vale la cookie que ya hubiera (link con `?token=`, o la página recargada): `hasCookie`, que el
 * servidor calcula en `page.tsx`.
 */
export function useLinkToken(kind: LinkKind, hasCookie: boolean): LinkTokenState {
    const [state, setState] = useState<LinkTokenState>('checking');
    const started = useRef(false);

    useEffect(() => {
        // En desarrollo React monta dos veces: la segunda vez el fragmento ya no está y sin esto daría «missing».
        if (!started.current) {
            started.current = true;
            void captureFromFragment(kind, hasCookie).then(setState);
        }

        // Abrir el link con la página ya abierta en la misma pestaña cambia solo el fragmento: no recarga ni remonta.
        const onHashChange = () => {
            if (!new URLSearchParams(window.location.hash.slice(1)).get('token')) return;
            setState('checking');
            void captureFromFragment(kind, hasCookie).then(setState);
        };
        window.addEventListener('hashchange', onHashChange);
        return () => window.removeEventListener('hashchange', onHashChange);
    }, [kind, hasCookie]);

    return state;
}

/** Lee y limpia el fragmento antes del primer `await`: la URL deja de tener el token en el mismo tick. */
async function captureFromFragment(kind: LinkKind, hasCookie: boolean): Promise<LinkTokenState> {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const token = params.get('token')?.trim() ?? '';
    const tenantId = params.get('tenantId');

    if (window.location.hash) {
        window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    }

    if (!token) return hasCookie ? 'ready' : 'missing';
    return (await postBffLink({ kind, token, tenantId })) ? 'ready' : 'missing';
}
