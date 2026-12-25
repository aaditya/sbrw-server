import type { Socket } from 'node:net';
import express from 'express';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

const MAX_BODY_BYTES = 1024 * 1024;
const MAX_STRANGER_BODY_BYTES = 64 * MAX_BODY_BYTES;

/** Connection: close as the Java server sends it, and runs of slashes in the path made one. */
function normalise(request: Request, response: Response, next: NextFunction): void {
  response.setHeader('Connection', 'close');
  const query = request.url.indexOf('?');
  const end = query < 0 ? request.url.length : query;
  request.url = request.url.slice(0, end).replace(/\/{2,}/g, '/') + request.url.slice(end);
  request.originalUrl = request.url;
  next();
}

/** The most a body may take in memory once it is read: compressed and chunked ones say nothing about that. */
function bodyBytes(request: Request): number {
  const chunked = request.headers['transfer-encoding'] !== undefined;
  const declared = Number(request.headers['content-length'] ?? 0);
  if (!chunked && declared === 0) {
    return 0;
  }
  const encoding = request.headers['content-encoding']?.toLowerCase() ?? 'identity';
  return chunked || encoding !== 'identity' ? MAX_BODY_BYTES : Math.min(declared, MAX_BODY_BYTES);
}

/** Answers 503 to a new body while those of strangers' unfinished requests would hold too much memory. */
function limitUnfinishedBodies(hasSession: (request: Request) => boolean): RequestHandler {
  let held = 0;
  // By connection: a request that came behind another one never gets its response closed.
  const releases = new WeakMap<Socket, Set<() => void>>();
  const releasesOf = (socket: Socket): Set<() => void> => {
    let set = releases.get(socket);
    if (!set) {
      const created = new Set<() => void>();
      socket.once('close', () => created.forEach((release) => release()));
      releases.set(socket, created);
      set = created;
    }
    return set;
  };

  return (request, response, next) => {
    const bytes = bodyBytes(request);
    if (bytes === 0 || hasSession(request)) {
      next();
      return;
    }
    if (held + bytes > MAX_STRANGER_BODY_BYTES) {
      response.status(503).end();
      return;
    }
    held += bytes;
    const pending = releasesOf(request.socket);
    const release = (): void => {
      if (pending.delete(release)) {
        held -= bytes;
      }
    };
    pending.add(release);
    // Finished, failed or aborted.
    response.once('close', release);
    next();
  };
}

export function requestMiddleware(hasSession: (request: Request) => boolean): RequestHandler[] {
  return [
    normalise,
    limitUnfinishedBodies(hasSession),
    // Every body stays text. One limit for all: the game may label XML as a form.
    express.text({ type: () => true, limit: MAX_BODY_BYTES }),
  ];
}
