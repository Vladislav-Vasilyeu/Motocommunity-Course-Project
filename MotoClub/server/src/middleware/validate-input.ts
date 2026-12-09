import type { RequestHandler } from 'express';

const textFields = new Set(['name','title','content','description','bio','city','ridingStyle','make','model','reason','note','location','email','displayName','password','currentPassword','confirmPassword','token','startsAt','date','visibility','status','condition','category','label']);
const invalidControls = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

/** Basic JSON shape/type bounds; domain handlers enforce their field-specific rules. */
export const validateInput: RequestHandler = (request, response, next) => {
  if (!['POST','PATCH','PUT'].includes(request.method) || !request.is('application/json')) { next(); return; }
  let count = 0;
  function valid(value: unknown, depth = 0): boolean {
    if (++count > 3000 || depth > 12) return false;
    if (typeof value === 'string') return value.length <= 20000 && !invalidControls.test(value);
    if (Array.isArray(value)) return value.length <= 200 && value.every(item => valid(item, depth + 1));
    if (value && typeof value === 'object') return Object.entries(value).every(([key, item]) => key.length <= 100 && !invalidControls.test(key) && (!textFields.has(key) || typeof item === 'string') && valid(item, depth + 1));
    return value == null || typeof value === 'boolean' || typeof value === 'number' && Number.isFinite(value);
  }
  const body: unknown = request.body;
  if (!body || typeof body !== 'object' || Array.isArray(body) || !valid(body)) {
    response.status(400).json({ error: { code:'INVALID_BODY', message:'Проверьте типы, длину и формат полей формы' } }); return;
  }
  next();
};
