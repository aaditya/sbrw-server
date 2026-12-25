/** What the generator knows about one JAXB class. */
export interface XmlClass {
  readonly root: string;
  /** Base class fields first. */
  readonly fields: readonly XmlField[];
}

export interface XmlField {
  /** The element or attribute name; for a wrapped list, the name of the wrapper. */
  readonly name: string;
  /** A scalar type, or the name of a class or enum. */
  readonly type: string;
  readonly primitive?: boolean;
  readonly list?: boolean;
  /** The element inside the wrapper. */
  readonly item?: string;
  readonly attribute?: boolean;
  readonly default?: string | number | boolean;
}
