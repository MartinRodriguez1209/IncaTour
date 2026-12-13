/**
 * Pruebas E2E de rutas y redirecciones por rol (VISITANTE, GUIA, CLIENTE, ADMIN).
 * Verifica el fix del bug donde un guía sin cerrar sesión podía ver /catalogo
 * y garantiza que cada rol acceda únicamente a sus rutas permitidas.
 */
import { expect, test, type Page } from "@playwright/test";

const CLAVES = {
    ADMIN: process.env.CLAVE_ADMIN ?? "AdminIncaTour123",
    CLIENTE: process.env.CLAVE_CLIENTE ?? "hash123",
    GUIA: process.env.CLAVE_GUIA ?? "guia123",
} as const;

const EMAILS = {
    ADMIN: "admin@incatour.com",
    CLIENTE: "juan@test.com",
    GUIA: "carlos.guia@incatour.com",
} as const;

type RolPrueba = keyof typeof EMAILS;

async function iniciarSesionEnUi(page: Page, rol: RolPrueba, rutaLogin = "/login") {
    await page.goto(rutaLogin);
    await page.locator('input[type="email"]').fill(EMAILS[rol]);
    await page.locator('input[type="password"]').fill(CLAVES[rol]);
    await page.getByRole("button", { name: "Ingresar" }).click();
}

function pathnameDe(page: Page): string {
    return new URL(page.url()).pathname;
}

