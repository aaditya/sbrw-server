import { escapeText } from './xmpp/xml-element.js';

/** XmppChat.createSystemMessage. Unlike Java it escapes the text, so that no announcement breaks the XML. */
export function createSystemMessage(message: string): string {
  return "<response status='1' ticket='0'>\n"
    + '<ChatBroadcast>\n'
    + '<ChatBlob>\n'
    + '<FromName>System</FromName>\n'
    + '<FromPersonaId>0</FromPersonaId>\n'
    + '<FromUserId>0</FromUserId>\n'
    + `<Message>${escapeText(message)}</Message>\n`
    + '<ToId>0</ToId>\n'
    + '<Type>2</Type>\n'
    + '</ChatBlob>\n'
    + '</ChatBroadcast>\n'
    + '</response>';
}
