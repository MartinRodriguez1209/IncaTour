import { CustomError } from "../../../error/CustomError";
import { ESTADO_ALOJAMIENTO, ESTADO_SALIDA, MODALIDAD_BLOQUEO_PLAZAS, SALIDAS_NO_INICIADAS, TIPO_SERVICIO } from "../../../shared/constantes";
import { fechaCorta, hoyUTC } from "../../../shared/fechas";
import { noAptos } from "../../../shared/aptitud";
import { unaPorServicio } from "../../../shared/ocupacion";
import { datosVenta } from "../../../shared/ventaAbierta";
import { salidaRequierePermiso } from "../../../shared/definicionPaquete";
import { PermisoEmitido, PermisoRechazado, TitularPermiso } from "../../../integraciones/autoridad/autoridad.interface";
import { obtenerAutoridad } from "../autoridad.wiring";
import { calcularDotacion } from "../salidas/salida.dotacion";
import { SalidaRepository } from "../salidas/salida.repository";
import { revisarRecursos } from "../salidas/salida.service";
import { ROL_GUIA, ROL_PORTEADOR } from "../../cuentas/personal/personal.dto";
import { AsignacionRepository, SalidaParaAsignar } from "./asignacion.repository";

/**
 * CU-40 "Confirmar salida" (B4, decisiones 4 y 15): todo llegó asignado al crear la salida (CU-36) y el equipo lo ocupa
 * cada compra. Acá se revisa, se emiten los permisos de la nómina y la salida pasa a CERRADA. No asigna nada.
 */
export class AsignacionService {
  private repository = new AsignacionRepository();
  private salidas = new SalidaRepository();

  // CU-40 pasos 2 y 3: panel de control. Funciona en cualquier momento antes del inicio
  async obtenerPanelAsignacion(idsalida: number) {
    const c = await this.prepararConfirmacion(idsalida);
    const { salida, venta, vendidos, dotacion, recursos } = c;
    const ocupacion = (tipo: string) => unaPorServicio(salida.ocupaciones.filter((o) => o.tipo === tipo));
    // 12.2: los pasajeros que la compra o la resolución de solicitudes (CU-34) mandó a cada hotel
    const alojamientos = ocupacion(TIPO_SERVICIO.ALOJAMIENTO).map((o) => ({
      idservicio: o.idservicio,
      nombreServicio: o.servicio.nombreServicio,
      modalidadConfirmacion: o.servicio.alojamiento?.modalidadConfirmacion ?? null,
      pasajeros: salida.reservas.filter((r) => r.idalojamiento === o.idservicio).reduce((t, r) => t + r.pasajeros.length, 0),
    }));
    const algunHotelConPasajeros = alojamientos.some((h) => h.pasajeros > 0);
    const hoteles = algunHotelConPasajeros
      ? alojamientos.filter((h) => h.pasajeros > 0 || h.modalidadConfirmacion === MODALIDAD_BLOQUEO_PLAZAS)
      : alojamientos;
    return {
      salida: {
        idsalida, nroSalida: salida.nroSalida, fechaInicio: salida.fechaInicio, fechaFin: salida.fechaFin, estado: salida.estado,
        ultimoDiaVenta: venta.ultimoDiaVenta, ventaAbierta: venta.ventaAbierta,
        requierePermiso: c.requierePermiso,
      },
      requierePermiso: c.requierePermiso,
      puedeConfirmar: c.motivoNoConfirmable === null,
      motivoNoConfirmable: c.motivoNoConfirmable,
      pasajerosConfirmados: vendidos,
      dotacionRequerida: dotacion,
      personal: recursos.personal.map((p) => ({ idpersonal: p.idpersonal, nombreCompleto: p.nombreCompleto, rol: p.rol, apto: !p.motivo, motivo: p.motivo })),
      porteadoresSobrantes: cuantosPorteadoresSobran(salida, dotacion.porteadores), // el admin elige cuáles se desasignan al confirmar
      porteadoresSugeridosALiberar: await this.sugerirPorteadoresALiberar(salida, dotacion.porteadores),
      hoteles,
      transporte: recursos.transporte,
      equipo: recursos.equipos.map((e) => {
        const oc = salida.ocupaciones.find((o) => o.idservicio === e.idservicio);
        return {
          idservicio: e.idservicio,
          idproveedor: oc?.servicio.idproveedor ?? null,
          nombreProveedor: oc?.servicio.proveedor?.razonSocial ?? null,
          nombreServicio: e.nombreServicio,
          tipoEquipamiento: oc?.servicio.equipamiento?.tipoEquipamiento ?? null,
          cantidad: e.cantidad,
          cadaPasajeros: e.cadaPasajeros, // null = fija por salida
          necesita: e.necesita,
          ocupado: e.ocupado,
          falta: e.falta,
          fechaFalta: e.falta > 0 ? e.fechaFalta : null,
        };
      }),
      reservasSinAlojamiento: c.pendientes,
      faltantes: c.faltantes,
      bloqueoInicial: c.bloqueoInicial,
      lugaresSobrantes: c.sobrantes,
    };
  }

