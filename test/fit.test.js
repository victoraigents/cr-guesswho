import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitBoard, cardHeight, GAP, MIN_CARD_WIDTH } from '../public/js/fit.js';
import { BOARD_SIZES } from '../src/cards.js';

const boxes = [[348, 400], [378, 560], [418, 640], [700, 700], [1000, 650], [520, 300]];

test('fitBoard keeps the whole board inside the box, or switches to scrolling', () => {
  for (const [w, h] of boxes) {
    for (const n of BOARD_SIZES) {
      const { cols, cardWidth, scroll } = fitBoard(w, h, n);
      const rows = Math.ceil(n / cols);
      assert.ok(cols * cardWidth + (cols - 1) * GAP <= w + 0.5, `${w}x${h} n=${n} too wide`);
      if (!scroll) assert.ok(rows * cardHeight(cardWidth) + (rows - 1) * GAP <= h + 0.5, `${w}x${h} n=${n} too tall`);
      else assert.ok(cardWidth >= MIN_CARD_WIDTH);
    }
  }
});

test('30 cards fit without scrolling in a typical phone board area', () => {
  const fit = fitBoard(378, 560, 30);
  assert.equal(fit.scroll, false);
  assert.ok(fit.cardWidth >= 55, `cards are ${fit.cardWidth}px`);
});

test('fewer cards get bigger cards', () => {
  assert.ok(fitBoard(378, 560, 12).cardWidth > fitBoard(378, 560, 30).cardWidth);
});

test('degenerate boxes do not throw', () => {
  assert.equal(fitBoard(0, 0, 30).cardWidth, 0);
});
