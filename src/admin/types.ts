import { blank as emptyFor, GROUPS as groups } from '../shared/schema.js';

export interface Field {
  key: string;
  label: string;
  type: string;
  hint?: string;
  max?: number;
  required?: boolean;
  placeholder?: string;
  fields?: Field[];
  title?: string;
  noun?: string;
  half?: boolean;
  /** This field starts a new card, with this title. */
  card?: string;
}

export interface Group {
  key: string;
  label: string;
  place: string;
  intro?: string;
  fields?: Field[];
  list?: Field;
}

export const GROUPS = groups as unknown as Group[];
export const blank = emptyFor as unknown as (f: Field) => unknown;
