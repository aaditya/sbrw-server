// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Controller, Post } from '@nestjs/common';
import { FormText, Html } from '../common/http.js';
import { RecoveryPasswordService } from './recovery-password.service.js';

@Controller('RecoveryPassword')
export class RecoveryPasswordController {
  constructor(private readonly recovery: RecoveryPasswordService) {}

  @Post('resetPassword')
  @Html()
  async resetPassword(
    @FormText('password') password: string | null,
    @FormText('passwordconf') confirmation: string | null,
    @FormText('randomKey') randomKey: string | null,
  ): Promise<string> {
    if (!password || !confirmation || !randomKey) {
      return 'ERROR: empty values!';
    }
    if (password !== confirmation) {
      return 'ERROR: Passwords not match!';
    }
    return this.recovery.resetPassword(password, randomKey);
  }

  @Post('forgotPassword')
  @Html()
  async forgotPassword(@FormText('email') email: string | null): Promise<string> {
    // The answer quotes the stored address, which a stranger chose.
    return this.recovery.forgotPassword(email ?? '');
  }
}
