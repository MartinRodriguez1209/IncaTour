import { beforeEach, describe, expect, it, vi } from "vitest";
import { hoyUTC } from "../../../shared/fechas";
import { BajaPasajeroRepository } from "./baja-pasajero.repository";
import { BajaPasajeroService } from "./baja-pasajero.service";

const { tx, enviarEmailBaja } = vi.hoisted(() => ({
  tx: {
    $queryRaw: vi.fn(),
    permisoPasajero: { count: vi.fn(), updateMany: vi.fn() },
    reserva: { findUnique: vi.fn(), update: vi.fn() },
    reservaPasajero: { deleteMany: vi.fn(), count: vi.fn() },
    reembolso: { create: vi.fn() },
    solicitud: { updateMany: vi.fn() },
    salida: { update: vi.fn(), findUnique: vi.fn() },
    ocupacion: { updateMany: vi.fn() },
  },
  enviarEmailBaja: vi.fn(),
}));

vi.mock("../../../config/postgresDatabase", () => ({
  db: { ...tx, $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) },
}));
vi.mock("../../../integraciones/notificador/notificador.mock", () => ({
  NotificadorMock: class {
    enviarEmailBajaPasajero = enviarEmailBaja;
  },
}));

const DIA = 24 * 60 * 60 * 1000;
const dias = (n: number) => new Date(hoyUTC().getTime() + n * DIA);
const cliente = { idusuario: 5, email: "titular@test.com", rol: "CLIENTE" };
const admin = { idusuario: 1, email: "admin@incatour.com", rol: "ADMIN" };

const reservaGrupal = (over: Record<string, unknown> = {}) => ({
  idreserva: 10,
  nroReserva: "RES-GRUPO",
  estado: "CONFIRMADA",
  estadoAlojamiento: "CONFIRMADO",
  idalojamiento: 4,
  cantidadPasajeros: 3,
  precioCongelado: 1500,
  precioPaquetePorPersona: 500,
  diasMinimosReintegro: 15,
  cliente: { idcliente: 2, idusuario: 5, usuario: { email: "titular@test.com" } },
  salida: { idsalida: 7, nroSalida: "SAL-7", estado: "PUBLICADA", fechaInicio: dias(30) },
  pasajeros: [
    { pasajero: { idpasajero: 101, nombreCompleto: "Juan Pérez", nroPasaporte: "AA111111" } },
    { pasajero: { idpasajero: 102, nombreCompleto: "Ana Gómez", nroPasaporte: "BB222222" } },
    { pasajero: { idpasajero: 103, nombreCompleto: "Luis Díaz", nroPasaporte: "CC333333" } },
  ],
  pagos: [{ monto: 1500 }],
  reembolsos: [],
  permisos: [],
  solicitudes: [],
  ...over,
});