  // CU-40 pasos 4 a 15: confirmar (body vacío, decisión 15). personalIds: solo para una salida sin personal (anterior a la etapa 3)
  // porteadoresALiberar: los que el admin elige quitar cuando sobran para lo vendido (decisión 5)
  async confirmarAsignacion(idsalida: number, personalIds?: number[], porteadoresALiberar?: number[]) {
    if (personalIds) await this.asignarPersonalFaltante(idsalida, personalIds);
    const { salida, requierePermiso, sobrantes, dotacion, motivoNoConfirmable, bloqueaPorRecursos, pendientes, faltantes } = await this.prepararConfirmacion(idsalida);
    if (motivoNoConfirmable) {
      // Los alojamientos pendientes y los faltantes son 409, con el detalle para el panel
      throw bloqueaPorRecursos ? CustomError.conflict(motivoNoConfirmable, { reservasSinAlojamiento: pendientes, faltantes }) : CustomError.badRequest(motivoNoConfirmable);
    }

    const quitados = porteadoresALiberar
      ? elegirPorteadoresALiberar(salida, dotacion.porteadores, porteadoresALiberar)
      : await this.sugerirPorteadoresALiberar(salida, dotacion.porteadores);

    // Circuitos de acceso libre (sin permiso nominal): se cierra la venta, se liberan porteadores y plazas de hotel sobrantes
    if (!requierePermiso) {
      const salidaActualizada = await this.repository.confirmar({
        salida,
        permisos: [],
        rechazados: [],
        lugaresPorLiberar: 0,
        porteadoresQuitados: quitados,
        reservaDePasajero: new Map(),
      });
      return {
        salida: salidaActualizada,
        requierePermiso: false,
        permisosEmitidos: 0,
        porteadoresLiberados: quitados.length,
        rechazados: [],
        lugaresLiberados: 0,
      };
    }

    // SAL-21 (RF-47): el pasajero vencido no va a la autoridad; queda rechazado y el resto sigue.
    // El personal vencido ya frenó la confirmación como no apto (12.3)
    // Los porteadores se asignaron por el máximo (decisión 5): los que sobran para los vendidos se desasignan,
    // no llevan permiso y su lugar se libera con los sobrantes. Quiénes, lo elige el admin
    const nominaCompleta = armarNomina(salida, salida.personalAsignado.filter((a) => !quitados.includes(a.idpersonal)).map((a) => a.personal));
    const vencidos = nominaCompleta.filter((t) => t.fechaVencimientoPasaporte <= salida.fechaFin);
    const nomina = nominaCompleta.filter((t) => !vencidos.includes(t));

    // Paso 14: emisión nominal. Va antes de la transacción porque es un servicio externo
    const autoridad = obtenerAutoridad();
    let permisos: PermisoEmitido[];
    let rechazados: PermisoRechazado[];
    try {
      ({ emitidos: permisos, rechazados } = await autoridad.solicitarEmisionNominal(salida.idbloqueo!, nomina));
    } catch {
      throw CustomError.serviceUnavailable("No fue posible emitir los permisos ante la autoridad. Reintentá más tarde");
    }
    rechazados = [...vencidos.map((t) => ({ titular: { tipo: t.tipo, id: t.id }, motivo: MOTIVO_PASAPORTE_VENCIDO })), ...rechazados];

    // Si algo falla después de emitir, los permisos emitidos se dan de baja
    const darDeBajaEmitidos = () =>
      Promise.all(
        permisos.map((p) =>
          autoridad
            .darDeBajaPermiso(salida.idbloqueo!, p.nroPermiso)
            .catch((e) => console.error(`Compensación fallida: el permiso ${p.nroPermiso} quedó emitido`, e))
        )
      );

    // RF-47: los rechazados no ocupan lugar. Se liberan los de pasajeros junto con los sobrantes; los del personal
    // quedan reservados para su reemplazo (CU-38), que pide ahí un permiso nuevo
    const lugaresALiberar = sobrantes + quitados.length + rechazados.filter((r) => r.titular.tipo === "PASAJERO").length;
    let salidaActualizada;
    try {
      salidaActualizada = await this.repository.confirmar({
        salida,
        permisos,
        rechazados,
        lugaresPorLiberar: lugaresALiberar,
        porteadoresQuitados: quitados,
        reservaDePasajero: new Map(
          salida.reservas.flatMap((r) => r.pasajeros.map((rp) => [rp.idpasajero, r.idreserva] as [number, number]))
        ),
      });
    } catch (error) {
      await darDeBajaEmitidos();
      throw error;
    }

    // Paso 12: liberar los lugares sobrantes. La salida ya quedó bien, así que si la autoridad
    // falla acá no se deshace nada: la cantidad queda guardada y se reintenta con liberarSobrantes
    const sobrantesLiberados = lugaresALiberar === 0 || (await this.liberar(salida.idbloqueo!, idsalida, lugaresALiberar));

    return {
      salida: salidaActualizada,
      requierePermiso: true,
      permisosEmitidos: permisos.length,
      porteadoresLiberados: quitados.length,
      rechazados: rechazados.map((r) => ({
        tipo: r.titular.tipo,
        id: r.titular.id,
        nombreCompleto: nominaCompleta.find((n) => n.tipo === r.titular.tipo && n.id === r.titular.id)?.nombreCompleto ?? `#${r.titular.id}`,
        motivo: r.motivo,
      })),
      lugaresLiberados: sobrantesLiberados ? lugaresALiberar : 0,
      ...(!sobrantesLiberados && {
        advertencia: `La salida se confirmó, pero no se pudieron liberar ${lugaresALiberar} lugares sobrantes ante la autoridad. Reintentá con POST /api/salidas/${idsalida}/asignacion/liberar-sobrantes`,
      }),
    };
  }

