import assert from 'node:assert/strict';
import { randomInt } from 'node:crypto';
import { validPassword as clientValid, passwordRequirements as clientRequirements, passwordStrength, passwordGeneratorRules } from '../../../src/shared/password-policy.ts';
import { validPassword as serverValid, passwordRequirements as serverRequirements } from '../../src/lib/password-policy.ts';

assert.equal(clientRequirements, serverRequirements);
const cases = [
  ['', false], [null, false], [undefined, false], [42, false], [{}, false],
  ['Abcdefg1!', false], ['Abcdefgh1!', true],
  ['Abcdefghijk12', false], ['Abcdefghijkl12', true],
  ['abcdefghijk123456', false], ['ABCDEFGHIJK123456', false],
  ['Abcdefghijklmnop', false], ['1234567890123456', false],
  ['Абвгдежзийкл12', true], ['abcdefgh1 ', false],
  [`Aa1!${'x'.repeat(124)}`, true], [`Aa1!${'x'.repeat(125)}`, false],
  ...['\n', '\r', '\t', '\0', '\x7f'].map(control => [`Abcdefghijkl12${control}`, false]),
];
for (const [value, expected] of cases) {
  // Avoid including password material in assertion output.
  assert.equal(clientValid(value), expected, 'Unexpected frontend policy result');
  assert.equal(serverValid(value), expected, 'Unexpected backend policy result');
}
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
for (const length of [14, 15, 16, 20, 32, 128]) {
  for (let sample = 0; sample < 30; sample++) {
    const characters = ['A', 'a', '1'];
    while (characters.length < length) characters.push(alphabet[randomInt(alphabet.length)]);
    for (let index = characters.length - 1; index > 0; index--) {
      const other = randomInt(index + 1);
      [characters[index], characters[other]] = [characters[other], characters[index]];
    }
    const generated = characters.join('');
    assert.equal(clientValid(generated), true, 'Generated password rejected by frontend');
    assert.equal(serverValid(generated), true, 'Generated password rejected by backend');
    assert.equal(passwordStrength(generated), length >= 16 ? 3 : 2);
  }
}
assert.equal(passwordStrength(''), 0);
assert.equal(passwordStrength('short'), 1);
assert.equal(passwordStrength('Abcdefgh1!'), 2);
assert.equal(passwordStrength('abcdefghijklmn1!'), 3);
assert.match(passwordGeneratorRules, /minlength: 16/);
assert.match(passwordGeneratorRules, /maxlength: 128/);
assert.match(passwordGeneratorRules, /required: lower; required: upper; required: digit/);
console.log('Password policy: boundary cases and 180 generated samples passed (frontend/backend parity).');
