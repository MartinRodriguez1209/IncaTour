/**
 * QA del perfil admin en el front: formularios con valores límite, pantallas de gestión, menú ⋯ y contradicciones
 * entre lo que muestra cada pantalla y la base de demo (incatour_qa_admin).
 * URL_FRONT=http://localhost:5201 URL_API=http://localhost:3101/api npx playwright test e2e/qa-admin.spec.ts
 */
import { execSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";

const API = process.env.URL_API ?? "http://localhost:3101/api";
const BASE = process.env.QA_DB ?? "incatour_qa_admin";
const CAPTURAS = "test-results/qa-admin";
const sql = (q: string) =>
    execSync(`docker exec incatour_postgres psql -U postgres -d ${BASE} -tAc "${q.replace(/"/g, '\\"')}"`, { encoding: "utf8" }).trim();

async function entrar(page: Page) {
    await page.goto("/login");
    await page.locator('input[type="email"]').fill("admin@incatour.com");
    await page.locator('input[type="password"]').fill("AdminIncaTour123");
    await page.getByRole("button", { name: "Ingresar" }).click();
    await page.waitForURL((url) => !url.pathname.includes("login"));
}

async function tokenAdmin(request: import("@playwright/test").APIRequestContext) {
    const r = await request.post(`${API}/auth/login`, { data: { email: "admin@incatour.com", contrasenia: "AdminIncaTour123" } });
    const b = await r.json();
    return (b.data?.token ?? b.token) as string;
}

// Errores de JS de la página: una pantalla que tira excepciones se ve en blanco en la demo
function vigilar(page: Page) {
    const errores: string[] = [];
    page.on("pageerror", (e) => errores.push(e.message));
    page.on("response", (r) => {
        if (r.status() >= 500) errores.push(`${r.status()} ${r.url()}`);
    });
    return errores;
}

const PANTALLAS = [
    "/", "/gestion/circuitos", "/gestion/temporadas", "/gestion/paquetes", "/gestion/proveedores", "/gestion/salidas",
    "/gestion/solicitudes", "/gestion/reservas", "/gestion/reportes", "/gestion/personal", "/gestion/cuentas-guia", "/gestion/evaluaciones",
];

test.describe("QA admin", () => {
    test("todas las pantallas de gestión cargan sin errores ni 500", async ({ page }) => {
        const errores = vigilar(page);
        await entrar(page);
        for (const ruta of PANTALLAS) {
            await page.goto(ruta);
            await page.waitForLoadState("networkidle");
            const texto = (await page.locator("body").innerText()).trim();
            expect(texto.length, `pantalla vacía en ${ruta}`).toBeGreaterThan(50);
            await page.screenshot({ path: `${CAPTURAS}/pantalla${ruta.replace(/\//g, "_") || "_inicio"}.png`, fullPage: true });
        }
        expect(errores, errores.join("\n")).toEqual([]);
    });

    test("ruta inexistente y recarga a mitad de un formulario", async ({ page }) => {
        const errores = vigilar(page);
        await entrar(page);
        await page.goto("/gestion/salidas/99999999");
        await expect(page.locator("body")).not.toBeEmpty();
        await page.goto("/gestion/temporadas");
        await page.getByRole("button", { name: "Nueva temporada" }).click();
        await page.getByPlaceholder("Ej. Temporada alta 2026").fill("A medio cargar");
        await page.reload();
        await page.waitForLoadState("networkidle");
        await expect(page.getByRole("heading", { name: "Temporadas" })).toBeVisible();
        await page.goBack();
        await page.goForward();
        expect(errores).toEqual([]);
    });

    test("formulario de temporada: vacío, solo espacios, invertida, superpuesta", async ({ page }) => {
        await entrar(page);
        await page.goto("/gestion/temporadas");
        const antes = Number(sql(`select count(*) from "Temporada"`));
        await page.getByRole("button", { name: "Nueva temporada" }).click();
        await page.getByRole("button", { name: "Registrar temporada" }).click();
        await expect(page.getByRole("alert").first()).toBeVisible();

        const nombre = page.getByPlaceholder("Ej. Temporada alta 2026");
        const [ini, fin] = [page.locator('input[type="date"]').nth(0), page.locator('input[type="date"]').nth(1)];
        await nombre.fill("     ");
        await ini.fill("2060-01-01");
        await fin.fill("2060-02-01");
        await page.getByRole("button", { name: "Registrar temporada" }).click();
        await page.waitForTimeout(800);
        await page.screenshot({ path: `${CAPTURAS}/temporada-solo-espacios.png` });
        expect(Number(sql(`select count(*) from "Temporada"`)), "creó una temporada con nombre en blanco").toBe(antes);

        await nombre.fill(`QA invertida ${Date.now()}`);
        await ini.fill("2061-05-01");
        await fin.fill("2061-01-01");
        await page.getByRole("button", { name: "Registrar temporada" }).click();
        await expect(page.getByRole("alert").first()).toBeVisible();
        expect(Number(sql(`select count(*) from "Temporada"`))).toBe(antes);

        // Superpuesta con una existente: el back responde 400 y el mensaje tiene que verse en el modal
        const existente = sql(`select to_char("fechaInicio",'YYYY-MM-DD') from "Temporada" where estado='ACTIVO' limit 1`);
        await nombre.fill(`QA superpuesta ${Date.now()}`);
        await ini.fill(existente);
        await fin.fill(`${Number(existente.slice(0, 4)) + 1}${existente.slice(4)}`);
        await page.getByRole("button", { name: "Registrar temporada" }).click();
        await expect(page.getByText(/superponen/i)).toBeVisible();
        await page.screenshot({ path: `${CAPTURAS}/temporada-superpuesta.png` });

        // Esc con datos cargados: cierra sin guardar y sin romper la pantalla
        await page.keyboard.press("Escape");
        await expect(page.getByRole("heading", { name: "Temporadas" })).toBeVisible();
        expect(Number(sql(`select count(*) from "Temporada"`))).toBe(antes);
    });

    test("doble clic en Registrar temporada no crea dos", async ({ page }) => {
        await entrar(page);
        await page.goto("/gestion/temporadas");
        const nombre = `QA doble ${Date.now()}`;
        // Busca un año libre después de la última temporada
        const anio = Number(sql(`select coalesce(max(extract(year from "fechaFin")),2030)::int from "Temporada"`)) + 2;
        await page.getByRole("button", { name: "Nueva temporada" }).click();
        await page.getByPlaceholder("Ej. Temporada alta 2026").fill(nombre);
        await page.locator('input[type="date"]').nth(0).fill(`${anio}-01-01`);
        await page.locator('input[type="date"]').nth(1).fill(`${anio}-03-01`);
        await page.getByRole("button", { name: "Registrar temporada" }).dblclick();
        await page.waitForTimeout(1500);
        expect(Number(sql(`select count(*) from "Temporada" where nombre='${nombre}'`))).toBe(1);
    });

    test("nombre larguísimo no deforma la tabla de temporadas", async ({ page, request }) => {
        const token = await tokenAdmin(request);
        const anio = Number(sql(`select coalesce(max(extract(year from "fechaFin")),2030)::int from "Temporada"`)) + 2;
        const largo = "TemporadaConNombreLarguisimoSinEspacios".repeat(6);
        await request.post(`${API}/temporadas`, { headers: { Authorization: `Bearer ${token}` }, data: { nombre: largo, fechaInicio: `${anio}-01-01`, fechaFin: `${anio}-02-01` } });
        await entrar(page);
        await page.goto("/gestion/temporadas");
        await page.getByPlaceholder(/Buscar por nombre/).fill("TemporadaConNombreLarguisimo");
        await expect(page.getByText(/TemporadaConNombreLarguisimo/).first()).toBeVisible();
        await page.screenshot({ path: `${CAPTURAS}/temporada-nombre-largo.png`, fullPage: true });
        const desborda = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
        expect(desborda, "la página tiene scroll horizontal por un nombre largo").toBe(false);
        // Las acciones de la fila tienen que seguir a la vista (no empujadas fuera de la tabla)
        await expect(page.getByRole("button", { name: "Editar" }).first()).toBeInViewport();
    });

    test("menú ⋯ de salidas canceladas y finalizadas no ofrece acciones que el back rechaza", async ({ page, request }) => {
        const token = await tokenAdmin(request);
        const salidas = (await (await request.get(`${API}/salidas`, { headers: { Authorization: `Bearer ${token}` } })).json()).data as any[];
        await entrar(page);
        await page.goto("/gestion/salidas");
        await page.getByRole("tab", { name: "Historial" }).click();
        for (const estado of ["CANCELADA", "FINALIZADA"]) {
            const s = salidas.find((x) => x.estado === estado);
            if (!s) continue;
            await page.getByPlaceholder("Buscar por número de salida...").fill(s.nroSalida);
            const boton = page.getByRole("button", { name: new RegExp(`acciones de ${s.nroSalida}`, "i") }).first();
            if (!(await boton.isVisible().catch(() => false))) continue; // sin acciones: no hay menú
            await boton.click();
            await page.screenshot({ path: `${CAPTURAS}/menu-${estado.toLowerCase()}.png` });
            await expect(page.getByRole("menuitem", { name: "Cancelar salida" })).toHaveCount(0);
            await expect(page.getByRole("menuitem", { name: "Modificar logística" })).toHaveCount(0);
            await expect(page.getByRole("menuitem", { name: "Reemplazar personal" })).toHaveCount(0);
            await page.keyboard.press("Escape");
        }
    });

    test("calendario de salidas abre y vuelve a la lista", async ({ page }) => {
        const errores = vigilar(page);
        await entrar(page);
        await page.goto("/gestion/salidas");
        await page.getByRole("button", { name: "Calendario" }).click();
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${CAPTURAS}/calendario.png`, fullPage: true });
        await page.getByRole("button", { name: "Lista", exact: true }).click();
        expect(errores).toEqual([]);
    });

    test("pasajeros y manifiesto: la cantidad coincide con la base", async ({ page, request }) => {
        const token = await tokenAdmin(request);
        const fila = sql(`select s.idsalida||'|'||s."nroSalida"||'|'||sum(r."cantidadPasajeros") from "Salida" s join "Reserva" r using(idsalida) where r.estado='CONFIRMADA' and s.estado in ('PUBLICADA','CERRADA') group by s.idsalida order by s.idsalida desc limit 1`).split("\n")[0]!;
        test.skip(!fila, "no hay salidas vigentes con pasajeros");
        const [idsalida, nro, cantidad] = fila.split("|");
        const nomina = (await (await request.get(`${API}/salidas/${idsalida}/pasajeros`, { headers: { Authorization: `Bearer ${token}` } })).json()).data;
        expect(nomina.pasajeros.length, "nómina vs base").toBe(Number(cantidad));
        await entrar(page);
        await page.goto("/gestion/salidas");
        await page.getByPlaceholder("Buscar por número de salida...").fill(nro!);
        await page.getByRole("button", { name: new RegExp(`acciones de ${nro}`, "i") }).first().click();
        await page.getByRole("menuitem", { name: "Pasajeros y manifiesto" }).click();
        await page.waitForTimeout(800);
        await page.screenshot({ path: `${CAPTURAS}/manifiesto-${nro}.png`, fullPage: true });
        await expect(page.getByRole("dialog")).toBeVisible();
        await page.keyboard.press("Escape");
    });

    // ---------------- Contradicciones sobre todos los datos de la demo ----------------
    test("base: stock + vendidos = máximo en todas las salidas PUBLICADAS", async () => {
        const malas = sql(
            `select s."nroSalida"||' estado='||s.estado||' stock='||s."stockLocal"||' vendidos='||coalesce(sum(r."cantidadPasajeros") filter (where r.estado='CONFIRMADA'),0)||' max='||s."tamanoMaximo" from "Salida" s left join "Reserva" r using(idsalida) where s.estado='PUBLICADA' group by s.idsalida having s."stockLocal" + coalesce(sum(r."cantidadPasajeros") filter (where r.estado='CONFIRMADA'),0) <> s."tamanoMaximo"`,
        );
        expect(malas, malas).toBe("");
    });

    test("base: ninguna reserva CONFIRMADA en salida CANCELADA ni permiso vigente de reserva cancelada", async () => {
        expect(sql(`select count(*) from "Reserva" r join "Salida" s using(idsalida) where s.estado='CANCELADA' and r.estado='CONFIRMADA'`)).toBe("0");
        expect(sql(`select count(*) from "PermisoPasajero" p join "Reserva" r using(idreserva) where r.estado='CANCELADA' and p."estadoTramite"='EMITIDO'`)).toBe("0");
    });

    test("Salidas vs catálogo vs Reportes vs base: lugares y pasajeros", async ({ request }) => {
        const token = await tokenAdmin(request);
        const h = { headers: { Authorization: `Bearer ${token}` } };
        const salidas = (await (await request.get(`${API}/salidas`, h)).json()).data as any[];
        const catalogo = (await (await request.get(`${API}/catalogo`)).json()).data as any[];
        const enCat = new Map(catalogo.flatMap((p) => p.salidasDisponibles ?? []).map((s: any) => [s.idsalida, s]));
        const ocup = (await (await request.get(`${API}/reportes/ocupacion`, h)).json()).data;
        const enRep = new Map((ocup.salidas ?? []).map((s: any) => [s.id, s]));
        const base = new Map(
            sql(`select s.idsalida||'|'||s."stockLocal"||'|'||coalesce(sum(r."cantidadPasajeros") filter (where r.estado='CONFIRMADA'),0) from "Salida" s left join "Reserva" r using(idsalida) group by s.idsalida`)
                .split("\n").filter(Boolean).map((l) => { const [id, stock, vend] = l.split("|").map(Number); return [id, { stock, vend }]; }),
        );
        const contradicciones: string[] = [];
        for (const s of salidas) {
            const b = base.get(s.idsalida) as any;
            if (s.pasajerosConfirmados !== b?.vend) contradicciones.push(`${s.nroSalida}: Salidas dice ${s.pasajerosConfirmados} pasajeros, base ${b?.vend}`);
            const c = enCat.get(s.idsalida) as any;
            if (c && c.cupoDisponible !== b?.stock) contradicciones.push(`${s.nroSalida}: catálogo ${c.cupoDisponible} libres, base ${b?.stock}`);
            const r = enRep.get(s.idsalida) as any;
            if (r && s.estado !== "CANCELADA" && r.ocupados !== b?.vend) contradicciones.push(`${s.nroSalida}: Reportes ${r.ocupados} ocupados, base ${b?.vend}`);
        }
        expect(contradicciones, contradicciones.join("\n")).toEqual([]);
    });

    test("vendido: Salidas.totalVendido vs pagos − reembolsos vs Reportes", async ({ request }) => {
        const token = await tokenAdmin(request);
        const h = { headers: { Authorization: `Bearer ${token}` } };
        const salidas = (await (await request.get(`${API}/salidas`, h)).json()).data as any[];
        const neto = new Map(
            sql(`select s.idsalida||'|'||(coalesce((select sum(p.monto) from "Pago" p join "Reserva" r on r.idreserva=p.idreserva where r.idsalida=s.idsalida and p."estadoTransaccion"='APROBADA'),0) - coalesce((select sum(x."montoReembolsado") from "Reembolso" x join "Reserva" r on r.idreserva=x.idreserva where r.idsalida=s.idsalida),0)) from "Salida" s`)
                .split("\n").filter(Boolean).map((l) => { const [id, n] = l.split("|"); return [Number(id), Math.round(Number(n) * 100) / 100]; }),
        );
        const distintas = salidas
            .filter((s) => Math.abs((s.totalVendido ?? 0) - (neto.get(s.idsalida) ?? 0)) > 0.01)
            .map((s) => `${s.nroSalida} (${s.estado}): Salidas ${s.totalVendido} vs cobrado−reembolsado ${neto.get(s.idsalida)}`);
        const rep = (await (await request.get(`${API}/reportes/ventas`, h)).json()).data.resumen;
        const totalNeto = [...neto.values()].reduce((a, b) => a + b, 0);
        expect(Math.abs(rep.neto - totalNeto), `Reportes neto ${rep.neto} vs base ${totalNeto}`).toBeLessThan(0.02);
        expect(distintas, distintas.join("\n")).toEqual([]);
    });
});
