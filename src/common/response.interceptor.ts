import { StreamableFile } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import type { Request, Response } from 'express';
import { map } from 'rxjs';
import type { Observable } from 'rxjs';
import { marshal } from '../xml/xml.js';
import { compress } from './compress.js';
import { RESPONSE_KIND } from './http.js';
import type { ResponseKind } from './http.js';

/** Turns what an Xml, Html or Json handler returns into the bytes of the answer. */
export class ResponseInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const kind: ResponseKind | undefined = Reflect.getMetadata(RESPONSE_KIND, context.getHandler());
    if (!kind) {
      return next.handle();
    }
    const http = context.switchToHttp();
    const response = http.getResponse<Response>();
    return next.handle().pipe(
      map((value: unknown) => {
        if (kind.typeName && (value === null || value === undefined)) {
          response.status(204);
          return undefined;
        }
        response.setHeader('Content-Type', kind.contentType);
        const bytes = compress(http.getRequest<Request>(), response, toText(kind, value));
        // A plain Buffer would be sent by Nest as JSON.
        return new StreamableFile(bytes);
      }),
    );
  }
}

function toText(kind: ResponseKind, value: unknown): string {
  if (kind.json) {
    return JSON.stringify(value ?? null);
  }
  if (kind.typeName) {
    return marshal(kind.typeName, value as never);
  }
  return (value as string | null | undefined) ?? '';
}
