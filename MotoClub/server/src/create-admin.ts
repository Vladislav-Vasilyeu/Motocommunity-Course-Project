import './load-env.js';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { stdin, stdout } from 'node:process';
import { prisma } from './db/client.js';
import { hashPassword, verifyPassword } from './lib/auth.js';

class AdminInputError extends Error {}

async function prompt(label: string, hidden = false) {
  if (!stdin.isTTY || !stdout.isTTY) throw new AdminInputError('Задайте ADMIN_EMAIL, ADMIN_NAME и ADMIN_PASSWORD либо используйте интерактивный терминал.');
  let muted = false;
  const output = new Writable({ write(chunk, _encoding, done) { if (!muted) stdout.write(chunk); done(); } });
  const input = createInterface({ input: stdin, output, terminal: true });
  try {
    stdout.write(label);
    muted = hidden;
    const answer = await input.question('');
    if (hidden) stdout.write('\n');
    return answer;
  } finally { muted = true; input.close(); }
}

async function main() {
  const email = (process.env.ADMIN_EMAIL ?? await prompt('Email администратора: ')).trim().toLowerCase();
  const displayName = (process.env.ADMIN_NAME ?? await prompt('Имя администратора: ')).trim();
  const password = process.env.ADMIN_PASSWORD ?? await prompt('Пароль (ввод скрыт): ', true);
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) throw new AdminInputError('Укажите корректный email (до 254 символов).');
  if (displayName.length < 2 || displayName.length > 60) throw new AdminInputError('Имя должно содержать от 2 до 60 символов.');
  if (password.length < 10 || password.length > 128) throw new AdminInputError('Пароль должен содержать от 10 до 128 символов.');
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    if (existing.isBlocked || !existing.passwordHash || !await verifyPassword(password, existing.passwordHash)) {
      throw new AdminInputError('Аккаунт уже существует: для повышения прав нужен его действующий пароль; заблокированные аккаунты не изменяются.');
    }
    await prisma.user.update({ where: { id: existing.id }, data: { role: 'ADMIN' } });
    console.log('Права администратора назначены существующему аккаунту. ID и пароль сохранены.');
  } else {
    await prisma.user.create({ data: { email, displayName, passwordHash: await hashPassword(password), role: 'ADMIN', profile: { create: {} } } });
    console.log('Аккаунт администратора создан.');
  }
}

try { await main(); }
catch (error) {
  // Do not print database connection strings or credentials from driver errors.
  console.error(error instanceof AdminInputError ? error.message : 'Не удалось создать администратора. Проверьте доступность БД и применённые миграции.');
  process.exitCode = 1;
} finally { await prisma.$disconnect(); }
