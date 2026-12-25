export interface Jid {
  node: string | null;
  domain: string;
  resource: string | null;
}

// Node and domain are compared without case, as Openfire's stringprep does; the resource keeps its case.
export function parseJid(text: string): Jid | null {
  const slash = text.indexOf('/');
  const bare = slash === -1 ? text : text.slice(0, slash);
  const resource = slash === -1 ? null : text.slice(slash + 1);
  const at = bare.indexOf('@');
  const node = at === -1 ? null : bare.slice(0, at);
  const domain = bare.slice(at + 1);
  if (resource === '' || node === '' || domain === '') {
    return null;
  }
  if ((node !== null && /[\s\p{Cc}"&'<>:]/u.test(node)) || /[\s\p{Cc}@<>]/u.test(domain)) {
    return null;
  }
  return { node: node?.toLowerCase() ?? null, domain: domain.toLowerCase(), resource };
}

export function formatJid(jid: Jid): string {
  const node = jid.node === null ? '' : `${jid.node}@`;
  const resource = jid.resource === null ? '' : `/${jid.resource}`;
  return `${node}${jid.domain}${resource}`;
}
