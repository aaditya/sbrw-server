// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Product } from '../database/schemas/product.js';
import type { XmlInput } from '../xml/xml.js';
import { ProductService } from './product.service.js';

const DROP_TYPES = ['PERFORMANCEPART', 'POWERUP', 'SKILLMODPART', 'VISUALPART'];

@Injectable()
export class DropService {
  constructor(private readonly products: ProductService) {}

  getRandomProductItem(): Promise<Product> {
    return this.products.getRandomDrop(DROP_TYPES[Math.floor(Math.random() * DROP_TYPES.length)]!);
  }

  copyProduct2LuckyDraw(product: Product): XmlInput<'LuckyDrawItem'> {
    return {
      Description: product.productTitle ?? undefined,
      Hash: product.hash ?? 0,
      Icon: product.icon,
      RemainingUseCount: product.useCount,
      ResellPrice: product.resalePrice,
      VirtualItem: createHash('md5').update(String(product.hash)).digest('hex'),
      VirtualItemType: product.productType,
      WasSold: false,
    };
  }
}
