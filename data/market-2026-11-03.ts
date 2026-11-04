/**
 * Swappa average SALE prices by storage tier, read from each model's
 * swappa.com/prices page on 2026-11-03. Mixed condition and carrier.
 * Used two ways: (1) market value behind buyback offers, (2) the starting
 * point for hidden-store retail prices (rounded to the nearest $X9).
 */
export const MARKET_OBSERVED_AT = "2026-11-03T00:00:00Z";

/** model slug -> [storageGb, avgSaleUsd][] */
export const SWAPPA_SALE_BY_STORAGE: Record<string, [number, number][]> = {
  "iphone-17-pro-max": [[256, 999], [512, 1083], [1024, 1203], [2048, 1327]],
  "iphone-17-pro": [[256, 898], [512, 1002], [1024, 1183]],
  "iphone-17": [[256, 745], [512, 853]],
  "iphone-air": [[256, 698], [512, 766], [1024, 838]],
  "iphone-17e": [[256, 488], [512, 636]],
  "iphone-16-pro-max": [[256, 738], [512, 786], [1024, 855]],
  "iphone-16-pro": [[128, 619], [256, 678], [512, 728], [1024, 830]],
  "iphone-16-plus": [[128, 543], [256, 610], [512, 700]],
  "iphone-16": [[128, 513], [256, 588], [512, 652]],
  "iphone-16e": [[128, 370], [256, 455], [512, 530]],
  "iphone-15-pro-max": [[256, 559], [512, 587], [1024, 667]],
  "iphone-15-pro": [[128, 470], [256, 524], [512, 533], [1024, 616]],
  "iphone-15-plus": [[128, 412], [256, 459], [512, 517]],
  "iphone-15": [[128, 381], [256, 431], [512, 488]],
  "iphone-14-pro-max": [[128, 434], [256, 452], [512, 467], [1024, 544]],
  "iphone-14-pro": [[128, 350], [256, 387], [512, 412], [1024, 534]],
  "iphone-14-plus": [[128, 308], [256, 324], [512, 322]],
  "iphone-14": [[128, 283], [256, 317], [512, 372]],
  "iphone-13-pro-max": [[128, 375], [256, 396], [512, 437], [1024, 540]],
  "iphone-13-pro": [[128, 306], [256, 324], [512, 411], [1024, 393]],
  "iphone-13": [[128, 242], [256, 258], [512, 325]],
  "iphone-13-mini": [[128, 243], [256, 283], [512, 370]],
  "iphone-se-3": [[64, 119], [128, 154], [256, 215]],
  "iphone-12-pro-max": [[128, 279], [256, 291], [512, 315]],
  "iphone-12-pro": [[128, 219], [256, 254], [512, 268]],
  "iphone-12": [[64, 165], [128, 172], [256, 175]],
  "iphone-12-mini": [[64, 142], [128, 157], [256, 225]],
  "iphone-11-pro-max": [[64, 221], [256, 230], [512, 300]],
  "iphone-11-pro": [[64, 190], [256, 176], [512, 175]],
  "iphone-11": [[64, 136], [128, 157], [256, 176]],
  "iphone-se-2": [[64, 83], [128, 86], [256, 117]],
};

/** Tiers whose price is lower than a smaller tier — almost always thin data. Flag, don't trust. */
export function marketAnomalies(): { slug: string; gb: number; usd: number; smallerUsd: number }[] {
  const out: { slug: string; gb: number; usd: number; smallerUsd: number }[] = [];
  for (const [slug, rows] of Object.entries(SWAPPA_SALE_BY_STORAGE)) {
    const sorted = [...rows].sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < sorted.length; i++) {
      const prevMax = Math.max(...sorted.slice(0, i).map((r) => r[1]));
      if (sorted[i][1] < prevMax) out.push({ slug, gb: sorted[i][0], usd: sorted[i][1], smallerUsd: prevMax });
    }
  }
  return out;
}
