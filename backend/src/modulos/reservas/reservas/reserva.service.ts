import { fechaCorta } from "../../../shared/fechas";
import { ultimoDiaVenta, ventaAbierta } from "../../../shared/ventaAbierta";
import crypto from "crypto";
import { CustomError } from "../../../error/CustomError";
import { IPasarelaPagos } from "../../../integraciones/pasarela/pasarela.interface";
import { PasarelaMock } from "../../../integraciones/pasarela/pasarela.mock";
import { INotificador } from "../../../integraciones/notificador/notificador.interface";
import { obtenerNotificador } from "../../../integraciones/notificador/notificador.wiring";
import { definicionEfectiva, tarifaDeSalida } from "../../../shared/definicionPaquete";
import { CrearReservaDto } from "./reserva.dto";
import { HotelReserva, ReservaRepository } from "./reserva.repository";

// Tipo derivado del repositorio: el servicio no importa Prisma
type SalidaCompra = NonNullable<Awaited<ReturnType<ReservaRepository["obtenerSalidaParaCompra"]>>>;

const redondear2 = (n: number) => Math.round(n * 100) / 100;
const ALFABETO_LOCALIZADOR = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // 32 caracteres sin 0/O ni 1/I

/** Localizador corto tipo agencia/OTA (ej. RES-4829K7M): legible, fácil de dictar y sin caracteres ambiguos. */
export function generarCodigoReserva(): string {
  const bloqueNumerico = crypto.randomInt(1000, 10000);
  const bytes = crypto.randomBytes(3);
  const sufijo = Array.from(bytes, (b) => ALFABETO_LOCALIZADOR[b & 31]).join("");
  return `RES-${bloqueNumerico}${sufijo}`;
}

export class ReservaService {
  private repository = new ReservaRepository();
  private pasarela: IPasarelaPagos = new PasarelaMock();
  private notificador: INotificador = obtenerNotificador();

