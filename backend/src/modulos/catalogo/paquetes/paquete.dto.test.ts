import { describe, it, expect } from "vitest";
import { CrearPaqueteDto, FiltrosPaqueteDto, ModificarPaqueteDto } from "./paquete.dto";

const precios = [{ idtemporada: 1, monto: 800, moneda: "USD" }];
const base = {
  idcircuito: 1,
  nombrePaquete: "Inca Clásico",
  tipoGarantia: "POR_CATEGORIA",
  localidadGarantizada: "Cusco",
  categoriaGarantizada: "3 estrellas",
  tipoHabitacionGarantizada: "Doble",
  idtransporte: 11,
  matrizPrecios: precios,
  nochesPrevias: 1,
};
const error = (cambio: Record<string, unknown>) => CrearPaqueteDto.create({ ...base, ...cambio })[0];

describe("CrearPaqueteDto", () => {
  it("sin alojamiento: no pide categoría ni hotel, y solo vale con 0 noches", () => {
    const sinHotel = { idcircuito: 1, nombrePaquete: "Express", tipoGarantia: "SIN_ALOJAMIENTO", localidadGarantizada: "Cusco", idtransporte: 11, matrizPrecios: precios };
    expect(CrearPaqueteDto.create(sinHotel)[0]).toBeUndefined();
    expect(CrearPaqueteDto.create({ ...sinHotel, nochesPosteriores: 1 })[0]).toBe("Sin alojamiento solo se puede usar con 0 noches de hotel.");
    expect(ModificarPaqueteDto.create({ tipoGarantia: "SIN_ALOJAMIENTO" })[0]).toBeUndefined();
  });

  it("acepta un paquete por categoría y completa los opcionales", () => {
    const [err, dto] = CrearPaqueteDto.create(base);

    expect(err).toBeUndefined();
    expect(dto).toMatchObject({ nochesPrevias: 1, nochesPosteriores: 0, servicios: { idtransporte: 11, idtren: null, equipo: [] } });
    expect(dto?.diasCierreVenta).toBeUndefined(); // la base pone 2
  });

  it("equipaje del porteador: opcional e informativo, con topes; null lo borra al modificar", () => {
    expect(CrearPaqueteDto.create({ ...base, kgPorteador: 7, costoKgExcedentePorteador: 10 })[1]?.porteador).toEqual({ kgPorteador: 7, costoKgExcedentePorteador: 10 });
    expect(CrearPaqueteDto.create(base)[1]?.porteador).toEqual({});
    expect(error({ kgPorteador: 51 })).toBe("kgPorteador debe ser un número entre 0 y 50.");
    expect(error({ costoKgExcedentePorteador: "10" })).toBe("costoKgExcedentePorteador debe ser un número entre 0 y 1000.");
    expect(ModificarPaqueteDto.create({ kgPorteador: null })[1]?.porteador).toEqual({ kgPorteador: null });
  });

  it("la tarifa sin moneda queda en USD (RES-16)", () => {
    const [err, dto] = CrearPaqueteDto.create({ ...base, matrizPrecios: [{ idtemporada: 1, monto: 800 }] });

    expect(err).toBeUndefined();
    expect(dto?.matrizPrecios[0]?.moneda).toBe("USD");
  });

  it("rechaza valores por encima de los topes (noches 30, plazo 365, monto 10.000.000)", () => {
    expect(error({ nochesPrevias: 31 })).toMatch("entre 0 y 30");
    expect(error({ nochesPosteriores: 31 })).toMatch("entre 0 y 30");
    expect(error({ diasMinimosReintegro: 366 })).toMatch("entre 0 y 365");
    expect(error({ matrizPrecios: [{ idtemporada: 1, monto: 10_000_001 }] })).toMatch("no superar 10000000");
    expect(error({ nochesPrevias: 30, diasMinimosReintegro: 365, matrizPrecios: [{ idtemporada: 1, monto: 10_000_000 }] })).toBeUndefined();
  });

  it("acepta un paquete por establecimiento con idservicioGarantizado", () => {
    expect(error({ tipoGarantia: "POR_ESTABLECIMIENTO", idservicioGarantizado: 40 })).toBeUndefined();
  });

  it.each([
    [{ idcircuito: "1" }, "idcircuito es requerido y debe ser un número entero mayor a 0."],
    [{ idcircuito: 1.5 }, "idcircuito es requerido y debe ser un número entero mayor a 0."],
    [{ nombrePaquete: "" }, "nombrePaquete es requerido."],
    [{ tipoGarantia: undefined }, "tipoGarantia es requerido ('POR_ESTABLECIMIENTO', 'POR_CATEGORIA' o 'SIN_ALOJAMIENTO')."],
    [{ tipoGarantia: "OTRA" }, "tipoGarantia debe ser uno de: POR_ESTABLECIMIENTO, POR_CATEGORIA, SIN_ALOJAMIENTO."],
    [{ tipoGarantia: "POR_ESTABLECIMIENTO" }, "Con garantía por establecimiento, idservicioGarantizado es obligatorio y debe ser un número entero mayor a 0."],
    [{ tipoGarantia: "POR_ESTABLECIMIENTO", idservicioGarantizado: 2.5 }, "Con garantía por establecimiento, idservicioGarantizado es obligatorio y debe ser un número entero mayor a 0."],
    [{ localidadGarantizada: undefined }, "localidadGarantizada (Sale desde) es obligatoria."],
    [{ tipoGarantia: "POR_ESTABLECIMIENTO", idservicioGarantizado: 40, localidadGarantizada: " " }, "localidadGarantizada (Sale desde) es obligatoria."],
    [{ categoriaGarantizada: undefined }, "Con garantía por categoría, categoriaGarantizada es obligatoria."],
    [{ tipoHabitacionGarantizada: undefined }, "Con garantía por categoría, tipoHabitacionGarantizada es obligatoria."],
    [{ tipoGarantia: "POR_CATEGORIA", idservicioGarantizado: 40 }, "Con garantía por categoría, no debe indicarse idservicioGarantizado."],
    [{ nochesPrevias: -1 }, "nochesPrevias debe ser un número entero entre 0 y 30."],
    [{ nochesPrevias: 1.5 }, "nochesPrevias debe ser un número entero entre 0 y 30."],
    [{ nochesPosteriores: "2" }, "nochesPosteriores debe ser un número entero entre 0 y 30."],
    [{ nochesPosteriores: 2.5 }, "nochesPosteriores debe ser un número entero entre 0 y 30."],
    [{ diasMinimosReintegro: -1 }, "diasMinimosReintegro debe ser un número entero entre 0 y 365."],
    [{ diasMinimosReintegro: 2.5 }, "diasMinimosReintegro debe ser un número entero entre 0 y 365."],
    [{ serviciosIncluidos: [40] }, "serviciosIncluidos ya no se usa: mandá idtransporte, idtren y equipo."],
    [{ idtransporte: undefined }, "idtransporte es requerido y debe ser un número entero mayor a 0."],
    [{ idtransporte: "11" }, "idtransporte es requerido y debe ser un número entero mayor a 0."],
    [{ idtren: 0 }, "idtren debe ser un número entero mayor a 0."],
    [{ equipo: 7 }, "equipo debe ser una lista de { idservicio, cantidad, cadaPasajeros }."],
    [{ equipo: [{ idservicio: 7, cantidad: 1, cadaPasajeros: 2 }, { idservicio: 8, cantidad: 0, cadaPasajeros: 2 }] }, "equipo[1]: cantidad y cadaPasajeros deben ser enteros entre 1 y 100."],
    [{ equipo: [{ idservicio: 7, cantidad: 1, cadaPasajeros: 101 }] }, "equipo[0]: cantidad y cadaPasajeros deben ser enteros entre 1 y 100."],
    [{ equipo: [{ idservicio: 7, cantidad: 1, cadaPasajeros: 2 }, { idservicio: 7, cantidad: 2, cadaPasajeros: 2 }] }, "equipo repite el servicio 7."],
    [{ diasCierreVenta: 31 }, "diasCierreVenta debe ser un número entero entre 1 y 30."],
    [{ diasCierreVenta: 0 }, "diasCierreVenta debe ser un número entero entre 1 y 30."],
    [{ diasCierreVenta: 1.5 }, "diasCierreVenta debe ser un número entero entre 1 y 30."],
  ])("rechaza %o", (cambio, mensaje) => {
    expect(error(cambio)).toBe(mensaje);
  });

  describe("matriz de precios (RN: no hay paquetes sin precio)", () => {
    it.each([
      [undefined, "La matriz de precios es obligatoria y debe contener al menos una tarifa."],
      [[], "La matriz de precios es obligatoria y debe contener al menos una tarifa."],
      [[{ monto: 1, moneda: "USD" }], "matrizPrecios[0]: idtemporada debe ser un número entero mayor a 0."],
      [[{ idtemporada: 1.5, monto: 1, moneda: "USD" }], "matrizPrecios[0]: idtemporada debe ser un número entero mayor a 0."],
      [[{ idtemporada: 1, monto: 0, moneda: "USD" }], "matrizPrecios[0]: monto debe ser de al menos 1 y no superar 10000000."],
      [[{ idtemporada: 1, monto: 10, moneda: "PEN" }], "matrizPrecios[0]: la moneda tiene que ser USD."],
      [[...precios, { idtemporada: 1, monto: 900, moneda: "USD" }], "matrizPrecios[1]: la temporada 1 está duplicada."],
    ])("rechaza %o", (matrizPrecios, mensaje) => {
      expect(error({ matrizPrecios })).toBe(mensaje);
    });
  });
});

