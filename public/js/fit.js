// Board layout: pick the column count that gives the largest cards while the
// whole board fits in the available box. Below MIN_CARD_WIDTH the board
// scrolls vertically instead.

export const GAP = 6;
export const MIN_CARD_WIDTH = 48;
export const MAX_CARD_WIDTH = 150;
const IMAGE_RATIO = 180 / 150;

export function captionFont(width) {
  return Math.max(9, Math.min(13, width * 0.13));
}

export function cardHeight(width) {
  return width * IMAGE_RATIO + captionFont(width) * 1.25 + 6;
}

export function fitBoard(width, height, count, gap = GAP) {
  let best = { cols: 1, cardWidth: 0, scroll: false };
  if (width <= 0 || height <= 0 || count <= 0) return best;
  for (let cols = 1; cols <= count; cols += 1) {
    const rows = Math.ceil(count / cols);
    const byWidth = (width - gap * (cols - 1)) / cols;
    const rowHeight = (height - gap * (rows - 1)) / rows;
    let cardWidth = Math.min(byWidth, rowHeight / IMAGE_RATIO, MAX_CARD_WIDTH);
    while (cardWidth > 8 && cardHeight(cardWidth) > rowHeight) cardWidth -= 0.5;
    if (cardWidth > best.cardWidth) best = { cols, cardWidth, scroll: false };
  }
  if (best.cardWidth < MIN_CARD_WIDTH) {
    const cols = Math.max(1, Math.floor((width + gap) / (MIN_CARD_WIDTH + gap)));
    best = { cols, cardWidth: (width - gap * (cols - 1)) / cols, scroll: true };
  }
  best.cardWidth = Math.floor(best.cardWidth * 10) / 10;
  return best;
}
