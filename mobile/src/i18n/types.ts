export type Locale = 'tr' | 'en';
export type CatalogShape<T> = T extends (...args: infer A) => unknown ? (...args: A) => string : T extends string ? string : { [K in keyof T]: CatalogShape<T[K]> };
