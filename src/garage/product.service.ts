// Ported from soapbox-race-core (GPL-3.0), https://github.com/SoapboxRaceWorld/soapbox-race-core
import { Injectable } from '@nestjs/common';
import { toInt } from '../common/java-number.js';
import { Db } from '../database/db.service.js';
import type { Category } from '../database/schemas/category.js';
import type { Persona } from '../database/schemas/persona.js';
import type { Product } from '../database/schemas/product.js';
import type { User } from '../database/schemas/user.js';
import type { VinylProduct } from '../database/schemas/vinyl-product.js';
import type { XmlInput } from '../xml/xml.js';
import { pickWeighted } from './pick-weighted.js';

/** MySQL compared text without case, and the reward scripts name the product types in lower case. */
const NO_CASE = { locale: 'en', strength: 2 };

/** What a driver may see in the store. */
interface Buyer {
  level: number;
  premium: boolean;
}

@Injectable()
export class ProductService {
  constructor(private readonly db: Db) {}

  findByProductId(productId: string): Promise<Product | null> {
    return this.findFirst({ productId });
  }

  findByEntitlementTag(entitlementTag: string): Promise<Product | null> {
    return this.findFirst({ entitlementTag });
  }

  findByHash(hash: number): Promise<Product | null> {
    return this.findFirst({ hash });
  }

  /** A trait that is not given is not looked at. Disabled products are found too, as in Java. */
  findByTraits(traits: {
    category?: string | null;
    type?: string | null;
    subType?: string | null;
    rating?: number | null;
  }): Promise<Product[]> {
    const { category, type, subType, rating } = traits;
    const filter = {
      ...(category != null && { categoryName: category }),
      ...(type != null && { productType: type }),
      ...(subType != null && { subType }),
      ...(rating != null && { rarity: rating }),
    };
    return this.db.products.find(filter).collation(NO_CASE).sort({ _id: 1 }).lean<Product[]>();
  }

  async productsInCategory(categoryName: string, productType: string, personaId: number): Promise<Product[]> {
    const { level, premium } = await this.buyer(personaId);
    return this.db.products
      .find({
        categoryName,
        productType,
        enabled: true,
        minLevel: { $lte: level },
        ...(!premium && { premium: false }),
      })
      .collation(NO_CASE)
      .sort({ _id: 1 })
      .lean<Product[]>();
  }

  /** The products with the items of their bundles below them, one query per level. */
  async getProductTransList(products: Product[]): Promise<XmlInput<'ProductTrans'>[]> {
    if (products.length === 0) {
      return [];
    }
    const items = await this.db.products
      .find({ parentProductId: { $in: products.map((product) => product._id) } })
      .sort({ _id: 1 })
      .lean<Product[]>();
    const itemTrans = await this.getProductTransList(items);
    return products.map((product) => ({
      ...commonTrans(product),
      Description: product.description ?? undefined,
      LongDescription: product.longDescription ?? undefined,
      VisualStyle: product.visualStyle ?? undefined,
      WebIcon: product.webIcon ?? undefined,
      WebLocation: product.webLocation ?? undefined,
      BundleItems: { ProductTrans: itemTrans.filter((_, index) => items[index]!.parentProductId === product._id) },
    }));
  }

  async getRandomDrop(productType: string): Promise<Product> {
    const drops = await this.db.products
      .find({ productType, isDropable: true, enabled: true, dropWeight: { $gt: 0 } })
      .sort({ _id: 1 })
      .lean<Product[]>();
    if (drops.length === 0) {
      throw new Error(`No droppable products of type '${productType}' to work with!`);
    }
    return pickWeighted(drops, (product) => product.dropWeight);
  }

  /** The vinyl categories of the store, each with the vinyls the driver may see. */
  async getCategories(personaId: number): Promise<XmlInput<'ArrayOfCategoryTrans'>> {
    const { level, premium } = await this.buyer(personaId);
    const categories = await this.db.categories.find().sort({ _id: 1 }).lean<Category[]>();
    const vinyls = await this.db.vinylProducts
      .find({ enabled: true, minLevel: { $lte: level }, ...(!premium && { premium: false }) })
      .sort({ _id: 1 })
      .lean<VinylProduct[]>();
    return {
      CategoryTrans: categories.map((category) => ({
        CatalogVersion: toInt(Number(category.catalogVersion)),
        DisplayName: category.displayName ?? undefined,
        FilterType: category.filterType ?? 0,
        Icon: category.icon ?? undefined,
        Id: category.id?.toString(),
        LongDescription: category.longDescription ?? undefined,
        Name: category.name ?? undefined,
        Priority: category.priority ?? 0,
        Products: { ProductTrans: vinyls.filter((vinyl) => vinyl.parentCategoryId === category._id).map(commonTrans) },
        ShortDescription: category.shortDescription ?? undefined,
        ShowInNavigationPane: category.showInNavigationPane ?? false,
        ShowPromoPage: category.showPromoPage ?? false,
        WebIcon: category.webIcon ?? undefined,
      })),
    };
  }

  /** Of a doubled hash or tag, the row with the lowest id. */
  private findFirst(filter: Partial<Product>): Promise<Product | null> {
    return this.db.products.findOne(filter).sort({ _id: 1 }).lean<Product>();
  }

  /** Nobody in particular sees what a driver of level 1 without premium sees. */
  private async buyer(personaId: number): Promise<Buyer> {
    const persona = personaId ? await this.db.personas.findById(personaId).lean<Persona>() : null;
    if (!persona) {
      return { level: 1, premium: false };
    }
    const user = await this.db.users.findById(persona.userId).lean<User>();
    return { level: persona.level, premium: user?.premium ?? false };
  }
}

/** The fields a product and a vinyl are both sent with. */
function commonTrans(product: Product | VinylProduct): XmlInput<'ProductTrans'> {
  return {
    Currency: product.currency ?? undefined,
    DurationMinute: product.durationMinute,
    Hash: product.hash ?? 0,
    Icon: product.icon ?? undefined,
    SecondaryIcon: product.secondaryIcon ?? undefined,
    Level: product.level,
    Price: product.price,
    Priority: product.priority,
    ProductId: product.productId ?? undefined,
    ProductTitle: product.productTitle ?? undefined,
    ProductType: product.productType ?? undefined,
    UseCount: product.useCount,
  };
}
