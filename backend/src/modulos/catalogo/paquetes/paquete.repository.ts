import { Prisma } from "@prisma/client";
import { db } from "../../../config/postgresDatabase";
import { SALIDAS_ACTIVAS } from "../../../shared/constantes";
import { PrecioTemporada } from "./paquete.dto";

/** B2: una fila de PaqueteServicio; cantidad y cadaPasajeros solo en el equipo. */
export type FilaServicio = { idservicio: number; cantidad?: number | null; cadaPasajeros?: number | null };
/** B2: qué tipos se reemplazan enteros en un PUT (la clave es la relación del subtipo en ServicioBase). */
export type ReemplazoServicios = Partial<Record<"transporte" | "tren" | "equipamiento", FilaServicio[]>>;

// B2: cada servicio con su subtipo, para saber el tipo, el horario del tren y la regla del equipo
const SERVICIOS = { include: { servicio: { include: { transporte: true, tren: true, equipamiento: true, alojamiento: true } } } } satisfies Prisma.Paquete$serviciosArgs;
const DETALLE = {
  circuito: true,
  tarifas: { include: { temporada: true } },
  servicios: SERVICIOS,
  garantiasEstablecimiento: { include: { servicio: { include: { alojamiento: true } } } },
} satisfies Prisma.PaqueteInclude;
export type PaqueteDetalle = Prisma.PaqueteGetPayload<{ include: typeof DETALLE }>;

export interface FiltrosPaquete {
  estado?: string | undefined;
  idcircuito?: string | number | undefined;
  nombrePaquete?: string | undefined;
}

export class PaqueteRepository {
  async findAll(filtros?: FiltrosPaquete) {
    const where: any = {};

    if (filtros?.estado) {
      if (filtros.estado !== "TODOS") {
        where.estado = String(filtros.estado).toUpperCase();
      }
    } else {
      where.estado = "ACTIVO";
    }

    if (filtros?.idcircuito != null && filtros.idcircuito !== "") {
      where.idcircuito = Number(filtros.idcircuito);
    }

    if (filtros?.nombrePaquete) {
      where.nombrePaquete = { contains: String(filtros.nombrePaquete), mode: "insensitive" };
    }

    return db.paquete.findMany({
      where,
      include: {
        circuito: true,
        tarifas: { include: { temporada: true } },
        servicios: SERVICIOS, // B2: faltaTransporte
        garantiasEstablecimiento: DETALLE.garantiasEstablecimiento, // el hotel garantizado, para la lista
      },
      orderBy: { idpaquete: "asc" },
    });
  }

  async findById(id: number) {
    return db.paquete.findUnique({ where: { idpaquete: id }, include: DETALLE });
  }

  /**
   * DSS: guardar(p) — Persistencia atómica del paquete + tarifas + servicios.
   * RN: Transaccionalidad Estructural.
   */
  async guardar(
    data: {
      nroPaquete: string;
      idcircuito: number;
      nombrePaquete: string;
      condiciones?: string | undefined;
      estado: string;
      tipoGarantia: string;
      idservicioGarantizado?: number | undefined;
      localidadGarantizada?: string | undefined;
      categoriaGarantizada?: string | undefined;
      tipoHabitacionGarantizada?: string | undefined;
      nochesPrevias: number;
      nochesPosteriores: number;
      diasDisponibles?: string | undefined;
      diasMinimosReintegro?: number | null | undefined;
      diasCierreVenta?: number | undefined;
      kgPorteador?: number | null | undefined;
      costoKgExcedentePorteador?: number | null | undefined;
    },
    matrizPrecios: PrecioTemporada[],
    servicios: FilaServicio[],
  ) {
    return db.$transaction(async (tx) => {
      // 1. Crear el paquete
      const paquete = await tx.paquete.create({
        data: {
          nroPaquete: data.nroPaquete,
          idcircuito: data.idcircuito,
          nombrePaquete: data.nombrePaquete,
          condiciones: data.condiciones || null,
          estado: data.estado,
          tipoGarantia: data.tipoGarantia,
          localidadGarantizada: data.localidadGarantizada!,
          categoriaGarantizada: data.categoriaGarantizada || null,
          tipoHabitacionGarantizada: data.tipoHabitacionGarantizada || null,
          nochesPrevias: data.nochesPrevias,
          nochesPosteriores: data.nochesPosteriores,
          diasDisponibles: data.diasDisponibles || null,
          diasMinimosReintegro: data.diasMinimosReintegro ?? null,
          ...(data.diasCierreVenta !== undefined && { diasCierreVenta: data.diasCierreVenta }),
          kgPorteador: data.kgPorteador ?? null,
          costoKgExcedentePorteador: data.costoKgExcedentePorteador ?? null,
        },
      });

      // 2. Crear las tarifas por temporada (DSS: loop PrecioPaquete)
      if (matrizPrecios.length > 0) {
        await tx.tarifaPaquete.createMany({
          data: matrizPrecios.map((p) => ({
            idpaquete: paquete.idpaquete,
            idtemporada: p.idtemporada,
            monto: p.monto,
            moneda: p.moneda,
          })),
        });
      }

      // 3. Crear los servicios incluidos (B2: transporte, tren y equipo con su regla)
      if (servicios.length > 0) {
        await tx.paqueteServicio.createMany({ data: servicios.map((s) => ({ idpaquete: paquete.idpaquete, ...s })) });
      }

      // 3.5. Crear GarantiaEstablecimiento SOLO si es POR_ESTABLECIMIENTO (CAT-08)
      if (data.tipoGarantia === "POR_ESTABLECIMIENTO" && data.idservicioGarantizado) {
        await tx.garantiaEstablecimiento.create({
          data: {
            idpaquete: paquete.idpaquete,
            idservicio: data.idservicioGarantizado,
          },
        });
      }

      // 4. Devolver el paquete completo con relaciones
      return tx.paquete.findUniqueOrThrow({ where: { idpaquete: paquete.idpaquete }, include: DETALLE });
    });
  }

