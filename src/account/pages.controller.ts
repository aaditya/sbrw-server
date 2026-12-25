// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Controller, Get } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import { Html, Json, QueryText } from '../common/http.js';
import { escapeHtml } from './html.js';

const page = (form: string): string => `<html>\n<head></head>\n<body>\n${form}\n</body>\n</html>\n`;

/** Outside Engine.svc: Java's two password forms and the mod list ModNet asks for. */
@Controller()
export class PagesController {
  private readonly builtAt: string;

  constructor(clock: Clock) {
    this.builtAt = clock.now().toISOString();
  }

  @Get('index.json')
  @Json()
  getModIndex(): { built_at: string; entries: never[] } {
    return { built_at: this.builtAt, entries: [] };
  }

  @Get('password')
  @Html()
  password(@QueryText('randomKey') randomKey: string | null): string {
    return page(
      '<form action="Engine.svc/RecoveryPassword/resetPassword" method="post">\n' +
        'New password: <input type="password" name="password" /><br />\n' +
        'Confirm new password: <input type="password" name="passwordconf" /><br />\n' +
        `<input type="hidden" name="randomKey" value="${escapeHtml(randomKey ?? '')}" />\n` +
        '<input type="submit" value="Change password" />\n' +
        '</form>',
    );
  }

  @Get('forgotPasswd')
  @Html()
  forgotPassword(): string {
    return page(
      '<form action="Engine.svc/RecoveryPassword/forgotPassword" method="post">\n' +
        'Email: <input type="text" name="email" /><br /> <input type="submit" value="Reset my password" />\n' +
        '</form>',
    );
  }
}
