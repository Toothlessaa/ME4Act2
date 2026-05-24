import type { Item } from '../file/Item';

export type ItemPatch = Partial<Omit<Item, 'deletedAt'>> & { deletedAt?: string | null };
