import { randomBytes } from 'node:crypto';
import type { Socket } from 'node:net';
import { StringDecoder } from 'node:string_decoder';
import { TLSSocket } from 'node:tls';
import type { SecureContext } from 'node:tls';
import { Logger } from '@nestjs/common';
import { StreamParser } from './stream-parser.js';
import type { ClientConnection, StanzaHandler, StreamErrorCondition } from './types.js';
import { element, serialize } from './xml-element.js';
import type { XmlElement } from './xml-element.js';

export const LOGIN_TIMEOUT_MS = 30_000;
export const PING_AFTER_MS = 180_000;
export const SILENCE_TIMEOUT_MS = 360_000;
export const CLOSE_GRACE_MS = 5_000;
export const MAX_UNSENT_BYTES = 1_048_576;

const TLS_NS = 'urn:ietf:params:xml:ns:xmpp-tls';

export interface ConnectionOptions {
  domain: string;
  secureContext: SecureContext;
  handler: StanzaHandler;
  now: () => number;
}

export class XmppClientConnection implements ClientConnection {
  readonly streamId = randomBytes(12).toString('hex');
  private readonly logger = new Logger('Xmpp');
  private socket: Socket;
  private parser!: StreamParser;
  private decoder!: StringDecoder;
  private secure = false;
  private headerSent = false;
  private jid: string | null = null;
  private closingSince: number | null = null;
  private closeReported = false;
  private readonly acceptedAt: number;
  private lastByteAt: number;
  private pinged = false;
  private pings = 0;

  constructor(
    private readonly raw: Socket,
    private readonly options: ConnectionOptions,
  ) {
    this.acceptedAt = options.now();
    this.lastByteAt = this.acceptedAt;
    this.socket = raw;
    this.attach(raw);
  }

  get authenticated(): boolean {
    return this.jid !== null;
  }

  markAuthenticated(fullJid: string): void {
    this.jid = fullJid;
  }

  send(stanza: XmlElement): void {
    if (this.closingSince === null) {
      this.write(serialize(stanza));
    }
  }

  close(error?: StreamErrorCondition): void {
    if (this.closingSince !== null) {
      return;
    }
    this.closingSince = this.options.now();
    this.parser.stop();
    if (!this.headerSent) {
      this.writeHeader();
    }
    const reason = error
      ? `<stream:error><${error} xmlns="urn:ietf:params:xml:ns:xmpp-streams"/></stream:error>`
      : '';
    this.write(`${reason}</stream:stream>`);
    this.socket.end();
    this.reportClose();
  }

  destroy(): void {
    this.socket.destroy();
    this.raw.destroy();
  }

  sweep(): void {
    const now = this.options.now();
    if (this.closingSince !== null) {
      if (now - this.closingSince >= CLOSE_GRACE_MS) {
        this.destroy();
      }
    } else if (this.jid === null) {
      if (now - this.acceptedAt >= LOGIN_TIMEOUT_MS) {
        this.close('connection-timeout');
      }
    } else if (now - this.lastByteAt >= SILENCE_TIMEOUT_MS) {
      this.close('connection-timeout');
    } else if (now - this.lastByteAt >= PING_AFTER_MS && !this.pinged) {
      this.pinged = true;
      this.pings += 1;
      const attrs = { type: 'get', id: `ping-${this.pings}`, from: this.options.domain, to: this.jid };
      this.send(element('iq', undefined, attrs, [element('ping', 'urn:xmpp:ping')]));
    }
  }

  // Starts reading a stream from this socket: at first, and again under TLS.
  private attach(socket: Socket): void {
    const parser = new StreamParser({
      onHeader: () => this.openStream(),
      onStanza: (stanza) => this.receive(stanza),
      onEnd: () => this.close(),
      onError: (condition) => this.close(condition),
    });
    const decoder = new StringDecoder('utf8');
    this.parser = parser;
    this.decoder = decoder;
    this.headerSent = false;
    socket.on('data', (data: Buffer) => this.read(data));
    // The error itself names the peer; 'close' follows and is all that matters.
    socket.on('error', () => {});
    socket.on('close', () => this.reportClose());
  }

  private read(data: Buffer): void {
    this.lastByteAt = this.options.now();
    this.pinged = false;
    try {
      this.parser.write(this.decoder.write(data));
    } catch (error) {
      // Never the stanza: it may carry a password or a message.
      this.logger.error('A stanza could not be handled', (error as Error).stack);
      this.close();
    }
  }

  private writeHeader(): void {
    this.headerSent = true;
    this.write("<?xml version='1.0' encoding='UTF-8'?>"
      + '<stream:stream xmlns:stream="http://etherx.jabber.org/streams" xmlns="jabber:client" '
      + `from="${this.options.domain}" id="${this.streamId}" xml:lang="en" version="1.0">`);
  }

  private openStream(): void {
    this.writeHeader();
    const starttls = this.secure ? '' : `<starttls xmlns="${TLS_NS}"/>`;
    this.write(`<stream:features>${starttls}<auth xmlns="http://jabber.org/features/iq-auth"/></stream:features>`);
  }

  private receive(stanza: XmlElement): void {
    if (stanza.name === 'starttls' && stanza.ns === TLS_NS) {
      this.startTls();
      return;
    }
    this.options.handler.onStanza(this, stanza);
  }

  private startTls(): void {
    if (this.secure || this.authenticated) {
      this.close('policy-violation');
      return;
    }
    this.secure = true;
    // Whatever was sent in clear after <starttls/> must never be read as if it had come under TLS.
    this.parser.stop();
    this.raw.pause();
    this.raw.removeAllListeners('data');
    this.raw.write(`<proceed xmlns="${TLS_NS}"/>`, (error) => {
      if (error || this.closingSince !== null || this.raw.destroyed) {
        return;
      }
      this.socket = new TLSSocket(this.raw, { isServer: true, secureContext: this.options.secureContext });
      this.attach(this.socket);
    });
  }

  private write(text: string): void {
    if (this.socket.destroyed || this.socket.writableEnded) {
      return;
    }
    this.socket.write(text);
    if (this.socket.writableLength > MAX_UNSENT_BYTES) {
      this.destroy();
    }
  }

  private reportClose(): void {
    if (this.closeReported) {
      return;
    }
    this.closeReported = true;
    try {
      this.options.handler.onClose(this);
    } catch (error) {
      this.logger.error('A closed connection could not be handled', (error as Error).stack);
    }
  }
}
