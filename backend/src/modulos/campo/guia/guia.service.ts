import { envs } from "../../../config/envs";
import { INotificador } from "../../../integraciones/notificador/notificador.interface";
import { obtenerNotificador } from "../../../integraciones/notificador/notificador.wiring";
import { CustomError } from "../../../error/CustomError";
import { fechaCorta, hoyUTC } from "../../../shared/fechas";
import { ESTADO_SALIDA, SALIDAS_NO_INICIADAS, TIPO_SERVICIO } from "../../../shared/constantes";
import { unaPorServicio } from "../../../shared/ocupacion";
import { DefinicionPaquete } from "../../../shared/definicionPaquete";
import { ESTADO_TRAMO, RegistrarAvanceDto, RegistrarIncidenteDto } from "./guia.dto";
import { GuiaRepository } from "./guia.repository";

// El guía carga la hora en HH:MM: el inicio se compara al minuto, si no la misma hora del inicio quedaba "anterior"
const alMinuto = (f: Date) => {
  const d = new Date(f);
  d.setSeconds(0, 0);
  return d;
};
const inicioAlMinuto = (s: { fechaHoraInicioReal: Date | null; fechaInicio: Date }) => alMinuto(s.fechaHoraInicioReal ?? s.fechaInicio);

export class GuiaService {
  private repository = new GuiaRepository();
  private notificador: INotificador = obtenerNotificador();

  // CU-48: consultarSalidasAsignadas (también es el punto de entrada de los CU-49 y CU-50)
  async consultarSalidasAsignadas(idusuario: number) {
    const idpersonal = await this.legajo(idusuario);
    const salidas = await this.repository.salidasAsignadas(idpersonal);
    return salidas.map((s) => ({
      idsalida: s.idsalida,
      nroSalida: s.nroSalida,
      paquete: s.paquete.nombrePaquete,
      circuito: s.paquete.circuito.nombreCircuito,
      fechaInicio: s.fechaInicio,
      fechaFin: s.fechaFin,
      estado: s.estado,
      pasajeros: s.reservas.reduce((total, r) => total + r.cantidadPasajeros, 0),
    }));
  }

  // CU-48: consultarDetalleSalida — itinerario tramo a tramo, nómina con contacto y equipamiento
  async consultarDetalleSalida(idusuario: number, idsalida: number) {
    const s = await this.salidaDelGuia(idusuario, idsalida);

    const { circuito } = s.paquete;
    return {
      salida: {
        idsalida: s.idsalida,
        nroSalida: s.nroSalida,
        paquete: s.paquete.nombrePaquete,
        circuito: circuito.nombreCircuito,
        duracionDias: circuito.duracionDias,
        fechaInicio: s.fechaInicio,
        fechaFin: s.fechaFin,
        estado: s.estado,
        fechaHoraInicioReal: s.fechaHoraInicioReal,
      },
      // B9: el horario del tren, de la copia del paquete (null en las salidas anteriores o sin tren)
      tren: trenDe(s.definicionPaquete as DefinicionPaquete | null),
      // Cada etapa con su último avance informado (CU-49), si lo hay
      itinerario: circuito.etapas.map((e) => {
        const ultimo = s.avances.find((a) => a.numeroOrden === e.numeroOrden);
        return {
          numeroOrden: e.numeroOrden,
          puntoInicio: e.puntoInicio,
          puntoFin: e.puntoFin,
          campamentoPrevisto: e.campamentoPrevisto,
          estadoTramo: ultimo?.estadoTramo ?? null,
          fechaHoraLlegada: ultimo?.fechaHoraLlegada ?? null,
        };
      }),
      // El contacto ante emergencias es el titular de la reserva: la base no guarda contacto por pasajero
      nomina: s.reservas.flatMap((r) =>
        r.pasajeros.map(({ pasajero: p }) => ({
          idpasajero: p.idpasajero,
          nombreCompleto: p.nombreCompleto,
          nroPasaporte: p.nroPasaporte,
          nacionalidad: p.nacionalidad,
          nroReserva: r.nroReserva,
          contacto: {
            titular: `${r.cliente.usuario.nombre} ${r.cliente.usuario.apellido}`,
            email: r.cliente.usuario.email,
          },
        }))
      ),
      // CU-50: los reportados por cualquier guía de la salida, desde cualquier dispositivo
      incidentes: s.incidentes.map((i) => ({
        idincidente: i.idincidente,
        tipoIncidente: i.tipoIncidente,
        nivelGravedad: i.nivelGravedad,
        descripcion: i.descripcion,
        fechaHoraReporte: i.fechaHoraReporte,
      })),
      personal: s.personalAsignado.map((a) => a.personal),
      // el hotel puede tener dos tramos (noches previas y posteriores): se lista una vez
      servicios: unaPorServicio(s.ocupaciones.filter((o) => o.tipo !== TIPO_SERVICIO.EQUIPAMIENTO)).map((x) => ({
        tipo: x.tipo,
        nombreServicio: x.servicio.nombreServicio,
      })),
      equipamiento: s.ocupaciones.filter((o) => o.tipo === TIPO_SERVICIO.EQUIPAMIENTO).map((e) => ({
        nombreServicio: e.servicio.nombreServicio,
        tipoEquipamiento: e.servicio.equipamiento?.tipoEquipamiento ?? null,
        cantidad: e.cantidad,
      })),
    };
  }

