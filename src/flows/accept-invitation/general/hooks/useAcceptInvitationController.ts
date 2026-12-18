'use client';

import { useCallback, useState } from 'react';
import { postAcceptInvitation } from '@common/api/clients/invitation.http.client';
import { mapAcceptInvitationResponse } from '@common/api/mappers/invitation.mapper';
import { encryptPassword } from '@common/lib/crypto';
import { validatePassword } from '@common/lib/password-validation';

/**
 * Why: la persona invitada elige su contraseña. El token del link lo agrega el BFF desde su cookie; la contraseña va
 * cifrada como en login y reset.
 */
export function useAcceptInvitationController(hasToken: boolean) {
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState(false);

    const handleSubmit = useCallback(
        async (e: React.FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            setError('');

            if (!hasToken) {
                setError('El enlace no es válido o venció. Pídele a quien te invitó que te envíe uno nuevo.');
                return;
            }
            if (password !== confirmPassword) {
                setError('Las contraseñas no coinciden');
                return;
            }
            const pwd = validatePassword(password);
            if (!pwd.valid) {
                setError(pwd.errors.join(', '));
                return;
            }

            setIsLoading(true);
            try {
                const enc = await encryptPassword(password);
                const http = await postAcceptInvitation({ password: enc });
                const outcome = mapAcceptInvitationResponse(http.ok, http.body);
                if (outcome.kind === 'error') {
                    setError(outcome.message);
                    return;
                }
                setSuccess(true);
            } catch {
                setError('Error inesperado. Intenta nuevamente.');
            } finally {
                setIsLoading(false);
            }
        },
        [hasToken, password, confirmPassword],
    );

    return { password, setPassword, confirmPassword, setConfirmPassword, isLoading, error, success, handleSubmit };
}
