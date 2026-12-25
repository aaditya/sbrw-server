import { Catch, HttpException, Logger, NotFoundException } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Request, Response } from 'express';
import { isDuplicateKey } from '../database/db.service.js';
import type { XmlTypeName } from '../xml/schema.generated.js';
import { marshal } from '../xml/xml.js';
import { compress } from './compress.js';
import { EngineError, EngineErrorCode } from './engine-error.js';
import { StatusReply, XML_CONTENT_TYPE } from './http.js';

/** Java answers a path it does not know below Engine.svc with an empty 200. */
export function answerUnmatched(request: Request, response: Response): void {
  const known = /^\/engine\.svc(\/|$)/i.test(request.originalUrl);
  if (known && ['GET', 'HEAD', 'POST', 'PUT'].includes(request.method)) {
    response.setHeader('Content-Type', XML_CONTENT_TYPE);
    response.status(200).end();
  } else {
    response.status(404).end();
  }
}

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('Http');

  catch(error: unknown, host: ArgumentsHost): void {
    const request = host.switchToHttp().getRequest<Request>();
    const response = host.switchToHttp().getResponse<Response>();
    if (error instanceof StatusReply) {
      this.send(request, response, error.status, error.typeName, error.value);
    } else if (error instanceof EngineError) {
      this.sendCode(request, response, error.code);
    } else if (error instanceof NotFoundException) {
      // Only Nest's handler for unmatched routes throws it; our own 404s are StatusReply.
      answerUnmatched(request, response);
    } else if (error instanceof HttpException && error.getStatus() < 500) {
      // The body parsers: too large, unknown encoding.
      response.status(error.getStatus()).end();
    } else {
      this.log(request, error);
      this.sendCode(request, response, EngineErrorCode.UnspecifiedError);
    }
  }

  private sendCode(request: Request, response: Response, code: EngineErrorCode): void {
    this.send(request, response, 503, 'EngineExceptionTrans', { ErrorCode: code, InnerException: { ErrorCode: code } });
  }

  private send(request: Request, response: Response, status: number, typeName?: XmlTypeName, value?: unknown): void {
    response.status(status);
    if (!typeName) {
      response.end();
      return;
    }
    response.setHeader('Content-Type', XML_CONTENT_TYPE);
    response.end(compress(request, response, marshal(typeName, value as never)));
  }

  /** Never the query string: it carries passwords. */
  private log(request: Request, error: unknown): void {
    const path = request.originalUrl.split('?')[0];
    if (isDuplicateKey(error)) {
      const { message } = error as { message?: string };
      // The message quotes the duplicate value, for example an email.
      this.logger.error(`${request.method} ${path}: duplicate key in index ${/index: (\S+)/.exec(message ?? '')?.[1]}`);
      return;
    }
    this.logger.error(`${request.method} ${path}`, error instanceof Error ? error.stack : String(error));
  }
}
