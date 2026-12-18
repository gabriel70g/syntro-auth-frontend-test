'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { postAuthMfaDisableConfirm } from '@common/api/clients/mfa.http.client';
import { mapUnknownToErrorMessage } from '@common/api/mappers/error-message.mapper';
import { useLinkToken } from '@common/hooks/useLinkToken';

type Phase = 'loading' | 'ok' | 'error';

/**
 * Why: Consume el token del correo (sin JWT); confirma baja de 2FA en el API. El token queda en una cookie HttpOnly
 * del BFF: lo pasa el proxy si vino en la query, o `useLinkToken` si vino en el fragmento (E18). `hasToken` dice si
 * la cookie ya estaba.
 */
export function MfaDisableConfirmScreen({ hasToken }: { hasToken: boolean }) {
    const router = useRouter();
    const link = useLinkToken('mfa-disable', hasToken);
    const [flowPhase, setPhase] = useState<Phase>('loading');
    const [flowMessage, setMessage] = useState('');
    // Sin token no hay nada que confirmar: se deriva del link, no se copia a otro estado.
    const phase: Phase = link === 'missing' ? 'error' : flowPhase;
    const message = link === 'missing' ? 'Enlace inválido: falta el token.' : flowMessage;

    useEffect(() => {
        if (link !== 'ready') return;
        let alive = true;
        void (async () => {
            const { ok, body } = await postAuthMfaDisableConfirm();
            if (!alive) return;
            if (ok) {
                setPhase('ok');
                setMessage('2FA desactivado correctamente.');
                return;
            }
            setPhase('error');
            setMessage(mapUnknownToErrorMessage(body, 'No se pudo confirmar. El enlace puede haber vencido o ya se usó.'));
        })();
        return () => {
            alive = false;
        };
    }, [link]);

    return (
        <div
            style={{
                minHeight: '100vh',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'linear-gradient(135deg, var(--color-surface-bg-from) 0%, var(--color-surface-bg-to) 100%)',
                color: 'var(--color-text-strong)',
                padding: '1.5rem',
            }}
        >
            <div
                style={{
                    maxWidth: '420px',
                    width: '100%',
                    background: 'var(--color-surface-card-strong)',
                    border: '1px solid var(--color-border-soft)',
                    borderRadius: '16px',
                    padding: '2rem',
                    textAlign: 'center',
                }}
            >
                {phase === 'loading' && <p style={{ color: 'var(--color-text-muted)' }}>Confirmando…</p>}
                {phase === 'ok' && (
                    <>
                        <p style={{ color: 'var(--color-ok-fg)', marginBottom: '1.25rem' }}>{message}</p>
                        <button
                            type="button"
                            onClick={() => router.push('/login')}
                            style={{
                                width: '100%',
                                padding: '0.875rem',
                                borderRadius: '8px',
                                border: 'none',
                                fontWeight: 700,
                                background: 'var(--color-action-from)',
                                color: '#fff',
                                cursor: 'pointer',
                            }}
                        >
                            Ir al inicio de sesión
                        </button>
                    </>
                )}
                {phase === 'error' && (
                    <>
                        <p style={{ color: 'var(--color-danger-fg)', marginBottom: '1.25rem' }}>{message}</p>
                        <button
                            type="button"
                            onClick={() => router.push('/settings/security/mfa')}
                            style={{
                                width: '100%',
                                padding: '0.875rem',
                                borderRadius: '8px',
                                border: 'none',
                                fontWeight: 700,
                                background: 'var(--color-surface-raised)',
                                color: 'var(--color-text-strong)',
                                cursor: 'pointer',
                            }}
                        >
                            Volver a seguridad
                        </button>
                    </>
                )}
            </div>
        </div>
    );
}
