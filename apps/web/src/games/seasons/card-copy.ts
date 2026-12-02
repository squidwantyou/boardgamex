import { CARD_BY_ID } from '@bgx/protocol/games/seasons-cards-all';

export interface SeasonsCardCopy { nameZh: string; nameEn: string; desc: string; }

export const CARD_COPY: Readonly<Record<number, SeasonsCardCopy>> = Object.fromEntries(
  [...CARD_BY_ID].map(([id, card]) => [id, { nameZh: card.nameZh, nameEn: card.nameEn, desc: card.desc }]),
);
