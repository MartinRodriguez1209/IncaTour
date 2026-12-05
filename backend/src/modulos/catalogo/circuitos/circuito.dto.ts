import { TOPES } from "../../../shared/constantes";
import { enteroOpcional } from "../../../shared/filtros";
import { textoRequerido } from "../../../shared/validaciones";

const DIFICULTADES_VALIDAS: Record<string, string> = {
  BAJA: "Baja",
  MEDIA: "Media",
  ALTA: "Alta",
};

// Alerta SIN_AVANCES: cuántas horas puede pasar el grupo desde el inicio sin informar la primera etapa
const HORAS_PRIMER_AVANCE_MAX = 72;
const errorHorasPrimerAvance = (v: unknown) =>
  v !== undefined && (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > HORAS_PRIMER_AVANCE_MAX)
    ? `horasPrimerAvance debe ser un número entero entre 1 y ${HORAS_PRIMER_AVANCE_MAX}`
    : undefined;

export class CrearCircuitoDto {
  private constructor(
    public nombreCircuito: string,
    public duracionDias: number,
    public dificultad: string,
    public minimoGuias: number,
    public parametrosPorteadores?: string,
    public horasPrimerAvance?: number,
    public requierePermiso?: boolean,
  ) {}

  public static create(obj: { [key: string]: any }): [string | undefined, CrearCircuitoDto?] {
    if (!obj || typeof obj !== "object") return ["El cuerpo de la petición es requerido"];

    const { nombreCircuito, duracionDias, dificultad, minimoGuias, parametrosPorteadores, horasPrimerAvance, requierePermiso } = obj;

    const [errNombre, nombreLimpio] = textoRequerido(nombreCircuito, "nombreCircuito", 120);
    if (errNombre) return [errNombre];

    if (duracionDias == null) return ["duracionDias es requerido"];
    if (typeof duracionDias !== "number" || !Number.isInteger(duracionDias) || duracionDias <= 0 || duracionDias > TOPES.duracionDias) {
      return [`duracionDias debe ser un número entero entre 1 y ${TOPES.duracionDias}`];
    }

    if (!dificultad) return ["dificultad es requerido"];
    if (typeof dificultad !== "string") return ["dificultad debe ser un texto"];
    const dificultadNormalizada = DIFICULTADES_VALIDAS[dificultad.trim().toUpperCase()];
    if (!dificultadNormalizada) {
      return ["dificultad debe ser Baja, Media o Alta"];
    }

    if (minimoGuias == null) return ["minimoGuias es requerido"];
    if (typeof minimoGuias !== "number" || !Number.isInteger(minimoGuias) || minimoGuias <= 0 || minimoGuias > TOPES.minimoGuias) {
      return [`minimoGuias debe ser un número entero entre 1 y ${TOPES.minimoGuias}`];
    }

    if (parametrosPorteadores != null && !reglaPorteadoresValida(parametrosPorteadores)) {
      return ["parametrosPorteadores tiene que decir cuántos porteadores por cada cuántos pasajeros (ej. '1 por cada 2 pasajeros'), con números mayores a 0"];
    }
    const errorHoras = errorHorasPrimerAvance(horasPrimerAvance);
    if (errorHoras) return [errorHoras];
    if (requierePermiso !== undefined && typeof requierePermiso !== "boolean") {
      return ["requierePermiso debe ser un valor booleano"];
    }

    return [undefined, new CrearCircuitoDto(nombreLimpio!, duracionDias, dificultadNormalizada, minimoGuias, parametrosPorteadores, horasPrimerAvance, requierePermiso)];
  }
}

export class ModificarCircuitoDto {
  private constructor(
    public nombreCircuito?: string,
    public duracionDias?: number,
    public dificultad?: string,
    public minimoGuias?: number,
    public parametrosPorteadores?: string,
    public horasPrimerAvance?: number,
    public requierePermiso?: boolean,
  ) {}

  public static create(obj: { [key: string]: any }): [string | undefined, ModificarCircuitoDto?] {
    if (!obj || typeof obj !== "object") return ["El cuerpo de la petición es requerido"];

    let { nombreCircuito, duracionDias, dificultad, minimoGuias, parametrosPorteadores, horasPrimerAvance, requierePermiso } = obj;

    // Al menos un campo debe venir
    if (!nombreCircuito && duracionDias === undefined && !dificultad && minimoGuias === undefined && parametrosPorteadores === undefined && horasPrimerAvance === undefined && requierePermiso === undefined) {
      return ["Debe enviar al menos un campo para modificar"];
    }

    // CAT-20: un texto que viene no puede estar vacío ni ser de otro tipo
    if (nombreCircuito !== undefined) {
      const [error, limpio] = textoRequerido(nombreCircuito, "nombreCircuito", 120);
      if (error) return [error];
      nombreCircuito = limpio;
    }
    if (dificultad !== undefined) {
      const [error, limpio] = textoRequerido(dificultad, "dificultad", 255);
      if (error) return [error];
      const dificultadNormalizada = DIFICULTADES_VALIDAS[limpio!.toUpperCase()];
      if (!dificultadNormalizada) {
        return ["dificultad debe ser Baja, Media o Alta"];
      }
      dificultad = dificultadNormalizada;
    }

    if (duracionDias !== undefined && (typeof duracionDias !== "number" || !Number.isInteger(duracionDias) || duracionDias <= 0 || duracionDias > TOPES.duracionDias)) {
      return [`duracionDias debe ser un número entero entre 1 y ${TOPES.duracionDias}`];
    }

    if (minimoGuias !== undefined && (typeof minimoGuias !== "number" || !Number.isInteger(minimoGuias) || minimoGuias <= 0 || minimoGuias > TOPES.minimoGuias)) {
      return [`minimoGuias debe ser un número entero entre 1 y ${TOPES.minimoGuias}`];
    }

    if (parametrosPorteadores != null && !reglaPorteadoresValida(parametrosPorteadores)) {
      return ["parametrosPorteadores tiene que decir cuántos porteadores por cada cuántos pasajeros (ej. '1 por cada 2 pasajeros'), con números mayores a 0"];
    }
    const errorHoras = errorHorasPrimerAvance(horasPrimerAvance);
    if (errorHoras) return [errorHoras];
    if (requierePermiso !== undefined && typeof requierePermiso !== "boolean") {
      return ["requierePermiso debe ser un valor booleano"];
    }

    return [undefined, new ModificarCircuitoDto(nombreCircuito, duracionDias, dificultad, minimoGuias, parametrosPorteadores, horasPrimerAvance, requierePermiso)];
  }
}

// CU-01 / CAT-13: filtros del listado (un valor inválido es 400, no un error de Prisma)
export class FiltrosCircuitoDto {
  private constructor(
    public duracionDias?: number,
    public dificultad?: string,
    public estado?: string,
  ) {}

  public static create(query: { [key: string]: any }): [string | undefined, FiltrosCircuitoDto?] {
    const [error, duracionDias] = enteroOpcional(query.duracionDias, "duracionDias");
    if (error) return [error];
    return [undefined, new FiltrosCircuitoDto(duracionDias, query.dificultad, query.estado)];
  }
}

// La misma lectura que calcularDotacion ("N por cada M", "N porteador cada M" o "N cada M"), con N y M mayores a 0:
// con M = 0 la dotación sería infinita
function reglaPorteadoresValida(valor: unknown) {
  const regla = typeof valor === "string" ? valor.match(/(\d+)\D*?\bcada\s*(\d+)/i) : null;
  return !!regla && Number(regla[1]) > 0 && Number(regla[2]) > 0;
}
