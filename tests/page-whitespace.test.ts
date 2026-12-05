import { describe, expect, it } from "vitest";
import { analyzePageWhitespace, placeMarginInWhitespace, normalizeCardWidth, type PageWhitespace } from "../src/core/page-whitespace";
import { textContentRects } from "../src/zotero/reader-adapter";

function image(width = 200, height = 200) {
  return { width, height, data: new Uint8ClampedArray(width * height * 4).fill(255) };
}

function paint(target: ReturnType<typeof image>, x1: number, y1: number, x2: number, y2: number) {
  for (let y = y1; y < y2; y++) for (let x = x1; x < x2; x++) {
    target.data.set([0, 0, 0, 255], (y * target.width + x) * 4);
  }
}

describe("whitespace placement with readable width", () => {
  it("uses the body margin beside a vertical arXiv stamp while preserving nearby figures", () => {
    const bitmap = image(1000, 1000);
    paint(bitmap, 235, 100, 765, 900);
    paint(bitmap, 30, 100, 50, 900);
    const rects = textContentRects({ items: [{
      str: "arXiv:2605.02327v4 [cs.CV] 1 May 2026",
      transform: [0, 20, -20, 0, 50, 100], width: 800,
    }] }, { transform: [1, 0, 0, -1, 0, 1000], scale: 1 }, 1000, 1000);
    expect(rects[0].marginStamp).toBe(true);
    const options = { side: "left" as const, pageWidth: 1000, pageHeight: 1000,
      bands: [{ top: 300, bottom: 400 }] };
    const before = placeMarginInWhitespace(analyzePageWhitespace(bitmap), options);
    const after = placeMarginInWhitespace(analyzePageWhitespace(bitmap, rects), options);
    expect(before.x + before.width).toBe(20);
    expect(after.x + after.width).toBe(225);
    paint(bitmap, 150, 320, 235, 360); // figure outside the main column
    const withFigure = placeMarginInWhitespace(analyzePageWhitespace(bitmap, rects), options);
    expect(withFigure.x + withFigure.width).toBe(140);
  });

  it("protects ordinary vertical text, horizontal arXiv mentions and interior labels", () => {
    const viewport = { transform: [1, 0, 0, -1, 0, 1000], scale: 1 };
    for (const item of [
      { str: "Vertical axis", transform: [0, 20, -20, 0, 50, 900], width: 100 },
      { str: "arXiv:2605.02327", transform: [20, 0, 0, 20, 50, 900], width: 200 },
      { str: "arXiv:2605.02327", transform: [0, 20, -20, 0, 300, 900], width: 200 },
    ]) {
      const rects = textContentRects({ items: [item] }, viewport, 1000, 1000);
      expect(rects[0].marginStamp).toBeUndefined();
      const profile = analyzePageWhitespace(image(1000, 1000), rects);
      expect(Math.min(...profile.rows.map((row) => row.left))).toBeCloseTo(rects[0].left);
    }
  });

  it("protects figures without text and pale text bounds, while ignoring transparent pixels", () => {
    const bitmap = image();
    paint(bitmap, 50, 0, 150, 200);
    paint(bitmap, 150, 80, 190, 120); // a plot extending beyond the text column
    bitmap.data.set([0, 0, 0, 0], (30 * 200 + 199) * 4);
    const profile = analyzePageWhitespace(bitmap, [{ left: 0.2, right: 0.8, top: 0.15, bottom: 0.2 }]);
    expect(profile.rows.find((r) => r.top >= 0.45)!.right).toBe(0.05);
    expect(profile.rows.find((r) => r.top >= 0.15)!.right).toBeCloseTo(0.2);
    expect(profile.rows.find((r) => r.top >= 0.7)!.right).toBeCloseTo(0.25);
  });

  const profile: PageWhitespace = { rows: [
    { top: 0, bottom: 0.4, left: 0.25, right: 0.25 },
    { top: 0.4, bottom: 1, left: 0.15, right: 0.15 },
  ] };

  it("uses the narrowest margin across the whole card height, including safety padding", () => {
    const options = { side: "right" as const, pageWidth: 1200, pageHeight: 1600 };
    const abstract = placeMarginInWhitespace(profile, { ...options, bands: [{ top: 100, bottom: 500 }] });
    const crossing = placeMarginInWhitespace(profile, { ...options, bands: [{ top: 500, bottom: 800 }] });
    expect(abstract).toEqual({ x: 910, width: 360, mode: "overhang" });
    expect(crossing).toEqual({ x: 1030, width: 360, mode: "overhang" });
    expect(placeMarginInWhitespace(profile, { ...options, bands: [{ top: 100, bottom: 639 }] }).x).toBe(1030);
  });

  it("mirrors left margins and scales normalized profiles without scaling the font/card cap", () => {
    const right = placeMarginInWhitespace(profile, { side: "right", pageWidth: 1200, pageHeight: 1600 });
    const left = placeMarginInWhitespace(profile, { side: "left", pageWidth: 1200, pageHeight: 1600 });
    expect(left.x).toBe(1200 - right.x - right.width);
    expect(placeMarginInWhitespace(profile, { side: "right", pageWidth: 2400, pageHeight: 3200 }).width).toBe(360);
  });

  it("uses a narrow margin without shrinking the card or falling back to a distant paper edge", () => {
    const options = { side: "right" as const, pageWidth: 600, pageHeight: 800 };
    expect(placeMarginInWhitespace(profile, options)).toEqual({ x: 520, width: 360, mode: "overhang" });
    expect(placeMarginInWhitespace(undefined, options).mode).toBe("outside");
    expect(placeMarginInWhitespace({ rows: [{ top: 0, bottom: 1, left: 0.01, right: 0.01 }] }, options).mode).toBe("outside");
  });

  it("caps empty-page margins and never uses the centre or a double-column gutter", () => {
    const blank = analyzePageWhitespace(image());
    const placement = placeMarginInWhitespace(blank, { side: "right", pageWidth: 800, pageHeight: 1000 });
    expect(placement.x).toBeGreaterThan(800 / 2);
    expect(placement.width).toBe(360);
  });

  it("keeps the content-facing edge fixed for custom widths and validates persisted values", () => {
    const options = { side: "right" as const, pageWidth: 1200, pageHeight: 1600 };
    const normal = placeMarginInWhitespace(profile, options);
    const wide = placeMarginInWhitespace(profile, { ...options, cardWidth: 480 });
    expect(wide.x).toBe(normal.x);
    expect(wide.width).toBe(480);
    expect(normalizeCardWidth(undefined)).toBe(360);
    expect(normalizeCardWidth(NaN)).toBe(360);
    expect(normalizeCardWidth(100)).toBe(200);
    expect(normalizeCardWidth(900)).toBe(640);
  });
});
