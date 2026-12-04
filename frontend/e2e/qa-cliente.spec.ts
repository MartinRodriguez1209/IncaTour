/**
 * QA del perfil cliente sobre la UI real (catálogo, registro, compra, mis reservas, reseñas y celular).
 * Correr: URL_FRONT=http://localhost:5202 URL_API=http://localhost:3102/api npx playwright test e2e/qa-cliente.spec.ts
 * Ensucia la base de UI (compra y cancela de verdad). Capturas en test-results/qa-cliente/
 */
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const API = process.env.URL_API ?? "http://localhost:3102/api";
const CAP = "test-results/qa-cliente";
const JUAN = { email: "juan@test.com", contrasenia: "cliente123" };

type Salida = { idsalida: number; fechaInicio: string; fechaFin: string; stockLocal: number; cupoDisponible: number; maximoPorReserva: number; precioPersona: number | null; ventaAbierta?: boolean; fechaLimiteReintegro: string | null };
type Paquete = { idpaquete: number; nombre: string; precios: { precio: number }[]; salidasDisponibles: Salida[]; resenias: { cantidad: number; promedio: number | null } };

let pasaporte = Date.now() % 10000000;
const catalogo = async (r: APIRequestContext): Promise<Paquete[]> => (await (await r.get(`${API}/catalogo`)).json()).data;
const token = async (r: APIRequestContext) => (await (await r.post(`${API}/auth/login`, { data: JUAN })).json()).data.token as string;
const misReservas = async (r: APIRequestContext, t: string) =>
    (await (await r.get(`${API}/reservas/mis-reservas`, { headers: { Authorization: `Bearer ${t}` } })).json()).data as any[];
const comprable = (s: Salida) => s.ventaAbierta !== false && s.stockLocal > 0 && s.precioPersona != null;
const fechaBoton = (iso: string) => new Date(iso).toLocaleDateString("es-AR", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });

async function entrar(page: Page) {
    await page.goto("/login");
    await page.locator('input[type="email"]').fill(JUAN.email);
    await page.locator('input[type="password"]').fill(JUAN.contrasenia);
    await page.getByRole("button", { name: "Ingresar" }).click();
    await page.waitForURL((u) => !u.pathname.includes("login"));
}

/** Abre la compra de una salida comprable (la de más lugares, o la que cumpla `elegir`) */
async function abrirCompra(page: Page, r: APIRequestContext, elegir: (s: Salida) => boolean = () => true) {
    const ops = (await catalogo(r)).flatMap((p) => p.salidasDisponibles.filter(comprable).filter(elegir).map((s) => ({ p, s })));
    ops.sort((a, b) => b.s.stockLocal - a.s.stockLocal);
    const { p, s } = ops[0]!;
    await page.goto("/catalogo");
    await page.locator("article", { hasText: p.nombre }).getByRole("button", { name: "Comprar", exact: true }).click();
    await page.getByRole("button").filter({ hasText: `Salida: ${fechaBoton(s.fechaInicio)}` }).first().click();
    if (!(await page.locator("#pasajero-0-nombre").isVisible())) await page.getByRole("button", { name: "+ Agregar pasajero vacío" }).click();
    return { p, s };
}

async function cargar(page: Page, i: number, o: { tarjeta?: string } = {}) {
    await page.locator(`#pasajero-${i}-nombre`).fill(`Qa Cliente ${String.fromCharCode(65 + i)}`);
    await page.locator(`#pasajero-${i}-pasaporte`).fill(`QAC${pasaporte++}`);
    await page.locator(`#pasajero-${i}-nacionalidad`).fill("Argentina");
    await page.locator(`#pasajero-${i}-vencimiento`).fill("2036-01-01");
    await page.locator("#tarjeta-numero").fill(o.tarjeta ?? "4242424242424242");
    await page.locator("#tarjeta-titular").fill("QA CLIENTE");
    await page.locator("#tarjeta-vencimiento").fill("12/30");
    await page.locator("#tarjeta-cvv").fill("123");
}

const sinScrollHorizontal = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