  // CU-49: iniciarSalida — el guía informa que el grupo partió. Recién ahí la salida está EN_CURSO
  async iniciarSalida(idusuario: number, idsalida: number) {
    const s = await this.salidaDelGuia(idusuario, idsalida);
    if (s.estado === ESTADO_SALIDA.EN_CURSO) {
      return { idsalida, estado: s.estado, fechaHoraInicioReal: s.fechaHoraInicioReal };
    }
    // Decisión 18: recién confirmada (CERRADA) tiene los permisos emitidos
    if (s.estado === ESTADO_SALIDA.PUBLICADA) throw CustomError.badRequest("La salida todavía no está confirmada por la agencia");
    if (!SALIDAS_NO_INICIADAS.includes(s.estado)) {
      throw CustomError.badRequest(`No se puede iniciar una salida ${s.estado}`);
    }
    if (s.fechaInicio > hoyUTC()) {
      throw CustomError.badRequest(
        `La salida empieza el ${fechaCorta(s.fechaInicio)}; todavía no se puede iniciar`
      );
    }
    const r = await this.repository.iniciarSalida(idsalida, new Date());
    // Otro cambio ganó en el medio (el admin la canceló o la reemplazó): no se informa "Salida iniciada"
    if (r.estado !== ESTADO_SALIDA.EN_CURSO) throw CustomError.conflict(`La salida ya no se puede iniciar: está ${r.estado}.`);
    return r;
  }

