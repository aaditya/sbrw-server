import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { connect } from 'node:net';
import type { Socket } from 'node:net';
import { connect as tlsConnect } from 'node:tls';

const WAIT_MS = 5000;
const bounded = () => ({ signal: AbortSignal.timeout(WAIT_MS) });

/** The game client as far as the tests need it: STARTTLS with TLS 1.0 and AES128-SHA, then a digest login. */
export class XmppTestClient {
  private received = '';

  private constructor(private socket: Socket) {
    this.listen(socket);
  }

  /** Logs in as sbrw.<personaId> with the resource EA-Chat. */
  static async login(port: number, personaId: number, password: string): Promise<XmppTestClient> {
    const client = new XmppTestClient(connect(port, '127.0.0.1'));
    await once(client.socket, 'connect', bounded());
    await client.open();
    client.send("<starttls xmlns='urn:ietf:params:xml:ns:xmpp-tls'/>");
    await client.until('<proceed xmlns="urn:ietf:params:xml:ns:xmpp-tls"/>');
    client.socket.removeAllListeners('data');
    client.socket = tlsConnect({
      socket: client.socket,
      minVersion: 'TLSv1',
      maxVersion: 'TLSv1',
      ciphers: 'AES128-SHA:@SECLEVEL=0',
      rejectUnauthorized: false,
    });
    client.listen(client.socket);
    await once(client.socket, 'secureConnect', bounded());
    const streamId = await client.open();
    const digest = createHash('sha1').update(streamId + password).digest('hex');
    client.send(`<iq type='set' id='auth'><query xmlns='jabber:iq:auth'><username>sbrw.${personaId}</username>`
      + `<digest>${digest}</digest><resource>EA-Chat</resource></query></iq>`);
    await client.until(`<iq type="result" id="auth" to="sbrw.${personaId}@127.0.0.1/EA-Chat"/>`);
    return client;
  }

  send(text: string): void {
    this.socket.write(text);
  }

  /** Everything received up to and including this; what follows is kept. */
  async until(part: string): Promise<string> {
    while (!this.received.includes(part)) {
      await once(this.socket, 'data', bounded());
    }
    const end = this.received.indexOf(part) + part.length;
    const taken = this.received.slice(0, end);
    this.received = this.received.slice(end);
    return taken;
  }

  destroy(): void {
    this.socket.destroy();
  }

  // The id of the stream the server opens.
  private async open(): Promise<string> {
    this.send("<?xml version='1.0'?><stream:stream to='127.0.0.1' xmlns='jabber:client' "
      + "xmlns:stream='http://etherx.jabber.org/streams' version='1.0'>");
    const header = await this.until('</stream:features>');
    return /id="([0-9a-f]{24})"/.exec(header)![1]!;
  }

  private listen(socket: Socket): void {
    socket.on('data', (data: Buffer) => {
      this.received += data.toString('utf8');
    });
    socket.on('error', () => {});
  }
}
