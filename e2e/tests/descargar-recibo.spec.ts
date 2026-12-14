// US-07.03 Descargar el recibo de un pago (issue #594) · tests e2e de la tarea #763
// Generado con asistencia de IA (Claude) – pendiente de revisar por Kai
//
// Casos CP-RCB-01..05 de docs/testing.md. Con bruno solo se lee: tiene en el seed varios pagos
// cobrados y la «Tienda de campaña para 4 personas» cancelada con penalización. Lo esperado sale
// de `GET /api/usuarios/me/pagos` en cada ejecución, no de cifras fijas. El texto del PDF se lee
// de la descarga: el PDF va sin comprimir y cada texto entero en un `(…) Tj`. No hace falta
// cambiar el seed y se puede repetir sin `db:seed`.
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const API_URL = process.env.API_URL ?? 'http://localhost:3000/api';
const PASSWORD = 'Rentit2026';
const BRUNO = { email: 'bruno@rentit.test', password: PASSWORD };
const ANA = { email: 'ana@rentit.test', password: PASSWORD };
type User = { email: string; password: string };

const TENT = 'Tienda de campaña para 4 personas';
const RECEIPT_ERROR = 'No se ha podido generar el recibo. Inténtalo de nuevo.';
const FORBIDDEN = 'Solo el arrendatario de este pago puede descargar su recibo.';
const DEPOSIT: Record<string, string> = {
  pending: 'Pendiente',
  held: 'Retenida',
  released: 'Liberada',
  charged: 'Ejecutada',
  collected: 'Retenida',
  returned: 'Devuelta',
};

type Payment = {
  id: string;
  reservationId: string;
  item: { id: string; title: string };
  startDate: string;
  endDate: string;
  paidAt: string;
  rentalAmount: string;
  deliveryAmount: string;
  totalAmount: string;
  deposit: { amount: string; status: string } | null;
  deliveryRefundAmount: string | null;
  cancellation: { penaltyAmount: string; refundAmount: string } | null;
};

// «28,50 €» con un espacio normal, como el texto del PDF
const euros = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
const money = (amount: string) => euros.format(Number(amount)).replace(/\s/g, ' ');
const day = (iso: string) => iso.split('-').reverse().join('/');
const madridDay = (instant: string) =>
  new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(instant));
const fileName = (id: string) => `recibo-rentit-${id.slice(0, 8).toUpperCase()}.pdf`;

async function login(page: Page, user: User) {
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(user.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('link', { name: 'Mi perfil', exact: true })).toBeVisible();
}

async function tokenOf(request: APIRequestContext, user: User): Promise<string> {
  const session = await request.post(`${API_URL}/auth/login`, { data: user });
  expect(session.status()).toBe(200);
  return (await session.json()).token;
}

async function paymentsFromApi(request: APIRequestContext, user: User): Promise<Payment[]> {
  const response = await request.get(`${API_URL}/usuarios/me/pagos`, {
    headers: { Authorization: `Bearer ${await tokenOf(request, user)}` },
  });
  expect(response.status()).toBe(200);
  return response.json();
}

async function ownerOf(request: APIRequestContext, payment: Payment): Promise<string> {
  const response = await request.get(`${API_URL}/objetos/${payment.item.id}`);
  expect(response.status()).toBe(200);
  return (await response.json()).owner.username;
}

function cards(page: Page): Locator {
  return page.locator('.payment-card');
}

// La tarjeta de un pago, por la solicitud a la que lleva: dos pagos pueden ser del mismo objeto
function card(page: Page, payment: Payment): Locator {
  return cards(page).filter({ has: page.locator(`a[href$="solicitud=${payment.reservationId}"]`) });
}

async function openPayments(page: Page) {
  await page.getByRole('link', { name: 'Mi perfil', exact: true }).click();
  await page.getByRole('link', { name: 'Mis pagos' }).click();
  await expect(page).toHaveURL(/\/mis-pagos$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Mis pagos' })).toBeVisible();
}

// Los textos del PDF, en orden: lo que va dentro de cada `(…) Tj`, con `\(`, `\)` y `\\`
// desescapados. El PDF usa WinAnsi: el euro es el byte 0x80, que en latin1 sale como U+0080.
function pdfTexts(pdf: Buffer): string[] {
  const texts: string[] = [];
  for (const match of pdf.toString('latin1').matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g)) {
    texts.push(match[1].replace(/\\([()\\])/g, '$1').replace(/\x80/g, '€'));
  }
  return texts;
}

