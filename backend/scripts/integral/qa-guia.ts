/**
 * QA del perfil guia: casos límite, absurdos, combinaciones y contradicciones contra la API real.
 * Correr solo: INTEGRAL_SOLO=qaGuia INTEGRAL_DB=incatour_qaapi_guia INTEGRAL_PUERTO=<puerto> npx tsx scripts/prueba-integral.ts
 */
import { Ctx, fecha, hace } from "./contexto";

const H = 3600 * 1000;
const M = 60 * 1000;

/** Salida CERRADA con 1 guía propio (con token), a 400 días; igual que armar() de campo.ts */
async function armar(ctx: Ctx, o: { etapas?: number; pasajeros?: number; compradores?: number } = {}) {
  const { f, db } = ctx;
  const idcircuito = await f.circuito({ etapas: o.etapas ?? 2 });
  const pq = await f.paquete({ idcircuito });
  const hotel = await f.hotel(pq.localidad, 50);
  const guia = await f.guia();
  const { idsalida } = await f.altaSalida(pq.idpaquete, fecha(400), 8, hotel.idservicio, { guias: [guia.idpersonal] });
  const cliente = await f.cliente();
  await f.comprar(cliente.token, idsalida, { n: o.pasajeros ?? 2 });
  const otros: Awaited<ReturnType<typeof f.cliente>>[] = [];
  for (let i = 0; i < (o.compradores ?? 0); i++) {
    const c = await f.cliente();
    await f.comprar(c.token, idsalida, { n: 1 });
    otros.push(c);
  }
  await f.confirmar(idsalida);
  const pasajeros = (await db.reservaPasajero.findMany({ where: { reserva: { idsalida } } })).map((p) => p.idpasajero);
  return { idsalida, guia, cliente, otros, pasajeros, hotel, pq, etapas: o.etapas ?? 2 };
}
type Armada = Awaited<ReturnType<typeof armar>>;

async function empezar(ctx: Ctx, a: Armada) {
  await ctx.f.moverFechas(a.idsalida, fecha(-1), fecha(1));
  await ctx.preparar("Iniciar salida", "POST", `/guia/salidas/${a.idsalida}/iniciar`, undefined, a.guia.token);
  await ctx.db.salida.update({ where: { idsalida: a.idsalida }, data: { fechaHoraInicioReal: new Date(fecha(-1)) } });
}

const avance = (numeroOrden: unknown, llegada: unknown, estadoTramo: unknown = "COMPLETADO") => ({ numeroOrden, estadoTramo, fechaHoraLlegada: llegada });
const incidente = (extra: Record<string, unknown> = {}) => ({
  tipoIncidente: "SALUD", descripcion: "Malestar por la altura", nivelGravedad: "BAJO", fechaHoraOcurrencia: hace(2 * H), ...extra,
});

