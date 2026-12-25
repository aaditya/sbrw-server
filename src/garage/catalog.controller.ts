// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Controller, Get } from '@nestjs/common';
import type { TokenSession } from '../account/token-session.js';
import { QueryText, Xml } from '../common/http.js';
import { Secured, Session } from '../common/secured.js';
import type { XmlInput } from '../xml/xml.js';
import { ProductService } from './product.service.js';

@Controller('catalog')
@Secured()
export class CatalogController {
  constructor(private readonly products: ProductService) {}

  @Get('productsInCategory')
  @Xml('ArrayOfProductTrans')
  async productsInCategory(
    @Session() session: TokenSession,
    @QueryText('categoryName') categoryName: string | null,
    @QueryText('clientProductType') productType: string | null,
  ): Promise<XmlInput<'ArrayOfProductTrans'>> {
    // Java's query matches nothing for a parameter that is not given.
    if (categoryName === null || productType === null) {
      return { ProductTrans: [] };
    }
    const products = await this.products.productsInCategory(categoryName, productType, session.activePersonaId);
    return { ProductTrans: await this.products.getProductTransList(products) };
  }

  @Get('categories')
  @Xml('ArrayOfCategoryTrans')
  categories(@Session() session: TokenSession): Promise<XmlInput<'ArrayOfCategoryTrans'>> {
    return this.products.getCategories(session.activePersonaId);
  }
}
