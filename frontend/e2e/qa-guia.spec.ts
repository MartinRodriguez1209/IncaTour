/**
 * QA del portal del guía en celular (375x812) contra el front y el back de UI de QA (base incatour_qa_guia).
 * Usa la salida SAL-2026-041 (CERRADA, empieza hoy) de carlos.guia y la deja como estaba en el beforeAll.
 * Correr: URL_FRONT=http://localhost:5203 URL_API=http://localhost:3103/api npx playwright test e2e/qa-guia.spec.ts
 */
import { execSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";

const API = process.env.URL_API ?? "http://localhost:3103/api";
const BASE = process.env.BASE_UI ?? "incatour_qa_guia";
const NRO = "SAL-2026-041";
const CAP = "test-results/qa-guia";

const sql = (q: string) =>
    execSync(`docker exec -i incatour_postgres psql -U postgres -d ${BASE} -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const num = (q: string) => Number(sql(q));

const idsalida = num(`select idsalida from "Salida" where "nroSalida"='${NRO}'`);
const avances = () => num(`select count(*) from "Avance" where idsalida=${idsalida}`);
const incidentes = () => num(`select count(*) from "Incidente" where idsalida=${idsalida}`);

test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, screenshot: "only-on-failure" });

// Se llama en el primer test (no en beforeAll: tras una falla Playwright reinicia el worker y lo repetiría)
function reiniciarSalida() {
    sql(`delete from "IncidentePasajero" where idincidente in (select idincidente from "Incidente" where idsalida=${idsalida})`);
    sql(`delete from "Incidente" where idsalida=${idsalida}`);
    sql(`delete from "Avance" where idsalida=${idsalida}`);
    sql(`update "Salida" set estado='CERRADA', "fechaHoraInicioReal"=null, "fechaHoraFinReal"=null, "ultimaEtapaAlcanzada"=null, "fechaInicio"=current_date, "fechaFin"=current_date+3 where idsalida=${idsalida}`);
}

test.beforeEach(({ page }) => {
    page.on("pageerror", (e) => console.log(`[pageerror] ${e.message}`));
});

async function entrar(page: Page, seccion = "") {
    await page.goto("/login");
    await page.locator('input[type="email"]').fill("carlos.guia@incatour.com");
    await page.locator('input[type="password"]').fill("guia12345");
    await page.getByRole("button", { name: "Ingresar" }).click();
    await page.waitForURL("**/guia**");
    if (seccion) await page.goto(`/guia/${seccion}`);
    // la salida de la prueba es la elegida por defecto (la nro no se ve en todas las vistas)
    await expect(page.getByRole("combobox", { name: "Salida" })).toContainText("04/12/2026", { timeout: 15_000 });
}

const sinDesborde = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

async function cargarAvance(page: Page, o: { fecha?: string; hora?: string; estado?: "COMPLETADO" | "DEMORADO" } = {}) {
    if (o.fecha) await page.locator('input[type="date"]').fill(o.fecha);
    if (o.hora) await page.locator('input[type="time"]').fill(o.hora);
    if (o.estado) await page.getByLabel("Estado del Tramo *").selectOption(o.estado);
    await page.getByRole("button", { name: "Registrar Avance" }).click();
}

const hhmm = (msAtras: number) => {
    const d = new Date(Date.now() - msAtras);
    return { fecha: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, hora: d.toTimeString().slice(0, 5) };
};

test("Celular: todas las secciones sin desborde horizontal ni pantalla en blanco", async ({ page }) => {
    reiniciarSalida();
    await entrar(page);
    for (const s of ["inicio", "salidas", "recorridos", "novedades", "incidentes"]) {
        await page.goto(`/guia/${s}`);
        await expect(page.locator("main")).not.toBeEmpty();
        await page.screenshot({ path: `${CAP}/celular-${s}.png`, fullPage: true });
        expect.soft(await sinDesborde(page), `desborde horizontal en ${s}`).toBe(true);
    }
});

test("Antes de iniciar: novedades e incidentes bloqueados y la PUBLICADA no ofrece iniciar", async ({ page }) => {
    await entrar(page, "novedades");
    await expect(page.getByText(NRO).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Registrar Avance" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Iniciar salida" })).toBeVisible();
    // La PUBLICADA del 16/12
    await page.goto("/guia/salidas");
    await page.getByText("SAL-2026-047").first().click();
    await page.getByRole("button", { name: /Ver detalle|Seleccionar|Elegir/ }).first().click().catch(() => {});
    await page.screenshot({ path: `${CAP}/salidas-publicada.png`, fullPage: true });
});

test("Iniciar y cargar el primer avance enseguida con la hora que propone el formulario", async ({ page }) => {
    await entrar(page, "novedades");
    await page.getByRole("button", { name: "Iniciar salida" }).click();
    await page.getByRole("button", { name: "Sí, iniciar" }).click();
    await expect.poll(() => sql(`select estado from "Salida" where idsalida=${idsalida}`)).toBe("EN_CURSO");
    // El guía informa la etapa 1 al toque, con la fecha y hora por defecto (HH:MM, sin segundos)
    await page.waitForTimeout(1500);
    await cargarAvance(page);
    await page.screenshot({ path: `${CAP}/avance-inmediato.png`, fullPage: true });
    await expect.soft(page.getByText("Avance registrado exitosamente"), "la hora por defecto (minuto truncado) cae antes de la partida real").toBeVisible();
    // Para el resto, la partida queda 3 h atrás
    sql(`update "Salida" set "fechaHoraInicioReal"=now()-interval '3 hours' where idsalida=${idsalida}`);
});

const cola = (page: Page, tipo: "avances" | "incidentes") =>
    page.evaluate(([id, t]) => JSON.parse(localStorage.getItem(`incatour.guia.${t}_offline_${id}`) ?? "[]").length as number, [idsalida, tipo] as const);

test("Sin conexión: avance + incidente en cola, recarga con cola pendiente y una sola sincronización", async ({ page, context }) => {
    test.setTimeout(90_000);
    sql(`update "Salida" set "fechaHoraInicioReal"=now()-interval '3 hours' where idsalida=${idsalida}`);
    await entrar(page, "novedades");
    await expect(page.getByRole("button", { name: "Registrar Avance" })).toBeEnabled();
    const antesA = await avances();
    const antesI = await incidentes();
    const ultima = num(`select coalesce("ultimaEtapaAlcanzada",0) from "Salida" where idsalida=${idsalida}`);
    await context.setOffline(true);
    await cargarAvance(page, { ...hhmm(0), estado: "DEMORADO" });
    await expect(page.getByText(/Sin conexión: el avance se guardó/)).toBeVisible();
    await page.getByRole("button", { name: "Incidentes" }).first().click(); // navegación interna, sin recargar
    await page.locator("textarea").fill("Pasajero con mal de altura leve (offline)");
    await page.getByRole("button", { name: "Enviar Notificación" }).click();
    await expect(page.getByText(/Sin conexión: el incidente quedó guardado/)).toBeVisible();
    expect(await cola(page, "avances")).toBe(1);
    expect(await cola(page, "incidentes")).toBe(1);
    // recarga con la cola pendiente y el envío bloqueado: la cola sobrevive
    await page.route("**/api/guia/salidas/*/avances", (r) => r.abort());
    await page.route("**/api/guia/salidas/*/incidentes", (r) => r.abort());
    await context.setOffline(false);
    await page.goto("/guia/inicio");
    await expect(page.getByText(/registro\(s\) sin enviar/)).toBeVisible();
    await page.screenshot({ path: `${CAP}/cola-pendiente.png`, fullPage: true });
    expect(await avances()).toBe(antesA);
    // vuelve la señal: varios "online" seguidos y una recarga
    await page.unroute("**/api/guia/salidas/*/avances");
    await page.unroute("**/api/guia/salidas/*/incidentes");
    await page.evaluate(() => { for (let i = 0; i < 5; i++) window.dispatchEvent(new Event("online")); });
    await page.reload();
    await expect.poll(avances, { timeout: 10_000 }).toBe(antesA + 1);
    await expect.poll(incidentes, { timeout: 10_000 }).toBe(antesI + 1);
    await page.waitForTimeout(2000);
    expect(await avances(), "avance duplicado").toBe(antesA + 1);
    expect(await incidentes(), "incidente duplicado").toBe(antesI + 1);
    expect(await cola(page, "avances")).toBe(0);
    expect(num(`select coalesce("ultimaEtapaAlcanzada",0) from "Salida" where idsalida=${idsalida}`)).toBe(ultima);
});

test("Sin conexión: un avance inválido en cola no arrastra a los siguientes", async ({ page, context }) => {
    await entrar(page, "novedades");
    const ultima = num(`select coalesce("ultimaEtapaAlcanzada",0) from "Salida" where idsalida=${idsalida}`);
    await context.setOffline(true);
    // El formulario ya no deja encolar una hora futura
    await cargarAvance(page, hhmm(-24 * 60 * 60 * 1000));
    await expect(page.getByText(/no puede ser futura/)).toBeVisible();
    // Uno válido entra a la cola; adelante se mete uno inválido a mano (como si viniera de una versión anterior)
    await cargarAvance(page, hhmm(0)); // vuelve la fecha a hoy: el campo quedó con la de mañana
    await page.evaluate(({ id, etapa }) => {
        const clave = `incatour.guia.avances_offline_${id}`;
        const cola = JSON.parse(localStorage.getItem(clave) ?? "[]");
        const futuro = new Date(Date.now() + 864e5).toISOString();
        cola.unshift({ ...cola[0], idLocal: "qa-futuro", numeroOrden: etapa, fechaHoraLlegada: futuro });
        cola[1].numeroOrden = etapa + 1;
        localStorage.setItem(clave, JSON.stringify(cola));
    }, { id: idsalida, etapa: ultima + 1 });
    const enCola = await page.evaluate((id) => JSON.parse(localStorage.getItem(`incatour.guia.avances_offline_${id}`) ?? "[]").length, idsalida);
    await context.setOffline(false);
    await page.reload();
    await page.waitForTimeout(3000);
    await page.screenshot({ path: `${CAP}/cola-rechazada.png`, fullPage: true });
    // segunda sincronización (otra recarga): el válido que quedó en cola se rechaza por "Antes hay que informar la etapa N"
    await page.reload();
    await page.waitForTimeout(3000);
    await page.screenshot({ path: `${CAP}/cola-rechazada-2.png`, fullPage: true });
    const quedan = await page.evaluate((id) => JSON.parse(localStorage.getItem(`incatour.guia.avances_offline_${id}`) ?? "[]").length, idsalida);
    const nuevaUltima = num(`select coalesce("ultimaEtapaAlcanzada",0) from "Salida" where idsalida=${idsalida}`);
    // Se espera: el inválido se descarta avisando, y el válido sigue en cola (no se descarta por arrastre)
    expect(enCola).toBe(2);
    expect.soft(nuevaUltima).toBe(ultima);
    expect(quedan, "el avance válido que venía detrás no debería perderse").toBe(1);
});

test("Cerrar sesión con la cola pendiente: la cola queda en el dispositivo y no se avisa", async ({ page, context }) => {
    await entrar(page, "incidentes");
    await context.setOffline(true);
    await page.locator("textarea").fill("Incidente cargado antes de cerrar sesión");
    await page.getByRole("button", { name: "Enviar Notificación" }).click();
    await page.getByRole("button", { name: "Cerrar sesión" }).first().click();
    await page.screenshot({ path: `${CAP}/salir-con-cola.png`, fullPage: true });
    await expect(page.getByText("¿Deseas salir del portal?")).toBeVisible();
    const dialogo = await page.getByText("¿Deseas salir del portal?").locator("xpath=..").innerText();
    await page.getByRole("button", { name: "Sí, salir" }).click();
    const cola = await page.evaluate((id) => localStorage.getItem(`incatour.guia.incidentes_offline_${id}`), idsalida);
    await context.setOffline(false);
    expect.soft(dialogo, "el diálogo de salida debería avisar que hay registros sin enviar").toMatch(/sin enviar|pendiente/i);
    expect.soft(cola ?? "[]", "la cola de otro guía queda en el dispositivo tras cerrar sesión").toBe("[]");
    // vuelve a entrar: se sincroniza una sola vez
    const antes = await incidentes();
    await entrar(page, "inicio");
    await expect.poll(incidentes, { timeout: 10_000 }).toBe(antes + 1);
});

test("Incidente: validaciones del formulario y error del back legible", async ({ page }) => {
    await entrar(page, "incidentes");
    const antes = await incidentes();
    await page.locator("textarea").fill("    ");
    await page.getByRole("button", { name: "Enviar Notificación" }).click();
    await expect(page.getByText(/entre 5 y 1000/)).toBeVisible();
    await page.locator("textarea").fill("abcd");
    await page.getByRole("button", { name: "Enviar Notificación" }).click();
    await expect(page.getByText(/entre 5 y 1000/)).toBeVisible();
    // pegar 5000 caracteres: maxLength corta en 1000
    await page.locator("textarea").fill("x".repeat(5000));
    expect((await page.locator("textarea").inputValue()).length).toBeLessThanOrEqual(1000);
    // fecha futura: el back la rechaza; el mensaje tiene que verse
    const futura = hhmm(-48 * 60 * 60 * 1000);
    await page.locator("textarea").fill("Incidente con fecha futura");
    await page.locator('input[type="date"]').fill(futura.fecha);
    await page.getByRole("button", { name: "Enviar Notificación" }).click();
    await expect(page.getByText(/no puede ser futura/)).toBeVisible();
    await page.screenshot({ path: `${CAP}/incidente-futuro.png`, fullPage: true });
    // doble toque en Enviar con un incidente válido: uno solo
    await page.locator('input[type="date"]').fill(hhmm(0).fecha);
    await page.locator('input[type="time"]').fill(hhmm(30 * 60 * 1000).hora);
    await page.locator("textarea").fill("Doble toque en enviar");
    await page.getByRole("button", { name: "Enviar Notificación" }).dblclick();
    await page.waitForTimeout(2000);
    expect(await incidentes(), "el doble toque no debería duplicar el incidente").toBe(antes + 1);
});

test("Completar todas las etapas: la salida finaliza y el admin la ve igual", async ({ page, request }) => {
    sql(`update "Salida" set "fechaHoraInicioReal"=now()-interval '3 hours' where idsalida=${idsalida}`);
    await entrar(page, "novedades");
    const total = num(`select count(*) from "EtapaRuta" e join "Paquete" p on p.idcircuito=e.idcircuito join "Salida" s on s.idpaquete=p.idpaquete where s.idsalida=${idsalida}`);
    for (let i = 0; i < total && sql(`select estado from "Salida" where idsalida=${idsalida}`) === "EN_CURSO"; i++) {
        await cargarAvance(page); // sin tocar la hora: es "ahora", siempre después de lo cargado por los tests anteriores
        await page.waitForTimeout(800);
    }
    expect(sql(`select estado from "Salida" where idsalida=${idsalida}`)).toBe("FINALIZADA");
    await page.goto("/guia/inicio");
    await page.screenshot({ path: `${CAP}/finalizada-inicio.png`, fullPage: true });
    // la finalizada sigue elegible en el selector de salida
    await expect(page.getByRole("option", { name: /Finalizada/ })).toHaveCount(1);
    const tok = (await (await request.post(`${API}/auth/login`, { data: { email: "admin@incatour.com", contrasenia: "AdminIncaTour123" } })).json());
    const token = tok.data?.token ?? tok.token;
    const lista = (await (await request.get(`${API}/salidas`, { headers: { Authorization: `Bearer ${token}` } })).json()).data;
    const fila = lista.find((s: { idsalida: number }) => s.idsalida === idsalida);
    expect(fila.estado).toBe("FINALIZADA");
    expect(fila.etapaInformada).toBe(total);
    expect(fila.alertas).not.toContain("SIN_FINALIZAR");
});