describe("BajaPasajeroService.solicitarBajaPasajero", () => {
  beforeEach(() => vi.restoreAllMocks());

  const consultar = (r: unknown, idpasajero = 102, usuario = cliente) => {
    const servicio = new BajaPasajeroService();
    vi.spyOn(BajaPasajeroRepository.prototype, "findParaBajaPasajero").mockResolvedValue(r as never);
    return servicio.solicitarBajaPasajero(10, idpasajero, usuario);
  };

  it("rechaza con 404 si la reserva o el pasajero no existen en la reserva", async () => {
    await expect(consultar(null)).rejects.toMatchObject({ statusCode: 404 });
    await expect(consultar(reservaGrupal(), 999)).rejects.toMatchObject({ statusCode: 404 });
  });

  it("rechaza con 403 si el cliente no es el titular", async () => {
    await expect(consultar(reservaGrupal(), 102, { ...cliente, idusuario: 88 })).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rechaza con 400 si solo queda 1 pasajero en la reserva", async () => {
    const unica = reservaGrupal({
      cantidadPasajeros: 1,
      pasajeros: [{ pasajero: { idpasajero: 101, nombreCompleto: "Juan Pérez", nroPasaporte: "AA111111" } }],
    });
    await expect(consultar(unica, 101)).rejects.toThrow("único pasajero");
  });

  it("rechaza con 400 si la reserva está cancelada o la salida ya inició", async () => {
    await expect(consultar(reservaGrupal({ estado: "CANCELADA" }))).rejects.toThrow("Confirmada");
    await expect(
      consultar(reservaGrupal({ salida: { idsalida: 7, nroSalida: "SAL-7", estado: "EN_CURSO", fechaInicio: dias(2) } }))
    ).rejects.toThrow("no admiten cancelaciones");
  });

  it("calcula el reintegro individual del 100% en término y el nuevo precio congelado", async () => {
    const res = await consultar(reservaGrupal());
    expect(res).toMatchObject({
      importePasajero: 500,
      montoAReintegrar: 500,
      nuevoPrecioCongelado: 1000,
      cantidadPasajerosActual: 3,
      cantidadPasajerosRestantes: 2,
      lugarVuelveALaVenta: true,
      advertencia: null,
    });
  });

  it("evalúa el permiso nominal solo del pasajero elegido, sin mezclar el de los demás", async () => {
    const conPermisoEnOtro = reservaGrupal({
      permisos: [{ idpermisopasajero: 1, idpasajero: 101, estadoTramite: "Emitido" }],
    });
    const sinPermisoPropio = await consultar(conPermisoEnOtro, 102, cliente);
    expect(sinPermisoPropio.permisoEmitido).toBe(false);
    expect(sinPermisoPropio.montoAReintegrar).toBe(500);

    const conPermisoPropio = await consultar(conPermisoEnOtro, 101, cliente);
    expect(conPermisoPropio.permisoEmitido).toBe(true);
    expect(conPermisoPropio.montoAReintegrar).toBe(0);
    expect(conPermisoPropio.lugarVuelveALaVenta).toBe(false);
    expect(conPermisoPropio.advertencia).toContain("Juan Pérez");

    const adminSobreEmitido = await consultar(conPermisoEnOtro, 101, admin);
    expect(adminSobreEmitido.montoAReintegrar).toBe(500);
  });
});

describe("BajaPasajeroService.confirmarBajaPasajero", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    enviarEmailBaja.mockReset().mockResolvedValue(undefined);
  });

  it("confirma la baja, incluye nombre y pasaporte en el motivo del reembolso y notifica al titular", async () => {
    vi.spyOn(BajaPasajeroRepository.prototype, "findParaBajaPasajero").mockResolvedValue(reservaGrupal() as never);
    const espia = vi.spyOn(BajaPasajeroRepository.prototype, "darDeBajaPasajero").mockResolvedValue({
      reembolso: {
        idreembolso: 9,
        idreserva: 10,
        idusuario: 5,
        montoReembolsado: 500,
        motivo: "Baja de pasajero Ana Gómez (BB222222): Lesión",
        condicionAplicada: "100%",
        fechaReembolso: new Date(),
      },
      cantidadPasajerosRestantes: 2,
      nuevoPrecioCongelado: 1000,
    });

    const r = await new BajaPasajeroService().confirmarBajaPasajero(10, 102, { motivo: "Lesión" }, cliente);

    expect(r).toMatchObject({
      estado: "CONFIRMADA",
      cantidadPasajerosRestantes: 2,
      nuevoPrecioCongelado: 1000,
      lugarVuelveALaVenta: true,
    });
    expect(espia).toHaveBeenCalledWith(
      expect.objectContaining({
        idpasajero: 102,
        motivo: "Baja de pasajero Ana Gómez (BB222222): Lesión",
        montoReembolsado: 500,
        nuevoPrecioCongelado: 1000,
      })
    );
    expect(enviarEmailBaja).toHaveBeenCalledWith("titular@test.com", "RES-GRUPO", "Ana Gómez", 500, "Lesión");
  });

  it("recalcula una vez si hubo un cambio concurrente (RES-14) y responde 409 si vuelve a cambiar", async () => {
    vi.spyOn(BajaPasajeroRepository.prototype, "findParaBajaPasajero").mockResolvedValue(reservaGrupal() as never);
    const espia = vi.spyOn(BajaPasajeroRepository.prototype, "darDeBajaPasajero");
    espia.mockResolvedValueOnce("CAMBIO").mockResolvedValueOnce("CAMBIO");

    await expect(
      new BajaPasajeroService().confirmarBajaPasajero(10, 102, { motivo: null }, cliente)
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(espia).toHaveBeenCalledTimes(2);
  });
});