test.describe("Catálogo", () => {
    test("Rango de precio imposible (desde 5000 hasta 10) muestra vacío sin romperse", async ({ page }) => {
        await page.goto("/catalogo");
        await page.getByLabel("Precio desde (USD)").fill("5000");
        await page.getByLabel("Precio hasta (USD)").fill("10");
        await expect(page.getByText("No se encontraron paquetes turísticos con los filtros seleccionados.")).toBeVisible();
        await page.screenshot({ path: `${CAP}/catalogo-precio-imposible.png`, fullPage: true });
        // Lo deseable: avisar que el rango está invertido, no solo "no hay paquetes"
        await expect(page.getByText(/desde.*mayor|rango.*inválido|invertid/i)).toBeVisible({ timeout: 2000 });
    });

    test("Precio negativo en el filtro no se acepta", async ({ page }) => {
        await page.goto("/catalogo");
        await page.getByLabel("Precio hasta (USD)").fill("-50");
        await page.screenshot({ path: `${CAP}/catalogo-precio-negativo.png`, fullPage: true });
        await expect(page.getByLabel("Precio hasta (USD)")).not.toHaveValue("-50");
    });

    test("Fechas invertidas (desde > hasta) tipeadas a mano", async ({ page }) => {
        await page.goto("/catalogo");
        await page.getByLabel("Salidas hasta").fill("2026-01-01");
        await page.getByLabel("Salidas desde").fill("2027-12-31");
        await page.screenshot({ path: `${CAP}/catalogo-fechas-invertidas.png`, fullPage: true });
        await expect(page.getByText("No se encontraron paquetes turísticos con los filtros seleccionados.")).toBeVisible();
        await expect(page.getByText(/desde.*posterior|rango.*inválido|invertid/i)).toBeVisible({ timeout: 2000 });
    });

    test("Filtro 'precio hasta' solo deja paquetes con alguna salida a ese precio", async ({ page, request }) => {
        const paquetes = await catalogo(request);
        // Un tope entre el 'desde' de la tarjeta y el precio real de sus salidas
        const caso = paquetes.find((p) => {
            const desde = Math.min(...p.precios.map((t) => t.precio));
            const salidas = p.salidasDisponibles.filter((s) => s.precioPersona != null).map((s) => s.precioPersona!);
            return salidas.length && Math.min(...salidas) > desde;
        });
        test.skip(!caso, "todos los 'desde' coinciden con alguna salida");
        const desde = Math.min(...caso!.precios.map((t) => t.precio));
        await page.goto("/catalogo");
        await page.getByLabel("Precio hasta (USD)").fill(String(desde));
        const tarjeta = page.locator("article", { hasText: caso!.nombre });
        await page.screenshot({ path: `${CAP}/catalogo-precio-desde-sin-salida.png`, fullPage: true });
        // Si aparece, el cliente entra y ninguna salida cuesta eso: el 'Desde' de la tarjeta no se puede comprar
        await expect(tarjeta, `${caso!.nombre}: tarjeta 'Desde ${desde}' pero sus salidas cuestan ${caso!.salidasDisponibles.map((s) => s.precioPersona).join(",")}`).toHaveCount(0);
    });

    test("Promedio y cantidad de reseñas: tarjeta == API == panel", async ({ page, request }) => {
        const p = (await catalogo(request)).sort((a, b) => b.resenias.cantidad - a.resenias.cantidad)[0]!;
        const det = await (await request.get(`${API}/catalogo/${p.idpaquete}/resenias`)).json();
        expect(det.resumen.promedio).toBe(p.resenias.promedio);
        expect(det.total).toBe(p.resenias.cantidad);
        await page.goto("/catalogo");
        const tarjeta = page.locator("article", { hasText: p.nombre });
        await expect(tarjeta).toContainText(`${p.resenias.cantidad} reseñas`);
        if (p.resenias.promedio !== null) await expect(tarjeta).toContainText(p.resenias.promedio.toLocaleString("es-AR"));
    });
});