  async update(
    id: number,
    data: Record<string, any>,
    reemplazos: ReemplazoServicios,
    idservicioGarantizado?: number | null,
    tipoGarantia?: string,
  ) {
    return db.$transaction(async (tx) => {
      if (Object.keys(data).length > 0) {
        await tx.paquete.update({
          where: { idpaquete: id },
          data,
        });
      }

      // B2: el tipo que viene se reemplaza entero; los demás quedan como están
      for (const [subtipo, filas] of Object.entries(reemplazos)) {
        await tx.paqueteServicio.deleteMany({ where: { idpaquete: id, servicio: { [subtipo]: { isNot: null } } } });
        if (filas.length > 0) await tx.paqueteServicio.createMany({ data: filas.map((s) => ({ idpaquete: id, ...s })) });
      }

      if (tipoGarantia === "POR_CATEGORIA" || tipoGarantia === "SIN_ALOJAMIENTO") {
        await tx.garantiaEstablecimiento.deleteMany({ where: { idpaquete: id } });
      } else if (idservicioGarantizado) {
        await tx.garantiaEstablecimiento.upsert({
          where: { idpaquete: id },
          update: { idservicio: idservicioGarantizado },
          create: { idpaquete: id, idservicio: idservicioGarantizado },
        });
      }

      return tx.paquete.findUniqueOrThrow({ where: { idpaquete: id }, include: DETALLE });
    });
  }

  // CAT-06: Modificar tarifas actualiza o agrega las enviadas sin borrar las existentes
  async reemplazarTarifas(idpaquete: number, matrizPrecios: PrecioTemporada[]) {
    return db.$transaction(async (tx) => {
      for (const p of matrizPrecios) {
        await tx.tarifaPaquete.upsert({
          where: {
            idpaquete_idtemporada: {
              idpaquete,
              idtemporada: p.idtemporada,
            },
          },
          update: {
            monto: p.monto,
            moneda: p.moneda,
          },
          create: {
            idpaquete,
            idtemporada: p.idtemporada,
            monto: p.monto,
            moneda: p.moneda,
          },
        });
      }
    });
  }

  async updateEstado(id: number, estado: string) {
    return db.paquete.update({
      where: { idpaquete: id },
      data: { estado },
    });
  }

  // CAT-35: salidas programadas o ya realizadas (todas menos las canceladas)
  async tieneSalidasNoCanceladas(id: number): Promise<boolean> {
    return (await db.salida.count({ where: { idpaquete: id, estado: { not: "CANCELADA" } } })) > 0;
  }

  // CAT-02: Considera todas las salidas activas, incluyendo PUBLICADA
  async tieneSalidasActivas(id: number): Promise<boolean> {
    const count = await db.salida.count({
      where: {
        idpaquete: id,
        estado: { in: SALIDAS_ACTIVAS },
      },
    });
    return count > 0;
  }

  async contarPaquetes(): Promise<number> {
    return db.paquete.count();
  }
}
