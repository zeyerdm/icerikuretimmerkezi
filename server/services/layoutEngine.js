// Yoga Flexbox tabanlı otomatik yerleşim motoru:
// Çakışan metin bloklarını veya akış (flow) düzenindeki katmanları tuval sınırları içinde
// çakışmasız piksel koordinatlarına (x, y, w, h) hesaplar.
import Yoga from 'yoga-layout';

const JUSTIFY = {
  start: Yoga.JUSTIFY_FLEX_START,
  center: Yoga.JUSTIFY_CENTER,
  end: Yoga.JUSTIFY_FLEX_END,
  between: Yoga.JUSTIFY_SPACE_BETWEEN,
  around: Yoga.JUSTIFY_SPACE_AROUND
};

const ALIGN = {
  start: Yoga.ALIGN_FLEX_START,
  center: Yoga.ALIGN_CENTER,
  end: Yoga.ALIGN_FLEX_END,
  stretch: Yoga.ALIGN_STRETCH
};

/**
 * Yoga Flexbox ağacı kurarak dikey akış öğelerinin (x, y, w, h) koordinatlarını hesaplar.
 * @param {Array<{ w?: number, h?: number, flexGrow?: number, align?: string }>} items
 * @param {{ width?: number, height?: number, padX?: number, padTop?: number, padBottom?: number, gap?: number, justify?: string }} opts
 * @returns {Array<{ x: number, y: number, w: number, h: number }>}
 */
export function computeStackLayout(items, { width = 1080, height = 1350, padX = 84, padTop = 84, padBottom = 84, gap = 24, justify = 'start' } = {}) {
  const root = Yoga.Node.create();
  const children = [];
  try {
    root.setWidth(width);
    root.setHeight(height);
    root.setFlexDirection(Yoga.FLEX_DIRECTION_COLUMN);
    root.setPadding(Yoga.EDGE_LEFT, padX);
    root.setPadding(Yoga.EDGE_RIGHT, padX);
    root.setPadding(Yoga.EDGE_TOP, padTop);
    root.setPadding(Yoga.EDGE_BOTTOM, padBottom);
    root.setGap(Yoga.GUTTER_ROW, gap);
    root.setJustifyContent(JUSTIFY[justify] ?? Yoga.JUSTIFY_FLEX_START);

    const innerW = Math.max(40, width - padX * 2);
    for (let i = 0; i < items.length; i++) {
      const it = items[i] || {};
      const node = Yoga.Node.create();
      node.setWidth(it.w != null ? Math.min(innerW, Math.max(40, it.w)) : innerW);
      if (it.h != null && it.h > 0) node.setHeight(it.h);
      if (it.flexGrow != null && it.flexGrow > 0) {
        node.setFlexGrow(it.flexGrow);
        node.setFlexShrink(1);
      } else {
        node.setFlexShrink(1);
      }
      if (it.align && ALIGN[it.align] != null) node.setAlignSelf(ALIGN[it.align]);
      root.insertChild(node, i);
      children.push(node);
    }

    root.calculateLayout(width, height, Yoga.DIRECTION_LTR);
    return children.map(node => {
      const l = node.getComputedLayout();
      return {
        x: Math.round(l.left),
        y: Math.round(l.top),
        w: Math.round(l.width),
        h: Math.round(l.height)
      };
    });
  } finally {
    root.freeRecursive();
  }
}

/**
 * Tuval içindeki metin katmanlarında dikey çakışma varsa Yoga ile çakışmasız yeniden yerleştirir.
 * Çakışma yoksa katmanlara dokunmaz.
 */
export function reflowCollidingStack(layers, { canvasW = 1080, canvasH = 1350, gap = 18, padBottom = 32 } = {}) {
  const textLayers = layers
    .filter(l => l.type === 'text' && l.role !== 'label' && l.role !== 'speech' && l.x >= 0 && l.y >= 0 && l.x < canvasW && l.y < canvasH)
    .sort((p, q) => p.y - q.y);
  if (textLayers.length < 2) return;

  const estH = l => l.maxH || Math.round(l.size * (l.lineHeight || 1.25));
  let hasCollision = false;
  for (let i = 1; i < textLayers.length; i++) {
    const prev = textLayers[i - 1];
    const curr = textLayers[i];
    const overlapX = Math.min(prev.x + prev.w, curr.x + curr.w) - Math.max(prev.x, curr.x);
    if (overlapX > 24 && curr.y < prev.y + estH(prev) + 10) {
      hasCollision = true;
      break;
    }
  }
  if (!hasCollision) return;

  // Yalnızca dikeyde çakışan blokları Yoga sütununda yeniden akıt
  const startY = textLayers[0].y;
  const availH = Math.max(200, canvasH - padBottom - startY);
  const items = textLayers.map(l => ({ w: l.w, h: estH(l) }));
  const boxes = computeStackLayout(items, {
    width: canvasW,
    height: startY + availH + padBottom,
    padX: 0,
    padTop: startY,
    padBottom,
    gap
  });
  for (let i = 0; i < textLayers.length; i++) {
    const l = textLayers[i];
    const b = boxes[i];
    l.y = b.y;
    if (l.maxH != null && b.h > 0 && b.h < l.maxH) {
      l.maxH = Math.max(Math.round(l.size * 1.3), b.h);
    }
  }
}