test.describe("Registro y sesión", () => {
    test("Registro con email ya usado muestra el error del back", async ({ page }) => {
        await page.goto("/registro");
        await page.locator("#registro-nombre").fill("Juan");
        await page.locator("#registro-apellido").fill("Repetido");
        await page.locator("#registro-email").fill("  JUAN@test.com ");
        await page.locator("#registro-contrasenia").fill("clave1234");
        await page.locator("#registro-confirmar-contrasenia").fill("clave1234");
        await page.getByRole("button", { name: "Crear cuenta de cliente" }).click();
        await expect(page.getByText(/ya existe|ya está registrado/i)).toBeVisible();
        await page.screenshot({ path: `${CAP}/registro-duplicado.png`, fullPage: true });
    });

    test("Registro con nombre de 64 letras, apellido con guion y contraseña de 7", async ({ page }) => {
        await page.goto("/registro");
        await page.locator("#registro-nombre").fill("A".repeat(64));
        await page.locator("#registro-apellido").fill("Pérez-Gómez");
        await page.locator("#registro-email").fill(`qa.${Date.now()}@test.com`);
        await page.locator("#registro-contrasenia").fill("1234567");
        await page.locator("#registro-confirmar-contrasenia").fill("1234567");
        await page.getByRole("button", { name: "Crear cuenta de cliente" }).click();
        await page.screenshot({ path: `${CAP}/registro-limites.png`, fullPage: true });
        await expect(page.getByRole("alert").filter({ hasText: /8 caracteres/ })).toBeVisible();
        // 64 letras es el máximo del back: el front tiene que aceptarlo (sin error en el nombre)
        await expect(page.getByRole("alert").filter({ hasText: /nombre/i })).toHaveCount(0);
        // El back rechaza el guion: el front tiene que avisarlo antes de enviar
        await expect(page.getByRole("alert").filter({ hasText: /apellido/i })).toBeVisible();
    });

    test("Token manipulado en el navegador: vuelve al login, sin pantalla en blanco", async ({ page }) => {
        await entrar(page);
        await page.evaluate(() => {
            const t = localStorage.getItem("incatour.token")!;
            const [h, p, s] = t.split(".");
            const datos = JSON.parse(atob(p!.replace(/-/g, "+").replace(/_/g, "/")));
            localStorage.setItem("incatour.token", `${h}.${btoa(JSON.stringify({ ...datos, idusuario: 1, rol: "ADMIN" })).replace(/=+$/, "")}.${s}`);
        });
        await page.goto("/mis-reservas");
        await page.waitForURL(/login/, { timeout: 10000 });
        await page.screenshot({ path: `${CAP}/token-manipulado.png`, fullPage: true });
        await expect(page.locator("body")).not.toBeEmpty();
    });

    test("Token manipulado con rol ADMIN no abre la gestión", async ({ page }) => {
        await entrar(page);
        await page.evaluate(() => {
            const u = JSON.parse(localStorage.getItem("incatour.usuario")!);
            localStorage.setItem("incatour.usuario", JSON.stringify({ ...u, rol: "ADMIN" }));
        });
        await page.goto("/gestion/reservas");
        await page.waitForTimeout(2500);
        await page.screenshot({ path: `${CAP}/usuario-rol-admin-falso.png`, fullPage: true });
        console.log("URL con rol falso:", page.url(), (await page.locator("body").innerText()).slice(0, 400).replace(/\s+/g, " "));
        // El back rechaza (403): lo que importa es que no quede una pantalla de gestión rota ni en blanco
        await expect(page.locator("body")).not.toHaveText(/^\s*$/);
        // El front arma el menú con el rol guardado en localStorage: un cliente que lo edita ve el panel de gestión entero
        await expect(page.getByText("Panel de Gestión")).toHaveCount(0);
    });
});

