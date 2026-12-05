import { ESTADO_RESERVA, redondear2 } from "../../../shared/constantes";
import { salidaRequierePermiso } from "../../../shared/definicionPaquete";
// Punto 6: quiénes viajan en una salida, para buscarlos y armar el manifiesto
export type SalidaConNomina = {
  idsalida: number;
  nroSalida: string;
  estado: string;
  idbloqueo?: string | null;
  definicionPaquete?: unknown;
  fechaInicio: Date;
  fechaFin: Date;
  paquete: { nombrePaquete: string; circuito?: { requierePermiso?: boolean } | null };
  reservas: {
    nroReserva: string;
    estado: string;
    cantidadPasajeros: number;
    reembolsos: { montoReembolsado: number }[];
    cliente: { usuario: { nombre: string; apellido: string; email: string } };
    pasajeros: {
      pasajero: { idpasajero: number; nombreCompleto: string; nroPasaporte: string; nacionalidad: string; fechaVencimientoPasaporte: Date };
    }[];
    permisos: { idpasajero: number; nroPermiso: string | null; estadoTramite: string }[];
  }[];
};

/** Un renglón por pasajero (de las reservas confirmadas), ordenado por nombre */
export function armarNomina(s: SalidaConNomina) {
  const titular = (r: SalidaConNomina["reservas"][number]) => `${r.cliente.usuario.nombre} ${r.cliente.usuario.apellido}`;
  const pasajeros = s.reservas
    .filter((r) => r.estado === ESTADO_RESERVA.CONFIRMADA)
    .flatMap((r) =>
      r.pasajeros.map(({ pasajero: p }) => {
        const permiso = r.permisos.find((x) => x.idpasajero === p.idpasajero);
        return {
          idpasajero: p.idpasajero,
          nombreCompleto: p.nombreCompleto,
          nroPasaporte: p.nroPasaporte,
          nacionalidad: p.nacionalidad,
          vencimientoPasaporte: p.fechaVencimientoPasaporte.toISOString(),
          // el pasaporte tiene que valer hasta que termina la salida
          pasaporteVenceAntes: p.fechaVencimientoPasaporte < s.fechaFin,
          nroReserva: r.nroReserva,
          titular: titular(r),
          emailTitular: r.cliente.usuario.email,
          nroPermiso: permiso?.nroPermiso ?? null,
          estadoPermiso: permiso?.estadoTramite ?? null,
        };
      })
    )
    .sort((a, b) => a.nombreCompleto.localeCompare(b.nombreCompleto, "es"));
  return {
    salida: {
      idsalida: s.idsalida,
      nroSalida: s.nroSalida,
      estado: s.estado,
      requierePermiso: salidaRequierePermiso(s),
      paquete: s.paquete.nombrePaquete,
      fechaInicio: s.fechaInicio.toISOString(),
      fechaFin: s.fechaFin.toISOString(),
    },
    pasajeros,
    // M1: las reservas que se dieron de baja, para poder verificar quién ya no viaja
    canceladas: s.reservas
      .filter((r) => r.estado === ESTADO_RESERVA.CANCELADA)
      .map((r) => ({
        nroReserva: r.nroReserva,
        titular: titular(r),
        emailTitular: r.cliente.usuario.email,
        cantidadPasajeros: r.cantidadPasajeros,
        reembolsado: redondear2(r.reembolsos.reduce((a, x) => a + x.montoReembolsado, 0)),
      })),
  };
}
