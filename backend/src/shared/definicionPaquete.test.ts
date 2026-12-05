import { describe, expect, it } from "vitest";
import { armarDefinicionPaquete, definicionEfectiva, salidaRequierePermiso, tarifaDeSalida, textoGarantia } from "./definicionPaquete";

const paquete = {
  condiciones: "Sin reembolso a menos de 30 días",
  tipoGarantia: "POR_ESTABLECIMIENTO",
  localidadGarantizada: null,
  categoriaGarantizada: null,
  tipoHabitacionGarantizada: null,
  nochesPrevias: 1,
  nochesPosteriores: 2,
  diasDisponibles: "L-M-X",
  diasMinimosReintegro: 15,
  garantiasEstablecimiento: [
    { servicio: { idservicio: 40, nombreServicio: "Hotel Sol", localidad: "Cusco", alojamiento: { categoria: "4 estrellas" } } },
  ],
  servicios: [
    { servicio: { idservicio: 41, nombreServicio: "Bus", transporte: { capacidadVehiculo: 20 } } },
    { servicio: { idservicio: 42, nombreServicio: "Expedition", tren: { horarioSalida: "06:10", horarioLlegada: "07:45" } } },
    { cantidad: 1, cadaPasajeros: 2, servicio: { idservicio: 43, nombreServicio: "Carpas", equipamiento: {} } },
  ],
};

describe("armarDefinicionPaquete (CAT-05)", () => {
  it("copia condiciones, garantía, servicios por tipo con la regla del equipo, noches, días, reintegro y corte", () => {
    expect(armarDefinicionPaquete(paquete)).toEqual({
      condiciones: "Sin reembolso a menos de 30 días",
      tipoGarantia: "POR_ESTABLECIMIENTO",
      localidadGarantizada: null,
      categoriaGarantizada: null,
      tipoHabitacionGarantizada: null,
      establecimiento: { idservicio: 40, nombreServicio: "Hotel Sol", localidad: "Cusco", categoria: "4 estrellas" },
      servicios: [
        { idservicio: 41, nombreServicio: "Bus", tipo: "TRANSPORTE", cantidad: null, cadaPasajeros: null, tren: null },
        { idservicio: 42, nombreServicio: "Expedition", tipo: "TREN", cantidad: null, cadaPasajeros: null, tren: { horarioSalida: "06:10", horarioLlegada: "07:45" } },
        { idservicio: 43, nombreServicio: "Carpas", tipo: "EQUIPAMIENTO", cantidad: 1, cadaPasajeros: 2, tren: null },
      ],
      nochesPrevias: 1,
      nochesPosteriores: 2,
      diasDisponibles: "L-M-X",
      diasMinimosReintegro: 15,
      diasCierreVenta: 2,
      requierePermiso: true,
      tarifa: null,
    });
  });

  it("respeta requierePermiso congelado en la foto y usa fallback en salidas anteriores", () => {
    expect(salidaRequierePermiso({ definicionPaquete: { requierePermiso: false }, paquete: { circuito: { requierePermiso: true } } })).toBe(false);
    expect(salidaRequierePermiso({ idbloqueo: "BLQ-1", definicionPaquete: null })).toBe(true);
    expect(salidaRequierePermiso({ idbloqueo: null, definicionPaquete: null, paquete: { circuito: { requierePermiso: false } } })).toBe(false);
  });

  it("sin garantía por establecimiento ni servicios: establecimiento null y servicios vacíos", () => {
    const { garantiasEstablecimiento: _g, servicios: _s, ...simple } = paquete;
    expect(armarDefinicionPaquete(simple)).toMatchObject({ establecimiento: null, servicios: [] });
  });
});

describe("definicionEfectiva", () => {
  it("usa la foto de la salida aunque el paquete haya cambiado", () => {
    const foto = armarDefinicionPaquete(paquete);
    const r = definicionEfectiva({ definicionPaquete: foto, paquete: { ...paquete, condiciones: "Nuevas condiciones", diasMinimosReintegro: 3 } });
    expect(r.condiciones).toBe("Sin reembolso a menos de 30 días");
    expect(r.diasMinimosReintegro).toBe(15);
  });

  it("salida sin foto (anterior a CAT-05): rige el paquete vivo", () => {
    expect(definicionEfectiva({ definicionPaquete: null, paquete: { ...paquete, condiciones: "Vivas" } }).condiciones).toBe("Vivas");
  });
});

describe("tarifaDeSalida (12.5)", () => {
  const temporada = { idtemporada: 3, nombre: "Alta", estado: "ACTIVO", fechaInicio: new Date("2026-01-01"), fechaFin: new Date("2026-03-31") };
  const vivas = [{ monto: 900, moneda: "USD", temporada }];
  const fechaInicio = new Date("2026-02-10");
  const congelada = { idtemporada: 3, temporada: "Alta", monto: 800, moneda: "USD" };

  it("usa la tarifa congelada aunque el paquete la haya cambiado o borrado", () => {
    const definicionPaquete = armarDefinicionPaquete(paquete, congelada);
    expect(tarifaDeSalida({ fechaInicio, definicionPaquete }, vivas)).toEqual(congelada);
    expect(tarifaDeSalida({ fechaInicio, definicionPaquete }, [])).toEqual(congelada);
  });

  it("salida sin tarifa congelada: la del paquete vivo que cubre la fecha, o null", () => {
    expect(tarifaDeSalida({ fechaInicio, definicionPaquete: armarDefinicionPaquete(paquete) }, vivas)).toEqual({ ...congelada, monto: 900 });
    expect(tarifaDeSalida({ fechaInicio: new Date("2026-05-01"), definicionPaquete: null }, vivas)).toBeNull();
  });
});

describe("textoGarantia (CAT-29)", () => {
  const base = armarDefinicionPaquete(paquete);
  it("por categoría arma el texto con lo que hay, sin inventar localidad ni categoría", () => {
    expect(textoGarantia({ ...base, tipoGarantia: "POR_CATEGORIA", categoriaGarantizada: "3 Estrellas", localidadGarantizada: "Cusco", tipoHabitacionGarantizada: "Doble" }))
      .toBe("3 Estrellas en Cusco · Hab. Doble");
    expect(textoGarantia({ ...base, tipoGarantia: "Por Categoría", categoriaGarantizada: null, localidadGarantizada: null, tipoHabitacionGarantizada: null }))
      .toBe("Categoría sin especificar");
  });

  it("por establecimiento nombra el hotel de la foto", () => {
    const est = { idservicio: 9, nombreServicio: "Hotel Montaña", localidad: "Cusco", categoria: "3 Estrellas" };
    expect(textoGarantia({ ...base, tipoGarantia: "POR_ESTABLECIMIENTO", establecimiento: est })).toBe("Hotel Montaña (3 Estrellas) en Cusco");
    expect(textoGarantia({ ...base, tipoGarantia: "POR_ESTABLECIMIENTO", establecimiento: null })).toBe("Alojamiento garantizado por establecimiento");
  });
});
