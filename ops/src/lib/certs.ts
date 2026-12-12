import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/**
 * A throw-away certificate authority and a server certificate it signed for `127.0.0.1` / `localhost`, made with the
 * `openssl` command line. Used to stand in for a hosted database's TLS: `DATABASE_SSL=verify` can be proved with the
 * right CA (connects) and with some other CA (refuses). Nothing here is ever stored in the repository.
 */
export interface TestPki {
  /** The CA that signed `server.cert`: what an owner pastes into `DATABASE_SSL_CA`. */
  caPem: string;
  /** A CA that signed nothing here: the wrong certificate for `DATABASE_SSL_CA`. */
  otherCaPem: string;
  server: { key: string; cert: string };
  cleanup(): Promise<void>;
}

async function openssl(args: string[], cwd: string): Promise<void> {
  try {
    await run('openssl', args, { cwd });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `openssl ${args[0] ?? ''} failed (the TLS scenarios need the openssl command): ${detail}`,
      { cause: error },
    );
  }
}

async function makeCa(dir: string, name: string): Promise<void> {
  await openssl(
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '2',
      '-keyout',
      `${name}.key`,
      '-out',
      `${name}.pem`,
      '-subj',
      `/CN=Reindeer Ops ${name}`,
      '-addext',
      'basicConstraints=critical,CA:TRUE',
      '-addext',
      'keyUsage=critical,keyCertSign,cRLSign',
    ],
    dir,
  );
}

export async function createTestPki(): Promise<TestPki> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'reindeer-ops-pki-'));
  try {
    await makeCa(dir, 'ca');
    await makeCa(dir, 'other');
    await writeFile(
      path.join(dir, 'server.ext'),
      'subjectAltName=DNS:localhost,IP:127.0.0.1\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n',
    );
    await openssl(
      [
        'req',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-keyout',
        'server.key',
        '-out',
        'server.csr',
        '-subj',
        '/CN=localhost',
      ],
      dir,
    );
    await openssl(
      [
        'x509',
        '-req',
        '-in',
        'server.csr',
        '-CA',
        'ca.pem',
        '-CAkey',
        'ca.key',
        '-CAcreateserial',
        '-out',
        'server.pem',
        '-days',
        '2',
        '-extfile',
        'server.ext',
      ],
      dir,
    );
    const read = (file: string): Promise<string> => readFile(path.join(dir, file), 'utf8');
    return {
      caPem: await read('ca.pem'),
      otherCaPem: await read('other.pem'),
      server: { key: await read('server.key'), cert: await read('server.pem') },
      cleanup: () => rm(dir, { recursive: true, force: true }),
    };
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
}
