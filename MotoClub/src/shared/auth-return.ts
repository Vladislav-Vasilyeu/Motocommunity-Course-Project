/** Only route within this application; never navigate to a supplied external origin. */
export function safeReturnTo(value: unknown): string {
  if (typeof value !== 'string' || value.length > 2000 || !value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(value)) return '/'
  try {
    const url = new URL(value, 'https://motoclub.invalid')
    if (url.origin !== 'https://motoclub.invalid' || /^\/(login|register|logout)\/?$/i.test(url.pathname)) return '/'
    return url.pathname + url.search + url.hash
  } catch { return '/' }
}