  // CU-40 paso 12, reintento (SAL-09): libera los sobrantes que quedaron pendientes. Idempotente
  async liberarSobrantes(idsalida: number) {
    const salida = await this.repository.buscarSalida(idsalida);
    if (!salida) throw CustomError.notFound("La salida no existe");
    if (salida.estado !== "CERRADA" || !salida.idbloqueo) {
      throw CustomError.badRequest("La salida no tiene lugares sobrantes por liberar");
    }
    const n = salida.lugaresPorLiberar;
    if (n > 0 && !(await this.liberar(salida.idbloqueo, idsalida, n))) {
      throw CustomError.serviceUnavailable("No fue posible liberar los lugares ante la autoridad. Reintentá más tarde");
    }
    return { lugaresLiberados: n };
  }

  /**
   * Las salidas creadas antes de la etapa 3 no tienen personal y CU-40 ya no asigna: se les asigna acá, con los controles
   * del alta (apto hasta el fin y libre en esas fechas). La dotación la controla la confirmación que sigue, por los vendidos.
   * Queda asignado aunque la confirmación se frene después por otro faltante.
   */
  private async asignarPersonalFaltante(idsalida: number, personalIds: number[]) {
    const salida = await this.repository.buscarSalida(idsalida);
    if (!salida) throw CustomError.notFound("La salida no existe");
    if (salida.personalAsignado.length) {
      throw CustomError.badRequest("La salida ya tiene personal: personalIds es solo para una salida sin personal. Se cambia con los reemplazos");
    }
    const rechazados = noAptos(personalIds, await this.repository.buscarPersonal(personalIds), salida.fechaFin);
    if (rechazados.length) throw CustomError.badRequest(rechazados.join(". "));
    await this.repository.asignarPersonal(salida, personalIds);
  }

