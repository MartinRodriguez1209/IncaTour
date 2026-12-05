import { hoyUTC } from "../../../shared/fechas";
import { CustomError } from "../../../error/CustomError";
import { INotificador } from "../../../integraciones/notificador/notificador.interface";
import { obtenerNotificador } from "../../../integraciones/notificador/notificador.wiring";
import {
  ESTADO_ALOJAMIENTO,
  ESTADO_PERMISO,
  ESTADO_RESERVA,
  ESTADO_SALIDA,
  ESTADO_SOLICITUD,
  redondear2,
} from "../../../shared/constantes";
import { CancelarReservaDto } from "./gestion-reserva.dto";
import { UsuarioAutenticado } from "./gestion-reserva.service";
import { BajaPasajeroRepository } from "./baja-pasajero.repository";
import { calcularReintegro } from "./reintegro";

const sumar = (valores: number[]) => redondear2(valores.reduce((a, b) => a + b, 0));

export class BajaPasajeroService {
  private repository = new BajaPasajeroRepository();
  private notificador: INotificador = obtenerNotificador();

  async solicitarBajaPasajero(idreserva: number, idpasajero: number, usuario: UsuarioAutenticado) {
    const ev = await this.evaluarBaja(idreserva, idpasajero, usuario);
    return {
      idreserva,
      nroReserva: ev.reserva.nroReserva,
      pasajero: ev.pasajero,
      cantidadPasajerosActual: ev.reserva.cantidadPasajeros,
      cantidadPasajerosRestantes: ev.reserva.cantidadPasajeros - 1,
      importePasajero: ev.importePasajero,
      montoAReintegrar: ev.montoAReintegrar,
      nuevoPrecioCongelado: ev.nuevoPrecioCongelado,
      condicionAplicada: ev.condicionAplicada,
      permisoEmitido: ev.permisoEmitido,
      lugarVuelveALaVenta: ev.lugarVuelveALaVenta,
      advertencia: ev.permisoEmitido
        ? `El permiso de ${ev.pasajero.nombreCompleto} ya fue emitido ante la autoridad (es nominal e intransferible). El reintegro es de $${ev.montoAReintegrar} y su lugar no vuelve a la venta.`
        : null,
    };
  }

  async confirmarBajaPasajero(
    idreserva: number,
    idpasajero: number,
    dto: CancelarReservaDto,
    usuario: UsuarioAutenticado
  ) {
    let ev = await this.evaluarBaja(idreserva, idpasajero, usuario);
    let resultado = await this.ejecutarBaja(idreserva, idpasajero, dto, usuario, ev);
    if (resultado === "CAMBIO") {
      ev = await this.evaluarBaja(idreserva, idpasajero, usuario);
      resultado = await this.ejecutarBaja(idreserva, idpasajero, dto, usuario, ev);
    }
    if (resultado === "CAMBIO") {
      throw CustomError.conflict("La reserva cambió mientras se procesaba la baja. Volvé a consultar la liquidación.");
    }
    if (!resultado) {
      throw CustomError.conflict("El pasajero ya había sido dado de baja o la reserva fue cancelada.");
    }

    this.notificador
      .enviarEmailBajaPasajero(
        ev.reserva.cliente.usuario.email,
        ev.reserva.nroReserva,
        ev.pasajero.nombreCompleto,
        ev.montoAReintegrar,
        dto.motivo
      )
      .catch((e) => console.error("[BajaPasajero] No se pudo enviar la constancia de baja:", e));

    return {
      idreserva,
      nroReserva: ev.reserva.nroReserva,
      estado: ESTADO_RESERVA.CONFIRMADA,
      pasajeroDadoDeBaja: ev.pasajero,
      cantidadPasajerosRestantes: resultado.cantidadPasajerosRestantes,
      nuevoPrecioCongelado: resultado.nuevoPrecioCongelado,
      reembolso: {
        idreembolso: resultado.reembolso.idreembolso,
        montoReembolsado: resultado.reembolso.montoReembolsado,
        motivo: resultado.reembolso.motivo,
        condicionAplicada: resultado.reembolso.condicionAplicada,
        fechaReembolso: resultado.reembolso.fechaReembolso,
        nota: "La acreditación del dinero se ejecuta por fuera del sistema.",
      },
      lugarVuelveALaVenta: ev.lugarVuelveALaVenta,
    };
  }