async function readDownload(download: { path(): Promise<string> }): Promise<Buffer> {
  return readFile((await download.path()) as string);
}

function cancelledTent(payments: Payment[]): Payment {
  const payment = payments.find((p) => p.item.title === TENT && p.cancellation);
  expect(payment, `Falta el pago cancelado de «${TENT}»: ejecuta \`npm run db:seed\``).toBeTruthy();
  return payment!;
}

// Pulsa «Descargar recibo» en la tarjeta del pago y devuelve la descarga y la respuesta de la API
async function downloadFrom(page: Page, payment: Payment) {
  const [download, response] = await Promise.all([
    page.waitForEvent('download'),
    page.waitForResponse((r) => r.url().endsWith(`/pagos/${payment.id}/recibo`)),
    card(page, payment).getByRole('button', { name: 'Descargar recibo' }).click(),
  ]);
  return { download, response };
}

test.describe('US-07.03 Descargar el recibo de un pago', () => {
  // Criterio 1
  test('[CP-RCB-01] cada pago de «Mis pagos» tiene su botón «Descargar recibo»', async ({
    page,
    request,
  }) => {
    const payments = await paymentsFromApi(request, BRUNO);
    expect(payments.length).toBeGreaterThan(1);

    await login(page, BRUNO);
    await openPayments(page);

    await expect(cards(page)).toHaveCount(payments.length);
    await expect(page.getByRole('button', { name: 'Descargar recibo' })).toHaveCount(
      payments.length,
    );
    for (const payment of payments) {
      await expect(
        card(page, payment).getByRole('button', { name: 'Descargar recibo' }),
      ).toBeVisible();
    }
  });

  // Criterio 2
  test('[CP-RCB-02] el PDF de un pago no cancelado lleva los datos del pago y sin penalización', async ({
    page,
    request,
  }) => {
    const payments = await paymentsFromApi(request, BRUNO);
    const payment = payments.find((p) => !p.cancellation && p.deposit);
    expect(payment, 'bruno necesita un pago no cancelado con fianza').toBeTruthy();
    const owner = await ownerOf(request, payment!);

    await login(page, BRUNO);
    await openPayments(page);
    const { download, response } = await downloadFrom(page, payment!);

    // Cabeceras de la API
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/pdf');
    expect(response.headers()['content-disposition']).toContain(
      `filename="${fileName(payment!.id)}"`,
    );
    expect(response.headers()['cache-control']).toContain('no-store');

    // El fichero descargado
    expect(download.suggestedFilename()).toBe(fileName(payment!.id));
    const pdf = await readDownload(download);
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(500);
    expect(pdf.toString('latin1')).toContain('%%EOF');
    expect(Number(response.headers()['content-length'])).toBe(pdf.length);

    // El texto del PDF: los datos del pago, con los importes de la API
    const texts = pdfTexts(pdf);
    expect(texts).toContain('Rentit');
    expect(texts).toContain('Recibo de pago');
    expect(texts).toContain(`Referencia: ${payment!.id.slice(0, 8).toUpperCase()}`);
    expect(texts).toContain(`Fecha del pago: ${madridDay(payment!.paidAt)}`);
    expect(texts).toContain('Arrendatario: bruno');
    expect(texts).toContain(`Propietario: ${owner}`);
    expect(texts).toContain(`Objeto: ${payment!.item.title}`);
    expect(texts).toContain(
      `Fechas del alquiler: del ${day(payment!.startDate)} al ${day(payment!.endDate)}`,
    );
    for (const [label, amount] of [
      ['Alquiler', payment!.rentalAmount],
      ['Entrega', payment!.deliveryAmount],
      ['Total', payment!.totalAmount],
    ]) {
      const at = texts.indexOf(label);
      expect(at, `Falta «${label}» en el PDF`).toBeGreaterThan(-1);
      expect(texts[at + 1]).toBe(money(amount));
    }
    expect(texts).toContain(
      `Fianza: ${money(payment!.deposit!.amount)} · ${DEPOSIT[payment!.deposit!.status]}`,
    );
    expect(texts.join('\n')).not.toContain('Penalización');
    expect(texts.join('\n')).not.toContain('Reembolso');

    // No sale de «Mis pagos» y el botón vuelve a estar activo
    await expect(page).toHaveURL(/\/mis-pagos$/);
    await expect(
      card(page, payment!).getByRole('button', { name: 'Descargar recibo' }),
    ).toBeEnabled();
  });

  // Criterio 2 (cancelada)
  test('[CP-RCB-03] el PDF de la tienda cancelada lleva la penalización y el reembolso', async ({
    page,
    request,
  }) => {
    const tent = cancelledTent(await paymentsFromApi(request, BRUNO));

    await login(page, BRUNO);
    await openPayments(page);
    const { download, response } = await downloadFrom(page, tent);

    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/pdf');
    expect(download.suggestedFilename()).toBe(fileName(tent.id));
    const pdf = await readDownload(download);
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');

    const texts = pdfTexts(pdf);
    expect(texts).toContain(`Objeto: ${TENT}`);
    expect(texts).toContain('Reserva cancelada');
    for (const [label, amount] of [
      ['Penalización', tent.cancellation!.penaltyAmount],
      ['Reembolso', tent.cancellation!.refundAmount],
    ]) {
      const at = texts.indexOf(label);
      expect(at, `Falta «${label}» en el PDF`).toBeGreaterThan(-1);
      expect(texts[at + 1]).toBe(money(amount));
    }
    if (tent.deliveryRefundAmount) {
      expect(texts).toContain(
        `Te devolvimos ${money(tent.deliveryRefundAmount)} de la entrega por rider.`,
      );
    }
  });

  // Criterio 3
  test('[CP-RCB-04] solo el arrendatario descarga el recibo: sin sesión 401, ana y otra cuenta 403', async ({
    request,
  }) => {
    const tent = cancelledTent(await paymentsFromApi(request, BRUNO));
    const url = `${API_URL}/pagos/${tent.id}/recibo`;

    expect((await request.get(url)).status()).toBe(401);

    // La propietaria del objeto
    const anaResponse = await request.get(url, {
      headers: { Authorization: `Bearer ${await tokenOf(request, ANA)}` },
    });
    expect(anaResponse.status()).toBe(403);
    expect((await anaResponse.json()).error).toBe(FORBIDDEN);
    expect(anaResponse.headers()['content-type']).not.toContain('application/pdf');

    // Una cuenta nueva, sin relación con el pago
    const unique = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const stranger = {
      username: `recibo_${unique}`,
      email: `recibo${unique}@rentit.test`,
      password: PASSWORD,
    };
    const created = await request.post(`${API_URL}/auth/register`, { data: stranger });
    expect(created.status(), await created.text()).toBe(201);
    const strangerResponse = await request.get(url, {
      headers: { Authorization: `Bearer ${await tokenOf(request, stranger)}` },
    });
    expect(strangerResponse.status()).toBe(403);
    expect((await strangerResponse.json()).error).toBe(FORBIDDEN);
    expect(strangerResponse.headers()['content-type']).not.toContain('application/pdf');

    // El arrendatario
    const brunoResponse = await request.get(url, {
      headers: { Authorization: `Bearer ${await tokenOf(request, BRUNO)}` },
    });
    expect(brunoResponse.status()).toBe(200);
    expect(brunoResponse.headers()['content-type']).toContain('application/pdf');
    expect((await brunoResponse.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });

  // Error
  test('[CP-RCB-05] si falla la generación sale el aviso y no se descarga; al reintentar sí', async ({
    page,
    request,
  }) => {
    const tent = cancelledTent(await paymentsFromApi(request, BRUNO));
    await login(page, BRUNO);
    await openPayments(page);

    let downloads = 0;
    page.on('download', () => (downloads += 1));
    let fail = true;
    await page.route('**/api/pagos/*/recibo', (route) =>
      fail ? route.fulfill({ status: 500, json: { error: 'Error interno.' } }) : route.fallback(),
    );

    const button = card(page, tent).getByRole('button', { name: 'Descargar recibo' });
    await button.click();
    await expect(card(page, tent).getByRole('alert')).toHaveText(RECEIPT_ERROR);
    await expect(button).toBeEnabled();
    expect(downloads).toBe(0);
    await expect(page).toHaveURL(/\/mis-pagos$/);

    fail = false;
    const { download } = await downloadFrom(page, tent);
    expect(download.suggestedFilename()).toBe(fileName(tent.id));
    expect((await readDownload(download)).subarray(0, 5).toString('latin1')).toBe('%PDF-');
    await expect(card(page, tent).getByRole('alert')).toHaveCount(0);
  });
});
