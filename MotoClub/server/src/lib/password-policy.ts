export const passwordRequirements = 'Пароль: 10–128 символов, минимум одна буква, цифра и специальный символ';
export function validPassword(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 10 && value.length <= 128 && /\p{L}/u.test(value) && /[0-9]/.test(value) && /[\p{P}\p{S}]/u.test(value) && !/[\u0000-\u001f\u007f]/.test(value);
}
