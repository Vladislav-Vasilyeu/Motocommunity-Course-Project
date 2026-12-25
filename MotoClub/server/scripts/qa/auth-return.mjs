import assert from 'node:assert/strict';
import { safeReturnTo } from '../../../src/shared/auth-return.ts';

for (const value of ['https://example.com', '//example.com', '/\\example.com', '/login', '/register?returnTo=/', '/logout', '/\n/evil', null, '']) {
  assert.equal(safeReturnTo(value), '/');
}
assert.equal(safeReturnTo('/posts/abc?comments=1#reply'), '/posts/abc?comments=1#reply');
assert.equal(safeReturnTo('/saved?search=test'), '/saved?search=test');
console.log('PASS: internal authentication return paths and unsafe redirect rejection');
