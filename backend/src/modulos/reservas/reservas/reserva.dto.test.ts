import { describe, it, expect } from "vitest";
import { CrearReservaDto } from "./reserva.dto";

const pasajero = { nombreCompleto: "Ana Pérez", nroPasaporte: "P1", nacionalidad: "Argentina", fechaVencimientoPasaporte: "2031-01-01" };
const tarjeta = { numero: "4111222233334444", titular: "Ana", vencimiento: "12/30", cvv: "123" };
const base = { idsalida: 7, medioPago: "TARJETA", pasajeros: [pasajero], tarjeta };
const error = (cambio: Record<string, unknown>) => CrearReservaDto.create({ ...base, ...cambio })[0];

describe("CrearReservaDto (CU-30)", () => {
  it("acepta una compra válida e ignora equipaje si llega en el body (B6)", () => {
    const [err, dto] = CrearReservaDto.create({ ...base, equipaje: [{ pesoDeclarado: 25 }] });

    expect(err).toBeUndefined();
    expect(dto).not.toHaveProperty("equipaje");
  });

  it("ignora un idcliente o monto enviados en el body", () => {
    const [, dto] = CrearReservaDto.create({ ...base, idcliente: 999, monto: 1 });

    expect(dto).not.toHaveProperty("idcliente");
    expect(dto).not.toHaveProperty("monto");
  });

  it("guarda el pasaporte sin espacios alrededor (CTA-14)", () => {
    const [, dto] = CrearReservaDto.create({ ...base, pasajeros: [{ ...pasajero, nroPasaporte: " P1 " }] });

    expect(dto?.pasajeros[0]?.nroPasaporte).toBe("P1");
  });

  it("guarda el pasaporte en mayúsculas: abX y ABX son el mismo", () => {
    const [, dto] = CrearReservaDto.create({ ...base, pasajeros: [{ ...pasajero, nroPasaporte: "abX" }] });

    expect(dto?.pasajeros[0]?.nroPasaporte).toBe("ABX");
  });

  it.each([
    [{ idsalida: "7" }, "idsalida es requerido y debe ser un número entero."],
    [{ idsalida: 7.5 }, "idsalida es requerido y debe ser un número entero."],
    [{ medioPago: undefined }, "medioPago debe ser TARJETA."],
    [{ medioPago: "BITCOIN" }, "medioPago debe ser TARJETA."],
    [{ pasajeros: [null] }, "Cada pasajero tiene que ser un objeto con sus datos."],
    [{ pasajeros: [{ ...pasajero, nombreCompleto: 12345 }] }, "nombreCompleto es requerido."],
    [{ pasajeros: [{ ...pasajero, nombreCompleto: "x".repeat(101) }] }, "nombreCompleto no puede superar los 100 caracteres."],
    [{ pasajeros: [{ ...pasajero, nacionalidad: { pais: "AR" } }] }, "nacionalidad es requerido."],
    [{ pasajeros: [{ ...pasajero, fechaVencimientoPasaporte: "2035-02-31" }] }, "fechaVencimientoPasaporte inválida para Ana Pérez (usá YYYY-MM-DD)."],
    [{ pasajeros: [{ ...pasajero, fechaVencimientoPasaporte: "99999-01-01" }] }, "fechaVencimientoPasaporte inválida para Ana Pérez (usá YYYY-MM-DD)."],
    [{ pasajeros: [] }, "Debe registrar al menos un pasajero para la reserva."],
    [{ pasajeros: [{ ...pasajero, nombreCompleto: "" }] }, "nombreCompleto es requerido."],
    [{ pasajeros: [{ ...pasajero, nroPasaporte: "" }] }, "nroPasaporte es requerido."],
    [{ pasajeros: [{ ...pasajero, nroPasaporte: "   " }] }, "nroPasaporte es requerido."],
    [{ pasajeros: [{ ...pasajero, nacionalidad: "" }] }, "nacionalidad es requerido."],
    [{ pasajeros: [{ ...pasajero, fechaVencimientoPasaporte: "" }] }, "fechaVencimientoPasaporte inválida para Ana Pérez (usá YYYY-MM-DD)."],
    [{ pasajeros: [{ ...pasajero, fechaVencimientoPasaporte: "nunca" }] }, "fechaVencimientoPasaporte inválida para Ana Pérez (usá YYYY-MM-DD)."],
    [{ tarjeta: { ...tarjeta, cvv: "" } }, "Los datos de la tarjeta (numero, titular, vencimiento, cvv) son requeridos."],
    [{ tarjeta: undefined }, "Los datos de la tarjeta (numero, titular, vencimiento, cvv) son requeridos."],
    [{ tarjeta: { ...tarjeta, numero: 4111222233334444 } }, "Los datos de la tarjeta (numero, titular, vencimiento, cvv) son requeridos."],
    [{ tarjeta: { ...tarjeta, cvv: 999 } }, "Los datos de la tarjeta (numero, titular, vencimiento, cvv) son requeridos."],
  ])("rechaza %o", (cambio, mensaje) => {
    expect(error(cambio)).toBe(mensaje);
  });
});
