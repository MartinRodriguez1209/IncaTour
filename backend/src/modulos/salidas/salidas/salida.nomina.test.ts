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
        cliente: { usuario: { nombre: "Ana", apellido: "Pérez", email: "ana@mail.com" } },
        pasajeros: [pasajero(2, "Zoe Díaz", "2030-01-01"), pasajero(1, "Bruno Ríos", "2026-12-12")],
        permisos: [{ idpasajero: 1, nroPermiso: "PER-9", estadoTramite: "EMITIDO" }],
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
});
