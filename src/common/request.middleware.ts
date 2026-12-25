import express from 'express';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

/** Connection: close as the Java server sends it, and runs of slashes in the path made one. */
function normalise(request: Request, response: Response, next: NextFunction): void {
  response.setHeader('Connection', 'close');
  const query = request.url.indexOf('?');
  const end = query < 0 ? request.url.length : query;
  request.url = request.url.slice(0, end).replace(/\/{2,}/g, '/') + request.url.slice(end);
  request.originalUrl = request.url;
  next();
}

export const requestMiddleware: RequestHandler[] = [
  normalise,
  // Every body stays text. One limit for all: the game may label XML as a form.
  express.text({ type: () => true, limit: '1mb' }),
];