  // CU-30 Comprar un paquete completo
  async crearReserva(dto: CrearReservaDto, idusuario: number) {
    // 1. Quién compra: sale del token, nunca del body
    const cliente = await this.repository.obtenerClientePorUsuario(idusuario);
    if (!cliente || cliente.estado !== "ACTIVO") {
      throw CustomError.forbidden("Solo un cliente activo puede realizar reservas.");
    }

    // 2. Salida comprable
    const salida = await this.repository.obtenerSalidaParaCompra(dto.idsalida);
    if (!salida) throw CustomError.notFound("La salida no existe.");
    if (salida.estado !== "PUBLICADA") {
      throw CustomError.badRequest("La salida no está disponible para la venta.");
    }
    // B4: la venta termina sola diasCierreVenta días antes del inicio
    if (!ventaAbierta(salida)) {
      throw CustomError.badRequest(`La venta de esta salida cerró el ${fechaCorta(ultimoDiaVenta(salida))}.`);
    }

    const cantidad = dto.pasajeros.length;
    if (cantidad > salida.stockLocal) {
      throw CustomError.badRequest(`Solo quedan ${salida.stockLocal} lugares en esta salida.`);
    }

    // 3. Pasajeros: sin pasaportes repetidos y vigentes hasta el final del recorrido
    const pasaportesList = dto.pasajeros.map((p) => p.nroPasaporte.trim());
    const pasaportes = new Set(pasaportesList);
    if (pasaportes.size !== cantidad) {
      throw CustomError.badRequest("Hay pasajeros con el mismo número de pasaporte.");
    }
    
    // RES-03: No permitir que el mismo pasaporte ocupe dos lugares en la misma salida
    const reservasPrevias = (salida as any).reservas ?? [];
    const pasaportesExistentes = new Set<string>();
    for (const r of reservasPrevias) {
      for (const pj of r.pasajeros ?? []) {
        if (pj.pasajero?.nroPasaporte) {
          pasaportesExistentes.add(pj.pasajero.nroPasaporte);
        }
      }
    }

    // Traemos los datos de la BD de los pasajeros que ya viajaron con nosotros
    const pasajerosGuardados = await this.repository.buscarPasajerosPorPasaporte([...pasaportes]);
    const mapaGuardados = new Map(pasajerosGuardados.map(p => [p.nroPasaporte, p]));
    const normalizar = (nombre: string) => nombre.trim().toLowerCase();

    for (const p of dto.pasajeros) {
      const nroPasaporte = p.nroPasaporte.trim();

      if (pasaportesExistentes.has(nroPasaporte)) {
        throw CustomError.badRequest(
          `El pasaporte ${nroPasaporte} ya se encuentra registrado en esta salida.`
        );
      }

      const guardado = mapaGuardados.get(nroPasaporte);

      if (guardado) {
        // FIX RES-15: Si ya existe, validamos que el nombre coincida
        if (normalizar(p.nombreCompleto) !== normalizar(guardado.nombreCompleto)) {
          throw CustomError.conflict(
            `El pasaporte ${nroPasaporte} ya está registrado a nombre de otra persona.`
          );
        }

        // FIX RES-20: Permitir renovar el pasaporte si la fecha tipeada es más nueva
        const fechaTipeada = new Date(p.fechaVencimientoPasaporte);
        
        if (fechaTipeada <= guardado.fechaVencimientoPasaporte) {
          // Si la fecha tipeada es vieja o igual, pisamos el request con la de la BD 
          // para no corromper el historial por errores de tipeo.
          p.fechaVencimientoPasaporte = guardado.fechaVencimientoPasaporte.toISOString();
        }
        // La nacionalidad no cambia nunca desde una compra: el pasajero es compartido y la pisaba en reservas ajenas
        p.nacionalidad = guardado.nacionalidad;
        // Si fechaTipeada > guardado... lo dejamos intacto para que Prisma lo actualice (Renovación)
      }

      // FIX RES-18: Validamos que la fecha definitiva cubra todo el viaje, incluido el último día (misma regla que la pantalla)
      const fechaFinal = new Date(p.fechaVencimientoPasaporte);

      if (fechaFinal <= salida.fechaFin) {
        throw CustomError.badRequest(
          `El pasaporte de ${p.nombreCompleto} vence el ${fechaCorta(fechaFinal)} ` +
          `y tiene que vencer después del fin del recorrido (${fechaCorta(salida.fechaFin)}). ` +
          `La autoridad rechazará el permiso.`
        );
      }
    }

    // CAT-05: lo que se vendió es la definición de la salida (foto), no el paquete como esté hoy
    const definicion = definicionEfectiva(salida);

    // 4. El precio lo calcula el servidor
    const precio = this.calcularPrecio(salida, dto);
    const nroReserva = await this.nroReservaLibre();

    // 5. Reservar cupos y el hotel del grupo (atómico, 12.2). Si no alcanzan, se corta sin cobrar.
    const cupos = await this.repository.reservarCupos(dto.idsalida, cantidad);
    if (!cupos) {
      throw CustomError.badRequest("No hay lugares suficientes en la salida.");
    }
    const { hotel } = cupos;
    // Sin hotel: si el paquete no tiene noches no hay nada que gestionar; si las tiene (FA3), va a solicitud
    const sinNoches = definicion.nochesPrevias + definicion.nochesPosteriores === 0;
    const alojamientoReservado = hotel ? hotel.porStock : sinNoches;

    // 6. Cobrar. La pasarela se llama FUERA de la transacción de base de datos.
    let pago;
    try {
      pago = await this.pasarela.procesarPago({
        monto: precio.total,
        moneda: precio.moneda,
        tarjeta: dto.tarjeta,
        referenciaReserva: nroReserva,
      });
    } catch (error) {
      await this.liberarSinFallar(dto.idsalida, cantidad, hotel);
      throw CustomError.serviceUnavailable("No se pudo contactar a la pasarela de pagos. Reintentá más tarde.");
    }

    if (!pago.aprobado) {
      await this.liberarSinFallar(dto.idsalida, cantidad, hotel);
      this.notificador
        .enviarEmailRechazo(cliente.usuario.email, pago.mensaje)
        .catch((e) => console.error("Fallo al notificar el rechazo:", e));
      throw CustomError.badRequest(`Pago rechazado: ${pago.mensaje}`);
    }

    // 7. Pago aprobado: registrar la reserva completa en una sola transacción
    let reserva;
    try {
      reserva = await this.repository.confirmarReserva({
        idcliente: cliente.idcliente,
        idsalida: dto.idsalida,
        nroReserva,
        precioCongelado: precio.total,
        temporadaAplicada: precio.temporadaAplicada,
        precioPaquetePorPersona: precio.precioPaquetePorPersona,
        moneda: precio.moneda,
        diasMinimosReintegro: definicion.diasMinimosReintegro,
        condicionesComerciales: definicion.condiciones ?? "",
        medioPago: dto.medioPago,
        pasajeros: dto.pasajeros,
        // sin noches no hay alojamiento: ni confirmado ni pendiente
        estadoAlojamiento: sinNoches ? null : alojamientoReservado ? "CONFIRMADO" : "PENDIENTE",
        idalojamiento: hotel?.idservicio ?? null,
        // 12.2: con un hotel a solicitud, la solicitud va a ese hotel
        solicitud: alojamientoReservado
          ? undefined
          : {
              nroSolicitud: `SOL-${nroReserva}`,
              criterios:
                (hotel ? `Hotel: ${hotel.nombreServicio} | ` : "") +
                `Localidad: ${definicion.localidadGarantizada ?? "-"} | ` +
                `Categoría: ${definicion.categoriaGarantizada ?? "-"} | ` +
                `Habitación: ${definicion.tipoHabitacionGarantizada ?? "-"}`,
            },
      });
    } catch (error) {
      // Cobramos pero no pudimos registrar: se devuelven los cupos y se anula el cobro
      await this.liberarSinFallar(dto.idsalida, cantidad, hotel);
      console.error(
        `[CU-30] Pago aprobado (${pago.transaccionId}) sin reserva registrada para ${nroReserva}:`,
        error
      );
      const reembolsado = await this.reembolsarSinFallar(
        pago.transaccionId!, precio.total, dto.idsalida, nroReserva, cliente.usuario.email, error
      );
      // Un conflicto de negocio (la misma compra enviada dos veces, el pasaporte ya viaja) es 409, no un error del servidor
      if (error instanceof CustomError && error.statusCode < 500 && reembolsado) {
        throw CustomError.conflict(`${error.message} El cobro ${pago.transaccionId} fue anulado.`);
      }
      throw CustomError.internalServerError(
        reembolsado
          ? `No pudimos registrar la reserva. El cobro ${pago.transaccionId} fue anulado; podés reintentar la compra.`
          : `El pago fue aprobado pero no pudimos registrar la reserva. Contactanos con el código ${pago.transaccionId}.`
      );
    }

    // 8. Confirmación por email: si falla, la reserva sigue siendo válida
    this.notificador
      .enviarEmailConfirmacion(cliente.usuario.email, reserva.nroReserva, reserva.precioCongelado, precio.moneda)
      .catch((e) => console.error("Fallo al notificar la confirmación:", e));

    return {
      idreserva: reserva.idreserva,
      nroReserva: reserva.nroReserva,
      estado: reserva.estado,
      estadoAlojamiento: reserva.estadoAlojamiento,
      hotel: hotel && { idservicio: hotel.idservicio, nombreServicio: hotel.nombreServicio }, // 12.2
      cantidadPasajeros: reserva.cantidadPasajeros,
      precioCongelado: reserva.precioCongelado,
      moneda: precio.moneda,
      transaccionPasarela: pago.transaccionId,
    };
  }

