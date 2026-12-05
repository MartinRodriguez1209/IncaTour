/**
 * QA del perfil cliente: casos límite, absurdos, combinaciones y contradicciones contra la API real.
 * Correr solo: INTEGRAL_SOLO=qaCliente INTEGRAL_DB=incatour_qaapi_cliente INTEGRAL_PUERTO=<puerto> npx tsx scripts/prueba-integral.ts
 */
import jwt from "jsonwebtoken";
import { Ctx, fecha } from "./contexto";

export async function qaCliente(ctx: Ctx) {
  const { f, db } = ctx;
  let k = 0;
  const sal = (idsalida: number) => db.salida.findUniqueOrThrow({ where: { idsalida } });
  const igual = (nombre: string, real: unknown, esperado: unknown) =>
    ctx.controlar(nombre, JSON.stringify(real) === JSON.stringify(esperado), `real=${JSON.stringify(real)} esperado=${JSON.stringify(esperado)}`);
  const llamar = (m: string, r: string, b: unknown, t: string) => ctx.back.llamar(m, r, b, t);
  /** stock + pasajeros vendidos (no canceladas) == tamaño máximo */
  const cuadra = async (nombre: string, idsalida: number) => {
    const s = await sal(idsalida);
    const vendidos = (await db.reserva.aggregate({ where: { idsalida, estado: { not: "CANCELADA" } }, _sum: { cantidadPasajeros: true } }))._sum.cantidadPasajeros ?? 0;
    ctx.controlar(nombre, s.stockLocal + vendidos === s.tamanoMaximo && s.stockLocal >= 0, `stockLocal=${s.stockLocal} vendidos=${vendidos} max=${s.tamanoMaximo}`);
  };
  async function armar(o: { tamano?: number; dias?: number; reintegro?: number | null; noches?: boolean; hotel?: boolean } = {}) {
    const localidad = `Loc ${ctx.unico()}`;
    const pq = await f.paquete({
      localidad, diasMinimosReintegro: o.reintegro === undefined ? 15 : o.reintegro,
      ...(o.noches === false && { nochesPrevias: 0, nochesPosteriores: 0 }),
    });
    const hotel = o.hotel === false || o.noches === false ? undefined : await f.hotel(localidad, 50);
    const dias = o.dias ?? 40 + (k++ % 40);
    const idsalida = await f.salida(pq.idpaquete, fecha(dias), o.tamano ?? 4, hotel?.idservicio);
    return { pq, idsalida, dias, hotel };
  }
  const finalizar = (idsalida: number) => db.salida.update({ where: { idsalida }, data: { estado: "FINALIZADA" } });

  // ==================================================================================================
  ctx.seccion("QA cliente · Registro, login y token");

  await ctx.escenario("Registro: emails raros y duplicados", async () => {
    const u = ctx.unico().toLowerCase();
    const base = { contrasenia: "clave1234", nombre: "Ana", apellido: "Prueba" };
    await ctx.esperar("Email con mayúsculas y espacios → 201 normalizado", "POST", "/clientes", { ...base, email: `  QA.${u}@Test.COM ` }, "", 201);
    const usu = await db.usuario.findFirst({ where: { email: `qa.${u}@test.com` } });
    ctx.controlar("Email guardado en minúsculas y sin espacios", !!usu, "no se encontró el usuario normalizado");
    await ctx.esperar("Login con el email en mayúsculas → 200", "POST", "/auth/login", { email: `QA.${u}@TEST.COM`, contrasenia: "clave1234" }, "", 200);
    await ctx.esperar("Registro duplicado con otra capitalización → 409", "POST", "/clientes", { ...base, email: `qa.${u}@TEST.com` }, "", 409);
    await ctx.esperar("Registro con el email del admin → 409", "POST", "/clientes", { ...base, email: "admin@incatour.com" }, "", 409);
    for (const [n, email] of [["sin arroba", "qa.sin.arroba.com"], ["con espacio en el medio", "qa a@b.com"], ["solo espacios", "   "], ["número", 12345], ["array", ["a@b.com"]]] as const) {
      await ctx.esperar(`Registro con email ${n} → 400`, "POST", "/clientes", { ...base, email }, "", 400);
    }
    await ctx.esperar("Registro con email con HTML <script>@x.com → 400", "POST", "/clientes", { ...base, email: `<script>${u}@x.com` }, "", 400);
  });

  await ctx.escenario("Registro: contraseñas y nombres límite", async () => {
    const em = () => `qa.${ctx.unico().toLowerCase()}@test.com`;
    await ctx.esperar("Contraseña de 7 caracteres → 400", "POST", "/clientes", { email: em(), contrasenia: "1234567", nombre: "Ana", apellido: "Prueba" }, "", 400);
    await ctx.esperar("Contraseña de 8 espacios → 400", "POST", "/clientes", { email: em(), contrasenia: "        ", nombre: "Ana", apellido: "Prueba" }, "", 400);
    await ctx.esperar("Contraseña numérica (no texto) → 400", "POST", "/clientes", { email: em(), contrasenia: 12345678, nombre: "Ana", apellido: "Prueba" }, "", 400);
    // bcrypt corta a 72 bytes: dos contraseñas distintas después del byte 72 serían la misma
    const larga = "a".repeat(72);
    const email = em();
    // Por eso se rechazan las de más de 72: así no hay dos contraseñas distintas que entren igual
    await ctx.esperar("Contraseña de 80 caracteres → 400", "POST", "/clientes", { email, contrasenia: larga + "Correcta", nombre: "Ana", apellido: "Prueba" }, "", 400);
    await ctx.esperar("Contraseña de 5000 caracteres → 400", "POST", "/clientes", { email: em(), contrasenia: "x".repeat(5000), nombre: "Ana", apellido: "Prueba" }, "", 400);
    await ctx.esperar("Nombre con ü (Müller) → 201", "POST", "/clientes", { email: em(), contrasenia: "clave1234", nombre: "Jürgen", apellido: "Müller" }, "", 201);
    await ctx.esperar("Apellido con apóstrofe (O'Brien) → 201", "POST", "/clientes", { email: em(), contrasenia: "clave1234", nombre: "Sean", apellido: "O'Brien" }, "", 201);
    await ctx.esperar("Nombre con guion (José-María) → 201", "POST", "/clientes", { email: em(), contrasenia: "clave1234", nombre: "José-María", apellido: "Pérez" }, "", 201);
    await ctx.esperar("Nombre de 65 letras → 400", "POST", "/clientes", { email: em(), contrasenia: "clave1234", nombre: "A".repeat(65), apellido: "Pérez" }, "", 400);
    await ctx.esperar("Nombre de solo espacios → 400", "POST", "/clientes", { email: em(), contrasenia: "clave1234", nombre: "    ", apellido: "Pérez" }, "", 400);
    await ctx.esperar("Nombre con emoji → 400", "POST", "/clientes", { email: em(), contrasenia: "clave1234", nombre: "Ana 😀", apellido: "Pérez" }, "", 400);
    await ctx.esperar("Body vacío → 400", "POST", "/clientes", {}, "", 400);
  });

  await ctx.escenario("Registro: dos registros simultáneos con el mismo email", async () => {
    const email = `qa.par.${ctx.unico().toLowerCase()}@test.com`;
    const body = { email, contrasenia: "clave1234", nombre: "Par", apellido: "Prueba" };
    const [a, b] = await Promise.all([llamar("POST", "/clientes", body, ""), llamar("POST", "/clientes", body, "")]);
    const st = [a.status, b.status].sort();
    ctx.controlar("Simultáneos: un 201 y un 409 (no 500)", st[0] === 201 && st[1] === 409, `status ${a.status} y ${b.status}`);
    igual("Simultáneos: un solo usuario con ese email", await db.usuario.count({ where: { email } }), 1);
    igual("Simultáneos: ningún usuario huérfano sin cliente", await db.usuario.count({ where: { email, cliente: null } }), 0);
  });

  await ctx.escenario("Token manipulado, vencido o de cuenta dada de baja", async () => {
    const cli = await f.cliente();
    const [h, p, s] = cli.token.split(".");
    const payload = JSON.parse(Buffer.from(p!, "base64url").toString());
    const adulterado = `${h}.${Buffer.from(JSON.stringify({ ...payload, rol: "ADMIN" })).toString("base64url")}.${s}`;
    await ctx.esperar("Token con rol cambiado a ADMIN sin firmar → 401", "GET", "/reservas", undefined, adulterado, 401);
    await ctx.esperar("Token firmado con otra clave → 401", "GET", "/reservas/mis-reservas", undefined, jwt.sign({ ...payload, rol: "ADMIN" }, "otra-clave"), 401);
    const seed = process.env.JWT_SEED;
    if (seed) {
      const vencido = jwt.sign({ idusuario: payload.idusuario, email: payload.email, nombre: "x", apellido: "y", rol: "CLIENTE" }, seed, { expiresIn: -10 });
      await ctx.esperar("Token vencido → 401", "GET", "/reservas/mis-reservas", undefined, vencido, 401);
      const otro = await f.cliente();
      const otroUsuario = await db.cliente.findUniqueOrThrow({ where: { idcliente: otro.idcliente } });
      // firmado bien pero con idusuario ajeno: muestra que el token es la única barrera (esperable 200 para el ajeno)
      const { exp: _e, iat: _i, ...sinExp } = payload;
      const ajeno = jwt.sign({ ...sinExp, idusuario: otroUsuario.idusuario }, seed, { expiresIn: "1h" });
      const mias = await ctx.esperar("Token válido con idusuario ajeno ve las reservas del ajeno (control de alcance)", "GET", "/reservas/mis-reservas", undefined, ajeno, 200);
      ctx.controlar("Token ajeno: lista vacía (el otro no compró)", Array.isArray(mias) && mias.length === 0, JSON.stringify(mias)?.slice(0, 100));
    }
    await ctx.esperar("Bearer sin token → 401", "GET", "/reservas/mis-reservas", undefined, " ", 401);
    await ctx.esperar("Token basura → 401", "GET", "/reservas/mis-reservas", undefined, "abc.def.ghi", 401);
    await ctx.esperar("Token alg none → 401", "GET", "/reservas/mis-reservas", undefined, `${Buffer.from('{"alg":"none","typ":"JWT"}').toString("base64url")}.${p}.`, 401);
    // Baja propia sin reservas: el token deja de servir en el acto
    await ctx.esperar("Baja de la propia cuenta sin reservas → 200", "PATCH", `/clientes/${cli.idcliente}/baja`, {}, cli.token, 200);
    await ctx.esperar("Token de cuenta dada de baja → 401", "GET", "/reservas/mis-reservas", undefined, cli.token, 401);
    await ctx.esperar("Login de cuenta dada de baja → 401", "POST", "/auth/login", { email: cli.email, contrasenia: "clienteInt123" }, "", 401);
    await ctx.esperar("Re-registro con el email dado de baja → 409", "POST", "/clientes", { email: cli.email, contrasenia: "clave1234", nombre: "Ana", apellido: "Otra" }, "", 409);
  });

  await ctx.escenario("Cliente intentando lo del admin y datos de otros clientes", async () => {
    const [a, b] = [await f.cliente(), await f.cliente()];
    for (const [m, r] of [["GET", "/reservas"], ["GET", "/clientes"], ["GET", "/resenias"], ["POST", "/paquetes"], ["POST", "/salidas"], ["GET", "/solicitudes"], ["GET", "/reportes/ventas"]] as const) {
      await ctx.esperar(`Cliente ${m} ${r} → 403`, m, r, m === "POST" ? {} : undefined, a.token, [403, 404]);
    }
    await ctx.esperar("Cliente ve el perfil de otro cliente → 403", "GET", `/clientes/${b.idcliente}`, undefined, a.token, 403);
    await ctx.esperar("Cliente modifica el perfil de otro → 403", "PUT", `/clientes/${b.idcliente}`, { nombre: "Hackeado" }, a.token, 403);
    await ctx.esperar("Cliente da de baja a otro → 403", "PATCH", `/clientes/${b.idcliente}/baja`, {}, a.token, 403);
    await ctx.esperar("Cliente cambia su email al del admin → 409", "PUT", `/clientes/${a.idcliente}`, { email: "admin@incatour.com" }, a.token, 409);
    await ctx.esperar("Cliente con id 'abc' → 400", "GET", "/clientes/abc", undefined, a.token, 400);
    await ctx.esperar("Cliente con id -1 → 400/403", "GET", "/clientes/-1", undefined, a.token, [400, 403]);
  });

  // ==================================================================================================
  ctx.seccion("QA cliente · Catálogo");

  await ctx.escenario("Catálogo: filtros límite e imposibles", async () => {
    const { pq, idsalida } = await armar({ dias: 50 });
    const sinSalidas = await f.paquete();
    const cat = await ctx.esperar("GET /catalogo sin filtros → 200", "GET", "/catalogo", undefined, "", 200);
    const vacio = cat?.find((p: any) => p.idpaquete === sinSalidas.idpaquete);
    ctx.controlar("Paquete sin salidas aparece con salidasDisponibles []", !!vacio && vacio.salidasDisponibles.length === 0, JSON.stringify(vacio?.salidasDisponibles));
    await ctx.esperar("fechaDesde > fechaHasta → 400", "GET", `/catalogo?fechaDesde=${fecha(60)}&fechaHasta=${fecha(10)}`, undefined, "", 400);
    await ctx.esperar("Fecha inexistente 31/02 → 400", "GET", "/catalogo?fechaDesde=2027-02-31", undefined, "", 400);
    await ctx.esperar("Fecha basura → 400", "GET", "/catalogo?fechaDesde=mañana", undefined, "", 400);
    for (const d of ["-1", "0", "1.5", "abc", "999999999999999999999"]) {
      await ctx.esperar(`duracionDias=${d} → 400`, "GET", `/catalogo?duracionDias=${d}`, undefined, "", 400);
    }
    await ctx.esperar("duracionDias repetido (array) → 400", "GET", "/catalogo?duracionDias=3&duracionDias=4", undefined, "", 400);
    const raro = await ctx.esperar("dificultad con HTML y comillas → 200", "GET", `/catalogo?dificultad=${encodeURIComponent("<script>' OR 1=1--")}`, undefined, "", 200);
    igual("dificultad absurda → lista vacía", raro?.length, 0);
    const rango = await ctx.esperar("Rango que contiene la salida → 200", "GET", `/catalogo?fechaDesde=${fecha(49)}&fechaHasta=${fecha(51)}`, undefined, "", 200);
    const enRango = rango?.find((p: any) => p.idpaquete === pq.idpaquete);
    ctx.controlar("Rango: el paquete aparece con su salida", enRango?.salidasDisponibles?.some((s: any) => s.idsalida === idsalida), JSON.stringify(enRango?.salidasDisponibles?.map((s: any) => s.idsalida)));
    ctx.controlar("Rango: no aparece el paquete sin salidas", !rango?.some((p: any) => p.idpaquete === sinSalidas.idpaquete));
    ctx.controlar("Rango: todas las salidas listadas caen dentro del rango",
      (rango ?? []).every((p: any) => p.salidasDisponibles.every((s: any) => s.fechaInicio.slice(0, 10) >= fecha(49) && s.fechaInicio.slice(0, 10) <= fecha(51))));
    const pasado = await ctx.esperar("Rango solo en el pasado → 200", "GET", `/catalogo?fechaDesde=2020-01-01&fechaHasta=2020-12-31`, undefined, "", 200);
    igual("Rango en el pasado → lista vacía", pasado?.length, 0);
    const combo = await ctx.esperar("Filtros combinados dificultad+duración+fechas → 200", "GET", `/catalogo?dificultad=media&duracionDias=3&fechaDesde=${fecha(49)}&fechaHasta=${fecha(51)}`, undefined, "", 200);
    ctx.controlar("Combinados: incluye el paquete (Media, 3 días)", combo?.some((p: any) => p.idpaquete === pq.idpaquete));
    const s = await sal(idsalida);
    const cs = enRango?.salidasDisponibles?.find((x: any) => x.idsalida === idsalida);
    igual("Catálogo cupoDisponible == stockLocal de la base", cs?.cupoDisponible, s.stockLocal);
  });

  // ==================================================================================================
  ctx.seccion("QA cliente · Compra");

  await ctx.escenario("Compra: cuerpos absurdos no cobran ni rompen", async () => {
    const { idsalida } = await armar({ tamano: 4 });
    const cli = await f.cliente();
    const antes = (await sal(idsalida)).stockLocal;
    const pend0 = await db.registroAuditoria.count({ where: { idsalida } });
    const casos: [string, (b: any) => void][] = [
      ["pasajero null", (b) => (b.pasajeros = [null])],
      ["pasajeros como objeto", (b) => (b.pasajeros = { a: 1 })],
      ["nombreCompleto numérico", (b) => (b.pasajeros[0].nombreCompleto = 12345)],
      ["nacionalidad objeto", (b) => (b.pasajeros[0].nacionalidad = { pais: "AR" })],
      ["nombre de 5000 caracteres", (b) => (b.pasajeros[0].nombreCompleto = "A".repeat(5000))],
      ["999 pasajeros", (b) => (b.pasajeros = Array.from({ length: 999 }, () => f.pasajero()))],
      ["idsalida string", (b) => (b.idsalida = String(b.idsalida))],
      ["idsalida inexistente", (b) => (b.idsalida = 99999999)],
      ["medioPago inventado", (b) => (b.medioPago = "BITCOIN")],
      ["tarjeta vencida 01/20", (b) => (b.tarjeta.vencimiento = "01/20")],
      ["vencimiento pasaporte 31/02", (b) => (b.pasajeros[0].fechaVencimientoPasaporte = "2035-02-31")],
      ["vencimiento pasaporte año 99999", (b) => (b.pasajeros[0].fechaVencimientoPasaporte = "99999-01-01")],
    ];
    for (const [n, mut] of casos) {
      const b: any = f.compra(idsalida);
      mut(b);
      const r = await llamar("POST", "/reservas", b, cli.token);
      ctx.controlar(`Compra con ${n} → 4xx (no 2xx ni 500)`, r.status >= 400 && r.status < 500, `status ${r.status} ${JSON.stringify(r.body).slice(0, 160)}${r.error}`);
    }
    igual("Absurdos: stock intacto", (await sal(idsalida)).stockLocal, antes);
    igual("Absurdos: ninguna reserva", await db.reserva.count({ where: { idsalida } }), 0);
    igual("Absurdos: ningún reembolso pendiente (no se cobró de más)", await db.registroAuditoria.count({ where: { idsalida } }), pend0);
  });

  await ctx.escenario("Compra: pasaportes repetidos, de otro y vencimientos límite", async () => {
    const { idsalida } = await armar({ tamano: 6 });
    const cli = await f.cliente();
    const s = await sal(idsalida);
    const fin = s.fechaFin.toISOString().slice(0, 10);
    const diaSig = new Date(s.fechaFin.getTime() + 864e5).toISOString().slice(0, 10);
    const u = ctx.unico();
    await ctx.esperar("Mismo pasaporte con distinta mayúscula en una compra → 400", "POST", "/reservas",
      f.compra(idsalida, { pasajeros: [f.pasajero({ pasaporte: `ab${u}` }), f.pasajero({ pasaporte: `AB${u}` })] }), cli.token, 400);
    await ctx.esperar("Mismo pasaporte con espacios alrededor → 400", "POST", "/reservas",
      f.compra(idsalida, { pasajeros: [f.pasajero({ pasaporte: `X${u}` }), f.pasajero({ pasaporte: ` X${u} ` })] }), cli.token, 400);
    await ctx.esperar("Pasaporte que vence el último día del recorrido → 400", "POST", "/reservas",
      f.compra(idsalida, { pasajeros: [f.pasajero({ vence: fin })] }), cli.token, 400);
    await ctx.esperar("Pasaporte ya vencido → 400", "POST", "/reservas", f.compra(idsalida, { pasajeros: [f.pasajero({ vence: "2020-01-01" })] }), cli.token, 400);
    await ctx.esperar("Pasaporte que vence el día siguiente al fin → 201", "POST", "/reservas",
      f.compra(idsalida, { pasajeros: [f.pasajero({ vence: diaSig })] }), cli.token, 201);
    await cuadra("Pasaportes: stock + vendidos = máximo", idsalida);
    // Otro cliente usa el pasaporte de un pasajero ajeno con fecha más nueva y otra nacionalidad: pisa los datos de la reserva ajena
    const ajeno = await f.cliente();
    const pas = f.pasajero({ nombre: "Ana Victima", pasaporte: `VIC${u}`, vence: "2030-01-01" });
    const ra = await f.comprar(cli.token, idsalida, { pasajeros: [pas] });
    const otra = await armar({ tamano: 4 });
    await ctx.esperar("Otro cliente usa el pasaporte con otro nombre → 409", "POST", "/reservas",
      f.compra(otra.idsalida, { pasajeros: [{ ...pas, nombreCompleto: "Otro Nombre" }] }), ajeno.token, 409);
    await ctx.esperar("Otro cliente usa el pasaporte (mismo nombre) con otra nacionalidad y fecha → 201", "POST", "/reservas",
      f.compra(otra.idsalida, { pasajeros: [{ ...pas, nacionalidad: "Marciana", fechaVencimientoPasaporte: "2040-01-01" }] }), ajeno.token, 201);
    const det = await ctx.esperar("Detalle de la reserva del primer cliente → 200", "GET", `/reservas/${ra.idreserva}`, undefined, cli.token, 200);
    igual("La compra de otro cliente no cambia la nacionalidad del pasajero de mi reserva", det?.pasajeros?.[0]?.nacionalidad, "Argentina");
  });

  await ctx.escenario("Compra: más que el cupo, último lugar en paralelo y mismo pasaporte en paralelo", async () => {
    const { idsalida } = await armar({ tamano: 2 });
    const [c1, c2] = [await f.cliente(), await f.cliente()];
    await ctx.esperar("Comprar 3 en salida de 2 → 400", "POST", "/reservas", f.compra(idsalida, { n: 3 }), c1.token, 400);
    await f.comprar(c1.token, idsalida, { n: 1 });
    const pas = f.pasajero();
    const [a, b] = await Promise.all([
      llamar("POST", "/reservas", f.compra(idsalida, { pasajeros: [pas] }), c1.token),
      llamar("POST", "/reservas", f.compra(idsalida, { pasajeros: [pas] }), c2.token),
    ]);
    const st = [a.status, b.status].sort();
    ctx.controlar("Último lugar, dos clientes, mismo pasaporte: un 201 y un 4xx (no 500)", st[0] === 201 && st[1]! >= 400 && st[1]! < 500, `status ${a.status} ${JSON.stringify(a.body).slice(0, 100)} / ${b.status} ${JSON.stringify(b.body).slice(0, 100)}`);
    await cuadra("Último lugar: stock + vendidos = máximo", idsalida);
    igual("Último lugar: stockLocal 0", (await sal(idsalida)).stockLocal, 0);
    const catalogo = await ctx.esperar("Catálogo tras llenarse → 200", "GET", "/catalogo", undefined, "", 200);
    const cs = catalogo?.flatMap((p: any) => p.salidasDisponibles).find((s: any) => s.idsalida === idsalida);
    ctx.controlar("Catálogo: salida llena con cupo 0 y máximo por reserva 0", !cs || (cs.cupoDisponible === 0 && cs.maximoPorReserva === 0), JSON.stringify({ c: cs?.cupoDisponible, m: cs?.maximoPorReserva }));
  });

  await ctx.escenario("Compra: doble clic en pagar (mismo cuerpo dos veces)", async () => {
    const { idsalida } = await armar({ tamano: 6 });
    const cli = await f.cliente();
    const body = f.compra(idsalida, { n: 2 });
    const [a, b] = await Promise.all([llamar("POST", "/reservas", body, cli.token), llamar("POST", "/reservas", body, cli.token)]);
    const st = [a.status, b.status].sort();
    ctx.controlar("Doble clic: un 201 y el otro 4xx (no 500)", st[0] === 201 && st[1]! >= 400 && st[1]! < 500, `status ${a.status} / ${b.status} ${JSON.stringify(b.status >= 400 ? b.body : a.body).slice(0, 140)}`);
    igual("Doble clic: una sola reserva", await db.reserva.count({ where: { idsalida } }), 1);
    await cuadra("Doble clic: stock + vendidos = máximo", idsalida);
  });

  await ctx.escenario("Compra: paquete sin noches y salida no publicada", async () => {
    const { pq, idsalida } = await armar({ noches: false, tamano: 3 });
    const cli = await f.cliente();
    const r = await ctx.esperar("Compra en paquete sin noches → 201", "POST", "/reservas", f.compra(idsalida), cli.token, 201);
    igual("Sin noches: estadoAlojamiento null", r?.estadoAlojamiento, null);
    const cat = await ctx.esperar("Catálogo del paquete sin noches → 200", "GET", "/catalogo", undefined, "", 200);
    const p = cat?.find((x: any) => x.idpaquete === pq.idpaquete);
    ctx.controlar("Sin noches: catálogo dice 0 previas y 0 posteriores", p?.nochesAlojamiento?.previas === 0 && p?.nochesAlojamiento?.posteriores === 0, JSON.stringify(p?.nochesAlojamiento));
    ctx.controlar("Sin noches: el texto de garantía no promete hotel", !/hotel|estrellas/i.test(p?.nochesAlojamiento?.garantia ?? ""), `garantia="${p?.nochesAlojamiento?.garantia}"`);
    const det = await ctx.esperar("Detalle reserva sin noches → 200", "GET", `/reservas/${r?.idreserva}`, undefined, cli.token, 200);
    igual("Sin noches: detalle sin solicitudes de alojamiento", det?.solicitudesAlojamiento?.length, 0);
    await db.salida.update({ where: { idsalida }, data: { estado: "BORRADOR" } }).catch(() => undefined);
    await ctx.esperar("Compra en salida no publicada → 400", "POST", "/reservas", f.compra(idsalida), cli.token, 400);
  });

  await ctx.escenario("Contradicción de precio: catálogo vs compra vs detalle vs comprobante vs mis reservas vs base", async () => {
    const { idsalida, pq } = await armar({ tamano: 5 });
    const cli = await f.cliente();
    const cat = await ctx.esperar("Catálogo → 200", "GET", "/catalogo", undefined, "", 200);
    const cs = cat?.find((p: any) => p.idpaquete === pq.idpaquete)?.salidasDisponibles?.find((s: any) => s.idsalida === idsalida);
    const r = await f.comprar(cli.token, idsalida, { n: 3 });
    const det = await ctx.esperar("Detalle → 200", "GET", `/reservas/${r.idreserva}`, undefined, cli.token, 200);
    const comp = await ctx.esperar("Comprobante → 200", "GET", `/reservas/${r.idreserva}/comprobante`, undefined, cli.token, 200);
    const mias = await ctx.esperar("Mis reservas → 200", "GET", "/reservas/mis-reservas", undefined, cli.token, 200);
    const mia = mias?.find((x: any) => x.idreserva === r.idreserva);
    const pago = await db.pago.findFirst({ where: { idreserva: r.idreserva } });
    const total = cs?.precioPersona * 3;
    igual("Precio: compra == catálogo × 3", r.data.precioCongelado, total);
    igual("Precio: detalle precioCongelado/precioPaquete/pagado", [det?.precioCongelado, det?.precioPaquete, det?.pagado, det?.precioUnitario], [total, total, total, cs?.precioPersona]);
    igual("Precio: comprobante precioCongelado/totalPagado", [comp?.precioCongelado, comp?.totalPagado], [total, total]);
    igual("Precio: mis reservas precioCongelado/pagado", [mia?.precioCongelado, mia?.pagado], [total, total]);
    igual("Precio: pago en la base", pago?.monto, total);
    igual("Noches: detalle de la salida vs catálogo", [det?.salida?.definicionPaquete?.nochesPrevias ?? det?.paquete?.nochesPrevias, det?.salida?.definicionPaquete?.nochesPosteriores ?? det?.paquete?.nochesPosteriores], [cs?.nochesPrevias, cs?.nochesPosteriores]);
    igual("Pasajeros: comprobante vs detalle vs mis reservas", [comp?.pasajeros?.length, det?.pasajeros?.length, mia?.cantidadPasajeros], [3, 3, 3]);
    ctx.controlar("Comprobante sin reintegro mientras está confirmada", comp?.reintegro === null, `reintegro=${comp?.reintegro}`);
  });

  // ==================================================================================================
  ctx.seccion("QA cliente · Mis reservas y cancelación");

  await ctx.escenario("Cancelar dentro del plazo: lo prometido es lo registrado", async () => {
    const { idsalida, pq } = await armar({ tamano: 4, dias: 40, reintegro: 15 });
    const cli = await f.cliente();
    const r = await f.comprar(cli.token, idsalida, { n: 2 });
    const cat = await ctx.esperar("Catálogo → 200", "GET", "/catalogo", undefined, "", 200);
    const cs = cat?.find((p: any) => p.idpaquete === pq.idpaquete)?.salidasDisponibles?.find((s: any) => s.idsalida === idsalida);
    igual("Catálogo fechaLimiteReintegro = inicio − 15 días", cs?.fechaLimiteReintegro, fecha(25));
    const prom = await ctx.esperar("Consulta de cancelación → 200", "GET", `/reservas/${r.idreserva}/cancelacion`, undefined, cli.token, 200);
    igual("Promete reintegro total", prom?.montoAReintegrar, r.data.precioCongelado);
    const [a, b] = await Promise.all([
      llamar("POST", `/reservas/${r.idreserva}/cancelar`, { motivo: "uno" }, cli.token),
      llamar("POST", `/reservas/${r.idreserva}/cancelar`, { motivo: "dos" }, cli.token),
    ]);
    const st = [a.status, b.status].sort();
    ctx.controlar("Cancelar en paralelo: un 200 y un 4xx", st[0] === 200 && st[1]! >= 400 && st[1]! < 500, `status ${a.status} / ${b.status}`);
    igual("Un solo reembolso registrado", await db.reembolso.count({ where: { idreserva: r.idreserva } }), 1);
    const reem = await db.reembolso.findFirst({ where: { idreserva: r.idreserva } });
    igual("Reembolso registrado == prometido", reem?.montoReembolsado, prom?.montoAReintegrar);
    igual("Stock vuelve una sola vez (4)", (await sal(idsalida)).stockLocal, 4);
    const cancelada = await db.reserva.findUniqueOrThrow({ where: { idreserva: r.idreserva } });
    // Decisión: la base guarda el estado que tenía antes de cancelar (historial); las pantallas muestran "Alojamiento liberado"
    ctx.controlar("Cancelada: la reserva figura CANCELADA (el alojamiento se muestra liberado)", cancelada.estado === "CANCELADA", `estado=${cancelada.estado} estadoAlojamiento=${cancelada.estadoAlojamiento}`);
    await cuadra("Cancelación: stock + vendidos = máximo", idsalida);
    await ctx.esperar("Cancelar otra vez → 4xx", "POST", `/reservas/${r.idreserva}/cancelar`, {}, cli.token, [400, 409]);
    await ctx.esperar("Consultar cancelación de una ya cancelada → 400", "GET", `/reservas/${r.idreserva}/cancelacion`, undefined, cli.token, 400);
    const comp = await ctx.esperar("Comprobante de la cancelada → 200", "GET", `/reservas/${r.idreserva}/comprobante`, undefined, cli.token, 200);
    igual("Comprobante: estado CANCELADA y reintegro == registrado", [comp?.estado, comp?.reintegro], ["CANCELADA", reem?.montoReembolsado]);
    const mias = await ctx.esperar("Mis reservas → 200", "GET", "/reservas/mis-reservas", undefined, cli.token, 200);
    igual("Mis reservas: reintegro == registrado", mias?.find((x: any) => x.idreserva === r.idreserva)?.reintegro, reem?.montoReembolsado);
  });

  await ctx.escenario("Cancelar fuera del plazo y justo en el límite", async () => {
    const fuera = await armar({ tamano: 4, dias: 10, reintegro: 15 });
    const limite = await armar({ tamano: 4, dias: 15, reintegro: 15 });
    const cli = await f.cliente();
    const r1 = await f.comprar(cli.token, fuera.idsalida);
    const r2 = await f.comprar(cli.token, limite.idsalida);
    const p1 = await ctx.esperar("Consulta fuera de plazo → 200", "GET", `/reservas/${r1.idreserva}/cancelacion`, undefined, cli.token, 200);
    igual("Fuera de plazo: promete 0", p1?.montoAReintegrar, 0);
    const c1 = await ctx.esperar("Cancelar fuera de plazo → 200", "POST", `/reservas/${r1.idreserva}/cancelar`, {}, cli.token, 200);
    igual("Fuera de plazo: registrado 0", c1?.reembolso?.montoReembolsado, 0);
    const p2 = await ctx.esperar("Consulta justo en el día límite → 200", "GET", `/reservas/${r2.idreserva}/cancelacion`, undefined, cli.token, 200);
    const cat = await ctx.esperar("Catálogo → 200", "GET", "/catalogo", undefined, "", 200);
    const cs = cat?.flatMap((p: any) => p.salidasDisponibles).find((s: any) => s.idsalida === limite.idsalida);
    // El catálogo dice "después de fechaLimiteReintegro no hay reintegro": hoy == límite tiene que reintegrar
    ctx.controlar("Día límite: catálogo (límite = hoy) y consulta (100%) coinciden",
      cs?.fechaLimiteReintegro === fecha(0) && p2?.montoAReintegrar === r2.data.precioCongelado,
      `limite=${cs?.fechaLimiteReintegro} hoy=${fecha(0)} monto=${p2?.montoAReintegrar}`);
    await ctx.esperar("motivo de 301 caracteres → 400", "POST", `/reservas/${r2.idreserva}/cancelar`, { motivo: "x".repeat(301) }, cli.token, 400);
    await ctx.esperar("motivo numérico → 400", "POST", `/reservas/${r2.idreserva}/cancelar`, { motivo: 123 }, cli.token, 400);
  });

  await ctx.escenario("Datos ajenos: reservas y comprobantes de otro cliente", async () => {
    const { idsalida } = await armar({ tamano: 4 });
    const [a, b] = [await f.cliente(), await f.cliente()];
    const r = await f.comprar(a.token, idsalida);
    await ctx.esperar("Otro cliente ve el detalle → 403", "GET", `/reservas/${r.idreserva}`, undefined, b.token, 403);
    await ctx.esperar("Otro cliente baja el comprobante → 403", "GET", `/reservas/${r.idreserva}/comprobante`, undefined, b.token, 403);
    await ctx.esperar("Otro cliente consulta la cancelación → 403", "GET", `/reservas/${r.idreserva}/cancelacion`, undefined, b.token, 403);
    await ctx.esperar("Otro cliente cancela → 403", "POST", `/reservas/${r.idreserva}/cancelar`, {}, b.token, 403);
    igual("La reserva ajena sigue CONFIRMADA", (await db.reserva.findUniqueOrThrow({ where: { idreserva: r.idreserva } })).estado, "CONFIRMADA");
    await ctx.esperar("Reserva inexistente → 404", "GET", "/reservas/99999999", undefined, b.token, 404);
    await ctx.esperar("Reserva 'abc' → 400", "GET", "/reservas/abc", undefined, b.token, 400);
    await ctx.esperar("Reserva 1.5 → 400", "GET", "/reservas/1.5", undefined, b.token, 400);
    const mias = await ctx.esperar("Mis reservas de B → 200", "GET", "/reservas/mis-reservas", undefined, b.token, 200);
    igual("Mis reservas de B no incluye la de A", mias?.some((x: any) => x.idreserva === r.idreserva), false);
    await ctx.esperar("Mis reservas con estado inventado → 400", "GET", "/reservas/mis-reservas?estado=PAGADA", undefined, b.token, 400);
  });

  // ==================================================================================================
  ctx.seccion("QA cliente · Reseñas");

  await ctx.escenario("Reseñas: quién puede, cuántas y con qué valores", async () => {
    const { idsalida, pq } = await armar({ tamano: 6 });
    const [c1, c2, c3, c4, sinViaje, cancelo] = await Promise.all([f.cliente(), f.cliente(), f.cliente(), f.cliente(), f.cliente(), f.cliente()]);
    for (const c of [c1, c2, c3, c4]) await f.comprar(c.token, idsalida);
    const rc = await f.comprar(cancelo.token, idsalida);
    await ctx.preparar("Cancelar", "POST", `/reservas/${rc.idreserva}/cancelar`, {}, cancelo.token);
    await ctx.esperar("Reseña de salida no finalizada → 400", "POST", "/resenias", { idsalida, valoracion: 5 }, c1.token, 400);
    await finalizar(idsalida);
    await ctx.esperar("Reseña sin haber viajado → 403", "POST", "/resenias", { idsalida, valoracion: 5 }, sinViaje.token, 403);
    await ctx.esperar("Reseña de una reserva cancelada → 403", "POST", "/resenias", { idsalida, valoracion: 1 }, cancelo.token, 403);
    for (const [n, v] of [["0 estrellas", 0], ["6 estrellas", 6], ["4.5 estrellas", 4.5], ["'5' string", "5"], ["-1", -1], ["null", null]] as const) {
      await ctx.esperar(`Reseña con ${n} → 400`, "POST", "/resenias", { idsalida, valoracion: v }, c1.token, 400);
    }
    await ctx.esperar("Comentario de 1001 caracteres → 400", "POST", "/resenias", { idsalida, valoracion: 5, comentario: "x".repeat(1001) }, c1.token, 400);
    await ctx.esperar("Comentario objeto → 400", "POST", "/resenias", { idsalida, valoracion: 5, comentario: { a: 1 } }, c1.token, 400);
    await ctx.esperar("Salida inexistente → 404", "POST", "/resenias", { idsalida: 99999999, valoracion: 5 }, c1.token, 404);
    const [a, b] = await Promise.all([
      llamar("POST", "/resenias", { idsalida, valoracion: 5, comentario: "x".repeat(1000) }, c1.token),
      llamar("POST", "/resenias", { idsalida, valoracion: 5, comentario: "dup" }, c1.token),
    ]);
    const st = [a.status, b.status].sort();
    ctx.controlar("Dos reseñas en paralelo: un 201 y un 400", st[0] === 201 && st[1] === 400, `status ${a.status} / ${b.status}`);
    await ctx.esperar("Segunda reseña → 400", "POST", "/resenias", { idsalida, valoracion: 1 }, c1.token, 400);
    await ctx.esperar("Reseña con HTML y emoji → 201", "POST", "/resenias", { idsalida, valoracion: 4, comentario: "<script>alert(1)</script> 😀 ' OR 1=1" }, c2.token, 201);
    // Esta ruta no envuelve en { data }: se lee el cuerpo entero
    const det1 = (await llamar("GET", `/catalogo/${pq.idpaquete}/resenias`, undefined, "")).body;
    ctx.controlar("Con 2 reseñas no hay promedio pero sí cantidad 2", det1?.resumen?.promedio === null && det1?.resumen?.cantidad === 2, JSON.stringify(det1?.resumen).slice(0, 160));
    await ctx.esperar("Tercera reseña (comentario de espacios) → 201", "POST", "/resenias", { idsalida, valoracion: 4, comentario: "    " }, c3.token, 201);
    await ctx.esperar("Cuarta reseña de 1 estrella → 201", "POST", "/resenias", { idsalida, valoracion: 1 }, c4.token, 201);
    const agg = await db.resenia.aggregate({ where: { salida: { idpaquete: pq.idpaquete } }, _avg: { valoracion: true }, _count: true });
    const esperado = Math.round(agg._avg.valoracion! * 10) / 10;
    const cat = await ctx.esperar("Catálogo con reseñas → 200", "GET", "/catalogo", undefined, "", 200);
    const p = cat?.find((x: any) => x.idpaquete === pq.idpaquete);
    igual("Catálogo: promedio y cantidad == base", [p?.resenias?.promedio, p?.resenias?.cantidad], [esperado, agg._count]);
    const det = (await llamar("GET", `/catalogo/${pq.idpaquete}/resenias`, undefined, "")).body;
    igual("Detalle de reseñas: promedio == catálogo", det?.resumen?.promedio, p?.resenias?.promedio);
    const suma = Object.values(det?.resumen?.porEstrella ?? {}).reduce((t: number, n: any) => t + n, 0);
    igual("Distribución por estrellas suma la cantidad", suma, agg._count);
    for (const q of ["estrellas=0", "estrellas=6", "estrellas=abc", "pagina=0", "pagina=-1", "pagina=1.5"]) {
      await ctx.esperar(`Reseñas con ${q} → 400`, "GET", `/catalogo/${pq.idpaquete}/resenias?${q}`, undefined, "", 400);
    }
    const lejos = await ctx.esperar("Reseñas página 9999 → 200 vacía", "GET", `/catalogo/${pq.idpaquete}/resenias?pagina=9999`, undefined, "", 200);
    igual("Página 9999 sin datos", lejos?.length, 0);
    await ctx.esperar("Reseñas de paquete inexistente → 404", "GET", "/catalogo/99999999/resenias", undefined, "", 404);
    const hist = await ctx.esperar("Historial de reservas del que canceló → 200", "GET", "/resenias/historial-reservas", undefined, cancelo.token, 200);
    igual("Historial: la cancelada no ofrece reseñar", hist?.find((h: any) => h.idreserva === rc.idreserva)?.puedeResenar, false);
    await ctx.esperar("Cliente pide todas las reseñas (admin) → 403", "GET", "/resenias", undefined, c1.token, 403);
  });
}
