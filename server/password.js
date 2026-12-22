// Chooses a new admin password in the terminal, for when the old one is lost.
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { Auth } from './auth.js';
import { Store } from './store.js';

const quiet = new Writable({ write: (_chunk, _enc, done) => done() });
const lines = createInterface({ input: process.stdin, output: quiet, terminal: process.stdin.isTTY });
const answers = lines[Symbol.asyncIterator]();
const ask = async (question) => {
  process.stdout.write(question);
  const { value } = await answers.next();
  process.stdout.write('\n');
  return value ?? '';
};
lines.on('SIGINT', () => process.exit(130));

const password = await ask('New password (it stays hidden): ');
const again = await ask('Once more: ');
lines.close();
try {
  if (password !== again) throw new Error('The two passwords are different. Nothing was changed.');
  await new Auth(new Store().dir).setPassword(password);
  console.log('Password changed. Every device was signed out.');
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
