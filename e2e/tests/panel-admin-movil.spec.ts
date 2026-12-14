// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 07/12/2026
import { test, expect, type Page } from "@playwright/test";

/**
 * US-11.05 Usar el panel de admin desde el móvil (issue #535) · tests e2e de la tarea #540
 * Un test por criterio de aceptación. Necesita el frontend y el backend en marcha y `npm run db:seed`
 * ejecutado. Solo lee: entra como admin@rentit.test y mira el menú de `/admin`. El contador de
 * «Solicitudes» sale de las solicitudes de rider pendientes del seed (carla, que ningún e2e decide).
 */
const ADMIN = { email: "admin@rentit.test", password: "Rentit2026" };
// Tarea #768: «Verificaciones» (US-11.06). Generado con asistencia de IA – revisado por Max, 14/12/2026
const SECTIONS = ["Resumen", "Objetos", "Riders activos", "Solicitudes", "Verificaciones"];

async function loginAsAdmin(page: Page) {
  await page.goto("/login");
  await page.evaluate(() => window.localStorage.clear());
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill(ADMIN.email);
  await page.getByLabel("Contraseña", { exact: true }).fill(ADMIN.password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page).not.toHaveURL(/\/login$/);
  await page.goto("/admin");
  await expect(
    page.getByRole("navigation", { name: "Administración" }),
  ).toBeVisible();
}

function adminNav(page: Page) {
  return page.getByRole("navigation", { name: "Administración" });
}

// El menú no se desplaza en horizontal: cabe en su caja y todos sus enlaces caben en el ancho
async function navOverflows(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const nav = document.querySelector('nav[aria-label="Administración"]');
    if (!nav) return true;
    const width = document.documentElement.clientWidth;
    return (
      nav.scrollWidth > nav.clientWidth ||
      [...nav.querySelectorAll("a")].some((link) => {
        const box = link.getBoundingClientRect();
        return box.left < 0 || box.right > width;
      })
    );
  });
}

// La página entera no se desplaza en horizontal
async function pageOverflows(page: Page): Promise<boolean> {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth,
  );
}

test.describe("US-11.05 Usar el panel de admin desde el móvil", () => {
  test.use({ reducedMotion: "reduce" });

  test.describe("en el móvil (390 × 844)", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    // Criterio 1
    test("se ven todas las secciones del menú sin desplazar en horizontal", async ({
      page,
    }) => {
      await loginAsAdmin(page);
      const nav = adminNav(page);

      for (const name of SECTIONS) {
        await expect(
          nav.getByRole("link", { name: new RegExp(`^${name}`) }),
        ).toBeInViewport();
      }
      expect(await navOverflows(page)).toBe(false);
      expect(await pageOverflows(page)).toBe(false);

      // También a 360 px, el ancho mínimo de la historia
      await page.setViewportSize({ width: 360, height: 740 });
      for (const name of SECTIONS) {
        await expect(
          nav.getByRole("link", { name: new RegExp(`^${name}`) }),
        ).toBeInViewport();
      }
      expect(await navOverflows(page)).toBe(false);
      expect(await pageOverflows(page)).toBe(false);
    });

    // Criterio 1: el contador
    test("el contador de solicitudes pendientes está a la vista", async ({
      page,
    }) => {
      await loginAsAdmin(page);

      const requests = adminNav(page).getByRole("link", {
        name: /^Solicitudes/,
      });
      await expect(requests).toBeInViewport();
      await expect(requests).toContainText(/\d+\s*pendientes/);
      await expect(requests.locator(".admin-nav-count")).toBeInViewport();
    });

    // Criterio 2
    test("la sección actual se marca con aria-current y cambia al pulsar otra", async ({
      page,
    }) => {
      await loginAsAdmin(page);
      const nav = adminNav(page);
      const current = nav.locator('[aria-current="page"]');

      await expect(current).toHaveCount(1);
      await expect(current).toHaveText(/^Resumen/);

      await nav.getByRole("link", { name: /^Objetos/ }).click();
      await expect(page).toHaveURL(/\/admin\/objetos$/);
      await expect(current).toHaveCount(1);
      await expect(current).toHaveText(/^Objetos/);
      await expect(
        nav.getByRole("link", { name: /^Resumen/ }),
      ).not.toHaveAttribute("aria-current", "page");
    });
  });

  // Criterio 3
  test.describe("en el ordenador (1280 × 800)", () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test("el menú sigue en columna en la barra lateral", async ({ page }) => {
      await loginAsAdmin(page);
      const nav = adminNav(page);

      const boxes = [];
      for (const name of SECTIONS) {
        const link = nav.getByRole("link", { name: new RegExp(`^${name}`) });
        await expect(link).toBeVisible();
        boxes.push(await link.boundingBox());
      }
      // Una sola columna: mismo borde izquierdo y cada sección debajo de la anterior
      for (let index = 1; index < boxes.length; index += 1) {
        expect(boxes[index]?.x).toBe(boxes[0]?.x);
        expect(boxes[index]?.y).toBeGreaterThan(boxes[index - 1]?.y ?? 0);
      }
      expect(await navOverflows(page)).toBe(false);
      await expect(nav.locator('[aria-current="page"]')).toHaveText(/^Resumen/);
    });
  });
});
