import type { Locator } from "@playwright/test";

export const isDrawn = (card: Locator): Promise<boolean> =>
  card.locator(".chart canvas").evaluateAll((canvases) =>
    (canvases as HTMLCanvasElement[]).some((canvas) => {
      if (canvas.width === 0 || canvas.height === 0) return false;
      const { data } =
        canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height) ?? {};
      return data?.some((value, index) => index % 4 === 3 && value > 0) ?? false;
    }),
  );
