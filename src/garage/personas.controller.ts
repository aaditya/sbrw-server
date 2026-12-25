// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Controller, Get, Param, Post, Put } from '@nestjs/common';
import { ParameterService } from '../account/parameter.service.js';
import { PersonaService } from '../account/persona.service.js';
import { TokenSessionService } from '../account/token-session.service.js';
import type { TokenSession } from '../account/token-session.js';
import { PathInt, QueryInt, TextBody, Xml } from '../common/http.js';
import { Secured, Session } from '../common/secured.js';
import type { Persona } from '../database/schemas/persona.js';
import type { CommerceResultStatus } from '../xml/schema.generated.js';
import { marshal, unmarshal } from '../xml/xml.js';
import type { XmlInput } from '../xml/xml.js';
import { BasketService } from './basket.service.js';
import { CarSlotService } from './car-slot.service.js';
import { CommerceService } from './commerce.service.js';
import { InventoryService } from './inventory.service.js';
import { entity2Trans } from './owned-car-converter.js';

/** The one product Java offers as a further car slot; it cannot be bought. */
const CAR_SLOT: XmlInput<'ProductTrans'> = {
  BundleItems: { ProductTrans: [] },
  CategoryId: '',
  Currency: '_NS',
  Description: 'New car slot !!',
  DurationMinute: 0,
  Hash: -1143680669,
  Icon: '128_cash',
  Level: 70,
  LongDescription: 'New car slot !',
  Price: 100,
  Priority: 0,
  ProductId: 'SRV-GARAGESLOT',
  SecondaryIcon: '',
  UseCount: 1,
  VisualStyle: '',
  WebIcon: '',
  WebLocation: '',
};

@Controller('personas')
@Secured()
export class PersonasController {
  constructor(
    private readonly sessions: TokenSessionService,
    private readonly parameters: ParameterService,
    private readonly personas: PersonaService,
    private readonly baskets: BasketService,
    private readonly commerceService: CommerceService,
    private readonly carSlots: CarSlotService,
    private readonly inventory: InventoryService,
  ) {}

  @Post(':personaId/commerce')
  @Xml('CommerceSessionResultTrans')
  commerce(
    @Session() session: TokenSession,
    @PathInt('personaId') personaId: number,
    @TextBody() body: string,
  ): Promise<XmlInput<'CommerceSessionResultTrans'>> {
    this.sessions.verifyPersonaOwnership(session, personaId);
    return this.commerceService.doCommerce(unmarshal('CommerceSessionTrans', body), personaId);
  }

  @Post(':personaId/baskets')
  @Xml('CommerceResultTrans')
  async basket(
    @Session() session: TokenSession,
    @PathInt('personaId') personaId: number,
    @TextBody() body: string,
  ): Promise<XmlInput<'CommerceResultTrans'>> {
    this.sessions.verifyPersonaOwnership(session, personaId);
    const persona = await this.requirePersona(personaId);
    const result: XmlInput<'CommerceResultTrans'> = {
      CommerceItems: { CommerceItemTrans: [] },
      InvalidBasket: {},
      InventoryItems: { InventoryItemTrans: [{}] },
    };
    const productId = unmarshal('BasketTrans', body).Items?.BasketItemTrans[0]?.ProductId;
    if (productId === undefined) {
      throw new Error('The basket is empty');
    }
    result.Status = await this.buy(productId, persona, session, result);
    const { cash, boost } = await this.requirePersona(personaId);
    result.Wallets = {
      WalletTrans: [
        { Balance: cash, Currency: 'CASH' },
        // Java: the game does not understand _NS here.
        { Balance: boost, Currency: 'BOOST' },
      ],
    };
    return result;
  }

  @Get(':personaId/carslots')
  @Xml('CarSlotInfoTrans')
  async carSlotInfo(
    @Session() session: TokenSession,
    @PathInt('personaId') personaId: number,
  ): Promise<XmlInput<'CarSlotInfoTrans'>> {
    this.sessions.verifyPersonaOwnership(session, personaId);
    const persona = await this.requirePersona(personaId);
    const cars = await this.carSlots.getPersonasCar(personaId);
    return {
      CarsOwnedByPersona: { OwnedCarTrans: cars.map(entity2Trans) },
      DefaultOwnedCarIndex: persona.curCarIndex,
      ObtainableSlots: { ProductTrans: [CAR_SLOT] },
      OwnedCarSlotsCount: this.parameters.getCarLimit(session.user),
    };
  }

