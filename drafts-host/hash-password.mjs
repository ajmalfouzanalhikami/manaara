/* Prints the value for DRAFTS_PASSWORD_HASH from a password on stdin, so the
   password itself never has to be typed into a file, a message or a command
   line. Run it in an environment that has WebCrypto (node 18+). */
import { hashPassword } from './lib/session.mjs';

let input = '';
for await (const chunk of process.stdin) input += chunk;
const password = input.replace(/\r?\n$/, '');
if (password.length < 12) {
  console.error('refusing: use at least 12 characters');
  process.exit(1);
}
console.log(await hashPassword(password));
