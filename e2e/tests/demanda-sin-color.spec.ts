// Generado con asistencia de IA (Claude) – revisado por Alex Matos, 07/12/2026
import { test, expect, type Locator, type Page } from "@playwright/test";

/**
 * US-04.09 Leer la demanda del calendario sin depender del color (issue #536) · tests e2e de la tarea #541
 * Un test por criterio de aceptación (el de contraste AA lo cubre `frontend/tests/contrast.test.ts`).
 * Necesita el frontend y el backend en marcha y `npm run db:seed` ejecutado. Solo lee: usa la demanda
 * de la «Bicicleta de montaña talla M» de bruno (DEMO_DEMAND_REQUESTS en backend/prisma/demoData.ts,
 * contando desde hoy): el día 8 tiene 1 solicitud (poca), el 10 tiene 6 (mucha), el 11 tiene 4
 * (media) y el 13 ninguna (libre). Ana, que no es la propietaria, abre la ficha.
 */
const PASSWORD = "Rentit2026";
const ANA = { email: "ana@rentit.test", password: PASSWORD };
type User = typeof ANA;

const BICYCLE = "Bicicleta de montaña talla M";
const dayFormatter = new Intl.DateTimeFormat("es-ES", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const monthFormatter = new Intl.DateTimeFormat("es-ES", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const monthNames = Array.from({ length: 12 }, (_, month) =>
  new Intl.DateTimeFormat("es-ES", { month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2026, month, 1)),
  ),
);

function dateInDays(days: number): string {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days),
  )
    .toISOString()
    .slice(0, 10);
}

function dayLabel(days: number): string {
  return dayFormatter.format(new Date(`${dateInDays(days)}T00:00:00.000Z`));
}

function dayButton(panel: Locator, days: number): Locator {
  return panel.getByRole("button", {
    name: new RegExp(`^${dayLabel(days)}(,|$)`),
  });
}

function monthOrdinal(label: string): number {
  const parts = label.split(" de ");
  const monthIndex = monthNames.indexOf(parts[0]);
  if (parts.length !== 2 || monthIndex < 0) {
    throw new Error(
      `El mes del calendario no tiene el formato esperado: ${label}`,
    );
  }
  return Number(parts[1]) * 12 + monthIndex;
}

async function showMonthForDate(panel: Locator, days: number) {
  const monthHeading = panel.locator(".calendar-month");
  const targetMonth = monthFormatter.format(
    new Date(`${dateInDays(days).slice(0, 7)}-01T00:00:00.000Z`),
  );
  const targetOrdinal = monthOrdinal(targetMonth);

  for (let attempt = 0; attempt < 24; attempt++) {
    const currentMonth = (await monthHeading.textContent())?.trim();
    if (!currentMonth)
      throw new Error("No se ha encontrado el mes visible del calendario.");
    const currentOrdinal = monthOrdinal(currentMonth);
    if (currentOrdinal === targetOrdinal) return;

    const direction =
      currentOrdinal < targetOrdinal ? "Mes siguiente" : "Mes anterior";
    await panel.getByRole("button", { name: direction }).click();
    await expect(monthHeading).not.toHaveText(currentMonth);
  }

  throw new Error(`No se ha podido mostrar el mes ${targetMonth}.`);
}

async function login(page: Page, user: User) {
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill(user.email);
  await page.getByLabel("Contraseña", { exact: true }).fill(user.password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page.getByRole("link", { name: "Mi perfil" })).toBeVisible();
}

async function openItem(page: Page, title: string, query: string) {
  await page.goto(`/buscar?q=${encodeURIComponent(query)}`);
  await page
    .locator(".search-results")
    .getByRole("link", { name: title })
    .click();
  await expect(page).toHaveURL(/\/objetos\/[0-9a-f-]{36}$/);
  await expect(
    page.getByRole("heading", { level: 1, name: title }),
  ).toBeVisible();
}

const LEVELS = [
  {
    offset: 8,
    level: 1,
    count: "1 solicitud para este día",
    legend: "Poca demanda (1–2)",
  },
  {
    offset: 11,
    level: 2,
    count: "4 solicitudes para este día",
    legend: "Demanda media (3–5)",
  },
  {
    offset: 10,
    level: 3,
    count: "6 solicitudes para este día",
    legend: "Mucha demanda (6 o más)",
  },
] as const;

function dots(container: Locator): Locator {
  return container.locator(".calendar-dot");
}