  @Get('inventory/objects')
  @Xml('InventoryTrans')
  async inventoryObjects(@Session() session: TokenSession): Promise<XmlInput<'InventoryTrans'>> {
    const persona = await this.requirePersona(session.activePersonaId);
    return this.inventory.getClientInventory(await this.inventory.getInventory(persona));
  }

  @Get('inventory/sell/:entitlementTag')
  @Xml()
  async sellInventoryItem(
    @Session() session: TokenSession,
    @Param('entitlementTag') entitlementTag: string,
  ): Promise<string> {
    await this.inventory.removeItem(session.activePersonaId, entitlementTag);
    return '';
  }

  /** Sells a car; the answer is the car the driver then has. */
  @Post(':personaId/cars')
  @Xml()
  async sellCar(
    @Session() session: TokenSession,
    @PathInt('personaId') personaId: number,
    @QueryInt('serialNumber') serialNumber: number | null,
  ): Promise<string> {
    if (!(await this.baskets.sellCar(session, personaId, serialNumber))) {
      return '';
    }
    return marshal('OwnedCarTrans', await this.carSlots.getDefaultCar(personaId));
  }

  /** Other drivers' cars can be read: the game shows them. */
  @Get(':personaId/cars')
  @Xml('ArrayOfOwnedCarTrans')
  async cars(@PathInt('personaId') personaId: number): Promise<XmlInput<'ArrayOfOwnedCarTrans'>> {
    return { OwnedCarTrans: (await this.carSlots.getPersonasCar(personaId)).map(entity2Trans) };
  }

  @Get(':personaId/cars/:carId')
  @Xml('OwnedCarTrans')
  async car(@PathInt('carId') carId: number): Promise<XmlInput<'OwnedCarTrans'>> {
    const car = await this.personas.getCarByOwnedCarId(carId);
    if (!car) {
      throw new Error(`No car ${carId}`);
    }
    return entity2Trans(car);
  }

  @Put(':personaId/cars')
  @Xml('OwnedCarTrans')
  updateCar(
    @Session() session: TokenSession,
    @PathInt('personaId') personaId: number,
  ): Promise<XmlInput<'OwnedCarTrans'>> {
    this.sessions.verifyPersonaOwnership(session, personaId);
    return this.carSlots.getDefaultCar(personaId);
  }

  @Get(':personaId/defaultcar')
  @Xml('OwnedCarTrans')
  defaultCar(@PathInt('personaId') personaId: number): Promise<XmlInput<'OwnedCarTrans'>> {
    return this.carSlots.getDefaultCar(personaId);
  }

  @Put(':personaId/defaultcar/:carId')
  @Xml()
  async changeDefaultCar(
    @Session() session: TokenSession,
    @PathInt('personaId') personaId: number,
    @PathInt('carId') carId: number,
  ): Promise<string> {
    this.sessions.verifyPersonaOwnership(session, personaId);
    await this.personas.changeDefaultCar(personaId, carId);
    return '';
  }

  private async buy(
    productId: string,
    persona: Persona,
    session: TokenSession,
    result: XmlInput<'CommerceResultTrans'>,
  ): Promise<CommerceResultStatus> {
    if (productId === '-1' || productId === 'SRV-GARAGESLOT') {
      return 'Fail_InsufficientFunds';
    }
    if (productId.includes('SRV-POWERUP')) {
      return this.baskets.buyPowerups(productId, persona);
    }
    if (productId === 'SRV-REPAIR') {
      return this.baskets.repairCar(productId, persona);
    }
    if (productId === 'SRV-THREVIVE') {
      return this.baskets.reviveTreasureHunt(productId, persona);
    }
    const product = await this.baskets.findProduct(productId);
    switch (product?.productType) {
      case 'PRESETCAR':
        return this.baskets.buyCar(product, persona, session, result);
      case 'BUNDLE':
        return this.baskets.buyBundle(productId, persona, result);
      case 'AMPLIFIER':
        return this.baskets.buyAmplifier(persona, productId);
      default:
        // Java leaves the status out here, which the game cannot read.
        return 'Fail_InvalidBasket';
    }
  }

  private async requirePersona(personaId: number): Promise<Persona> {
    const persona = await this.personas.getPersonaById(personaId);
    if (!persona) {
      throw new Error(`No driver ${personaId}`);
    }
    return persona;
  }
}
