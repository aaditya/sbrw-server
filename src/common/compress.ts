import { gzipSync } from 'node:zlib';
import type { Request, Response } from 'express';

const FROM_LENGTH = 1024;

/** The bytes to send for a text: gzipped, with the header set, if it is long and the client takes it. */
export function compress(request: Request, response: Response, text: string): Buffer {
  if (text.length < FROM_LENGTH || !/\bgzip\b/.test(request.headers['accept-encoding'] ?? '')) {
    return Buffer.from(text);
  }
  response.setHeader('Content-Encoding', 'gzip');
  return gzipSync(text);
}