export async function qaGuia(ctx: Ctx) {
  ctx.seccion("QA guia");
  const { f, db } = ctx;
  const salida = (idsalida: number) => db.salida.findUniqueOrThrow({ where: { idsalida } });
  const nAvances = (idsalida: number) => db.avance.count({ where: { idsalida } });
  const nIncidentes = (idsalida: number) => db.incidente.count({ where: { idsalida } });

  // ==================== Iniciar ====================
  ctx.seccion("QA guia · Iniciar");
  await ctx.escenario("Iniciar: cancelada, finalizada y en paralelo", async () => {
    const a = await armar(ctx);
    const url = `/guia/salidas/${a.idsalida}/iniciar`;
    await ctx.esperar("Iniciar 400 días antes → 400", "POST", url, undefined, a.guia.token, 400);
    await f.moverFechas(a.idsalida, fecha(0), fecha(2));
    // 5 toques simultáneos: todos OK y una sola hora de partida
    const rs = await Promise.all(Array.from({ length: 5 }, () => ctx.back.llamar("POST", url, undefined, a.guia.token)));
    const horas = new Set(rs.map((r) => r.body?.data?.fechaHoraInicioReal));
    ctx.controlar("Iniciar x5 en paralelo: todas 200", rs.every((r) => r.status === 200), rs.map((r) => r.status).join(","));
    ctx.controlar("Iniciar x5 en paralelo: una sola hora de partida", horas.size === 1, [...horas].join(" | "));
    const s = await salida(a.idsalida);
    ctx.controlar("Iniciar x5: base EN_CURSO con hora igual a la devuelta", s.estado === "EN_CURSO" && horas.has(s.fechaHoraInicioReal?.toISOString()), `${s.estado} ${s.fechaHoraInicioReal?.toISOString()}`);
    await ctx.esperar("Admin cancela una salida EN_CURSO → 400", "POST", `/salidas/${a.idsalida}/cancelar`, { motivo: "Prueba QA guia" }, ctx.admin, 400);
    ctx.controlar("Cancelar EN_CURSO: sigue EN_CURSO y las reservas CONFIRMADAS",
      (await salida(a.idsalida)).estado === "EN_CURSO" && (await db.reserva.count({ where: { idsalida: a.idsalida, estado: "CONFIRMADA" } })) === 1);
  });

  await ctx.escenario("Iniciar una salida cancelada por el admin", async () => {
    const a = await armar(ctx);
    await f.moverFechas(a.idsalida, fecha(0), fecha(2));
    await ctx.preparar("Cancelar salida", "POST", `/salidas/${a.idsalida}/cancelar`, { motivo: "Prueba QA guia" });
    await ctx.esperar("Iniciar una CANCELADA → 400", "POST", `/guia/salidas/${a.idsalida}/iniciar`, undefined, a.guia.token, 400);
    await ctx.esperar("Avance en una CANCELADA → 400", "POST", `/guia/salidas/${a.idsalida}/avances`, avance(1, hace(M)), a.guia.token, 400);
    await ctx.esperar("Incidente en una CANCELADA → 400", "POST", `/guia/salidas/${a.idsalida}/incidentes`, incidente({ fechaHoraOcurrencia: hace(M) }), a.guia.token, 400);
    const s = await salida(a.idsalida);
    ctx.controlar("Cancelada: sin hora de partida ni avances", s.estado === "CANCELADA" && s.fechaHoraInicioReal === null && (await nAvances(a.idsalida)) === 0);
    const lista = await ctx.esperar("Guía: lista tras la cancelación → 200", "GET", "/guia/salidas", undefined, a.guia.token, 200);
    ctx.controlar("Guía: la cancelada no figura en su lista", !(lista ?? []).some((x: any) => x.idsalida === a.idsalida));
    // contradicción: no la lista pero sí deja abrir el detalle
    const det = await ctx.back.llamar("GET", `/guia/salidas/${a.idsalida}`, undefined, a.guia.token);
    ctx.controlar("Guía: el detalle de la cancelada muestra estado CANCELADA (si abre)", det.status !== 200 || det.body?.data?.salida?.estado === "CANCELADA", `${det.status}`);
  });

  await ctx.escenario("Carrera: admin cancela mientras el guía inicia", async () => {
    const a = await armar(ctx);
    await f.moverFechas(a.idsalida, fecha(0), fecha(2));
    const [ini, canc] = await Promise.all([
      ctx.back.llamar("POST", `/guia/salidas/${a.idsalida}/iniciar`, undefined, a.guia.token),
      ctx.back.llamar("POST", `/salidas/${a.idsalida}/cancelar`, { motivo: "Carrera QA guia" }, ctx.admin),
    ]);
    const s = await salida(a.idsalida);
    const confirmadas = await db.reserva.count({ where: { idsalida: a.idsalida, estado: "CONFIRMADA" } });
    const coherente =
      (s.estado === "EN_CURSO" && confirmadas === 1 && s.fechaHoraInicioReal !== null && canc.status >= 400) ||
      (s.estado === "CANCELADA" && confirmadas === 0 && s.fechaHoraInicioReal === null && ini.status >= 400);
    ctx.controlar("Carrera: si iniciar responde 200, la salida quedó EN_CURSO", ini.status !== 200 || ini.body?.data?.estado === "EN_CURSO", `iniciar=200 con estado ${ini.body?.data?.estado}`);
    ctx.controlar("Carrera iniciar/cancelar: estado final coherente (uno gana, el otro falla)", coherente,
      `iniciar=${ini.status} ${JSON.stringify(ini.body)?.slice(0, 120)} cancelar=${canc.status} estado=${s.estado} inicioReal=${s.fechaHoraInicioReal?.toISOString()} confirmadas=${confirmadas}`);
  });

  // ==================== Avances ====================
  ctx.seccion("QA guia · Avances");
  await ctx.escenario("Avances: tipos y valores absurdos", async () => {
    const a = await armar(ctx, { etapas: 3 });
    await empezar(ctx, a);
    const url = `/guia/salidas/${a.idsalida}/avances`;
    const casos: [string, unknown][] = [
      ["etapa -1", avance(-1, hace(H))],
      ["etapa 99", avance(99, hace(H))],
      ["etapa 1.5", avance(1.5, hace(H))],
      ["etapa \"1\" (string)", avance("1", hace(H))],
      ["etapa null", avance(null, hace(H))],
      ["etapa 2147483648", avance(2147483648, hace(H))],
      ["estado en minúsculas", avance(1, hace(H), "completado")],
      ["fecha 31/02", avance(1, "2026-02-31T10:00:00-05:00")],
      ["fecha número", avance(1, Date.now() - H)],
      ["fecha año 9999", avance(1, "9999-12-31T10:00:00Z")],
      ["fecha 1 minuto antes de la partida real", avance(1, new Date(new Date(fecha(-1)).getTime() - M).toISOString())],
      ["body array", [avance(1, hace(H))]],
      ["body vacío", {}],
    ];
    for (const [n, body] of casos) await ctx.esperar(`Avance ${n} → 400`, "POST", url, body, a.guia.token, 400);
    ctx.controlar("Avances absurdos: ninguno guardado y la salida intacta", (await nAvances(a.idsalida)) === 0 && (await salida(a.idsalida)).ultimaEtapaAlcanzada === null);
  });

  await ctx.escenario("Avances: DEMORADO repetido y COMPLETADO anterior a su DEMORADO", async () => {
    const a = await armar(ctx, { etapas: 3 });
    await empezar(ctx, a);
    const url = `/guia/salidas/${a.idsalida}/avances`;
    for (const h of [5, 4, 3]) await ctx.esperar(`DEMORADO etapa 1 hace ${h}h → 201`, "POST", url, avance(1, hace(h * H), "DEMORADO"), a.guia.token, 201);
    ctx.controlar("3 DEMORADO distintos de la etapa 1: 3 filas", (await nAvances(a.idsalida)) === 3);
    // El grupo ya estaba demorado hace 3h en la etapa 1: completarla hace 6h es imposible
    const mal = await ctx.esperar("COMPLETADO etapa 1 anterior a su último DEMORADO → 400", "POST", url, avance(1, hace(6 * H)), a.guia.token, 400);
    // DEMORADO de la etapa 2 anterior al COMPLETADO de la etapa 1
    if (mal !== undefined) await ctx.preparar("COMPLETADO etapa 1", "POST", url, avance(1, hace(2 * H)), a.guia.token);
    const llegada1 = mal !== undefined ? 2 : 6; // horas atrás del COMPLETADO que quedó
    await ctx.esperar("DEMORADO etapa 2 anterior al COMPLETADO de la 1 → 400", "POST", url, avance(2, hace((llegada1 + 1) * H), "DEMORADO"), a.guia.token, 400);
    const det = await ctx.esperar("Detalle del guía → 200", "GET", `/guia/salidas/${a.idsalida}`, undefined, a.guia.token, 200);
    ctx.controlar("Detalle: etapa 1 COMPLETADO, etapa 2 sin informar", det?.itinerario?.[0]?.estadoTramo === "COMPLETADO" && det?.itinerario?.[1]?.estadoTramo === null, JSON.stringify(det?.itinerario?.slice(0, 2)));
    // Contradicción guía vs admin
    const lista = await ctx.preparar("Salidas del admin", "GET", "/salidas");
    const fila = lista.find((x: any) => x.idsalida === a.idsalida);
    ctx.controlar("Admin: etapaInformada 1, igual a lo que ve el guía", fila?.etapaInformada === 1, `etapaInformada=${fila?.etapaInformada} esperada=${fila?.etapaEsperada} desfasada=${fila?.etapaDesfasada}`);
    const minimo = (await db.avance.findFirst({ where: { idsalida: a.idsalida }, orderBy: { fechaHoraLlegada: "asc" } }))?.fechaHoraLlegada;
    ctx.controlar("Admin: primerAvance es la llegada más vieja", fila?.primerAvance === minimo?.toISOString(), `primerAvance=${fila?.primerAvance} min=${minimo?.toISOString()}`);
  });

  await ctx.escenario("Avances: mismo avance x5 en paralelo y última etapa x5 en paralelo", async () => {
    const a = await armar(ctx, { etapas: 2 });
    await empezar(ctx, a);
    const url = `/guia/salidas/${a.idsalida}/avances`;
    const b1 = avance(1, hace(3 * H));
    const r1 = await Promise.all(Array.from({ length: 5 }, () => ctx.back.llamar("POST", url, b1, a.guia.token)));
    ctx.controlar("Etapa 1 x5 en paralelo: un solo 201", r1.filter((r) => r.status === 201).length === 1, r1.map((r) => r.status).join(","));
    ctx.controlar("Etapa 1 x5 en paralelo: ningún 500", r1.every((r) => r.status < 500), r1.map((r) => r.status).join(","));
    ctx.controlar("Etapa 1 x5: una sola fila", (await nAvances(a.idsalida)) === 1);
    const b2 = avance(2, hace(H));
    const r2 = await Promise.all(Array.from({ length: 5 }, () => ctx.back.llamar("POST", url, b2, a.guia.token)));
    ctx.controlar("Última etapa x5 en paralelo: un solo 201 y ningún 500", r2.filter((r) => r.status === 201).length === 1 && r2.every((r) => r.status < 500), r2.map((r) => r.status).join(","));
    const s = await salida(a.idsalida);
    ctx.controlar("Última etapa x5: FINALIZADA, 2 avances, con fecha de fin real", s.estado === "FINALIZADA" && (await nAvances(a.idsalida)) === 2 && s.fechaHoraFinReal !== null);
    // Contradicciones al finalizar
    const lista = await ctx.preparar("Salidas del admin", "GET", "/salidas");
    const fila = lista.find((x: any) => x.idsalida === a.idsalida);
    ctx.controlar("Admin: la ve FINALIZADA sin alertas de recorrido", fila?.estado === "FINALIZADA" && !fila.alertas.some((x: string) => ["SIN_INICIAR", "SIN_AVANCES", "SIN_FINALIZAR"].includes(x)), JSON.stringify({ e: fila?.estado, al: fila?.alertas }));
    const reserva = await db.reserva.findFirstOrThrow({ where: { idsalida: a.idsalida } });
    const mias = await ctx.esperar("Cliente: mis reservas → 200", "GET", "/reservas/mis-reservas", undefined, a.cliente.token, 200);
    const mia = (Array.isArray(mias) ? mias : mias?.reservas ?? []).find((r: any) => r.idreserva === reserva.idreserva);
    ctx.controlar("Cliente: su reserva muestra la salida FINALIZADA", JSON.stringify(mia ?? {}).includes("FINALIZADA"), `reserva.estado=${reserva.estado} ${JSON.stringify(mia)?.slice(0, 200)}`);
    const guiaLista = await ctx.esperar("Guía: lista tras finalizar → 200", "GET", "/guia/salidas", undefined, a.guia.token, 200);
    ctx.controlar("Guía: la ve FINALIZADA con sus 2 pasajeros", guiaLista?.some((x: any) => x.idsalida === a.idsalida && x.estado === "FINALIZADA" && x.pasajeros === 2));
    await ctx.esperar("Avance DEMORADO tras finalizar → 400", "POST", url, avance(2, hace(M), "DEMORADO"), a.guia.token, 400);
    await ctx.esperar("Iniciar una FINALIZADA → 400", "POST", `/guia/salidas/${a.idsalida}/iniciar`, undefined, a.guia.token, 400);
    ctx.controlar("Finalizada: sigue FINALIZADA", (await salida(a.idsalida)).estado === "FINALIZADA");
  });

  await ctx.escenario("Admin cambia las etapas del circuito con la salida en curso", async () => {
    const a = await armar(ctx, { etapas: 3 });
    await empezar(ctx, a);
    const url = `/guia/salidas/${a.idsalida}/avances`;
    await ctx.preparar("Avance 1", "POST", url, avance(1, hace(3 * H)), a.guia.token);
    await ctx.preparar("Avance 2", "POST", url, avance(2, hace(2 * H)), a.guia.token);
    const idcircuito = (await db.paquete.findUniqueOrThrow({ where: { idpaquete: a.pq.idpaquete } })).idcircuito;
    const r = await ctx.back.llamar("PUT", `/circuitos/${idcircuito}/etapas`, { etapas: [{ numeroOrden: 1, puntoInicio: "A", puntoFin: "B", campamentoPrevisto: "C" }] }, ctx.admin);
    ctx.controlar("Achicar a 1 etapa el circuito de una salida EN_CURSO con 2 avances → 400", r.status === 400 || r.status === 409, `${r.status} ${JSON.stringify(r.body)?.slice(0, 150)}`);
    if (r.status < 300) {
      const s = await salida(a.idsalida);
      const det = await ctx.back.llamar("GET", `/guia/salidas/${a.idsalida}`, undefined, a.guia.token);
      const sig = await ctx.back.llamar("POST", url, avance(3, hace(H)), a.guia.token);
      ctx.controlar("Tras achicar: el guía puede terminar la salida", sig.status === 201 || s.estado === "FINALIZADA",
        `ultimaEtapa=${s.ultimaEtapaAlcanzada} etapasDetalle=${det.body?.data?.itinerario?.length} avance3=${sig.status} ${JSON.stringify(sig.body)?.slice(0, 120)} estado=${(await salida(a.idsalida)).estado}`);
    }
  });

  // ==================== Incidentes ====================
  ctx.seccion("QA guia · Incidentes");
  await ctx.escenario("Incidentes: valores límite", async () => {
    const a = await armar(ctx, { compradores: 1 });
    // un comprador cancela antes de empezar: su pasajero ya no viaja
    const canc = a.otros[0]!;
    const resCanc = await db.reserva.findFirstOrThrow({ where: { idsalida: a.idsalida, cliente: { usuario: { email: canc.email } } }, include: { pasajeros: true } });
    await ctx.preparar("Cancelar reserva", "POST", `/reservas/${resCanc.idreserva}/cancelar`, { motivo: "QA guia" }, canc.token);
    await empezar(ctx, a);
    const url = `/guia/salidas/${a.idsalida}/incidentes`;
    const pasCanc = resCanc.pasajeros[0]!.idpasajero;
    await ctx.esperar("Incidente con pasajero de reserva cancelada → 400", "POST", url, incidente({ pasajerosAfectados: [pasCanc] }), a.guia.token, 400);
    const malos: [string, Record<string, unknown>][] = [
      ["descripción solo espacios", { descripcion: "        " }],
      ["descripción 1001 tras trim", { descripcion: " " + "x".repeat(1001) + " " }],
      ["descripción número", { descripcion: 12345678 }],
      ["gravedad minúscula", { nivelGravedad: "critico" }],
      ["gravedad null", { nivelGravedad: null }],
      ["tipo vacío", { tipoIncidente: "" }],
      ["afectados string", { pasajerosAfectados: String(a.pasajeros[0]) }],
      ["afectados null", { pasajerosAfectados: null }],
      ["afectados [0]", { pasajerosAfectados: [0] }],
      ["afectados [\"id\"]", { pasajerosAfectados: [String(a.pasajeros[0])] }],
      ["fecha 31/02", { fechaHoraOcurrencia: "2026-02-31T10:00:00Z" }],
      ["fecha 1 minuto antes de la partida", { fechaHoraOcurrencia: new Date(new Date(fecha(-1)).getTime() - M).toISOString() }],
      ["claveCliente corta", { claveCliente: "abc" }],
      ["claveCliente con espacios", { claveCliente: "clave con espacios" }],
    ];
    for (const [n, extra] of malos) await ctx.esperar(`Incidente ${n} → 400`, "POST", url, incidente(extra), a.guia.token, 400);
    ctx.controlar("Incidentes inválidos: ninguno guardado", (await nIncidentes(a.idsalida)) === 0);
    const largo = "ñ😀<script>alert(1)</script>'; DROP TABLE \"Incidente\"; --".padEnd(1000, "x");
    const ok = await ctx.esperar("Incidente con 1000 caracteres, emoji, HTML y SQL → 201", "POST", url, incidente({ descripcion: largo, nivelGravedad: "CRITICO" }), a.guia.token, 201);
    const fila = await db.incidente.findFirst({ where: { idsalida: a.idsalida } });
    ctx.controlar("Base: la descripción se guarda tal cual", fila?.descripcion === largo, `${fila?.descripcion?.length}`);
    ctx.controlar("Respuesta: devuelve el incidente creado", !!ok?.idincidente);
  });

  await ctx.escenario("Incidentes: idempotencia por claveCliente", async () => {
    const a = await armar(ctx);
    const b = await armar(ctx);
    await empezar(ctx, a);
    await empezar(ctx, b);
    const clave = `qa-guia-${a.idsalida}-x`;
    const datos = incidente({ claveCliente: clave, pasajerosAfectados: [a.pasajeros[0]] });
    const rs = await Promise.all(Array.from({ length: 5 }, () => ctx.back.llamar("POST", `/guia/salidas/${a.idsalida}/incidentes`, datos, a.guia.token)));
    ctx.controlar("Mismo incidente x5 en paralelo: todas 201", rs.every((r) => r.status === 201), rs.map((r) => r.status).join(","));
    ctx.controlar("Mismo incidente x5 en paralelo: una sola fila", (await nIncidentes(a.idsalida)) === 1, `filas=${await nIncidentes(a.idsalida)}`);
    ctx.controlar("Mismo incidente x5: un solo vínculo de pasajero", (await db.incidentePasajero.count({ where: { incidente: { idsalida: a.idsalida } } })) === 1);
    // misma clave, contenido distinto: hoy devuelve el viejo y descarta el nuevo en silencio
    const r = await ctx.back.llamar("POST", `/guia/salidas/${a.idsalida}/incidentes`, incidente({ claveCliente: clave, descripcion: "Otro incidente distinto", nivelGravedad: "CRITICO" }), a.guia.token);
    ctx.controlar("Misma claveCliente con otro contenido: no se descarta en silencio (409 o se guarda)",
      r.status === 409 || (r.status === 201 && r.body?.data?.descripcion === "Otro incidente distinto"),
      `${r.status} devolvió descripcion="${r.body?.data?.descripcion}" nivel=${r.body?.data?.nivelGravedad}`);
    // la clave es por salida: la misma en otra salida es otro incidente
    await ctx.esperar("Misma claveCliente en otra salida del mismo... (guía b) → 201", "POST", `/guia/salidas/${b.idsalida}/incidentes`, incidente({ claveCliente: clave }), b.guia.token, 201);
    ctx.controlar("Clave en otra salida: no tocó la salida a", (await nIncidentes(a.idsalida)) === 1 && (await nIncidentes(b.idsalida)) === 1);
    // datos ajenos
    await ctx.esperar("Guía b: incidente en la salida de a → 403", "POST", `/guia/salidas/${a.idsalida}/incidentes`, incidente(), b.guia.token, 403);
    await ctx.esperar("Guía b: pasajeros de a en su salida → 400", "POST", `/guia/salidas/${b.idsalida}/incidentes`, incidente({ pasajerosAfectados: [a.pasajeros[0]] }), b.guia.token, 400);
    await ctx.esperar("Guía b: pasajeros de la salida de a → 403", "GET", `/guia/salidas/${a.idsalida}/pasajeros`, undefined, b.guia.token, 403);
    const detB = await ctx.esperar("Guía b: su detalle → 200", "GET", `/guia/salidas/${b.idsalida}`, undefined, b.guia.token, 200);
    ctx.controlar("Guía b: su detalle no trae incidentes de a", (detB?.incidentes ?? []).length === 1);
  });

  // ==================== Cruce con el admin ====================
  ctx.seccion("QA guia · Cruce con el admin");
  await ctx.escenario("Reemplazo del guía", async () => {
    const a = await armar(ctx);
    const nuevo = await f.guia();
    await ctx.preparar("Reemplazar guía", "POST", `/salidas/${a.idsalida}/reemplazos`, { idoriginal: a.guia.idpersonal, idreemplazante: nuevo.idpersonal, motivo: "Prueba QA guia" });
    const lista = await ctx.esperar("Guía reemplazado: su lista → 200", "GET", "/guia/salidas", undefined, a.guia.token, 200);
    ctx.controlar("Guía reemplazado: ya no ve la salida", !(lista ?? []).some((x: any) => x.idsalida === a.idsalida));
    await ctx.esperar("Guía reemplazado: detalle → 403", "GET", `/guia/salidas/${a.idsalida}`, undefined, a.guia.token, 403);
    await f.moverFechas(a.idsalida, fecha(0), fecha(2));
    await ctx.esperar("Guía reemplazado: iniciar → 403", "POST", `/guia/salidas/${a.idsalida}/iniciar`, undefined, a.guia.token, 403);
    await ctx.esperar("Guía nuevo: iniciar → 200", "POST", `/guia/salidas/${a.idsalida}/iniciar`, undefined, nuevo.token, 200);
    await ctx.esperar("Guía reemplazado: avance (cola offline vieja) → 403", "POST", `/guia/salidas/${a.idsalida}/avances`, avance(1, hace(M)), a.guia.token, 403);
    ctx.controlar("Reemplazado: no cargó avances", (await nAvances(a.idsalida)) === 0);
    await ctx.esperar("Admin: reemplazar con la salida EN_CURSO → 400", "POST", `/salidas/${a.idsalida}/reemplazos`, { idoriginal: nuevo.idpersonal, idreemplazante: a.guia.idpersonal, motivo: "Vuelve el original" }, ctx.admin, 400);
  });

  await ctx.escenario("Pasajeros: guía vs admin vs listado", async () => {
    const a = await armar(ctx, { pasajeros: 3, compradores: 2 });
    const c = a.otros[0]!;
    const res = await db.reserva.findFirstOrThrow({ where: { idsalida: a.idsalida, cliente: { usuario: { email: c.email } } } });
    await ctx.preparar("Cancelar reserva", "POST", `/reservas/${res.idreserva}/cancelar`, { motivo: "QA guia" }, c.token);
    const g = await ctx.esperar("Guía: pasajeros → 200", "GET", `/guia/salidas/${a.idsalida}/pasajeros`, undefined, a.guia.token, 200);
    const det = await ctx.esperar("Guía: detalle → 200", "GET", `/guia/salidas/${a.idsalida}`, undefined, a.guia.token, 200);
    const lista = await ctx.esperar("Guía: lista → 200", "GET", "/guia/salidas", undefined, a.guia.token, 200);
    const adm = await ctx.esperar("Admin: pasajeros → 200", "GET", `/salidas/${a.idsalida}/pasajeros`, undefined, ctx.admin, 200);
    const filaAdm = (await ctx.preparar("Salidas del admin", "GET", "/salidas")).find((x: any) => x.idsalida === a.idsalida);
    const conteos = { pasajerosGuia: g?.length, nomina: det?.nomina?.length, listaGuia: lista?.find((x: any) => x.idsalida === a.idsalida)?.pasajeros, adminNomina: adm?.pasajeros?.length, adminListado: filaAdm?.pasajerosConfirmados };
    ctx.controlar("Pasajeros: 4 en las 5 fuentes (3+1, la cancelada no cuenta)", Object.values(conteos).every((n) => n === 4), JSON.stringify(conteos));
    const idsG = new Set((g ?? []).map((p: any) => p.idpasajero));
    ctx.controlar("Pasajeros: mismos ids en guía y admin", (adm?.pasajeros ?? []).every((p: any) => idsG.has(p.idpasajero)));
    ctx.controlar("Labels: el guía y el admin reciben el mismo estado crudo", det?.salida?.estado === filaAdm?.estado, `${det?.salida?.estado} vs ${filaAdm?.estado}`);
  });

  // ==================== Permisos ====================
  ctx.seccion("QA guia · Permisos");
  await ctx.escenario("Guía en rutas de admin y cliente", async () => {
    const a = await armar(ctx);
    const t = a.guia.token;
    const rutas: [string, string, unknown][] = [
      ["GET", "/salidas", undefined],
      ["GET", `/salidas/${a.idsalida}/pasajeros`, undefined],
      ["POST", `/salidas/${a.idsalida}/cancelar`, { motivo: "Lo cancela el guía" }],
      ["POST", `/salidas/${a.idsalida}/reemplazos`, { idoriginal: a.guia.idpersonal, idreemplazante: 1, motivo: "Me reemplazo" }],
      ["GET", `/salidas/${a.idsalida}/personal`, undefined],
      ["POST", `/salidas/${a.idsalida}/devolucion-equipamiento`, {}],
      ["GET", "/reservas", undefined],
      ["GET", "/reservas/mis-reservas", undefined],
      ["POST", "/reservas", f.compra(a.idsalida)],
    ];
    for (const [m, r, b] of rutas) await ctx.esperar(`Guía ${m} ${r.replace(String(a.idsalida), ":id")} → 403`, m, r, b, t, 403);
    ctx.controlar("Guía en rutas ajenas: la salida sigue CERRADA", (await salida(a.idsalida)).estado === "CERRADA");
  });
}
