export type PasswordValidationResult = { valid: true } | { valid: false; errors: string[] };

/** El mismo mínimo que `PasswordPolicy.MinLength` del backend, que es quien decide. */
export const PASSWORD_MIN_LENGTH = 12;

export const PASSWORD_HINT = `Mínimo ${PASSWORD_MIN_LENGTH} caracteres.`;

/**
 * Why: avisa antes de cifrar y enviar lo que el backend rechazaría con `WEAK_PASSWORD`. Es solo para quien elige una
 * contraseña (registro, reset, invitación), nunca para el login. Las filtradas las frena el backend.
 */
export function validatePassword(password: string): PasswordValidationResult {
    if (password.trim().length === 0) {
        return { valid: false, errors: ['La contraseña no puede estar vacía'] };
    }
    if (password.length < PASSWORD_MIN_LENGTH) {
        return { valid: false, errors: [`La contraseña tiene que tener al menos ${PASSWORD_MIN_LENGTH} caracteres.`] };
    }
    return { valid: true };
}
