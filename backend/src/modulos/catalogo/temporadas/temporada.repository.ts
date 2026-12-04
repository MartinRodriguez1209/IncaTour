import { Prisma } from "@prisma/client";
import { db } from "../../../config/postgresDatabase";

type Cliente = Prisma.TransactionClient | typeof db;
import { CrearTemporadaDto, ModificarTemporadaDto } from "./temporada.dto";

export class TemporadaRepository {
  async findAll() {
    return db.temporada.findMany({
      where: { estado: "ACTIVO" },
      orderBy: { fechaInicio: "asc" },
    });
  }

  async findById(id: number) {
    return db.temporada.findUnique({
      where: { idtemporada: id },
    });
  }

  /** Doble clic: dos altas iguales pasaban los controles a la vez y se insertaban las dos. El lock las pone en fila */
  async enFila<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>) {
    return db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(4210)`;
      return fn(tx);
    });
  }

  async existeNombre(nombre: string, excluirId?: number, c: Cliente = db) {
    const where: any = {
      nombre,
      estado: "ACTIVO",
    };
    if (excluirId) {
      where.idtemporada = { not: excluirId };
    }
    const count = await c.temporada.count({ where });
    return count > 0;
  }

  async create(data: CrearTemporadaDto, c: Cliente = db) {
    return c.temporada.create({
      data: {
        nombre: data.nombre,
        fechaInicio: data.fechaInicio,
        fechaFin: data.fechaFin,
        estado: "ACTIVO",
      },
    });
  }

  async update(id: number, data: ModificarTemporadaDto) {
    return db.temporada.update({
      where: { idtemporada: id },
      data: {
        ...(data.nombre && { nombre: data.nombre }),
        ...(data.fechaInicio && { fechaInicio: data.fechaInicio }),
        ...(data.fechaFin && { fechaFin: data.fechaFin }),
      },
    });
  }

  async updateEstado(id: number, estado: string) {
    return db.temporada.update({
      where: { idtemporada: id },
      data: { estado },
    });
  }

  async tieneTarifasAsociadas(id: number) {
    // CAT-19: las tarifas de paquetes dados de baja no bloquean la temporada
    const count = await db.tarifaPaquete.count({
      where: { idtemporada: id, paquete: { estado: "ACTIVO" } },
    });
    return count > 0;
  }

  async existeSolapamiento(fechaInicio: Date, fechaFin: Date, excluirId?: number, c: Cliente = db): Promise<boolean> {
    const where: any = {
      estado: "ACTIVO",
      fechaInicio: { lte: fechaFin },
      fechaFin: { gte: fechaInicio },
    };
    if (excluirId) {
      where.idtemporada = { not: excluirId };
    }
    const count = await c.temporada.count({ where });
    return count > 0;
  }

  async tieneSalidasConReservas(fechaInicio: Date, fechaFin: Date): Promise<boolean> {
    const count = await db.reserva.count({
      where: {
        salida: {
          fechaInicio: { gte: fechaInicio, lte: fechaFin },
        },
        estado: { notIn: ["CANCELADA"] },
      },
    });
    return count > 0;
  }
}
