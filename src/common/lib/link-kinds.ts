/**
 * Why: los links del correo que llevan un token de un solo uso. Lo comparten el servidor (cookie del link, allowlist)
 * y el cliente (captura del fragmento), así que vive en un módulo sin `'use client'`.
 */
export const LINK_KINDS = ['reset', 'verify', 'mfa-disable', 'invite'] as const;

export type LinkKind = (typeof LINK_KINDS)[number];

export function isLinkKind(value: unknown): value is LinkKind {
    return typeof value === 'string' && (LINK_KINDS as readonly string[]).includes(value);
}