// Cada punto se ve de verdad: no está oculto ni tiene tamaño cero
async function expectVisible(marks: Locator) {
  for (const mark of await marks.all()) {
    await expect(mark).toBeVisible();
    const box = await mark.boundingBox();
    expect(box?.width).toBeGreaterThan(0);
    expect(box?.height).toBeGreaterThan(0);
  }
}

test.describe("US-04.09 Leer la demanda del calendario sin depender del color", () => {
  // Los días cambian de fondo con una transición: sin animaciones, se lee el estado definitivo
  test.use({ reducedMotion: "reduce" });

  async function openCalendar(page: Page) {
    await login(page, ANA);
    await openItem(page, BICYCLE, "bicicleta");
    return page.getByRole("complementary", { name: "Alquiler de este objeto" });
  }

  // Criterio 1
  test("la leyenda tiene los cinco niveles en una rejilla ordenada", async ({
    page,
  }) => {
    const panel = await openCalendar(page);
    const legend = panel.getByRole("list", { name: "Leyenda de la demanda" });

    await expect(legend.getByRole("listitem")).toHaveText([
      "Libre",
      "Poca demanda (1–2)",
      "Demanda media (3–5)",
      "Mucha demanda (6 o más)",
      "Reservado",
    ]);
    expect(
      await legend.evaluate((element) => getComputedStyle(element).display),
    ).toBe("grid");
    for (const item of await legend.getByRole("listitem").all()) {
      await expect(item).toBeVisible();
    }
  });

  // Criterio 2: la marca de la leyenda
  test("la leyenda marca cada nivel con uno, dos o tres puntos y «Libre» con ninguno", async ({
    page,
  }) => {
    const panel = await openCalendar(page);
    const legend = panel.getByRole("list", { name: "Leyenda de la demanda" });

    await expect(
      dots(legend.getByRole("listitem").filter({ hasText: "Libre" })),
    ).toHaveCount(0);
    for (const { level, legend: label } of LEVELS) {
      const marks = dots(
        legend.getByRole("listitem").filter({ hasText: label }),
      );
      await expect(marks).toHaveCount(level);
      await expectVisible(marks);
    }
  });

  // Criterio 2: la misma marca en los días; criterio 3: «Poca demanda» se distingue de «Libre»
  test("cada día lleva los mismos puntos que su nivel en la leyenda; el día libre no lleva ninguno", async ({
    page,
  }) => {
    const panel = await openCalendar(page);

    for (const { offset, level } of LEVELS) {
      await showMonthForDate(panel, offset);
      const day = dayButton(panel, offset);
      await expect(day).toHaveClass(new RegExp(`\\bhas-demand-${level}\\b`));
      await expect(dots(day)).toHaveCount(level);
      await expectVisible(dots(day));
    }

    await showMonthForDate(panel, 13);
    await expect(dayButton(panel, 13)).not.toHaveClass(/has-demand-/);
    await expect(dots(dayButton(panel, 13))).toHaveCount(0);
  });

  // Errores y casos límite: el texto accesible no cambia
  test("los puntos son decorativos y el nombre accesible de cada día no cambia", async ({
    page,
  }) => {
    const panel = await openCalendar(page);

    for (const { offset, count } of LEVELS) {
      await showMonthForDate(panel, offset);
      const day = dayButton(panel, offset);
      await expect(day).toHaveAttribute(
        "aria-label",
        `${dayLabel(offset)}, ${count}`,
      );
      await expect(day.locator(".calendar-dots")).toHaveAttribute(
        "aria-hidden",
        "true",
      );
      // El nombre accesible sigue siendo el aria-label, sin «punto» ni números añadidos
      await expect(
        panel.getByRole("button", {
          name: `${dayLabel(offset)}, ${count}`,
          exact: true,
        }),
      ).toHaveCount(1);
    }
    await expect(
      panel
        .getByRole("list", { name: "Leyenda de la demanda" })
        .locator(".calendar-dots")
        .first(),
    ).toHaveAttribute("aria-hidden", "true");
  });

  // Alto contraste: el navegador quita los fondos y los puntos tienen que seguir pintados
  test("con los colores forzados los puntos se siguen viendo", async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: "active" });
    const panel = await openCalendar(page);
    const legend = panel.getByRole("list", { name: "Leyenda de la demanda" });
    const marks = dots(
      legend.getByRole("listitem").filter({ hasText: "Mucha demanda" }),
    );

    await expect(marks).toHaveCount(3);
    await expectVisible(marks);
    for (const mark of await marks.all()) {
      expect(
        await mark.evaluate((el) => getComputedStyle(el).backgroundColor),
      ).not.toBe("rgba(0, 0, 0, 0)");
    }
  });
});
