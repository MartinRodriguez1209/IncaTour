/**
 * QA del perfil admin: casos límite, absurdos, combinaciones y contradicciones contra la API real.
 * Correr solo: INTEGRAL_SOLO=qaAdmin INTEGRAL_DB=incatour_qaapi_admin INTEGRAL_PUERTO=<puerto> npx tsx scripts/prueba-integral.ts
 */
import { Ctx, fecha } from "./contexto";

const DIA = 24 * 3600 * 1000;
const sumar = (d: string, n: number) => new Date(Date.parse(d) + n * DIA).toISOString().slice(0, 10);
// Fechas propias (2028-06 en adelante, dentro de la temporada del setup) para no cruzarse con nada
let corrida = 0;
const proximo = () => sumar("2028-06-01", 4 * corrida++);

export async function qaAdmin(ctx: Ctx) {
  const { f, db, admin } = ctx;
  const ok = ctx.controlar;
  const llamar = (m: string, r: string, b?: unknown, t = admin) => ctx.back.llamar(m, r, b, t);
  const igual = (n: string, real: unknown, esp: unknown) => ok(n, JSON.stringify(real) === JSON.stringify(esp), `real=${JSON.stringify(real)} esperado=${JSON.stringify(esp)}`);
  const temporadas = async () => (await db.temporada.findMany({ where: { estado: "ACTIVO" } })).map((t) => ({ idtemporada: t.idtemporada, monto: 500, moneda: "USD" }));
  const basePaquete = async (o: Record<string, unknown> = {}) => {
    const localidad = (o.localidadGarantizada as string) ?? `Loc ${ctx.unico()}`;
    return {
      idcircuito: await f.circuito(), nombrePaquete: `QA ${ctx.unico()}`, tipoGarantia: "POR_CATEGORIA", localidadGarantizada: localidad,
      categoriaGarantizada: "3 Estrellas", tipoHabitacionGarantizada: "Doble", nochesPrevias: 1, nochesPosteriores: 1,
      idtransporte: (await f.transporte(localidad)).idservicio, matrizPrecios: await temporadas(), ...o,
    };
  };

  // ======================================================================
  ctx.seccion("QA admin · Temporadas");

  await ctx.escenario("QA temporadas límites", async () => {
    await ctx.esperar("QA temporada nombre solo espacios → 400", "POST", "/temporadas", { nombre: "     ", fechaInicio: "2040-01-01", fechaFin: "2040-02-01" }, admin, 400);
    await ctx.esperar("QA temporada 31/02 inexistente → 400", "POST", "/temporadas", { nombre: `QA ${ctx.unico()}`, fechaInicio: "2041-02-31", fechaFin: "2041-04-01" }, admin, 400);
    await ctx.esperar("QA temporada invertida → 400", "POST", "/temporadas", { nombre: `QA ${ctx.unico()}`, fechaInicio: "2042-05-01", fechaFin: "2042-01-01" }, admin, 400);
    await ctx.esperar("QA temporada de un solo día (inicio = fin) → 400", "POST", "/temporadas", { nombre: `QA ${ctx.unico()}`, fechaInicio: "2043-05-01", fechaFin: "2043-05-01" }, admin, 400);
    await ctx.esperar("QA temporada nombre de 5000 caracteres → 400", "POST", "/temporadas", { nombre: "x".repeat(5000), fechaInicio: "2044-01-01", fechaFin: "2044-02-01" }, admin, 400);
    await ctx.esperar("QA temporada fechas como número → 400", "POST", "/temporadas", { nombre: `QA ${ctx.unico()}`, fechaInicio: 5, fechaFin: 10 }, admin, 400);
    await ctx.esperar("QA temporada superpuesta con la del setup (2027-2028) → 400", "POST", "/temporadas", { nombre: `QA ${ctx.unico()}`, fechaInicio: "2028-12-31", fechaFin: "2029-03-01" }, admin, 400);
    const a = await ctx.esperar("QA temporada 2045 válida → 201", "POST", "/temporadas", { nombre: `QA A ${ctx.unico()}`, fechaInicio: "2045-01-01", fechaFin: "2045-06-30" }, admin, 201);
    const id = ctx.idDe(a, "idtemporada");
    // Modificar solo la fechaFin para que quede antes del inicio
    await ctx.esperar("QA modificar temporada: fin antes del inicio actual → 400", "PUT", `/temporadas/${id}`, { fechaFin: "2044-12-01" }, admin, 400);
    // Nombre que difiere solo en mayúsculas / espacios del existente
    const nombre = (await db.temporada.findUniqueOrThrow({ where: { idtemporada: id! } })).nombre;
    await ctx.esperar("QA temporada con el mismo nombre con espacios alrededor → 409", "POST", "/temporadas", { nombre: `  ${nombre}  `, fechaInicio: "2046-01-01", fechaFin: "2046-02-01" }, admin, 409);
  });

  await ctx.escenario("QA paquete sin tarifa para la fecha (hueco entre temporadas)", async () => {
    // Paquete con tarifa solo en la temporada del seed (hasta fin de 2026): una salida en 2028 no tiene precio
    const seed = await db.temporada.findFirstOrThrow({ where: { estado: "ACTIVO", fechaFin: { lt: new Date("2027-01-01") } } });
    const body = await basePaquete({ matrizPrecios: [{ idtemporada: seed.idtemporada, monto: 500, moneda: "USD" }] });
    const pq = await ctx.preparar("Paquete solo temporada seed", "POST", "/paquetes", body);
    const idpaquete = ctx.idDe(pq, "idpaquete")!;
    await ctx.esperar("QA crear salida fuera de toda tarifa del paquete → 400", "POST", "/salidas", await f.cuerpoSalida(idpaquete, proximo(), 4), admin, 400);
    const op = await llamar("GET", `/salidas/opciones?idpaquete=${idpaquete}&fechaInicio=${proximo()}&tamanoMaximo=4`);
    ok("QA opciones de salida sin tarifa → 400 (no 500)", op.status === 400, `${op.status} ${JSON.stringify(op.body)}`);
  });

  // ======================================================================
  ctx.seccion("QA admin · Paquetes");

  await ctx.escenario("QA paquete validaciones de alta", async () => {
    await ctx.esperar("QA paquete nombre solo espacios → 400", "POST", "/paquetes", await basePaquete({ nombrePaquete: "    " }), admin, 400);
    await ctx.esperar("QA paquete nombre de 5000 caracteres → 400", "POST", "/paquetes", await basePaquete({ nombrePaquete: "N".repeat(5000) }), admin, 400);
    await ctx.esperar("QA paquete diasDisponibles basura en el alta → 400", "POST", "/paquetes", await basePaquete({ diasDisponibles: "ZZZ-<script>" }), admin, 400);
    await ctx.esperar("QA paquete SIN_ALOJAMIENTO con 1 noche → 400", "POST", "/paquetes", await basePaquete({ tipoGarantia: "SIN_ALOJAMIENTO", nochesPrevias: 1, nochesPosteriores: 0 }), admin, 400);
    await ctx.esperar("QA paquete garantía por categoría con 0 noches (hotel que nunca se usa) → 400", "POST", "/paquetes", await basePaquete({ nochesPrevias: 0, nochesPosteriores: 0 }), admin, 400);
    await ctx.esperar("QA paquete noches 1.5 → 400", "POST", "/paquetes", await basePaquete({ nochesPrevias: 1.5 }), admin, 400);
    await ctx.esperar("QA paquete noches -1 → 400", "POST", "/paquetes", await basePaquete({ nochesPosteriores: -1 }), admin, 400);
    await ctx.esperar("QA paquete monto negativo → 400", "POST", "/paquetes", await basePaquete({ matrizPrecios: [{ idtemporada: (await temporadas())[0]!.idtemporada, monto: -5 }] }), admin, 400);
    await ctx.esperar("QA paquete monto como texto → 400", "POST", "/paquetes", await basePaquete({ matrizPrecios: [{ idtemporada: (await temporadas())[0]!.idtemporada, monto: "500" }] }), admin, 400);
    await ctx.esperar("QA paquete monto 0.001 USD → 400", "POST", "/paquetes", await basePaquete({ matrizPrecios: [{ idtemporada: (await temporadas())[0]!.idtemporada, monto: 0.001 }] }), admin, 400);
    await ctx.esperar("QA paquete matrizPrecios null → 400", "POST", "/paquetes", await basePaquete({ matrizPrecios: null }), admin, 400);
    await ctx.esperar("QA paquete idcircuito string → 400", "POST", "/paquetes", await basePaquete({ idcircuito: "1" }), admin, 400);
    await ctx.esperar("QA paquete condiciones como objeto → 400", "POST", "/paquetes", await basePaquete({ condiciones: { a: 1 } }), admin, 400);
    // El transporte del paquete tiene que ser de un transporte (no un hotel)
    const loc = `Loc ${ctx.unico()}`;
    const hotel = await f.hotel(loc, 10);
    await ctx.esperar("QA paquete con un hotel como transporte → 400", "POST", "/paquetes", await basePaquete({ localidadGarantizada: loc, idtransporte: hotel.idservicio }), admin, 400);
    // Por establecimiento con un hotel de otra localidad
    await ctx.esperar("QA paquete por establecimiento con hotel de otra localidad → 400", "POST", "/paquetes",
      await basePaquete({ tipoGarantia: "POR_ESTABLECIMIENTO", idservicioGarantizado: hotel.idservicio, categoriaGarantizada: undefined, tipoHabitacionGarantizada: undefined }), admin, 400);
  });

  await ctx.escenario("QA editar paquete con salidas vendidas", async () => {
    const pq = await f.paquete();
    const hotel = await f.hotel(pq.localidad, 50);
    const idsalida = await f.salida(pq.idpaquete, proximo(), 6, hotel.idservicio);
    const cli = await f.cliente();
    await f.comprar(cli.token, idsalida, { n: 2 });
    const antes = await db.salida.findUniqueOrThrow({ where: { idsalida } });
    const ocAntes = await db.ocupacion.count({ where: { idsalida, tipo: "ALOJAMIENTO" } });
    // Cambiar la garantía a SIN_ALOJAMIENTO (0 noches) con salidas vendidas con hotel
    const r = await llamar("PUT", `/paquetes/${pq.idpaquete}`, { tipoGarantia: "SIN_ALOJAMIENTO", nochesPrevias: 0, nochesPosteriores: 0 });
    ok("QA cambiar garantía a SIN_ALOJAMIENTO con salidas vendidas: responde 200 o 400 claro (no 500)", [200, 400].includes(r.status), `${r.status} ${JSON.stringify(r.body)}`);
    const despues = await db.salida.findUniqueOrThrow({ where: { idsalida } });
    ok("QA la salida vendida conserva su definición congelada y su hotel", JSON.stringify(antes.definicionPaquete) === JSON.stringify(despues.definicionPaquete) && (await db.ocupacion.count({ where: { idsalida, tipo: "ALOJAMIENTO" } })) === ocAntes, JSON.stringify(despues.definicionPaquete));
    const sinCat = await db.paquete.findUniqueOrThrow({ where: { idpaquete: pq.idpaquete } });
    ok("QA SIN_ALOJAMIENTO no deja categoría/tipo de habitación colgando", r.status !== 200 || (sinCat.categoriaGarantizada == null && sinCat.tipoHabitacionGarantizada == null), JSON.stringify({ cat: sinCat.categoriaGarantizada, hab: sinCat.tipoHabitacionGarantizada }));
    // Volver a POR_CATEGORIA sin noches: el paquete queda "con hotel" que nunca se ocupa
    const r2 = await llamar("PUT", `/paquetes/${pq.idpaquete}`, { tipoGarantia: "POR_CATEGORIA", categoriaGarantizada: "3 Estrellas", tipoHabitacionGarantizada: "Doble" });
    ok("QA volver a POR_CATEGORIA con 0 noches → 400 (garantía de hotel sin noches)", r2.status === 400, `${r2.status} ${JSON.stringify(r2.body)}`);
    await ctx.esperar("QA cambiar el circuito con salidas vendidas → 400", "PUT", `/paquetes/${pq.idpaquete}`, { idcircuito: await f.circuito() }, admin, 400);
    await ctx.esperar("QA PUT paquete con body vacío → 400", "PUT", `/paquetes/${pq.idpaquete}`, {}, admin, 400);
    await ctx.esperar("QA PUT paquete matrizPrecios [] (borrar todas las tarifas) → 400", "PUT", `/paquetes/${pq.idpaquete}`, { matrizPrecios: [] }, admin, 400);
    await ctx.esperar("QA baja del paquete con salidas vendidas → 400", "PATCH", `/paquetes/${pq.idpaquete}/baja`, undefined, admin, 400);
    await ctx.esperar("QA GET paquete inexistente → 404", "GET", "/paquetes/99999999", undefined, admin, 404);
    await ctx.esperar("QA GET paquete id texto → 400", "GET", "/paquetes/abc", undefined, admin, 400);
  });

  // ======================================================================
  ctx.seccion("QA admin · Circuitos y etapas");

  await ctx.escenario("QA circuitos absurdos", async () => {
    const base = { nombreCircuito: `QA ${ctx.unico()}`, duracionDias: 3, dificultad: "Media", minimoGuias: 1, parametrosPorteadores: "1 por cada 2 pasajeros" };
    await ctx.esperar("QA circuito duración 0 → 400", "POST", "/circuitos", { ...base, duracionDias: 0 }, admin, 400);
    await ctx.esperar("QA circuito duración 1.5 → 400", "POST", "/circuitos", { ...base, duracionDias: 1.5 }, admin, 400);
    await ctx.esperar("QA circuito nombre solo espacios → 400", "POST", "/circuitos", { ...base, nombreCircuito: "   " }, admin, 400);
    await ctx.esperar("QA circuito parametrosPorteadores sin sentido → 400", "POST", "/circuitos", { ...base, nombreCircuito: `QA ${ctx.unico()}`, parametrosPorteadores: "muchos" }, admin, 400);
    await ctx.esperar("QA circuito 'por cada 0 pasajeros' → 400", "POST", "/circuitos", { ...base, nombreCircuito: `QA ${ctx.unico()}`, parametrosPorteadores: "1 por cada 0 pasajeros" }, admin, 400);
    // 1 día y 10 etapas: el reparto de etapas por día deja de tener sentido
    const c = await ctx.preparar("Circuito 1 día", "POST", "/circuitos", { ...base, nombreCircuito: `QA ${ctx.unico()}`, duracionDias: 1 });
    const idc = ctx.idDe(c, "idcircuito")!;
    const diez = Array.from({ length: 10 }, (_, i) => ({ numeroOrden: i + 1, puntoInicio: `P${i}`, puntoFin: `P${i + 1}`, campamentoPrevisto: `C${i}` }));
    await ctx.esperar("QA circuito de 1 día con 10 etapas → 400", "PUT", `/circuitos/${idc}/etapas`, { etapas: diez }, admin, 400);
    await ctx.esperar("QA etapas vacías → 400", "PUT", `/circuitos/${idc}/etapas`, { etapas: [] }, admin, 400);
    await ctx.esperar("QA etapa con número 99 sola → 400", "PUT", `/circuitos/${idc}/etapas`, { etapas: [{ numeroOrden: 99, puntoInicio: "A", puntoFin: "B" }] }, admin, 400);
    await ctx.esperar("QA etapa que empieza y termina en el mismo punto → 400", "PUT", `/circuitos/${idc}/etapas`, { etapas: [{ numeroOrden: 1, puntoInicio: "A", puntoFin: "A" }] }, admin, 400);
  });

  // ======================================================================
  ctx.seccion("QA admin · Proveedores y servicios");

  await ctx.escenario("QA servicios absurdos", async () => {
    const loc = `Loc ${ctx.unico()}`;
    const cero = await f.hotel(loc, 0); // hotel con bloqueo y 0 plazas: se deja crear
    ok("QA hotel con bloqueo y capacidad 0 se crea (¿sirve para algo?)", !!cero.idservicio);
    const pq = await f.paquete({ localidad: loc });
    const body = await f.cuerpoSalida(pq.idpaquete, proximo(), 2, { idalojamiento: cero.idservicio });
    await ctx.esperar("QA salida eligiendo el hotel de 0 plazas → 400", "POST", "/salidas", body, admin, 400);
    const { idproveedor } = await f.transporte(loc);
    const base = { tipo: "TRANSPORTE", nombreServicio: `QA ${ctx.unico()}`, localidad: loc, costoBase: 10 };
    await ctx.esperar("QA transporte de 0 asientos → 400", "POST", `/proveedores/${idproveedor}/servicios`, { ...base, capacidadVehiculo: 0 }, admin, 400);
    await ctx.esperar("QA servicio costo negativo → 400", "POST", `/proveedores/${idproveedor}/servicios`, { ...base, costoBase: -1, capacidadVehiculo: 10 }, admin, 400);
    await ctx.esperar("QA servicio de otro tipo que el proveedor → 400", "POST", `/proveedores/${idproveedor}/servicios`, { tipo: "ALOJAMIENTO", nombreServicio: `QA ${ctx.unico()}`, localidad: loc, costoBase: 10, categoria: "3 Estrellas", tipoHabitacion: "Doble", capacidadDisponible: 5, modalidadConfirmacion: "BLOQUEO_PLAZAS" }, admin, 400);
    await ctx.esperar("QA proveedor razón social solo espacios → 400", "POST", "/proveedores", { tipoProveedor: "TRANSPORTE", razonSocial: "   ", localidad: loc, datosContacto: "a@b.com", canalComunicacion: "Email" }, admin, 400);
  });

  await ctx.escenario("QA dar de baja servicios en uso", async () => {
    const pq = await f.paquete();
    const hotel = await f.hotel(pq.localidad, 20);
    const alta = await f.altaSalida(pq.idpaquete, proximo(), 4, hotel.idservicio);
    await ctx.esperar("QA baja del hotel de una salida activa → 400", "PATCH", `/servicios/${hotel.idservicio}/baja`, undefined, admin, 400);
    await ctx.esperar("QA baja del transporte del paquete activo → 400", "PATCH", `/servicios/${pq.idtransporte}/baja`, undefined, admin, 400);
    await ctx.esperar("QA baja del transporte de la salida → 400", "PATCH", `/servicios/${alta.idtransporte}/baja`, undefined, admin, 400);
    await ctx.esperar("QA bajar la capacidad del hotel debajo de lo bloqueado → 400", "PUT", `/servicios/${hotel.idservicio}`, { capacidadDisponible: 3 }, admin, 400);
    await ctx.esperar("QA pasar el hotel de la salida a 'a solicitud' → 400", "PUT", `/servicios/${hotel.idservicio}`, { modalidadConfirmacion: "A_SOLICITUD" }, admin, 400);
    await ctx.esperar("QA baja del proveedor del hotel en uso → 400", "PATCH", `/proveedores/${hotel.idproveedor}/baja`, undefined, admin, 400);
    ok("QA el hotel sigue activo con sus 4 plazas tomadas", (await db.servicioBase.findUniqueOrThrow({ where: { idservicio: hotel.idservicio } })).estado === "ACTIVO" && (await f.libre(hotel.idservicio)) === 16, `libre ${await f.libre(hotel.idservicio)}`);
  });

  // ======================================================================
  ctx.seccion("QA admin · Personal");

  await ctx.escenario("QA personal que vence en medio de una salida", async () => {
    const pq = await f.paquete();
    const inicio = proximo();
    const alta = await f.altaSalida(pq.idpaquete, inicio, 2);
    const guia = alta.guias[0]!;
    // El circuito dura 3 días: vence el día 2 del recorrido
    await ctx.esperar("QA pasaporte del guía que vence en medio de la salida → 409", "PUT", `/personal/${guia}`, { fechaVencimientoPasaporte: sumar(inicio, 1) }, admin, 409);
    await ctx.esperar("QA habilitación que vence en medio de la salida → 409", "PUT", `/personal/${guia}`, { fechaHabilitacion: sumar(inicio, 1) }, admin, 409);
    await ctx.esperar("QA baja del guía asignado → 409", "PATCH", `/personal/${guia}/baja`, undefined, admin, 409);
    await ctx.esperar("QA pasaporte del porteador que vence en medio → 409", "PUT", `/personal/${alta.porteadores[0]}`, { fechaVencimientoPasaporte: sumar(inicio, 1) }, admin, 409);
    await ctx.esperar("QA habilitación a un porteador → 400", "PUT", `/personal/${alta.porteadores[0]}`, { fechaHabilitacion: "2035-01-01" }, admin, 400);
    const u = ctx.unico();
    await ctx.esperar("QA alta de personal con fecha 31/02 → 400", "POST", "/personal", { nombre: "Fecha", apellido: "Rara", nroPasaporte: `QF${u}`, nacionalidad: "Peruana", fechaVencimientoPasaporte: "2035-02-31", rolOperativo: "Porteador" }, admin, 400);
    await ctx.esperar("QA alta de personal con <script> en el nombre → 400", "POST", "/personal", { nombre: "<script>", apellido: "X", nroPasaporte: `QS${u}`, nacionalidad: "Peruana", fechaVencimientoPasaporte: "2035-01-01", rolOperativo: "Porteador" }, admin, 400);
    await ctx.esperar("QA alta de personal rol inventado → 400", "POST", "/personal", { nombre: "Rol", apellido: "Raro", nroPasaporte: `QR${u}`, nacionalidad: "Peruana", fechaVencimientoPasaporte: "2035-01-01", rolOperativo: "Cocinero" }, admin, 400);
    await ctx.esperar("QA alta de personal con pasaporte de 500 caracteres → 400", "POST", "/personal", { nombre: "Largo", apellido: "Pas", nroPasaporte: "P".repeat(500), nacionalidad: "Peruana", fechaVencimientoPasaporte: "2035-01-01", rolOperativo: "Porteador" }, admin, 400);
  });

  // ======================================================================
  ctx.seccion("QA admin · Salidas");

  await ctx.escenario("QA salidas tamaños y fechas absurdas", async () => {
    const pq = await f.paquete();
    const base = await f.cuerpoSalida(pq.idpaquete, proximo(), 2);
    for (const [n, v] of [["0", 0], ["-3", -3], ["1.5", 1.5], ["101", 101], ["texto", "abc"], ["null", null]] as const) {
      await ctx.esperar(`QA salida tamanoMaximo ${n} → 400`, "POST", "/salidas", { ...base, tamanoMaximo: v }, admin, 400);
    }
    await ctx.esperar("QA salida 31/02 inexistente → 400", "POST", "/salidas", { ...base, fechaInicio: "2028-02-31" }, admin, 400);
    ok("QA la 31/02 no creó una salida corrida al 2 de marzo", (await db.salida.count({ where: { idpaquete: pq.idpaquete, fechaInicio: new Date("2028-03-02") } })) === 0);
    await ctx.esperar("QA salida en el pasado → 400", "POST", "/salidas", { ...base, fechaInicio: "2020-01-01" }, admin, 400);
    await ctx.esperar("QA salida personalIds con texto → 400", "POST", "/salidas", { ...base, personalIds: ["1"] }, admin, 400);
    await ctx.esperar("QA salida personal inexistente → 400", "POST", "/salidas", { ...base, personalIds: [99999999, ...base.personalIds] }, admin, [400, 409]);
    // Tamaño 1: 1 pasajero, 1 guía, 1 porteador ("1 por cada 2")
    const uno = await ctx.esperar("QA salida de 1 pasajero → 201", "POST", "/salidas", await f.cuerpoSalida(pq.idpaquete, proximo(), 1), admin, 201);
    if (uno) {
      const s = await db.salida.findUniqueOrThrow({ where: { idsalida: uno.salida.idsalida } });
      igual("QA salida de 1: stock 1 y lugares ante la autoridad 1 + personal", [s.stockLocal, uno.totalLugares], [1, 1 + uno.dotacion.guias + uno.dotacion.porteadores]);
      const cli = await f.cliente();
      await ctx.esperar("QA comprar 2 en una salida de 1 → 400", "POST", "/reservas", f.compra(uno.salida.idsalida, { n: 2 }), cli.token, [400, 409]);
      await ctx.esperar("QA comprar 0 pasajeros → 400", "POST", "/reservas", f.compra(uno.salida.idsalida, { pasajeros: [] }), cli.token, 400);
    }
    // Tope 39: con porteadores y guías, el transporte más grande (60 asientos) alcanza; 40 ya no pasa el DTO
    const cuarenta = await f.cuerpoSalida(pq.idpaquete, proximo(), 39, { idtransporte: (await f.transporte(pq.localidad, 60)).idservicio });
    const r = await llamar("POST", "/salidas", cuarenta);
    ok("QA salida de 39 pasajeros (tope permitido) se puede crear con algún transporte", r.status === 201, `${r.status} ${JSON.stringify(r.body)}`);
    const r41 = await llamar("POST", "/salidas", { ...cuarenta, tamanoMaximo: 40 });
    ok("QA salida de 40 pasajeros → 400 con el motivo", r41.status === 400 && /transporte/.test(JSON.stringify(r41.body)), `${r41.status} ${JSON.stringify(r41.body)}`);
  });

  await ctx.escenario("QA misma persona en dos salidas a la vez (en paralelo)", async () => {
    const pq = await f.paquete();
    const inicio = proximo();
    const a = await f.cuerpoSalida(pq.idpaquete, inicio, 2);
    const b = { ...(await f.cuerpoSalida(pq.idpaquete, sumar(inicio, 1), 2)), personalIds: a.personalIds };
    const [r1, r2] = await Promise.all([llamar("POST", "/salidas", a), llamar("POST", "/salidas", b)]);
    const st = [r1.status, r2.status].sort();
    igual("QA dos altas simultáneas con el mismo personal: una 201 y otra 409", st, [201, 409]);
    const asign = await db.asignacionPersonal.count({ where: { idpersonal: a.personalIds[0]!, salida: { estado: { not: "CANCELADA" } } } });
    igual("QA el guía quedó en una sola salida activa", asign, 1);
    // El mismo transporte en paralelo
    const t = (await f.transporte(pq.localidad, 60)).idservicio;
    const inicio2 = proximo();
    const c = await f.cuerpoSalida(pq.idpaquete, inicio2, 2, { idtransporte: t });
    const d = await f.cuerpoSalida(pq.idpaquete, inicio2, 2, { idtransporte: t });
    const [r3, r4] = await Promise.all([llamar("POST", "/salidas", c), llamar("POST", "/salidas", d)]);
    igual("QA dos altas simultáneas con el mismo transporte: una 201 y otra 409", [r3.status, r4.status].sort(), [201, 409]);
    const bloqueos = await db.autoridadBloqueo.count({ where: { fecha: inicio2 } });
    const salidas = await db.salida.count({ where: { fechaInicio: new Date(inicio2), estado: { not: "CANCELADA" } } });
    igual("QA no queda cupo de la autoridad tomado por la salida rechazada", bloqueos, salidas);
  });

  await ctx.escenario("QA cancelar salida en paralelo y en cada estado", async () => {
    const pq = await f.paquete({ diasMinimosReintegro: 10 });
    const hotel = await f.hotel(pq.localidad, 30);
    const inicio = proximo();
    const idsalida = await f.salida(pq.idpaquete, inicio, 6, hotel.idservicio);
    const c1 = await f.cliente();
    const c2 = await f.cliente();
    await f.comprar(c1.token, idsalida, { n: 2 });
    await f.comprar(c2.token, idsalida, { n: 1 });
    const ocupadosAntes = (await db.autoridadCupoDiario.findUnique({ where: { fecha: inicio } }))?.ocupados ?? 0;
    const lugares = (await db.autoridadBloqueo.findFirst({ where: { fecha: inicio } }))?.lugares ?? 0;
    const [x, y] = await Promise.all([
      llamar("POST", `/salidas/${idsalida}/cancelar`, { motivo: "Clima" }),
      llamar("POST", `/salidas/${idsalida}/cancelar`, { motivo: "Clima" }),
    ]);
    igual("QA cancelar la misma salida dos veces a la vez: 200 y 400", [x.status, y.status].sort(), [200, 400]);
    igual("QA un reembolso por reserva (no duplicados)", await db.reembolso.count({ where: { reserva: { idsalida } } }), 2);
    const reembolsado = (await db.reembolso.aggregate({ where: { reserva: { idsalida } }, _sum: { montoReembolsado: true } }))._sum.montoReembolsado;
    const pagado = (await db.pago.aggregate({ where: { reserva: { idsalida } }, _sum: { monto: true } }))._sum.monto;
    igual("QA cancelación de la agencia: se devuelve el 100% de lo pagado", reembolsado, pagado);
    igual("QA el cupo de la autoridad volvió una sola vez", (await db.autoridadCupoDiario.findUnique({ where: { fecha: inicio } }))?.ocupados ?? 0, ocupadosAntes - lugares);
    igual("QA el hotel recuperó todas sus plazas", await f.libre(hotel.idservicio), 30);
    igual("QA ninguna reserva CONFIRMADA en la salida CANCELADA", await db.reserva.count({ where: { idsalida, estado: "CONFIRMADA" } }), 0);
    igual("QA ningún permiso vigente de la salida cancelada", await db.autoridadPermiso.count({ where: { idBloqueo: lugares ? (await db.autoridadBloqueo.findFirst({ where: { fecha: inicio } }))?.idBloqueo ?? "" : "", vigente: true } }), 0);
    await ctx.esperar("QA cancelar por tercera vez → 400", "POST", `/salidas/${idsalida}/cancelar`, { motivo: "otra" }, admin, 400);
    await ctx.esperar("QA impacto de cancelación de una ya cancelada → 400", "GET", `/salidas/${idsalida}/cancelacion`, undefined, admin, 400);
    await ctx.esperar("QA confirmar una salida cancelada → 400", "POST", `/salidas/${idsalida}/asignacion`, {}, admin, [400, 409]);
    const cli = await f.cliente();
    await ctx.esperar("QA comprar en una salida cancelada → 400", "POST", "/reservas", f.compra(idsalida, { n: 1 }), cli.token, [400, 409]);
    const pq2 = await f.paquete({ localidad: `Loc ${ctx.unico()}` });
    await ctx.esperar("QA cancelar con motivo de 5000 caracteres → 400", "POST", `/salidas/${await f.salida(pq2.idpaquete, proximo(), 2)}/cancelar`, { motivo: "m".repeat(5000) }, admin, 400);

    // EN_CURSO y FINALIZADA no se cancelan
    for (const estado of ["EN_CURSO", "FINALIZADA"] as const) {
      const id = await f.salida(pq2.idpaquete, proximo(), 2);
      await db.salida.update({ where: { idsalida: id }, data: { estado } });
      await ctx.esperar(`QA cancelar salida ${estado} → 400`, "POST", `/salidas/${id}/cancelar`, { motivo: "x" }, admin, 400);
    }
  });

  await ctx.escenario("QA confirmar salida con faltantes", async () => {
    const pq = await f.paquete();
    const id = await f.salida(pq.idpaquete, proximo(), 4);
    await ctx.esperar("QA confirmar con la venta abierta → 400/409", "POST", `/salidas/${id}/asignacion`, {}, admin, [400, 409]);
    // Sin vendidos: ¿se puede confirmar una salida vacía?
    await f.cerrarVenta(id);
    const r = await llamar("POST", `/salidas/${id}/asignacion`, {});
    ok("QA confirmar una salida sin ningún pasajero → rechazo o aviso claro", r.status !== 500, `${r.status} ${JSON.stringify(r.body)}`);
    await ctx.esperar("QA confirmar dos veces → 400/409", "POST", `/salidas/${id}/asignacion`, {}, admin, [400, 409]);
  });

  // ======================================================================
  ctx.seccion("QA admin · Solicitudes de alojamiento");

  await ctx.escenario("QA CAT-32 hotel garantizado con bloqueo resuelve la solicitud", async () => {
    const loc = `Loc ${ctx.unico()}`;
    const hotel = await f.hotel(loc, 3);
    const pqb = await ctx.preparar("Paquete por establecimiento", "POST", "/paquetes", await basePaquete({
      localidadGarantizada: loc, tipoGarantia: "POR_ESTABLECIMIENTO", idservicioGarantizado: hotel.idservicio, categoriaGarantizada: undefined, tipoHabitacionGarantizada: undefined,
    }));
    const idpaquete = ctx.idDe(pqb, "idpaquete")!;
    // El garantizado tiene 3 y la salida es de 6: se crea sin hotel (FA3)
    const idsalida = await f.salida(idpaquete, proximo(), 6);
    igual("QA salida por establecimiento sin plazas suficientes: nace sin hotel", await db.ocupacion.count({ where: { idsalida, tipo: "ALOJAMIENTO" } }), 0);
    const c1 = await f.cliente();
    const r1 = await f.comprar(c1.token, idsalida, { n: 2 });
    const s1 = await db.solicitud.findFirst({ where: { idreserva: r1.idreserva, estado: "PENDIENTE" } });
    ok("QA la compra deja una solicitud pendiente", !!s1);
    if (!s1) return;
    const op = await ctx.esperar("QA opciones de la solicitud por establecimiento → 200", "GET", `/solicitudes/${s1.idsolicitud}/opciones`, undefined, admin, 200);
    igual("QA la única opción es el hotel garantizado", (op?.opcionesContacto ?? []).map((o: any) => o.servicioId), [hotel.idservicio]);
    await ctx.esperar("QA aceptar el garantizado con plazas → 200", "POST", `/solicitudes/${s1.idsolicitud}/resolver`, { servicioId: hotel.idservicio, resolucion: "ACEPTADA" }, admin, 200);
    igual("QA el hotel descuenta las 2 plazas (3 → 1)", await f.libre(hotel.idservicio), 1);
    const c2 = await f.cliente();
    const enCat = (await ctx.back.llamar("GET", "/catalogo", undefined, "")).body?.data?.flatMap((p: any) => p.salidasDisponibles ?? []).find((x: any) => x.idsalida === idsalida);
    ok("QA catálogo: tras aceptar el garantizado la salida sigue vendible (maximoPorReserva > 0)", (enCat?.maximoPorReserva ?? 0) > 0, JSON.stringify({ cupo: enCat?.cupoDisponible, max: enCat?.maximoPorReserva }));
    const r2 = await ctx.esperar("QA otro grupo compra después de aceptar el garantizado → 201 (queda a solicitud)", "POST", "/reservas", f.compra(idsalida, { n: 2 }), c2.token, 201);
    const s2 = r2 ? await db.solicitud.findFirst({ where: { idreserva: r2.idreserva, estado: "PENDIENTE" } }) : null;
    if (s2 && r2) {
      await ctx.esperar("QA aceptar el garantizado sin plazas suficientes → 400", "POST", `/solicitudes/${s2.idsolicitud}/resolver`, { servicioId: hotel.idservicio, resolucion: "ACEPTADA" }, admin, 400);
      igual("QA el rechazo por plazas no tocó el hotel", await f.libre(hotel.idservicio), 1);
      // En paralelo: aceptar y rechazar la misma solicitud
      const [a, b] = await Promise.all([
        llamar("POST", `/solicitudes/${s2.idsolicitud}/resolver`, { servicioId: hotel.idservicio, resolucion: "RECHAZADA", motivo: "Completo" }),
        llamar("POST", `/solicitudes/${s2.idsolicitud}/resolver`, { servicioId: hotel.idservicio, resolucion: "RECHAZADA", motivo: "Completo" }),
      ]);
      igual("QA rechazar dos veces a la vez: 200 y 400", [a.status, b.status].sort(), [200, 400]);
      igual("QA un solo reintento -R creado", await db.solicitud.count({ where: { idreserva: r2.idreserva, estado: "PENDIENTE" } }), 1);
      const sR = await db.solicitud.findFirst({ where: { idreserva: r2.idreserva, estado: "PENDIENTE" } });
      // FA2: rechazado el único hotel posible
      const op2 = await llamar("GET", `/solicitudes/${sR?.idsolicitud}/opciones`);
      ok("QA FA2 sin opciones tras rechazar el garantizado → 400 con mensaje", op2.status === 400 && /consolidarse/.test(op2.body?.error ?? ""), `${op2.status} ${JSON.stringify(op2.body)}`);
      await ctx.esperar("QA rechazar otra vez el mismo hotel ya rechazado → 400", "POST", `/solicitudes/${sR?.idsolicitud}/resolver`, { servicioId: hotel.idservicio, resolucion: "RECHAZADA", motivo: "Otra vez" }, admin, 400);
    }
    // La primera cancela: las plazas vuelven al hotel
    await ctx.preparar("Cancelar reserva 1", "POST", `/reservas/${r1.idreserva}/cancelar`, { motivo: "QA" }, c1.token);
    igual("QA cancelar la reserva devuelve las plazas al garantizado (1 → 3)", await f.libre(hotel.idservicio), 3);
    await ctx.esperar("QA resolver la solicitud de la reserva ya cancelada → 400", "POST", `/solicitudes/${s1.idsolicitud}/resolver`, { servicioId: hotel.idservicio, resolucion: "ACEPTADA" }, admin, 400);
  });

  await ctx.escenario("QA solicitud a solicitud: rechazos en paralelo y salida cancelada", async () => {
    const pq = await f.paquete();
    const A = await f.hotel(pq.localidad, 20, "A_SOLICITUD");
    const idsalida = await f.salida(pq.idpaquete, fecha(70), 4, A.idservicio);
    const cli = await f.cliente();
    const { idreserva } = await f.comprar(cli.token, idsalida, { n: 2 });
    const sol = await db.solicitud.findFirstOrThrow({ where: { idreserva, estado: "PENDIENTE" } });
    const cuerpo = { servicioId: A.idservicio, resolucion: "RECHAZADA", motivo: "Completo" };
    const [a, b] = await Promise.all([llamar("POST", `/solicitudes/${sol.idsolicitud}/resolver`, cuerpo), llamar("POST", `/solicitudes/${sol.idsolicitud}/resolver`, cuerpo)]);
    igual("QA rechazar la misma solicitud dos veces a la vez: 200 y 400", [a.status, b.status].sort(), [200, 400]);
    igual("QA un solo reintento -R pendiente", await db.solicitud.count({ where: { idreserva, estado: "PENDIENTE" } }), 1);
    const r = await db.solicitud.findFirstOrThrow({ where: { idreserva, estado: "PENDIENTE" } });
    await ctx.esperar("QA rechazar en la -R el hotel ya rechazado → 400", "POST", `/solicitudes/${r.idsolicitud}/resolver`, { ...cuerpo, motivo: "Otra vez" }, admin, 400);
    // Aceptar y cancelar la salida a la vez
    const [x, y] = await Promise.all([
      llamar("POST", `/solicitudes/${r.idsolicitud}/resolver`, { servicioId: (await f.hotel(pq.localidad, 20, "A_SOLICITUD")).idservicio, resolucion: "ACEPTADA" }),
      llamar("POST", `/salidas/${idsalida}/cancelar`, { motivo: "Clima" }),
    ]);
    ok("QA aceptar y cancelar la salida a la vez: ningún 500", x.status !== 500 && y.status !== 500, `${x.status} ${y.status}`);
    const res = await db.reserva.findUniqueOrThrow({ where: { idreserva } });
    const pend = await db.solicitud.count({ where: { idreserva, estado: { in: ["PENDIENTE", "CONFIRMADA"] } } });
    igual("QA salida cancelada: reserva CANCELADA y sin solicitudes vivas", [res.estado, pend], ["CANCELADA", 0]);
    const lista = await ctx.esperar("QA GET /solicitudes tras cancelar la salida → 200", "GET", "/solicitudes", undefined, admin, 200);
    ok("QA la solicitud de la salida cancelada no figura como pendiente", !(lista ?? []).some((s: any) => s.idreserva === idreserva));
  });

  // ======================================================================
  ctx.seccion("QA admin · Contradicciones entre pantallas");

  await ctx.escenario("QA lugares y vendido: Salidas vs nómina vs catálogo vs Reportes vs base", async () => {
    const pq = await f.paquete({ diasMinimosReintegro: 365 }); // fuera de plazo: cancelar no reintegra nada
    const hotel = await f.hotel(pq.localidad, 30);
    const inicio = fecha(45);
    const idsalida = await f.salida(pq.idpaquete, inicio, 6, hotel.idservicio);
    const c1 = await f.cliente();
    const c2 = await f.cliente();
    await f.comprar(c1.token, idsalida, { n: 2 });
    const r2 = await f.comprar(c2.token, idsalida, { n: 1 });
    await ctx.preparar("Cancelar la de 1", "POST", `/reservas/${r2.idreserva}/cancelar`, { motivo: "QA" }, c2.token);
    const s = await db.salida.findUniqueOrThrow({ where: { idsalida } });
    const vendidos = (await db.reserva.aggregate({ where: { idsalida, estado: "CONFIRMADA" }, _sum: { cantidadPasajeros: true } }))._sum.cantidadPasajeros ?? 0;
    igual("QA base: stock + vendidos = máximo", s.stockLocal + vendidos, s.tamanoMaximo);
    const lista = await ctx.esperar("QA GET /salidas → 200", "GET", `/salidas?idpaquete=${pq.idpaquete}`, undefined, admin, 200);
    const fila = (lista ?? []).find((x: any) => x.idsalida === idsalida);
    igual("QA Salidas: pasajerosConfirmados = vendidos de la base", fila?.pasajerosConfirmados, vendidos);
    igual("QA Salidas: stockLocal = base", fila?.stockLocal, s.stockLocal);
    const nomina = await ctx.esperar("QA GET nómina → 200", "GET", `/salidas/${idsalida}/pasajeros`, undefined, admin, 200);
    igual("QA nómina: cantidad de pasajeros = vendidos", nomina?.pasajeros?.length, vendidos);
    const cat = await ctx.back.llamar("GET", "/catalogo", undefined, "");
    const enCat = (cat.body?.data ?? []).flatMap((p: any) => p.salidasDisponibles ?? []).find((x: any) => x.idsalida === idsalida);
    igual("QA catálogo del cliente: cupoDisponible = stock de la base", enCat?.cupoDisponible, s.stockLocal);
    const ocup = await ctx.esperar("QA reporte de ocupación → 200", "GET", `/reportes/ocupacion?desde=${inicio}&hasta=${inicio}`, undefined, admin, 200);
    igual("QA Reportes ocupación: ocupados = vendidos", (ocup?.salidas ?? []).find((x: any) => x.id === idsalida)?.ocupados, vendidos);
    const pagos = (await db.pago.aggregate({ where: { reserva: { idsalida }, estadoTransaccion: "APROBADA" }, _sum: { monto: true } }))._sum.monto ?? 0;
    const reemb = (await db.reembolso.aggregate({ where: { reserva: { idsalida } }, _sum: { montoReembolsado: true } }))._sum.montoReembolsado ?? 0;
    const ventas = await ctx.esperar("QA reporte de ventas → 200", "GET", "/reportes/ventas", undefined, admin, 200);
    const pv = (ventas?.porPaquete ?? []).find((x: any) => x.paquete === (fila?.paquete?.nombrePaquete ?? ""));
    igual("QA Reportes ventas: neto del paquete = pagos − reembolsos", pv?.neto, Math.round((pagos - reemb) * 100) / 100);
    // La reserva cancelada sin reintegro: la agencia se quedó con la plata, pero Salidas dice que no vendió nada por ella
    igual("QA Salidas totalVendido = neto de Reportes (lo cobrado y no devuelto)", fila?.totalVendido, pv?.neto);
    const reservasAdmin = await ctx.esperar("QA GET /reservas admin → 200", "GET", `/reservas?idsalida=${idsalida}`, undefined, admin, 200);
    const filas = Array.isArray(reservasAdmin) ? reservasAdmin : reservasAdmin?.reservas ?? reservasAdmin?.items ?? [];
    const pasajerosReservas = filas.filter((r: any) => r.idsalida === idsalida || r.salida?.idsalida === idsalida).filter((r: any) => r.estado === "CONFIRMADA").reduce((a: number, r: any) => a + (r.cantidadPasajeros ?? 0), 0);
    igual("QA Reservas (admin): pasajeros confirmados de la salida = vendidos", pasajerosReservas, vendidos);
  });

  await ctx.escenario("QA filtros y rutas con basura", async () => {
    await ctx.esperar("QA /salidas?estado=<script> → 200 vacío o 400", "GET", "/salidas?estado=%3Cscript%3E", undefined, admin, [200, 400]);
    await ctx.esperar("QA /salidas?desde=2028-02-31 → 400", "GET", "/salidas?desde=2028-02-31", undefined, admin, 400);
    await ctx.esperar("QA /salidas?desde > hasta → 400", "GET", "/salidas?desde=2030-01-01&hasta=2020-01-01", undefined, admin, 400);
    await ctx.esperar("QA /reportes/ventas?desde=2028-02-31 → 400", "GET", "/reportes/ventas?desde=2028-02-31", undefined, admin, 400);
    await ctx.esperar("QA /salidas/abc/pasajeros → 400", "GET", "/salidas/abc/pasajeros", undefined, admin, 400);
    await ctx.esperar("QA /salidas/99999999/pasajeros → 404", "GET", "/salidas/99999999/pasajeros", undefined, admin, 404);
    await ctx.esperar("QA /salidas/opciones sin parámetros → 400", "GET", "/salidas/opciones", undefined, admin, 400);
    await ctx.esperar("QA /salidas/1e3/cancelar (id en notación científica) → 400/404", "POST", "/salidas/1e3/cancelar", { motivo: "x" }, admin, [400, 404]);
  });
}
