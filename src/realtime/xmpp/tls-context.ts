import { constants, createPrivateKey, randomBytes, X509Certificate } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { join } from 'node:path';
import { createSecureContext } from 'node:tls';
import type { SecureContext } from 'node:tls';
import { generate } from 'selfsigned';

const CERTIFICATE_YEARS = 10;

export async function loadTlsContext(dataDir: string, host: string, now: () => number): Promise<SecureContext> {
  await mkdir(dataDir, { recursive: true });
  const keyFile = join(dataDir, 'xmpp-key.pem');
  const certFile = join(dataDir, 'xmpp-cert.pem');
  const stored = await readPair(keyFile, certFile);
  if (stored) {
    return contextFor(stored.key, stored.cert);
  }
  const made = await makePair(host, now());
  await writeWhole(keyFile, made.key, 0o600);
  await writeWhole(certFile, made.cert, 0o644);
  return contextFor(made.key, made.cert);
}

// The game client is from 2010: TLS 1.0 with a CBC cipher.
function contextFor(key: string, cert: string): SecureContext {
  return createSecureContext({
    key,
    cert,
    minVersion: 'TLSv1',
    ciphers: 'ALL:!aNULL:!eNULL:!EXPORT:@SECLEVEL=0',
    // OpenSSL puts an empty record before each CBC record of TLS 1.0, and the client cannot read split records
    // (Openfire was started with jsse.enableCBCProtection=false for it).
    secureOptions: constants.SSL_OP_DONT_INSERT_EMPTY_FRAGMENTS,
  });
}

// Null if a file is missing or the two are not a usable pair.
async function readPair(keyFile: string, certFile: string): Promise<{ key: string; cert: string } | null> {
  try {
    const key = await readFile(keyFile, 'utf8');
    const cert = await readFile(certFile, 'utf8');
    return new X509Certificate(cert).checkPrivateKey(createPrivateKey(key)) ? { key, cert } : null;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? '';
    // A file that exists but cannot be read is the operator's to fix; it is not replaced.
    if (code === 'ENOENT' || code.startsWith('ERR_')) {
      return null;
    }
    throw error;
  }
}

async function makePair(host: string, now: number): Promise<{ key: string; cert: string }> {
  const notAfter = new Date(now);
  notAfter.setUTCFullYear(notAfter.getUTCFullYear() + CERTIFICATE_YEARS);
  const made = await generate([{ name: 'commonName', value: host }], {
    algorithm: 'sha256',
    keySize: 2048,
    notBeforeDate: new Date(now),
    notAfterDate: notAfter,
    extensions: [
      { name: 'basicConstraints', cA: false, critical: true },
      // keyEncipherment is what the RSA key exchange of old clients needs.
      { name: 'keyUsage', digitalSignature: true, keyEncipherment: true, critical: true },
      { name: 'extKeyUsage', serverAuth: true },
      { name: 'subjectAltName', altNames: [isIP(host) ? { type: 7, ip: host } : { type: 2, value: host }] },
    ],
  });
  return { key: made.private, cert: made.cert };
}

// Written to a temporary name first, so a stopped start-up never leaves half a file.
async function writeWhole(file: string, content: string, mode: number): Promise<void> {
  const temporary = `${file}.${randomBytes(6).toString('hex')}.tmp`;
  await writeFile(temporary, content, { mode, flag: 'wx' });
  await rename(temporary, file);
}
