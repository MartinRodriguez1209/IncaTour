import { describe, it, expect } from "vitest";
import { armarNomina } from "./salida.nomina";

const pasajero = (idpasajero: number, nombreCompleto: string, vence: string) => ({
  pasajero: { idpasajero, nombreCompleto, nroPasaporte: `P${idpasajero}`, nacionalidad: "Peruana", fechaVencimientoPasaporte: new Date(vence) },
});

describe("armarNomina (punto 6)", () => {
  const salida = {
    idsalida: 1, nroSalida: "SAL-1", estado: "CERRADA", fechaInicio: new Date("2026-12-10"), fechaFin: new Date("2026-12-13"),
    paquete: { nombrePaquete: "Inca Clásico" },
    reservas: [
      {
        nroReserva: "RES-1",
        estado: "CONFIRMADA",
        cantidadPasajeros: 2,
        reembolsos: [],
        cliente: { usuario: { nombre: "Ana", apellido: "Pérez", email: "ana@mail.com" } },
        pasajeros: [pasajero(2, "Zoe Díaz", "2030-01-01"), pasajero(1, "Bruno Ríos", "2026-12-12")],
        permisos: [{ idpasajero: 1, nroPermiso: "PER-9", estadoTramite: "EMITIDO" }],
      },
      {
        nroReserva: "RES-2",
        estado: "CANCELADA",
        cantidadPasajeros: 3,
        reembolsos: [{ montoReembolsado: 100.5 }, { montoReembolsado: 50 }],
        cliente: { usuario: { nombre: "Luis", apellido: "Mora", email: "luis@mail.com" } },
        pasajeros: [pasajero(3, "Carla Sosa", "2030-01-01")],
        permisos: [],
      },
    ],
  };

  it("un renglón por pasajero, por nombre, con su reserva y su permiso", () => {
    const { pasajeros } = armarNomina(salida);
    expect(pasajeros.map((p) => p.nombreCompleto)).toEqual(["Bruno Ríos", "Zoe Díaz"]);
    expect(pasajeros[0]).toMatchObject({ nroReserva: "RES-1", titular: "Ana Pérez", nroPermiso: "PER-9", estadoPermiso: "EMITIDO" });
    expect(pasajeros[1]).toMatchObject({ nroPermiso: null, estadoPermiso: null });
  });

  it("marca el pasaporte que vence antes de que termine la salida", () => {
    const { pasajeros } = armarNomina(salida);
    expect(pasajeros.map((p) => p.pasaporteVenceAntes)).toEqual([true, false]);
  });

  it("las reservas canceladas no entran al manifiesto y se listan aparte con lo reintegrado", () => {
    const { pasajeros, canceladas } = armarNomina(salida);
    expect(pasajeros.some((p) => p.nroReserva === "RES-2")).toBe(false);
    expect(canceladas).toEqual([{ nroReserva: "RES-2", titular: "Luis Mora", emailTitular: "luis@mail.com", cantidadPasajeros: 3, reembolsado: 150.5 }]);
  });
});