describe("BajaPasajeroRepository.darDeBajaPasajero", () => {
  const repository = new BajaPasajeroRepository();
  const base = {
    idreserva: 10,
    idpasajero: 102,
    idsalida: 7,
    idusuario: 5,
    motivo: "Baja de pasajero Ana Gómez (BB222222)",
    montoReembolsado: 500,
    condicionAplicada: "100%",
    cantidadPasajerosEsperada: 3,
    nuevoPrecioCongelado: 1000,
    permisoEmitido: false,
    alojamientoPorStock: true,
    idalojamiento: 4 as number | null,
    salidaEnVenta: true,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    tx.$queryRaw.mockResolvedValue([{ estado: "PUBLICADA" }]);
    tx.reserva.findUnique.mockResolvedValue({ estado: "CONFIRMADA", cantidadPasajeros: 3 });
    tx.permisoPasajero.count.mockResolvedValue(0);
    tx.reservaPasajero.deleteMany.mockResolvedValue({ count: 1 });
    tx.reserva.update.mockResolvedValue({ cantidadPasajeros: 2, precioCongelado: 1000 });
    tx.salida.findUnique.mockResolvedValue({ definicionPaquete: null });
    tx.reembolso.create.mockResolvedValue({ idreembolso: 1, montoReembolsado: 500 });
  });

  it("repone 1 lugar, 1 plaza de hotel y descuenta 1 de la solicitud sin cancelarla", async () => {
    const r = await repository.darDeBajaPasajero(base);

    expect(r).toMatchObject({ cantidadPasajerosRestantes: 2, nuevoPrecioCongelado: 1000 });
    expect(tx.reservaPasajero.deleteMany).toHaveBeenCalledWith({
      where: {
        idreserva: 10,
        idpasajero: 102,
        reserva: { estado: "CONFIRMADA", cantidadPasajeros: { gt: 1 } },
      },
    });
    expect(tx.salida.update).toHaveBeenCalledWith({
      where: { idsalida: 7 },
      data: { stockLocal: { increment: 1 }, stockLocalAlojamiento: { increment: 1 } },
    });
    expect(tx.ocupacion.updateMany).toHaveBeenCalledWith({
      where: { idsalida: 7, idservicio: 4, tipo: "ALOJAMIENTO", plazasLibres: { not: null } },
      data: { plazasLibres: { increment: 1 } },
    });
    expect(tx.solicitud.updateMany).toHaveBeenCalledWith({
      where: { idreserva: 10, estado: { in: ["PENDIENTE", "CONFIRMADA"] }, cantidadPlazas: { gt: 1 } },
      data: { cantidadPlazas: { decrement: 1 } },
    });
  });

  it("con permiso emitido solo marca Perdido el permiso de ese pasajero y no repone stockLocal", async () => {
    tx.permisoPasajero.count.mockResolvedValue(1);
    await repository.darDeBajaPasajero({ ...base, permisoEmitido: true });

    expect(tx.permisoPasajero.updateMany).toHaveBeenCalledWith({
      where: { idreserva: 10, idpasajero: 102, estadoTramite: "Emitido" },
      data: { estadoTramite: "Perdido" },
    });
    expect(tx.salida.update).toHaveBeenCalledWith({
      where: { idsalida: 7 },
      data: { stockLocalAlojamiento: { increment: 1 } },
    });
  });

  it("devuelve CAMBIO si otra operación ya cambió la cantidad de pasajeros de la reserva", async () => {
    tx.reserva.findUnique.mockResolvedValue({ estado: "CONFIRMADA", cantidadPasajeros: 2 });
    expect(await repository.darDeBajaPasajero(base)).toBe("CAMBIO");
    expect(tx.reservaPasajero.deleteMany).not.toHaveBeenCalled();
  });
});
