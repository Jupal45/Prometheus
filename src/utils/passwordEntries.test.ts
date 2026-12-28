import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decodePasswordPayload,
  encodePasswordPayload,
  generateStrongPassword,
  isSafeHttpUrl,
  normalizeSafeUrl,
  parseImportedPasswordsFile,
  sanitizeCredentialFilename,
} from './passwordEntries.ts';

test('generateStrongPassword respects length and character sets', () => {
  const pwd = generateStrongPassword({ length: 24, uppercase: true, numbers: true, symbols: true });
  assert.equal(pwd.length, 24);
  assert.match(pwd, /[a-z]/);
  assert.match(pwd, /[A-Z]/);
  assert.match(pwd, /[0-9]/);
  assert.match(pwd, /[!@#$%^&*\-_+=?]/);

  const clamped = generateStrongPassword({ length: 3 });
  assert.equal(clamped.length, 8);
});

test('normalizeSafeUrl allows https/http and blocks unsafe schemes', () => {
  assert.equal(normalizeSafeUrl('ejemplo.com'), 'https://ejemplo.com/');
  assert.equal(normalizeSafeUrl('https://github.com/test'), 'https://github.com/test');
  assert.equal(normalizeSafeUrl('http://localhost:3000'), 'http://localhost:3000/');
  assert.equal(normalizeSafeUrl('javascript:alert(1)'), null);
  assert.equal(normalizeSafeUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(normalizeSafeUrl('vbscript:msgbox(1)'), null);
  assert.equal(normalizeSafeUrl('file:///etc/passwd'), null);
  assert.equal(isSafeHttpUrl('https://openai.com'), true);
  assert.equal(isSafeHttpUrl(''), false);
});

test('encodePasswordPayload and decodePasswordPayload round-trip cleanly', () => {
  const original = {
    title: 'Correo personal',
    username: 'hola@ejemplo.com',
    password: 'Clave!Segura#2026',
    url: 'https://correo.ejemplo.com',
    notes: 'Nota privada',
    category: 'personal' as const,
    updatedAt: 1700000000000,
  };
  const encoded = encodePasswordPayload(original);
  const decoded = decodePasswordPayload(encoded);
  assert.deepEqual(decoded, original);
});

test('sanitizeCredentialFilename produces safe .clave filenames', () => {
  assert.equal(sanitizeCredentialFilename('Mi Banco / Principal: 2026'), 'Mi_Banco_-_Principal-_2026.clave');
  assert.equal(sanitizeCredentialFilename('   '), 'clave.clave');
});

test('parseImportedPasswordsFile parses both JSON and CSV formats', () => {
  const jsonText = JSON.stringify([
    { title: 'GitHub', username: 'dev', password: 'secret', url: 'https://github.com', category: 'work' },
    { title: 'Vacia', username: '', password: '' },
  ]);
  const fromJson = parseImportedPasswordsFile('claves.json', jsonText);
  assert.equal(fromJson.length, 1);
  assert.equal(fromJson[0].title, 'GitHub');
  assert.equal(fromJson[0].category, 'work');

  const csvText = 'name,url,username,password,note\nCorreo,https://mail.test,ana@mail.test,"Pass,123!",Trabajo\n';
  const fromCsv = parseImportedPasswordsFile('browser.csv', csvText);
  assert.equal(fromCsv.length, 1);
  assert.equal(fromCsv[0].title, 'Correo');
  assert.equal(fromCsv[0].password, 'Pass,123!');
  assert.equal(fromCsv[0].notes, 'Trabajo');
});
