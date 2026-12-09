// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 07/12/2026
import { test, expect, type Page } from "@playwright/test";

/**
 * US-03.06 Ver fotos de objetos reales en la portada (issue #532) · tests e2e de la tarea #537
 * Un test por criterio de aceptación (el peso de las fotos lo cubre `frontend/tests`). La portada es
 * pública y solo se lee: no hace falta sesión ni datos del seed, solo el frontend en marcha.
 */
const TILES = ".home-hero-art .home-hero-tile";
const PHOTOS = ".home-hero-art .home-hero-photo";

async function openHome(page: Page) {
  await page.goto("/");
  await expect(page.locator(".home-hero-art")).toBeAttached();
}

test.describe("Fotos de objetos en la portada (US-03.06)", () => {
  test("en el ordenador, el mosaico muestra seis fotos con el icono de su categoría", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openHome(page);

    const mosaic = page.locator(".home-hero-art");
    await expect(mosaic).toHaveAttribute("aria-hidden", "true");
    await expect(page.locator(TILES)).toHaveCount(6);

    const photos = page.locator(PHOTOS);
    await expect(photos).toHaveCount(6);
    for (const photo of await photos.all()) {
      await expect(photo).toBeVisible();
      await expect(photo).toHaveAttribute("alt", "");
      // La foto se ha cargado de verdad, no se ve un hueco roto
      await expect
        .poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0);
    }
    // Cada cuadro lleva el icono de su categoría en una pastilla
    await expect(page.locator(`${TILES} .home-hero-chip .icon`)).toHaveCount(6);
  });

  test("en el móvil, se ve una tira de tres fotos y la página no se desborda", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openHome(page);

    const visibleTiles = page.locator(`${TILES}:visible`);
    await expect(visibleTiles).toHaveCount(3);
    await expect(page.locator(`${PHOTOS}:visible`)).toHaveCount(3);

    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("si una foto no carga, se ve el cuadro con su icono y sin imagen rota", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    // Bloquea la foto 3 (en sus dos densidades) antes de abrir la portada
    await page.route(/\/hero-3(@2x)?(-[^/]*)?\.webp/, (route) =>
      // En dev, Vite también sirve la foto como módulo JS (`?import`): solo se corta la imagen
      route.request().resourceType() === "image" ? route.abort() : route.continue(),
    );
    await openHome(page);

    const fallback = page.locator(`${TILES}.is-fallback`);
    await expect(fallback).toHaveCount(1);
    await expect(fallback.locator("img")).toHaveCount(0);
    await expect(fallback.locator(".icon")).toBeVisible();

    // Las otras cinco siguen con su foto
    await expect(page.locator(PHOTOS)).toHaveCount(5);
  });

  test("con «reducir movimiento», las fotos no flotan", async ({ browser }) => {
    const context = await browser.newContext({
      reducedMotion: "reduce",
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();
    await openHome(page);

    const animations = await page.locator(TILES).evaluateAll((tiles) =>
      tiles.map((tile) => {
        const style = getComputedStyle(tile);
        return {
          duration: style.animationDuration,
          iterations: style.animationIterationCount,
        };
      }),
    );
    expect(animations).toHaveLength(6);
    for (const { duration, iterations } of animations) {
      // El navegador devuelve 0.01ms como «1e-05s»
      const seconds = duration.endsWith("ms")
        ? parseFloat(duration) / 1000
        : parseFloat(duration);
      expect(seconds).toBeLessThan(0.001);
      expect(iterations).toBe("1");
    }
    await context.close();
  });
});