  /** Si el admin no elige, se liberan los que más salidas tienen ese mes: así no quedan afuera siempre los mismos. */
  private async sugerirPorteadoresALiberar(salida: SalidaParaAsignar, necesarios: number) {
    const sobran = cuantosPorteadoresSobran(salida, necesarios);
    if (!sobran) return [];
    const asignados = porteadoresDe(salida);
    const delMes = await this.repository.salidasEnElMes(asignados, salida.fechaInicio);
    return [...asignados].sort((a, b) => (delMes.get(b) ?? 0) - (delMes.get(a) ?? 0) || a - b).slice(0, sobran);
  }

  // true si quedaron liberados (o si otro pedido ya los tomó); false si la autoridad falló
  private async liberar(idbloqueo: string, idsalida: number, n: number) {
    if (!(await this.repository.tomarSobrantes(idsalida, n))) return true;
    try {
      await obtenerAutoridad().liberarLugaresSobrantes(idbloqueo, n);
      return true;
    } catch (e) {
      console.error(`No se pudieron liberar ${n} lugares del bloqueo ${idbloqueo}`, e);
      // Limitación: si la base también falla acá, la cantidad se pierde y solo queda el log
      await this.repository.devolverSobrantes(idsalida, n).catch((e2) => console.error("No se pudo volver a marcar los sobrantes pendientes", e2));
      return false;
    }
  }

  // Precondiciones, FA5, faltantes (B4, 12.3) y cálculos compartidos por el panel y la confirmación
  private async prepararConfirmacion(idsalida: number) {
    const salida = await this.repository.buscarSalida(idsalida);
    if (!salida) throw CustomError.notFound("La salida no existe");
    const hoy = hoyUTC();
    if (!SALIDAS_NO_INICIADAS.includes(salida.estado) || salida.fechaInicio <= hoy) {
      throw CustomError.badRequest("No se puede confirmar una salida que ya inició o no está activa");
    }
    const requierePermiso = salidaRequierePermiso(salida);
    if (requierePermiso && !salida.idbloqueo) {
      throw CustomError.badRequest("La salida no tiene un bloqueo de cupo ante la autoridad");
    }

    const vendidos = salida.reservas.reduce((total, r) => total + r.pasajeros.length, 0);
    const { circuito } = salida.paquete;
    const dotacion = calcularDotacion(circuito.minimoGuias, circuito.parametrosPorteadores, vendidos);
    if (!dotacion) throw CustomError.badRequest("El circuito no tiene cargados sus parámetros de dotación");

    const recursos = revisarRecursos(salida, await this.salidas.cargarEquipoDe([salida]), vendidos);
    const guias = recursos.personal.filter((p) => p.rol === ROL_GUIA).length;
    const porteadores = recursos.personal.length - guias;
    const faltantes = [
      ...recursos.faltas,
      ...recursos.noAptos,
      ...(!recursos.personal.length
        ? [`Sin personal asignado: la salida necesita al menos ${dotacion.guias} guías y ${dotacion.porteadores} porteadores (se eligen al confirmar)`]
        : guias < dotacion.guias || porteadores < dotacion.porteadores
          ? [`La salida necesita al menos ${dotacion.guias} guías y ${dotacion.porteadores} porteadores (tiene ${guias} y ${porteadores})`]
          : []),
    ];
    // FA5: no se confirma con alojamientos sin confirmar (se resuelven con el CU-34)
    const pendientes = salida.reservas.filter((r) => r.estadoAlojamiento === ESTADO_ALOJAMIENTO.PENDIENTE).map((r) => r.nroReserva);

    const venta = datosVenta(salida, hoy);
    const bloqueaPorRecursos = salida.estado !== ESTADO_SALIDA.CERRADA && !venta.ventaAbierta && vendidos > 0;
    const motivoNoConfirmable =
      salida.estado === ESTADO_SALIDA.CERRADA ? "La salida ya está confirmada"
      : venta.ventaAbierta ? `La venta sigue abierta hasta el ${fechaCorta(new Date(venta.ultimoDiaVenta))}: la salida se confirma después del corte`
      : vendidos === 0 ? "La salida no tiene pasajeros confirmados: corresponde cancelarla"
      : pendientes.length ? `No se puede confirmar: hay alojamientos sin confirmar en las reservas ${pendientes.join(", ")}`
      : faltantes.length ? `Falta resolver antes de confirmar: ${faltantes.join(". ")}`
      : null;

    // El cupo ante la autoridad se pidió por el máximo más el personal (decisión 5). CU-38 reemplaza uno por uno,
    // así que lo que sobra son los lugares de pasajeros sin vender
    const bloqueoInicial = requierePermiso ? salida.tamanoMaximo + recursos.personal.length : 0;
    const sobrantes = requierePermiso ? Math.max(0, salida.tamanoMaximo - vendidos) : 0;

    return { salida, requierePermiso, venta, vendidos, dotacion, recursos, faltantes, pendientes, motivoNoConfirmable, bloqueaPorRecursos, bloqueoInicial, sobrantes };
  }
}

