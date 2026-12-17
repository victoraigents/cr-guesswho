import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CATALOG, BOARD_SIZES, pickBoard, getCard, cardPool } from '../src/cards.js';
import { seededRng } from './helpers.js';

test('catalog has enough cards, each with metadata and an image', () => {
  assert.ok(CATALOG.length >= Math.max(...BOARD_SIZES));
  for (const card of CATALOG) {
    assert.match(card.key, /^[a-z0-9-]+$/);
    assert.ok(card.name && card.type && card.rarity);
    assert.ok(Number.isInteger(card.elixir));
    const file = fileURLToPath(new URL(`../public${card.image}`, import.meta.url));
    assert.ok(existsSync(file), `missing image for ${card.key}`);
  }
  assert.equal(new Set(CATALOG.map((c) => c.key)).size, CATALOG.length);
  assert.equal(getCard('knight').name, 'Knight');
});

test('pickBoard returns distinct cards for every allowed size', () => {
  for (const size of BOARD_SIZES) {
    const board = pickBoard(size, seededRng(size));
    assert.equal(board.length, size);
    assert.equal(new Set(board.map((c) => c.key)).size, size);
  }
});

test('pickBoard is reproducible with a seed and varies between seeds', () => {
  const keys = (seed) => pickBoard(24, seededRng(seed)).map((c) => c.key).join();
  assert.equal(keys(1), keys(1));
  assert.notEqual(keys(1), keys(2));
});

test('pickBoard rejects invalid sizes', () => {
  for (const size of [0, 5, 13, 31, 200, '24', undefined]) {
    assert.throws(() => pickBoard(size), RangeError);
  }
});

test('a troops-only board of every allowed size has only distinct troops', () => {
  assert.ok(cardPool({ troopsOnly: true }).length >= Math.max(...BOARD_SIZES));
  for (const size of BOARD_SIZES) {
    for (let seed = 0; seed < 20; seed += 1) {
      const board = pickBoard(size, seededRng(seed * 100 + size), { troopsOnly: true });
      assert.equal(board.length, size);
      assert.equal(new Set(board.map((c) => c.key)).size, size);
      for (const card of board) assert.equal(card.type, 'Troop', `${card.key} is a ${card.type}`);
    }
  }
});

test('without troopsOnly, boards still draw spells and buildings', () => {
  assert.equal(cardPool().length, CATALOG.length);
  const types = new Set();
  for (let seed = 0; seed < 20; seed += 1) {
    for (const card of pickBoard(30, seededRng(seed))) types.add(card.type);
  }
  assert.ok(types.has('Spell') && types.has('Building'));
});
