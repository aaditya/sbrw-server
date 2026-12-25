import { SaxesParser } from 'saxes';
import type { SaxesTagNS } from 'saxes';
import type { StreamErrorCondition } from './types.js';
import type { XmlElement } from './xml-element.js';

export const MAX_STANZA_CHARS = 65_536;
export const MAX_DEPTH = 32;

const STREAM_NS = 'http://etherx.jabber.org/streams';

export interface StreamEvents {
  onHeader(): void;
  onStanza(stanza: XmlElement): void;
  onEnd(): void;
  onError(condition: StreamErrorCondition): void;
}

interface OpenElement extends XmlElement {
  readonly children: (XmlElement | string)[];
}

export class StreamParser {
  private readonly parser = new SaxesParser({ xmlns: true });
  private readonly open: OpenElement[] = [];
  private headerSeen = false;
  private stopped = false;
  private started = false;
  // saxes' own position is only right inside an event, so the characters written are counted here too.
  private written = 0;
  private stanzaStart = 0;
  // saxes reports a wrongly closed element as closed before it reports the error, so what a closing tag
  // completed is held back until the next event.
  private completed: (() => void) | undefined;

  constructor(private readonly events: StreamEvents) {
    this.parser.on('opentag', (tag) => this.openTag(tag));
    this.parser.on('closetag', () => this.closeTag());
    this.parser.on('text', (text) => this.text(text));
    this.parser.on('cdata', (text) => this.text(text));
    this.parser.on('doctype', () => this.fail('restricted-xml'));
    this.parser.on('comment', () => this.fail('restricted-xml'));
    this.parser.on('processinginstruction', () => this.fail('restricted-xml'));
    this.parser.on('error', (error) => {
      if (error.message.includes('unexpected close tag')) {
        this.completed = undefined;
      }
      this.fail('not-well-formed');
    });
  }

  write(text: string): void {
    if (this.stopped) {
      return;
    }
    // Clients put line breaks before the XML declaration, which XML allows nowhere but at the very start.
    const input = this.started ? text : text.replace(/^[ \t\r\n]+/, '');
    this.started ||= input.length > 0;
    this.written += input.length;
    this.parser.write(input);
    this.deliver();
    if (this.written - this.stanzaStart > MAX_STANZA_CHARS) {
      this.fail('policy-violation');
    }
  }

  stop(): void {
    this.stopped = true;
    this.completed = undefined;
    this.open.length = 0;
  }

  private deliver(): void {
    const completed = this.completed;
    this.completed = undefined;
    completed?.();
  }

  private fail(condition: StreamErrorCondition): void {
    this.deliver();
    if (this.stopped) {
      return;
    }
    this.stop();
    this.events.onError(condition);
  }

  private openTag(tag: SaxesTagNS): void {
    this.deliver();
    if (this.stopped) {
      return;
    }
    if (!this.headerSeen) {
      if (tag.local !== 'stream' || tag.uri !== STREAM_NS) {
        this.fail('invalid-namespace');
        return;
      }
      this.headerSeen = true;
      if (this.endStanza()) {
        this.events.onHeader();
      }
      return;
    }
    if (this.open.length >= MAX_DEPTH) {
      this.fail('policy-violation');
      return;
    }
    const attrs: Record<string, string> = {};
    for (const attribute of Object.values(tag.attributes)) {
      const plain = attribute.prefix === '' && attribute.name !== 'xmlns';
      if (plain || attribute.name === 'xml:lang') {
        attrs[attribute.name] = attribute.value;
      }
    }
    const opened: OpenElement = { name: tag.local, ns: tag.uri || undefined, attrs, children: [] };
    this.open.at(-1)?.children.push(opened);
    this.open.push(opened);
  }

  private closeTag(): void {
    this.deliver();
    if (this.stopped) {
      return;
    }
    const closed = this.open.pop();
    if (!closed) {
      this.completed = () => {
        this.stop();
        this.events.onEnd();
      };
      return;
    }
    if (this.open.length === 0 && this.endStanza()) {
      this.completed = () => this.events.onStanza(closed);
    }
  }

  // False when what just ended was too long.
  private endStanza(): boolean {
    if (this.parser.position - this.stanzaStart > MAX_STANZA_CHARS) {
      this.fail('policy-violation');
      return false;
    }
    this.stanzaStart = this.parser.position;
    return true;
  }

  private text(text: string): void {
    this.deliver();
    // Text between stanzas (keep-alive whitespace) is dropped.
    if (!this.stopped) {
      this.open.at(-1)?.children.push(text);
    }
  }
}
