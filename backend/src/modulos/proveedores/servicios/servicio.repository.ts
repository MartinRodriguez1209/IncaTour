import { db } from "../../../config/postgresDatabase";
import { ESTADO, ESTADO_RESERVA, ESTADO_SALIDA, ESTADO_SOLICITUD, SALIDAS_ACTIVAS, TipoServicio } from "../../../shared/constantes";
import { hoyUTC } from "../../../shared/fechas";
import { bloquearServicio, ocupacionesDe } from "../../../shared/ocupacion.repository";
import { aColumnas, CrearServicioDto } from "./servicio.dto";

const INCLUDE_COMPLETO = {
  proveedor: { select: { idproveedor: true, razonSocial: true, tipoProveedor: true, estado: true } },
  alojamiento: true,
  transporte: true,
  tren: true,
  equipamiento: true,
} as const;

export interface BaseServicio {
  nombreServicio?: string;
  descripcion?: string | null;
  costoBase?: number;
  localidad?: string;
}

type Dato = { [k: string]: any };

// Claves explícitas por tipo (sin claves calculadas): así Prisma tipa bien la creación anidada
const subtipoCrear = (tipo: TipoServicio, datos: Dato) => {
  switch (tipo) {
    case "ALOJAMIENTO": return { alojamiento: { create: datos as any } };
    case "TRANSPORTE": return { transporte: { create: datos as any } };
    case "TREN": return { tren: { create: datos as any } };
    default: return { equipamiento: { create: datos as any } };
  }
};

const subtipoActualizar = (tipo: TipoServicio, datos: Dato) => {
  switch (tipo) {
    case "ALOJAMIENTO": return { alojamiento: { update: datos as any } };
    case "TRANSPORTE": return { transporte: { update: datos as any } };
    case "TREN": return { tren: { update: datos as any } };
    default: return { equipamiento: { update: datos as any } };
  }
};

export class ServicioRepository {
  async findProveedor(id: number) {
    return db.proveedor.findUnique({ where: { idproveedor: id } });
  }

  // CU-18
  async findByProveedor(idproveedor: number, estado?: string) {
    return db.servicioBase.findMany({
      where: { idproveedor, ...(estado && { estado }) },
      include: INCLUDE_COMPLETO,
      orderBy: { nombreServicio: "asc" },
    });
  }

  async findById(id: number) {
    return db.servicioBase.findUnique({ where: { idservicio: id }, include: INCLUDE_COMPLETO });
  }

  async existeNombre(idproveedor: number, nombreServicio: string) {
    const s = await db.servicioBase.findFirst({
      where: { idproveedor, estado: ESTADO.ACTIVO, nombreServicio: { equals: nombreServicio, mode: "insensitive" } },
    });
    return !!s;
  }

  // CU-19: servicio base + subtipo en una sola transacción (patrón CTI)
  async create(idproveedor: number, dto: CrearServicioDto) {
    return db.servicioBase.create({
      data: {
        idproveedor,
        ...dto.base,
        estado: ESTADO.ACTIVO,
        ...subtipoCrear(dto.tipo, aColumnas(dto.especifico)),
      },
      include: INCLUDE_COMPLETO,
    });
  }

  // CU-20: modificación en el mismo registro
  // controlarTotal corre con el ServicioBase bloqueado, sobre las ocupaciones de hoy en adelante (A1)
  async updateEnSitio(
    id: number,
    tipo: TipoServicio,
    base: BaseServicio,
    especifico: Dato,
    controlarTotal?: (ocupaciones: Awaited<ReturnType<typeof ocupacionesDe>>) => void
  ) {
    return db.$transaction(async (tx) => {
      if (controlarTotal) {
        await bloquearServicio(tx, id);
        controlarTotal(await ocupacionesDe(tx, [id], hoyUTC(), SIN_FIN));
      }
      return tx.servicioBase.update({
        where: { idservicio: id },
        data: {
          ...base,
          ...(Object.keys(especifico).length > 0 && subtipoActualizar(tipo, aColumnas(especifico))),
        },
        include: INCLUDE_COMPLETO,
      });
    });
  }

  // CAT-33 / 12.4: mayor cantidad de lugares necesarios (pasajeros + personal) en salidas activas donde el transporte está asignado
  async maxLugaresNecesariosEnSalidasActivas(idservicio: number): Promise<number> {
    const salidas = await db.salida.findMany({
      where: {
        estado: { in: SALIDAS_ACTIVAS },
        ocupaciones: { some: { idservicio } },
      },
      select: {
        estado: true,
        tamanoMaximo: true,
        _count: { select: { personalAsignado: true } },
        reservas: {
          where: { estado: ESTADO_RESERVA.CONFIRMADA },
          select: { cantidadPasajeros: true },
        },
      },
    });
    return Math.max(
      0,
      ...salidas.map((s) => {
        const vendidos = s.reservas.reduce((acc, r) => acc + r.cantidadPasajeros, 0);
        const pasajeros = s.estado === ESTADO_SALIDA.PUBLICADA ? s.tamanoMaximo : vendidos;
        return pasajeros + s._count.personalAsignado;
      })
    );
  }

  async updateEstado(id: number, estado: string) {
    return db.servicioBase.update({ where: { idservicio: id }, data: { estado }, include: INCLUDE_COMPLETO });
  }

  // ----- Consultas de dependencias (CU-17, CU-20, CU-21) -----
  async contarSalidasActivas(idservicio: number): Promise<number> {
    return db.salida.count({
      where: { estado: { in: SALIDAS_ACTIVAS }, ocupaciones: { some: { idservicio } } },
    });
  }

  async contarSolicitudesPendientes(idservicio: number): Promise<number> {
    // El hotel de la solicitud sale de sus gestiones o de la garantía por establecimiento del paquete
    return db.solicitud.count({
      where: {
        estado: ESTADO_SOLICITUD.PENDIENTE,
        OR: [
          { gestiones: { some: { idservicio } } },
          { reserva: { salida: { paquete: { garantiasEstablecimiento: { some: { idservicio } } } } } },
        ],
      },
    });
  }

  async contarGarantiasDePaquetesActivos(idservicio: number): Promise<number> {
    return db.garantiaEstablecimiento.count({ where: { idservicio, paquete: { estado: ESTADO.ACTIVO } } });
  }

  // CAT-09: paquetes ACTIVOS que incluyen el servicio entre sus servicios
  async contarPaquetesActivosQueLoIncluyen(idservicio: number): Promise<number> {
    return db.paqueteServicio.count({ where: { idservicio, paquete: { estado: ESTADO.ACTIVO } } });
  }

  /** A1: ocupaciones que cuentan (salidas activas) de hoy en adelante, para lo disponible hoy y el pico comprometido. */
  async ocupacionesDesdeHoy(ids: number[]) {
    return ids.length ? ocupacionesDe(db, ids, hoyUTC(), SIN_FIN) : [];
  }

  /** A1: historial del servicio en el rango, con las salidas finalizadas (las canceladas ya no tienen ocupación). */
  async historialOcupacion(idservicio: number, desde: Date, hasta: Date) {
    return db.ocupacion.findMany({
      where: { idservicio, desde: { lte: hasta }, hasta: { gte: desde } },
      include: { salida: { select: { nroSalida: true, estado: true } } },
      orderBy: [{ desde: "asc" }, { idocupacion: "asc" }],
    });
  }
}

const SIN_FIN = new Date("9999-12-31T00:00:00.000Z");