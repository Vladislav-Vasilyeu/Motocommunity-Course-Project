export const passwordRequirements = 'Пароль: 10–128 символов с буквой, цифрой и спецсимволом или 14–128 символов со строчными, прописными буквами и цифрами';
// Generator hints use the longer branch; validation still accepts both branches.
export const passwordGeneratorRules = 'minlength: 16; maxlength: 128; required: lower; required: upper; required: digit;';
export function validPassword(value: unknown): value is string {
  if (typeof value !== 'string' || value.length < 10 || value.length > 128 || /[\u0000-\u001f\u007f]/.test(value)) return false;
  if (!/\p{L}/u.test(value) || !/[0-9]/.test(value)) return false;
  return /[\p{P}\p{S}]/u.test(value) || (value.length >= 14 && /\p{Ll}/u.test(value) && /\p{Lu}/u.test(value));
}

export function passwordStrength(value: string): 0 | 1 | 2 | 3 {
  if (!value) return 0;
  if (!validPassword(value)) return 1;
  return value.length >= 16 ? 3 : 2;
}