  // CU-49: registrarAvance — el guía informa la llegada al final de una etapa
  async registrarAvance(idusuario: number, idsalida: number, dto: RegistrarAvanceDto) {
    const s = await this.salidaDelGuia(idusuario, idsalida);
    this.exigirEnCurso(s.estado, "avances");

    // La etapa tiene que pertenecer al circuito del paquete de la salida (restricción del documento de la base)
    const { etapas } = s.paquete.circuito;
    const etapa = etapas.find((e) => e.numeroOrden === dto.numeroOrden);
    if (!etapa) throw CustomError.badRequest(`La etapa ${dto.numeroOrden} no pertenece al circuito de la salida`);

    // Las etapas se informan en orden: no se saltea ninguna ni se vuelve a una ya completada
    const ultima = s.ultimaEtapaAlcanzada ?? 0;
    if (dto.numeroOrden <= ultima) {
      throw CustomError.badRequest(`La etapa ${dto.numeroOrden} ya se informó como completada`);
    }
    if (dto.numeroOrden > ultima + 1) {
      throw CustomError.badRequest(`Antes hay que informar la etapa ${ultima + 1}`);
    }

    // CTA-15: un DEMORADO reenviado (la cola offline no recibió la respuesta) devuelve el que ya estaba, sin duplicarlo
    const ultimoDeLaEtapa = s.avances.find((a) => a.numeroOrden === dto.numeroOrden);
    if (
      dto.estadoTramo === ESTADO_TRAMO.DEMORADO &&
      ultimoDeLaEtapa?.estadoTramo === ESTADO_TRAMO.DEMORADO &&
      ultimoDeLaEtapa.fechaHoraLlegada?.getTime() === dto.fechaHoraLlegada.getTime()
    ) {
      return { avance: ultimoDeLaEtapa, salida: { idsalida, estado: s.estado, ultimaEtapaAlcanzada: s.ultimaEtapaAlcanzada } };
    }

    if (dto.fechaHoraLlegada > new Date()) throw CustomError.badRequest("La fecha y hora de llegada no puede ser futura");
    // Un COMPLETADO o un DEMORADO no puede quedar antes del último aviso de la misma etapa
    if (ultimoDeLaEtapa?.fechaHoraLlegada && dto.fechaHoraLlegada < alMinuto(ultimoDeLaEtapa.fechaHoraLlegada)) {
      throw CustomError.badRequest(`La llegada no puede ser anterior al último aviso de la etapa ${dto.numeroOrden}`);
    }
    if (dto.fechaHoraLlegada < inicioAlMinuto(s)) {
      throw CustomError.badRequest("La fecha y hora de llegada es anterior al inicio de la salida");
    }
    const anterior = s.avances.find((a) => a.numeroOrden === ultima && a.estadoTramo === ESTADO_TRAMO.COMPLETADO);
    if (anterior?.fechaHoraLlegada && dto.fechaHoraLlegada < alMinuto(anterior.fechaHoraLlegada)) {
      throw CustomError.badRequest(`La llegada no puede ser anterior a la de la etapa ${ultima}`);
    }

    // Paso 11: completar la última etapa finaliza la salida y guarda cuándo terminó
    const completa = dto.estadoTramo === ESTADO_TRAMO.COMPLETADO;
    const ultimaDelCircuito = Math.max(...etapas.map((e) => e.numeroOrden));
    const finaliza = completa && dto.numeroOrden === ultimaDelCircuito;

    const r = await this.repository.registrarAvance({
      idsalida,
      idcircuito: etapa.idcircuito,
      numeroOrden: dto.numeroOrden,
      estadoTramo: dto.estadoTramo,
      fechaHoraLlegada: dto.fechaHoraLlegada,
      ultimaEtapaAlcanzada: completa ? dto.numeroOrden : s.ultimaEtapaAlcanzada,
      ultimaEtapaLeida: s.ultimaEtapaAlcanzada,
      estadoSalida: finaliza ? ESTADO_SALIDA.FINALIZADA : ESTADO_SALIDA.EN_CURSO,
      fechaHoraFinReal: finaliza ? new Date() : null,
    });
    if (!r) throw CustomError.conflict("Otro avance de esta salida se registró al mismo tiempo; volvé a consultar la salida");

    // Salida finalizada: se invita a reseñar a cada cliente una sola vez. Si el mail falla, el avance ya quedó registrado
    if (finaliza) {
      for (const email of new Set(s.reservas.map((x) => x.cliente.usuario.email))) {
        this.notificador
          .enviarEmailInvitacionResenia(email, s.nroSalida, s.paquete.nombrePaquete)
          .catch((e) => console.error("Fallo al invitar a reseñar:", e));
      }
    }
    return r;
  }

