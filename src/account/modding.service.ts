// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { ParameterService } from './parameter.service.js';

export interface ModInfo {
  basePath: string | null;
  serverID: string | null;
  features: string[];
}

/** Java's ModdingBO. */
@Injectable()
export class ModdingService {
  constructor(private readonly parameters: ParameterService) {}

  getModInfo(): ModInfo | null {
    if (!this.parameters.getBoolParam('MODDING_ENABLED')) {
      return null;
    }
    return {
      basePath: this.parameters.getStrParam('MODDING_BASE_PATH'),
      serverID: this.parameters.getStrParam('MODDING_SERVER_ID'),
      features: this.parameters.getStrListParam('MODDING_FEATURES'),
    };
  }
}