test.describe("Compra", () => {
    test("Lugares libres vs pasajeros que deja agregar", async ({ page, request }) => {
        await entrar(page);
        const { s } = await abrirCompra(page, request, (x) => x.maximoPorReserva < x.stockLocal);
        for (let i = 1; i < s.stockLocal + 2; i++) {
            const b = page.getByRole("button", { name: "+ Agregar pasajero vacío" });
            if (await b.isDisabled()) break;
            await b.click();
        }
        const filas = await page.locator('[id^="pasajero-"][id$="-nombre"]').count();
        await page.screenshot({ path: `${CAP}/compra-tope-por-hotel.png`, fullPage: true });
        expect(filas).toBe(s.maximoPorReserva);
        await expect(page.getByText(`En esta salida entran hasta ${s.maximoPorReserva} pasajeros por reserva`)).toBeVisible();
    });

    test("Pasaportes repetidos con distinta mayúscula y vencimiento el último día", async ({ page, request }) => {
        await entrar(page);
        const { s } = await abrirCompra(page, request, (x) => x.maximoPorReserva >= 2);
        await page.getByRole("button", { name: "+ Agregar pasajero vacío" }).click();
        await cargar(page, 0);
        await cargar(page, 1);
        await page.locator("#pasajero-0-pasaporte").fill("qa-dup-1");
        await page.locator("#pasajero-1-pasaporte").fill("QA-DUP-1");
        await page.locator("#pasajero-1-vencimiento").fill(s.fechaFin.slice(0, 10));
        await page.getByRole("button", { name: /Confirmar y pagar/ }).click();
        await expect(page.getByText("Este pasaporte está repetido en la nómina.")).toBeVisible();
        await expect(page.getByText(/Tiene que vencer después/)).toBeVisible();
        await page.screenshot({ path: `${CAP}/compra-pasaportes.png`, fullPage: true });
    });

    test("Tarjeta rechazada: mensaje claro y el stock no cambia", async ({ page, request }) => {
        await entrar(page);
        const { s } = await abrirCompra(page, request);
        await cargar(page, 0, { tarjeta: "4242424242420000" });
        await page.getByRole("button", { name: /Confirmar y pagar/ }).click();
        await expect(page.getByText(/Pago rechazado/i).first()).toBeVisible({ timeout: 15000 });
        await page.screenshot({ path: `${CAP}/compra-rechazada.png`, fullPage: true });
        const despues = (await catalogo(request)).flatMap((p) => p.salidasDisponibles).find((x) => x.idsalida === s.idsalida)!;
        expect(despues.stockLocal).toBe(s.stockLocal);
    });

    test("Recargar a mitad de la compra no deja pantalla en blanco", async ({ page, request }) => {
        await entrar(page);
        await abrirCompra(page, request);
        await page.locator("#pasajero-0-nombre").fill("Recarga Prueba");
        await page.reload();
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `${CAP}/compra-recarga.png`, fullPage: true });
        await expect(page.locator("body")).not.toHaveText(/^\s*$/);
        await expect(page.getByText(/Camino|Salkantay|Lares|Reservar paquete|catálogo/i).first()).toBeVisible();
    });

    test("Doble clic en pagar compra una sola vez; precio igual en pantalla, confirmación, Mis reservas y comprobante", async ({ page, request }) => {
        await entrar(page);
        const t = await token(request);
        const antes = (await misReservas(request, t)).length;
        const { s } = await abrirCompra(page, request);
        await cargar(page, 0);
        const boton = page.getByRole("button", { name: /Confirmar y pagar/ });
        const textoBoton = (await boton.textContent()) ?? "";
        await boton.dblclick();
        await expect(page.getByText(/RES-\d+/).first()).toBeVisible({ timeout: 20000 });
        await page.screenshot({ path: `${CAP}/compra-confirmada.png`, fullPage: true });
        const lista = await misReservas(request, t);
        expect(lista.length, "una sola reserva nueva").toBe(antes + 1);
        const nueva = lista.sort((a, b) => b.idreserva - a.idreserva)[0];
        expect(nueva.precioCongelado).toBe(s.precioPersona);
        // El monto del botón de pagar y el de la reserva
        expect(textoBoton.replace(/\D/g, "")).toContain(String(s.precioPersona));
        const comp = await (await request.get(`${API}/reservas/${nueva.idreserva}/comprobante`, { headers: { Authorization: `Bearer ${t}` } })).json();
        expect(comp.data.totalPagado).toBe(s.precioPersona);
        const descarga = page.waitForEvent("download", { timeout: 15000 });
        await page.getByRole("button", { name: /Descargar comprobante/ }).click();
        const d = await descarga;
        expect(d.suggestedFilename()).toMatch(/\.pdf$/);
    });
});