  private ejecutarBaja(
    idreserva: number,
    idpasajero: number,
    dto: CancelarReservaDto,
    usuario: UsuarioAutenticado,
    ev: Awaited<ReturnType<BajaPasajeroService["evaluarBaja"]>>
  ) {
    const encabezado = `Baja de pasajero ${ev.pasajero.nombreCompleto} (${ev.pasajero.nroPasaporte})`;
    const motivo = dto.motivo ? `${encabezado}: ${dto.motivo}` : encabezado;

    return this.repository.darDeBajaPasajero({
      idreserva,
      idpasajero,
      idsalida: ev.reserva.salida.idsalida,
      idusuario: usuario.idusuario,
      motivo,
      montoReembolsado: ev.montoAReintegrar,
      condicionAplicada: ev.condicionAplicada,
      cantidadPasajerosEsperada: ev.reserva.cantidadPasajeros,
      nuevoPrecioCongelado: ev.nuevoPrecioCongelado,
      permisoEmitido: ev.permisoEmitido,
      alojamientoPorStock: ev.alojamientoPorStock,
      porSolicitudConfirmada: ev.reserva.solicitudes.some((s) => s.estado === ESTADO_SOLICITUD.CONFIRMADA),
      idalojamiento: ev.reserva.idalojamiento,
      salidaEnVenta: ev.salidaEnVenta,
    });
  }

  private async evaluarBaja(idreserva: number, idpasajero: number, usuario: UsuarioAutenticado) {
    const reserva = await this.repository.findParaBajaPasajero(idreserva);
    if (!reserva) throw CustomError.notFound(`No se encontró la reserva con ID ${idreserva}.`);
    this.verificarAcceso(reserva.cliente.idusuario, usuario);

    if (reserva.estado !== ESTADO_RESERVA.CONFIRMADA) {
      throw CustomError.badRequest("Solo se pueden dar de baja pasajeros de reservas en estado Confirmada.");
    }

    const salidaIniciada =
      reserva.salida.fechaInicio <= hoyUTC() ||
      ["EN_CURSO", "FINALIZADA", "CANCELADA"].includes(reserva.salida.estado);
    if (salidaIniciada) {
      throw CustomError.badRequest("Las salidas en curso o finalizadas no admiten cancelaciones.");
    }

    const vinculo = reserva.pasajeros.find((rp) => rp.pasajero.idpasajero === idpasajero);
    if (!vinculo) {
      throw CustomError.notFound("El pasajero no pertenece a esta reserva o ya fue dado de baja.");
    }

    if (reserva.cantidadPasajeros <= 1 || reserva.pasajeros.length <= 1) {
      throw CustomError.badRequest(
        "La reserva tiene un único pasajero: para darlo de baja cancelá la reserva completa."
      );
    }

    const permisoEmitido = reserva.permisos.some(
      (p) => p.idpasajero === idpasajero && p.estadoTramite === ESTADO_PERMISO.EMITIDO
    );

    const precioBaseUnitario =
      reserva.precioPaquetePorPersona != null
        ? reserva.precioPaquetePorPersona
        : redondear2(reserva.precioCongelado / reserva.cantidadPasajeros);
    const abonadoNeto = redondear2(
      Math.max(
        0,
        sumar(reserva.pagos.map((p) => p.monto)) -
          sumar((reserva.reembolsos ?? []).map((r) => r.montoReembolsado))
      )
    );
    const importePasajero = redondear2(Math.min(precioBaseUnitario, abonadoNeto));

    const { monto: montoAReintegrar, condicionAplicada } = calcularReintegro({
      abonado: importePasajero,
      rol: usuario.rol,
      permisosEmitidos: permisoEmitido,
      diasMinimos: reserva.diasMinimosReintegro,
      fechaInicio: reserva.salida.fechaInicio,
      ahora: new Date(),
    });

    const nuevoPrecioCongelado = redondear2(Math.max(0, reserva.precioCongelado - precioBaseUnitario));

    const alojamientoPorStock =
      reserva.idalojamiento != null &&
      reserva.estadoAlojamiento === ESTADO_ALOJAMIENTO.CONFIRMADO &&
      !reserva.solicitudes.some((s) => s.estado === ESTADO_SOLICITUD.CONFIRMADA);

    const salidaEnVenta = reserva.salida.estado === ESTADO_SALIDA.PUBLICADA;
    const lugarVuelveALaVenta = !permisoEmitido && salidaEnVenta;

    return {
      reserva,
      pasajero: vinculo.pasajero,
      permisoEmitido,
      importePasajero,
      montoAReintegrar,
      nuevoPrecioCongelado,
      condicionAplicada,
      alojamientoPorStock,
      salidaEnVenta,
      lugarVuelveALaVenta,
    };
  }

  private verificarAcceso(idusuarioTitular: number, usuario: UsuarioAutenticado) {
    if (usuario.rol === "ADMIN") return;
    if (usuario.rol === "CLIENTE" && idusuarioTitular === usuario.idusuario) return;
    throw CustomError.forbidden("No tenés permiso para acceder a esta reserva.");
  }
}