  // CU-50 FA1: pasajeros de la salida, para elegir a los afectados
  async consultarPasajerosSalida(idusuario: number, idsalida: number) {
    const s = await this.salidaDelGuia(idusuario, idsalida);
    return s.reservas.flatMap((r) =>
      r.pasajeros.map(({ pasajero: p }) => ({ idpasajero: p.idpasajero, nombreCompleto: p.nombreCompleto, nroPasaporte: p.nroPasaporte }))
    );
  }

  // CU-50: confirmarRegistro — el guía informa un imprevisto de la salida
  async registrarIncidente(idusuario: number, idsalida: number, dto: RegistrarIncidenteDto) {
    const s = await this.salidaDelGuia(idusuario, idsalida);
    this.exigirEnCurso(s.estado, "incidentes");

    if (dto.fechaHoraOcurrencia > new Date()) {
      throw CustomError.badRequest("La fecha y hora del incidente no puede ser futura");
    }
    if (dto.fechaHoraOcurrencia < inicioAlMinuto(s)) {
      throw CustomError.badRequest("La fecha y hora del incidente es anterior al inicio de la salida");
    }

    // FA1: los afectados tienen que ser pasajeros de esta salida
    const nomina = new Set(s.reservas.flatMap((r) => r.pasajeros.map((rp) => rp.idpasajero)));
    const ajenos = dto.pasajerosAfectados.filter((id) => !nomina.has(id));
    if (ajenos.length) {
      throw CustomError.badRequest(`Estos pasajeros no viajan en la salida: ${ajenos.join(", ")}`);
    }

    // Paso 17: el incidente registrado es la alerta del panel del administrador (GET /api/incidentes)
    const { incidente, nuevo } = await this.repository.registrarIncidente({ idsalida, ...dto });

    // Si es crítico y no es un reenvío, se avisa por correo a la administración sin frenar la respuesta al guía
    if (dto.nivelGravedad === "CRITICO" && nuevo) {
      this.notificador
        .enviarEmailIncidenteCritico(envs.ADMIN_EMAIL, s.nroSalida, s.paquete.nombrePaquete, dto.tipoIncidente, dto.descripcion)
        .catch((e) => console.error("Fallo al enviar alerta de incidente crítico:", e));
    }

    return incidente;
  }

  // CU-50 paso 17: panel de alertas del administrador
  async listarIncidentes(filtros: { idsalida?: number; nivelGravedad?: string }) {
    return this.repository.listarIncidentes(filtros);
  }

  // Avances e incidentes son del recorrido: no hay recorrido antes de iniciar la salida ni después de finalizarla
  private exigirEnCurso(estado: string, que: string) {
    if (SALIDAS_NO_INICIADAS.includes(estado)) {
      throw CustomError.badRequest(`Primero hay que iniciar la salida para registrar ${que}`);
    }
    if (estado !== ESTADO_SALIDA.EN_CURSO) {
      throw CustomError.badRequest(`No se pueden registrar ${que} en una salida ${estado}`);
    }
  }

  // La salida, solo si el guía del token está asignado a ella
  private async salidaDelGuia(idusuario: number, idsalida: number) {
    const idpersonal = await this.legajo(idusuario);
    const s = await this.repository.detalleSalida(idsalida);
    if (!s) throw CustomError.notFound("La salida no existe");
    if (!s.personalAsignado.some((a) => a.idpersonal === idpersonal)) {
      throw CustomError.forbidden("No estás asignado a esta salida");
    }
    return s;
  }

  private async legajo(idusuario: number) {
    const idpersonal = await this.repository.idPersonalDelUsuario(idusuario);
    if (!idpersonal) throw CustomError.forbidden("La cuenta no está vinculada a un guía");
    return idpersonal;
  }
}

const trenDe = (d: DefinicionPaquete | null) => {
  const t = d?.servicios.find((x) => x.tren);
  return t?.tren ? { nombreServicio: t.nombreServicio, horarioSalida: t.tren.horarioSalida, horarioLlegada: t.tren.horarioLlegada } : null;
};
