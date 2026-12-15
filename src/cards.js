import { readFileSync } from 'node:fs';

export const BOARD_SIZES = Object.freeze([12, 16, 20, 24, 30]);
export const DEFAULT_BOARD_SIZE = 24;

export const CATALOG = Object.freeze(
  JSON.parse(readFileSync(new URL('../data/cards.json', import.meta.url), 'utf8'))
    .map((card) => Object.freeze({ ...card, image: `/cards/${card.key}.webp` })),
);

const byKey = new Map(CATALOG.map((card) => [card.key, card]));

export function getCard(key) {
  return byKey.get(key);
}

export function isValidBoardSize(size) {
  return BOARD_SIZES.includes(size);
}

/**
 * Returns `size` distinct random cards from the catalog, in random order.
 * `rng` returns a float in [0, 1), like Math.random.
 */
export function pickBoard(size, rng = Math.random) {
  if (!isValidBoardSize(size)) {
    throw new RangeError(`Board size must be one of ${BOARD_SIZES.join(', ')}`);
  }
  const pool = [...CATALOG];
  // Partial Fisher-Yates shuffle: the first `size` slots end up random.
  for (let i = 0; i < size; i += 1) {
    const j = i + Math.floor(rng() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, size);
}
