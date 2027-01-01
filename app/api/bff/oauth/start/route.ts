import { NextResponse, type NextRequest } from 'next/server';
import { callBackend, clientHeaders, readJson } from '@server/backend';
import { appOrigin } from '@server/config';
import { COOKIE, TTL_SECONDS, setCookie } from '@server/cookies';
import { redirectResponse } from '@server/redirect';
import {
    authorizationFrom,
    backendErrorCode,
    callbackUrl,
    encodeOAuthState,
    isOAuthProvider,
    oauthErrorFor,
} from '@server/oauth';

/**
 * Why: inicio de OAuth. SyntroAuth arma el flujo; acá su `state` se ata a este navegador con una cookie HttpOnly y se
 * redirige al proveedor. El `redirect_uri` sale de `APP_ORIGIN`, nunca del header Host.
 */
export async function GET(req: NextRequest) {
    const origin = appOrigin();
    const toLogin = (code: string) => redirectResponse(`/login?error=${code}`, 303);

    const provider = req.nextUrl.searchParams.get('provider')?.toLowerCase() ?? null;
    if (!origin || !isOAuthProvider(provider)) return toLogin('oauth_config');

    const backendRes = await callBackend('/api/auth/oauth/start', {
        method: 'POST',
        headers: { ...clientHeaders(req), 'content-type': 'application/json' },
        body: JSON.stringify({ provider, redirectUri: callbackUrl(origin) }),
    });
    const body = backendRes && (await readJson(backendRes));
    const authorization = backendRes?.ok ? authorizationFrom(provider, body) : null;
    if (!authorization) {
        const status = backendRes?.status ?? null;
        const code = backendErrorCode(body);
        console.warn('oauth/start', status, code);
        return toLogin(oauthErrorFor(status, code));
    }

    const res = NextResponse.redirect(authorization.url, 303);
    setCookie(res, COOKIE.oauth, encodeOAuthState({ provider, state: authorization.state }), TTL_SECONDS.oauth);
    return res;
}
