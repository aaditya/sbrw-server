// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { readFile } from 'node:fs/promises';
import { Controller, Get, StreamableFile } from '@nestjs/common';
import { Json, StatusReply } from '../common/http.js';
import { ParameterService } from './parameter.service.js';
import { ServerInformationService } from './server-information.service.js';
import type { ServerInformation } from './server-information.service.js';

/** Both are open: the launcher asks before anyone has logged in. */
@Controller()
export class ServerInformationController {
  constructor(
    private readonly information: ServerInformationService,
    private readonly parameters: ParameterService,
  ) {}

  @Get('GetServerInformation')
  @Json()
  getServerInformation(): ServerInformation {
    return this.information.getServerInformation();
  }

  /** The file is sent as it is, so it is not one of the @Json() answers. */
  @Get('GetFreeroamJson')
  async getFreeroamJson(): Promise<StreamableFile> {
    const path = this.parameters.getStrParam('FREEROAM_JSON_PATH');
    const content = path ? await readFile(path).catch(() => null) : null;
    if (content === null) {
      throw new StatusReply(404);
    }
    return new StreamableFile(content, { type: 'application/json' });
  }
}
