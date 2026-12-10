/* eslint-disable no-console */
import { hashPassword, MAX_PASSWORD_LENGTH } from './password';

/**
 * Prints a scrypt hash for BOOTSTRAP_TEACHER_PASSWORD_HASH so no plaintext password has to be stored in
 * a hosting dashboard.   npm run teacher:hash -w @reindeer/server
 * Interactive (hidden prompt, asked twice) or piped:  printf '%s' 'secret' | npm run teacher:hash -w @reindeer/server
 */

function promptHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    process.stderr.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let value = '';
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n' || ch === '\u0004') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off('data', onData);
          process.stderr.write('\n');
          resolve(value);
          return;
        }
        if (ch === '\u0003') process.exit(130);
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks)
    .toString('utf8')
    .replace(/\r?\n$/, '');
}

async function main(): Promise<void> {
  let password: string;
  if (process.stdin.isTTY) {
    password = await promptHidden('New teacher password: ');
    const again = await promptHidden('Repeat password:      ');
    if (password !== again) {
      console.error('Passwords do not match.');
      process.exit(1);
    }
  } else {
    password = await readStdin();
  }
  if (password.length < 10 || password.length > MAX_PASSWORD_LENGTH) {
    console.error(`Password must be 10–${MAX_PASSWORD_LENGTH} characters.`);
    process.exit(1);
  }
  console.log(await hashPassword(password));
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