describe("ModificarPaqueteDto", () => {
  it("CAT-20: rechaza textos vacíos o de otro tipo", () => {
    expect(ModificarPaqueteDto.create({ nombrePaquete: "", nochesPrevias: 1 })[0]).toBe("nombrePaquete es requerido.");
    expect(ModificarPaqueteDto.create({ condiciones: 5 })[0]).toBe("condiciones debe ser un texto.");
    expect(ModificarPaqueteDto.create({ localidadGarantizada: " " })[0]).toBe("localidadGarantizada (Sale desde) es obligatoria.");
    expect(ModificarPaqueteDto.create({ localidadGarantizada: null })[0]).toBe("localidadGarantizada (Sale desde) es obligatoria.");
    expect(ModificarPaqueteDto.create({ condiciones: "" })[0]).toBeUndefined();
  });

  it("CAT-20: diasDisponibles tiene que ser una lista de días válida", () => {
    expect(ModificarPaqueteDto.create({ diasDisponibles: "l-m-x" })[1]?.diasDisponibles).toBe("L-M-X");
    expect(ModificarPaqueteDto.create({ diasDisponibles: null })[0]).toBeUndefined();
    for (const valor of ["", "Lunes", "L-L", "L-Q", 5]) {
      expect(ModificarPaqueteDto.create({ diasDisponibles: valor })[0]).toMatch("diasDisponibles");
    }
  });

  it("exige al menos un campo", () => {
    expect(ModificarPaqueteDto.create({})[0]).toBe("Debe enviar al menos un campo para modificar.");
  });

  it("acepta cambiar solo la matriz de precios", () => {
    const [err, dto] = ModificarPaqueteDto.create({ matrizPrecios: precios });

    expect(err).toBeUndefined();
    expect(dto?.matrizPrecios).toEqual(precios);
  });

  it("acepta modificar circuito, garantía y servicios por tipo (CAT-14, B2)", () => {
    const [err, dto] = ModificarPaqueteDto.create({
      idcircuito: 2,
      tipoGarantia: "POR_ESTABLECIMIENTO",
      idservicioGarantizado: 15,
      idtren: null,
      equipo: [{ idservicio: 7, cantidad: 1, cadaPasajeros: 2 }],
      diasCierreVenta: 1,
    });

    expect(err).toBeUndefined();
    expect(dto).toMatchObject({
      idcircuito: 2,
      tipoGarantia: "POR_ESTABLECIMIENTO",
      idservicioGarantizado: 15,
      servicios: { idtransporte: undefined, idtren: null, equipo: [{ idservicio: 7, cantidad: 1, cadaPasajeros: 2 }] },
      diasCierreVenta: 1,
    });
  });

  it("B2: en el PUT el transporte no se puede quitar, y serviciosIncluidos se rechaza", () => {
    expect(ModificarPaqueteDto.create({ idtransporte: null })[0]).toBe("idtransporte es requerido y debe ser un número entero mayor a 0.");
    expect(ModificarPaqueteDto.create({ serviciosIncluidos: [7] })[0]).toBe("serviciosIncluidos ya no se usa: mandá idtransporte, idtren y equipo.");
  });

  it("si se envía la matriz, no puede venir vacía ni con temporadas repetidas", () => {
    expect(ModificarPaqueteDto.create({ matrizPrecios: [] })[0]).toBe("Si se envía matrizPrecios, debe contener al menos una tarifa.");
    expect(ModificarPaqueteDto.create({ matrizPrecios: [...precios, ...precios] })[0]).toBe(
      "matrizPrecios[1]: la temporada 1 está duplicada."
    );
  });

  it("valida las noches enteras (CAT-11)", () => {
    expect(ModificarPaqueteDto.create({ nochesPrevias: -2 })[0]).toBe("nochesPrevias debe ser un número entero entre 0 y 30.");
    expect(ModificarPaqueteDto.create({ nochesPrevias: 1.5 })[0]).toBe("nochesPrevias debe ser un número entero entre 0 y 30.");
    // CAT-11: null explícito no es "sin cambio" (terminaba en 500 de Prisma)
    expect(ModificarPaqueteDto.create({ nochesPrevias: null })[0]).toBe("nochesPrevias debe ser un número entero entre 0 y 30.");
    expect(ModificarPaqueteDto.create({ nombrePaquete: "X", nochesPosteriores: null })[0]).toBe("nochesPosteriores debe ser un número entero entre 0 y 30.");
    expect(ModificarPaqueteDto.create({ nochesPosteriores: 2.5 })[0]).toBe("nochesPosteriores debe ser un número entero entre 0 y 30.");
  });
});

describe("diasMinimosReintegro (RES-06)", () => {
  it("es opcional al crear y se puede quitar con null al modificar", () => {
    expect(CrearPaqueteDto.create(base)[1]!.diasMinimosReintegro).toBeNull();
    expect(CrearPaqueteDto.create({ ...base, diasMinimosReintegro: 15 })[1]!.diasMinimosReintegro).toBe(15);
    const [err, dto] = ModificarPaqueteDto.create({ diasMinimosReintegro: null });
    expect(err).toBeUndefined();
    expect(dto!.diasMinimosReintegro).toBeNull();
  });
});

describe("FiltrosPaqueteDto (CAT-13)", () => {
  it("acepta filtros válidos y vacíos", () => {
    expect(FiltrosPaqueteDto.create({})[0]).toBeUndefined();
    expect(FiltrosPaqueteDto.create({ idcircuito: "2", estado: "TODOS" })[1]).toMatchObject({ idcircuito: 2, estado: "TODOS" });
  });

  it.each(["abc", "0", "1e3"])("idcircuito=%s es inválido", (v) => {
    expect(FiltrosPaqueteDto.create({ idcircuito: v })[0]).toBe("idcircuito debe ser un número entero mayor a 0.");
  });
});
