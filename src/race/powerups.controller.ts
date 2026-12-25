// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Controller, Post } from '@nestjs/common';
import { ParameterService } from '../account/parameter.service.js';
import { PersonaService } from '../account/persona.service.js';
import type { TokenSession } from '../account/token-session.js';
import type { AchievementInventoryContext } from '../achievements/achievement-contexts.js';
import { AchievementService } from '../achievements/achievement.service.js';
import { EngineError, EngineErrorCode } from '../common/engine-error.js';
import { PathInt, QueryInt, QueryText, Xml } from '../common/http.js';
import { Secured, Session } from '../common/secured.js';
import { InventoryService } from '../garage/inventory.service.js';
import { XmppService } from '../realtime/xmpp.service.js';
import { PowerupTrackingService } from './powerup-tracking.service.js';

/** Far more than any race has, so that one request cannot message the whole server. */
const MAX_RECEIVERS = 32;

@Controller('powerups')
export class PowerupsController {
  constructor(
    private readonly parameters: ParameterService,
    private readonly personas: PersonaService,
    private readonly inventory: InventoryService,
    private readonly achievements: AchievementService,
    private readonly xmpp: XmppService,
    private readonly tracking: PowerupTrackingService,
  ) {}

  @Post('activated/:powerupHash')
  @Secured()
  @Xml()
  async activated(
    @Session() session: TokenSession,
    @PathInt('powerupHash') powerupHash: number,
    @QueryInt('targetId') targetId: number | null,
    @QueryText('receivers') receivers: string | null,
  ): Promise<string> {
    const personaId = session.activePersonaId;
    const receiverIds = parseReceivers(receivers);

    // Used up before anything is sent: a driver without the powerup reaches nobody.
    let used: (() => Promise<void>) | undefined;
    if (this.parameters.getBoolParam('ENABLE_POWERUP_DECREASE')) {
      used = await this.useUp(personaId, powerupHash);
    }
    for (const receiverId of receiverIds) {
      // Ids up to 10 are not players.
      if (receiverId > 10) {
        this.xmpp.sendToPersona(receiverId, 'XMPP_ResponseTypePowerupActivated', {
          PowerupActivated: { Id: powerupHash, TargetPersonaId: targetId ?? undefined, PersonaId: personaId },
        });
      }
    }
    await used?.();
    await this.tracking.createPowerupRecord(session.eventSessionId, personaId, powerupHash);
    return '';
  }

  /** Takes one from the inventory. What it returns counts it for the achievements. */
  private async useUp(personaId: number, powerupHash: number): Promise<() => Promise<void>> {
    const persona = await this.personas.getPersonaById(personaId);
    if (!persona) {
      throw new Error(`No driver ${personaId}`);
    }
    const inventory = await this.inventory.getInventory(persona);
    const item = await this.inventory.decreaseItemCount(inventory, powerupHash);
    return async () => {
      const ctx: AchievementInventoryContext = { inventoryItemEntity: item, event: 'QUANTITY_DECREASED', eventVal: 1 };
      const transaction = this.achievements.createTransaction(personaId);
      transaction.add('INVENTORY', { persona, ctx });
      await this.achievements.commitTransactionSafely(persona, transaction);
    };
  }
}

/** Persona ids joined by '-', as Java splits them. All are read before anything happens. */
function parseReceivers(receivers: string | null): number[] {
  // Java's split drops the empty strings at the end.
  const parts = receivers?.replace(/-+$/, '').split('-') ?? [];
  if (parts.length === 0 || parts.length > MAX_RECEIVERS || !parts.every((part) => /^\+?\d+$/.test(part))) {
    throw new EngineError(EngineErrorCode.UnspecifiedError, true);
  }
  return parts.map(Number);
}