test.describe("Mis reservas", () => {
    test("Cancelar: modal con Esc, reintegro prometido == registrado", async ({ page, request }) => {
        const t = await token(request);
        // Una reserva propia nueva para cancelar
        const s = (await catalogo(request)).flatMap((p) => p.salidasDisponibles).filter(comprable).sort((a, b) => b.stockLocal - a.stockLocal)[0]!;
        const compra = await request.post(`${API}/reservas`, {
            headers: { Authorization: `Bearer ${t}` },
            data: { idsalida: s.idsalida, medioPago: "TARJETA", pasajeros: [{ nombreCompleto: "Cancela Prueba", nroPasaporte: `QAX${pasaporte++}`, nacionalidad: "Argentina", fechaVencimientoPasaporte: "2036-01-01" }], tarjeta: { numero: "4242424242424242", titular: "QA", vencimiento: "12/30", cvv: "123" } },
        });
        const { data: r } = await compra.json();
        const prom = (await (await request.get(`${API}/reservas/${r.idreserva}/cancelacion`, { headers: { Authorization: `Bearer ${t}` } })).json()).data;
        await entrar(page);
        await page.goto("/mis-reservas");
        const fila = page.locator("tr, article, li").filter({ hasText: r.nroReserva }).first();
        await expect(fila).toBeVisible();
        await fila.getByRole("button", { name: /Cancelar reserva|Acciones|más/i }).first().click();
        if (await page.getByRole("menuitem", { name: "Cancelar reserva" }).isVisible().catch(() => false)) await page.getByRole("menuitem", { name: "Cancelar reserva" }).click();
        await expect(page.getByText(/reintegro/i).first()).toBeVisible();
        await page.screenshot({ path: `${CAP}/cancelar-modal.png`, fullPage: true });
        await page.keyboard.press("Escape");
        await page.waitForTimeout(500);
        const s2 = (await (await request.get(`${API}/reservas/${r.idreserva}`, { headers: { Authorization: `Bearer ${t}` } })).json()).data;
        expect(s2.estado).toBe("CONFIRMADA");
        const cancel = await request.post(`${API}/reservas/${r.idreserva}/cancelar`, { headers: { Authorization: `Bearer ${t}` }, data: {} });
        const c = (await cancel.json()).data;
        expect(c.reembolso.montoReembolsado).toBe(prom.montoAReintegrar);
        const otra = await request.post(`${API}/reservas/${r.idreserva}/cancelar`, { headers: { Authorization: `Bearer ${t}` }, data: {} });
        expect([400, 409]).toContain(otra.status());
        await page.reload();
        await expect(page.locator("tr, article, li").filter({ hasText: r.nroReserva }).first()).toContainText(/Cancelada/i);
        await page.screenshot({ path: `${CAP}/cancelada-en-lista.png`, fullPage: true });
    });
});

test.describe("Celular 375x812", () => {
    test.use({ viewport: { width: 375, height: 812 } });

    test("Catálogo sin scroll horizontal", async ({ page }) => {
        await page.goto("/catalogo");
        await page.locator("article").first().waitFor();
        await page.screenshot({ path: `${CAP}/movil-catalogo.png`, fullPage: true });
        expect(await sinScrollHorizontal(page)).toBe(true);
    });

    test("Compra sin scroll horizontal", async ({ page, request }) => {
        await entrar(page);
        await abrirCompra(page, request);
        await page.screenshot({ path: `${CAP}/movil-compra.png`, fullPage: true });
        expect(await sinScrollHorizontal(page)).toBe(true);
        await expect(page.getByRole("button", { name: /Confirmar y pagar/ }).first()).toBeVisible();
    });

    test("Mis reservas sin scroll horizontal", async ({ page }) => {
        await entrar(page);
        await page.goto("/mis-reservas");
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `${CAP}/movil-mis-reservas.png`, fullPage: true });
        expect(await sinScrollHorizontal(page)).toBe(true);
    });
});
