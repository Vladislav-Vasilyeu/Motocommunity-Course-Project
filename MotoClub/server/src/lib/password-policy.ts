export const passwordRequirements = 'Пароль: 10–128 символов с буквой, цифрой и спецсимволом или 14–128 символов со строчными, прописными буквами и цифрами';
export function validPassword(value: unknown): value is string {
  if (typeof value !== 'string' || value.length < 10 || value.length > 128 || /[\u0000-\u001f\u007f]/.test(value)) return false;
  if (!/\p{L}/u.test(value) || !/[0-9]/.test(value)) return false;
  return /[\p{P}\p{S}]/u.test(value) || (value.length >= 14 && /\p{Ll}/u.test(value) && /\p{Lu}/u.test(value));
}
