/** Hides a class from decorator metadata, which ESM would read before a cycle of imports has loaded it. */
export type Ref<T> = T;
