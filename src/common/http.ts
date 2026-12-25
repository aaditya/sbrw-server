import { applyDecorators, createParamDecorator, HttpCode, SetMetadata } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { XmlTypeName } from '../xml/schema.generated.js';
import { unmarshal } from '../xml/xml.js';

export const RESPONSE_KIND = 'sbrw:response';

export interface ResponseKind {
  readonly contentType: string;
  /** Marshal the returned value as this type; without it the value is already text. */
  readonly typeName?: XmlTypeName;
  readonly json?: boolean;
}

export const XML_CONTENT_TYPE = 'application/xml;charset=utf-8';

function answers(kind: ResponseKind): MethodDecorator {
  // Java answers 200 to a POST, Nest would answer 201.
  return applyDecorators(SetMetadata(RESPONSE_KIND, kind), HttpCode(200));
}

export function Xml(typeName?: XmlTypeName): MethodDecorator {
  return answers({ contentType: XML_CONTENT_TYPE, typeName });
}

export function Html(): MethodDecorator {
  return answers({ contentType: 'text/html;charset=utf-8' });
}

export function Json(): MethodDecorator {
  return answers({ contentType: 'application/json', json: true });
}

/** Thrown to answer with another status and body. */
export class StatusReply extends Error {
  override readonly name = 'StatusReply';

  constructor(
    readonly status: number,
    readonly typeName?: XmlTypeName,
    readonly value?: unknown,
  ) {
    super(`Status ${status}`);
  }
}

const request = (context: ExecutionContext): Request => context.switchToHttp().getRequest<Request>();

/** The parsers leave every body as text, whatever its content type, as Java's InputStream does. */
const bodyText = (context: ExecutionContext): string => {
  const body: unknown = request(context).body;
  return typeof body === 'string' ? body : '';
};

/** The first value of a query parameter. */
const queryValue = (context: ExecutionContext, name: string): string | null =>
  new URL(request(context).originalUrl, 'http://localhost').searchParams.get(name);

/** As JAX-RS converts a Long: what is no number is 404. */
function toWhole(value: string): number {
  if (!/^[+-]?\d+$/.test(value)) {
    throw new StatusReply(404);
  }
  return Number(value);
}

const xmlBody = createParamDecorator((typeName: XmlTypeName, context) => unmarshal(typeName, bodyText(context)));
export function XmlBody(typeName: XmlTypeName): ParameterDecorator {
  return xmlBody(typeName);
}

const textBody = createParamDecorator((_: unknown, context) => bodyText(context));
export function TextBody(): ParameterDecorator {
  return textBody();
}

const queryInt = createParamDecorator((name: string, context) => {
  const value = queryValue(context, name);
  return value === null ? null : toWhole(value);
});
export function QueryInt(name: string): ParameterDecorator {
  return queryInt(name);
}

const pathInt = createParamDecorator((name: string, context) => {
  const value = request(context).params[name];
  return value === undefined ? null : toWhole(String(value));
});
export function PathInt(name: string): ParameterDecorator {
  return pathInt(name);
}

const queryText = createParamDecorator((name: string, context) => queryValue(context, name));
export function QueryText(name: string): ParameterDecorator {
  return queryText(name);
}

const formText = createParamDecorator((name: string, context) =>
  request(context).is('application/x-www-form-urlencoded')
    ? new URLSearchParams(bodyText(context)).get(name)
    : null,
);
export function FormText(name: string): ParameterDecorator {
  return formText(name);
}