test.describe("Rutas y guardas por rol", () => {
    test.beforeEach(({ page }) => {
        test.setTimeout(90_000);
        page.on("pageerror", (err) => {
            throw new Error(`Error de JS en pantalla: ${err.message}`);
        });
    });

    test("Visitante sin sesión: accede a rutas públicas", async ({ page }) => {
        for (const rutaPublica of ["/login", "/registro", "/cliente/registro", "/catalogo"]) {
            await page.goto(rutaPublica);
            await expect.poll(() => pathnameDe(page)).toBe(rutaPublica);
            await expect(page.locator("#root")).not.toBeEmpty({ timeout: 20_000 });
        }
    });

    test("Visitante sin sesión: es redirigido a /login en todas las rutas protegidas", async ({ page }) => {
        for (const rutaProtegida of [
            "/",
            "/gestion/salidas",
            "/guia",
            "/guia/novedades",
            "/mis-reservas",
            "/cliente/reservas",
            "/mis-resenias",
            "/mi-cuenta",
        ]) {
            await page.goto(rutaProtegida);
            await expect.poll(() => pathnameDe(page)).toBe("/login");
        }
    });

    test("Guía: accede a todas sus secciones (/guia/*)", async ({ page }) => {
        await iniciarSesionEnUi(page, "GUIA");
        await page.waitForURL("**/guia**");

        for (const seccion of ["inicio", "salidas", "recorridos", "novedades", "incidentes"]) {
            await page.goto(`/guia/${seccion}`);
            await expect.poll(() => pathnameDe(page)).toBe(`/guia/${seccion}`);
            await expect(page.locator("main")).not.toBeEmpty({ timeout: 25_000 });
        }
    });

    test("Guía: si entra a /catalogo o rutas de otros roles vuelve a /guia", async ({ page }) => {
        await iniciarSesionEnUi(page, "GUIA");
        await page.waitForURL("**/guia**");

        // Rutas fuera del rol GUIA (incluyendo /catalogo, /registro, cliente, admin y 404)
        for (const rutaAjena of [
            "/catalogo",
            "/registro",
            "/cliente/registro",
            "/",
            "/gestion/salidas",
            "/gestion/paquetes",
            "/mis-reservas",
            "/cliente/reservas",
            "/mis-resenias",
            "/mi-cuenta",
            "/ruta-que-no-existe",
        ]) {
            await page.goto(rutaAjena);
            await expect.poll(() => pathnameDe(page), { message: `GUIA no debería quedar en ${rutaAjena}` }).toBe("/guia");
        }
    });

    test("Guía: si abre otra pestaña en /catalogo sin haber cerrado sesión, redirige a /guia", async ({ page, context }) => {
        await iniciarSesionEnUi(page, "GUIA");
        await page.waitForURL("**/guia**");

        const nuevaPestania = await context.newPage();
        await nuevaPestania.goto("/catalogo");
        await expect.poll(() => pathnameDe(nuevaPestania), { timeout: 20_000 }).toBe("/guia");
        await nuevaPestania.close();
    });

    test("Guía que entra a /login desde /catalogo o con ?desde=/catalogo termina en /guia", async ({ page }) => {
        await page.goto("/catalogo");
        await page.getByRole("link", { name: "Iniciar sesión" }).click();
        await expect.poll(() => pathnameDe(page)).toBe("/login");

        await page.locator('input[type="email"]').fill(EMAILS.GUIA);
        await page.locator('input[type="password"]').fill(CLAVES.GUIA);
        await page.getByRole("button", { name: "Ingresar" }).click();
        await expect.poll(() => pathnameDe(page)).toBe("/guia");

        // Con sesión ya activa de GUIA, volver a /login?desde=/catalogo tampoco rebota a /catalogo
        await page.goto("/login?desde=%2Fcatalogo");
        await expect.poll(() => pathnameDe(page)).toBe("/guia");
    });

    test("Guía con sesión vencida en /guia/novedades retoma /guia/novedades al volver a ingresar", async ({ page }) => {
        await iniciarSesionEnUi(page, "GUIA", "/login?desde=%2Fguia%2Fnovedades");
        await expect.poll(() => pathnameDe(page)).toBe("/guia/novedades");
    });

    test("Sincronización entre pestañas: si otra pestaña inicia sesión como guía, una pestaña en /catalogo redirige a /guia", async ({ page, context }) => {
        await page.goto("/catalogo");
        await expect.poll(() => pathnameDe(page)).toBe("/catalogo");

        const pestaniaGuia = await context.newPage();
        await iniciarSesionEnUi(pestaniaGuia, "GUIA");
        await expect.poll(() => pathnameDe(pestaniaGuia)).toBe("/guia");

        await expect.poll(() => pathnameDe(page)).toBe("/guia");
        await pestaniaGuia.close();
    });

    test("Guía: al cerrar sesión explícitamente limpia sesión y puede ver /catalogo como visitante", async ({ page }) => {
        await iniciarSesionEnUi(page, "GUIA");
        await page.waitForURL("**/guia**");

        await page.getByRole("button", { name: "Cerrar sesión" }).click();
        await page.getByRole("button", { name: "Sí, salir" }).click();
        await expect.poll(() => pathnameDe(page)).toBe("/login");

        await page.goto("/catalogo");
        await expect.poll(() => pathnameDe(page)).toBe("/catalogo");
    });

    test("Cliente: accede a sus rutas y es redirigido a /catalogo desde rutas de guía, admin o registro", async ({ page }) => {
        await page.goto("/catalogo");
        await page.getByRole("link", { name: "Iniciar sesión" }).click();
        await page.locator('input[type="email"]').fill(EMAILS.CLIENTE);
        await page.locator('input[type="password"]').fill(CLAVES.CLIENTE);
        await page.getByRole("button", { name: "Ingresar" }).click();
        await expect.poll(() => pathnameDe(page)).toBe("/catalogo");

        for (const rutaCliente of [
            "/catalogo",
            "/mis-reservas",
            "/cliente/reservas",
            "/mis-resenias",
            "/cliente/resenias",
            "/mi-cuenta",
            "/cliente/cuenta",
        ]) {
            await page.goto(rutaCliente);
            await expect.poll(() => pathnameDe(page)).toBe(rutaCliente);
            await expect(page.locator("main")).not.toBeEmpty();
        }

        for (const rutaAjena of [
            "/",
            "/gestion/salidas",
            "/guia",
            "/guia/novedades",
            "/registro",
            "/cliente/registro",
            "/login",
            "/ruta-que-no-existe",
        ]) {
            await page.goto(rutaAjena);
            await expect.poll(() => pathnameDe(page), { message: `CLIENTE no debería quedar en ${rutaAjena}` }).toBe("/catalogo");
        }
    });

    test("Cliente con ?desde=/mis-reservas retoma /mis-reservas, pero ?desde=/guia/novedades lo manda a /catalogo", async ({ page }) => {
        await iniciarSesionEnUi(page, "CLIENTE", "/login?desde=%2Fmis-reservas");
        await expect.poll(() => pathnameDe(page)).toBe("/mis-reservas");

        await page.evaluate(() => localStorage.clear());
        await iniciarSesionEnUi(page, "CLIENTE", "/login?desde=%2Fguia%2Fnovedades");
        await expect.poll(() => pathnameDe(page)).toBe("/catalogo");
    });

    test("Administrador: accede a gestión y vista previa de catálogo (/catalogo?vista=admin)", async ({ page }) => {
        // Entrar desde /catalogo -> "Iniciar sesión" como ADMIN debe llevar a / (Panel de Gestión)
        await page.goto("/catalogo");
        await page.getByRole("link", { name: "Iniciar sesión" }).click();
        await page.locator('input[type="email"]').fill(EMAILS.ADMIN);
        await page.locator('input[type="password"]').fill(CLAVES.ADMIN);
        await page.getByRole("button", { name: "Ingresar" }).click();
        await expect.poll(() => pathnameDe(page)).toBe("/");

        for (const rutaAdmin of [
            "/",
            "/gestion/circuitos",
            "/gestion/paquetes",
            "/gestion/salidas",
            "/gestion/personal",
            "/gestion/reportes",
        ]) {
            await page.goto(rutaAdmin);
            await expect.poll(() => pathnameDe(page)).toBe(rutaAdmin);
            await expect(page.locator("main")).not.toBeEmpty({ timeout: 15_000 });
        }

        // Vista previa de administrador en /catalogo?vista=admin sigue funcionando
        await page.goto("/catalogo?vista=admin");
        await expect.poll(() => pathnameDe(page)).toBe("/catalogo");
        await expect(page.getByText("Vista previa de Administrador")).toBeVisible();
        await expect(page.getByRole("link", { name: /Volver al Panel de Gestión/ })).toBeVisible();
    });

    test("Administrador: es redirigido a / desde rutas de guía, cliente, registro y login", async ({ page }) => {
        await iniciarSesionEnUi(page, "ADMIN");
        await expect.poll(() => pathnameDe(page)).toBe("/");

        for (const rutaAjena of [
            "/guia",
            "/guia/salidas",
            "/mis-reservas",
            "/cliente/reservas",
            "/mis-resenias",
            "/mi-cuenta",
            "/registro",
            "/cliente/registro",
            "/login",
        ]) {
            await page.goto(rutaAjena);
            await expect.poll(() => pathnameDe(page), { message: `ADMIN no debería quedar en ${rutaAjena}` }).toBe("/");
        }
    });

    test("Administrador con ?desde=/gestion/salidas retoma /gestion/salidas al volver a ingresar", async ({ page }) => {
        await iniciarSesionEnUi(page, "ADMIN", "/login?desde=%2Fgestion%2Fsalidas");
        await expect.poll(() => pathnameDe(page)).toBe("/gestion/salidas");
    });
});