const porteadoresDe = (salida: SalidaParaAsignar) =>
  salida.personalAsignado.filter((a) => a.personal.rol === ROL_PORTEADOR).map((a) => a.idpersonal);
const cuantosPorteadoresSobran = (salida: SalidaParaAsignar, necesarios: number) => Math.max(0, porteadoresDe(salida).length - necesarios);

/** Los porteadores que el admin eligió liberar: tienen que ser de la salida y exactamente los que sobran. */
function elegirPorteadoresALiberar(salida: SalidaParaAsignar, necesarios: number, elegidos: number[] = []) {
  const sobran = cuantosPorteadoresSobran(salida, necesarios);
  const asignados = porteadoresDe(salida);
  if (elegidos.some((id) => !asignados.includes(id))) {
    throw CustomError.badRequest("Solo se pueden liberar porteadores asignados a esta salida");
  }
  if (elegidos.length !== sobran) {
    throw CustomError.badRequest(
      sobran === 0
        ? "No sobran porteadores para lo vendido: no hay que liberar ninguno"
        : `Sobran ${sobran} ${sobran === 1 ? "porteador" : "porteadores"} para lo vendido: elegí ${sobran === 1 ? "cuál se libera" : "cuáles se liberan"}`
    );
  }
  return elegidos;
}

// Nómina completa (paso 14): pasajeros de las reservas confirmadas y personal asignado
const MOTIVO_PASAPORTE_VENCIDO = "Pasaporte vence antes de finalizar el recorrido";

const armarNomina = (
  salida: SalidaParaAsignar,
  personal: { idpersonal: number; nombreCompleto: string; nacionalidad: string; nroPasaporte: string; fechaVencimientoPasaporte: Date }[]
): TitularPermiso[] => [
  ...salida.reservas.flatMap((r) =>
    r.pasajeros.map(({ pasajero: p }) => ({
      tipo: "PASAJERO" as const,
      id: p.idpasajero,
      nombreCompleto: p.nombreCompleto,
      nacionalidad: p.nacionalidad,
      nroPasaporte: p.nroPasaporte,
      fechaVencimientoPasaporte: p.fechaVencimientoPasaporte,
    }))
  ),
  ...personal.map((p) => ({
    tipo: "PERSONAL" as const,
    id: p.idpersonal,
    nombreCompleto: p.nombreCompleto,
    nacionalidad: p.nacionalidad,
    nroPasaporte: p.nroPasaporte,
    fechaVencimientoPasaporte: p.fechaVencimientoPasaporte,
  })),
];