  // 12.5: la tarifa congelada en la salida (las anteriores, la del paquete vivo) por la cantidad de pasajeros
  private calcularPrecio(salida: SalidaCompra, dto: CrearReservaDto) {
    const tarifa = tarifaDeSalida(salida, salida.paquete.tarifas);
    if (!tarifa) {
      throw CustomError.badRequest("El paquete no tiene una tarifa vigente para la fecha de la salida.");
    }

    // RES-07: se devuelve el desglose para congelarlo en la reserva
    return {
      total: redondear2(tarifa.monto * dto.pasajeros.length),
      moneda: tarifa.moneda,
      temporadaAplicada: tarifa.temporada,
      precioPaquetePorPersona: tarifa.monto,
    };
  }

  // La compensación nunca debe tapar el error original
  // El localizador es único y corto: se elige uno libre ANTES de cobrar, porque un choque al guardar llegaría con el pago hecho
  private async nroReservaLibre() {
    for (let intento = 0; intento < 5; intento++) {
      const nro = generarCodigoReserva();
      if (!(await this.repository.existeNroReserva(nro))) return nro;
    }
    throw CustomError.serviceUnavailable("No se pudo generar el número de reserva. Reintentá la compra.");
  }

  private async liberarSinFallar(idsalida: number, cantidad: number, hotel: HotelReserva | null) {
    try {
      await this.repository.liberarCupos(idsalida, cantidad, hotel);
    } catch (e) {
      console.error(`[CU-30] No se pudieron liberar los cupos de la salida ${idsalida}:`, e);
    }
  }

  // Compensación del cobro: si el reembolso no sale, queda registrado para reintentarlo a mano
  private async reembolsarSinFallar(
    transaccionId: string, monto: number, idsalida: number, nroReserva: string, email: string, causa: unknown
  ) {
    try {
      const r = await this.pasarela.reembolsar(transaccionId, monto);
      if (r.aprobado) return true;
      throw new Error(r.mensaje);
    } catch (e) {
      console.error(`[CU-30] Reembolso pendiente de ${transaccionId} (${nroReserva}):`, e);
      await this.repository
        .registrarReembolsoPendiente({ idsalida, email, transaccionId, monto, nroReserva, causa: String(causa), error: String(e) })
        .catch((e2) => console.error(`[CU-30] No se pudo registrar el reembolso pendiente de ${transaccionId}:`, e2));
      return false;
    }
  }
}