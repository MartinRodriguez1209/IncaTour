import { db } from "../../../config/postgresDatabase";
import { ESTADO_PERMISO, ESTADO_RESERVA, ESTADO_SALIDA, ESTADO_SOLICITUD, TIPO_SERVICIO } from "../../../shared/constantes";
import { devolverPlazas, recalcularEquipo } from "../../../shared/ocupacion.repository";

export class BajaPasajeroRepository {
  async findParaBajaPasajero(idreserva: number) {
    return db.reserva.findUnique({
      where: { idreserva },
      include: {
        cliente: { select: { idcliente: true, idusuario: true, usuario: { select: { email: true } } } },
        salida: { select: { idsalida: true, nroSalida: true, estado: true, fechaInicio: true } },
        pasajeros: {
          include: { pasajero: { select: { idpasajero: true, nombreCompleto: true, nroPasaporte: true } } },
        },
        pagos: true,
        reembolsos: { select: { montoReembolsado: true } },
        permisos: { select: { idpermisopasajero: true, idpasajero: true, estadoTramite: true } },
        solicitudes: { select: { idsolicitud: true, estado: true, cantidadPlazas: true } },
      },
    });
  }

  /**
   * Baja atómica de un único pasajero de una reserva grupal (cantidadPasajeros > 1).
   *  - Bloquea la salida (mismo orden Salida -> Reserva que CU-32 y CU-40) y devuelve "CAMBIO" si el permiso,
   *    el estado de la salida o la cantidad de pasajeros cambiaron en el medio.
   *  - Quita al pasajero de ReservaPasajero, resta 1 a cantidadPasajeros y ajusta precioCongelado.
   *  - Registra el Reembolso individual (100% o $0 según regla aplicable).
   *  - Si el pasajero tenía permiso emitido, solo ese permiso pasa a Perdido.
   *  - Repone 1 lugar en stockLocal / plazas de hotel (o descuenta 1 de la Solicitud) y recalcula el equipo.
   */
  async darDeBajaPasajero(p: {
    idreserva: number;
    idpasajero: number;
    idsalida: number;
    idusuario: number;
    motivo: string;
    montoReembolsado: number;
    condicionAplicada: string;
    cantidadPasajerosEsperada: number;
    nuevoPrecioCongelado: number;
    permisoEmitido: boolean;
    alojamientoPorStock: boolean;
    porSolicitudConfirmada?: boolean;
    idalojamiento: number | null;
    salidaEnVenta: boolean;
  }) {
    return db.$transaction(async (tx) => {
      const [salida] = await tx.$queryRaw<{ estado: string }[]>`
        SELECT estado FROM public."Salida" WHERE idsalida = ${p.idsalida} FOR UPDATE`;
      const reservaActual = await tx.reserva.findUnique({
        where: { idreserva: p.idreserva },
        select: { estado: true, cantidadPasajeros: true },
      });
      if (!reservaActual || reservaActual.estado !== ESTADO_RESERVA.CONFIRMADA) return null;

      const emitidos = await tx.permisoPasajero.count({
        where: { idreserva: p.idreserva, idpasajero: p.idpasajero, estadoTramite: ESTADO_PERMISO.EMITIDO },
      });
      if (
        emitidos > 0 !== p.permisoEmitido ||
        (salida?.estado === ESTADO_SALIDA.PUBLICADA) !== p.salidaEnVenta ||
        reservaActual.cantidadPasajeros !== p.cantidadPasajerosEsperada
      ) {
        return "CAMBIO" as const;
      }

      const borrado = await tx.reservaPasajero.deleteMany({
        where: {
          idreserva: p.idreserva,
          idpasajero: p.idpasajero,
          reserva: { estado: ESTADO_RESERVA.CONFIRMADA, cantidadPasajeros: { gt: 1 } },
        },
      });
      if (borrado.count === 0) return null;

      const actualizada = await tx.reserva.update({
        where: { idreserva: p.idreserva },
        data: {
          cantidadPasajeros: { decrement: 1 },
          precioCongelado: p.nuevoPrecioCongelado,
        },
        select: { cantidadPasajeros: true, precioCongelado: true },
      });

      await recalcularEquipo(tx, p.idsalida);

      const reembolso = await tx.reembolso.create({
        data: {
          idreserva: p.idreserva,
          idusuario: p.idusuario,
          montoReembolsado: p.montoReembolsado,
          motivo: p.motivo,
          condicionAplicada: p.condicionAplicada,
        },
      });

      if (p.permisoEmitido) {
        await tx.permisoPasajero.updateMany({
          where: { idreserva: p.idreserva, idpasajero: p.idpasajero, estadoTramite: ESTADO_PERMISO.EMITIDO },
          data: { estadoTramite: ESTADO_PERMISO.PERDIDO },
        });
      }

      await tx.solicitud.updateMany({
        where: {
          idreserva: p.idreserva,
          estado: { in: [ESTADO_SOLICITUD.PENDIENTE, ESTADO_SOLICITUD.CONFIRMADA] },
          cantidadPlazas: { gt: 1 },
        },
        data: { cantidadPlazas: { decrement: 1 } },
      });

      const reponerLugar = !p.permisoEmitido && p.salidaEnVenta;
      const reponerPlaza = p.alojamientoPorStock && p.salidaEnVenta;
      if (reponerLugar || reponerPlaza) {
        await tx.salida.update({
          where: { idsalida: p.idsalida },
          data: {
            ...(reponerLugar && { stockLocal: { increment: 1 } }),
            ...(reponerPlaza && { stockLocalAlojamiento: { increment: 1 } }),
          },
        });
      }
      // CAT-32: el hotel de bloqueo que aceptó la solicitud recupera la plaza del pasajero dado de baja.
      // Esas plazas se guardan con plazasLibres null (ver resolverComoAceptada); uno a solicitud queda en 0 y no se toca
      if (p.porSolicitudConfirmada && p.idalojamiento) {
        await tx.ocupacion.updateMany({
          where: { idsalida: p.idsalida, idservicio: p.idalojamiento, tipo: TIPO_SERVICIO.ALOJAMIENTO, cantidad: { gte: 1 } },
          data: { cantidad: { decrement: 1 } },
        });
      }
      if (reponerPlaza && p.idalojamiento) await devolverPlazas(tx, p.idsalida, p.idalojamiento, 1);
      if (p.alojamientoPorStock && !p.salidaEnVenta) {
        await tx.ocupacion.updateMany({
          where: { idsalida: p.idsalida, tipo: TIPO_SERVICIO.ALOJAMIENTO, ...(p.idalojamiento && { idservicio: p.idalojamiento }) },
          data: { cantidad: { decrement: 1 } },
        });
      }

      return {
        reembolso,
        cantidadPasajerosRestantes: actualizada.cantidadPasajeros,
        nuevoPrecioCongelado: actualizada.precioCongelado,
      };
    }, { maxWait: 10000, timeout: 15000 });
  }
}
