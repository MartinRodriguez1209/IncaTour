import { useEffect, useMemo, useRef, useState } from "react";
import Modal from "../../components/Modal";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { IniciarSalida } from "./IniciarSalida";
import Alerta from "../../components/Alerta";
import Boton from "../../components/Boton";
import { ErrorApi } from "../../services/clienteApi";
import {
    agregarHistorialLocalAvance,
    esquemaAvance,
    fechaLocalHoy,
    formatearEstadoSalidaGuia,
    formatearFechaHora,
    guardarAvanceOffline,
    guardarBorradorAvance,
    limpiarBorradorAvance,
    obtenerBorradorAvance,
    admiteRegistros,
    obtenerHistorialLocalAvances,
    useRegistrarAvance,
    type AvanceOffline,
    type DatosAvanceForm,
    type DetalleSalidaGuia,
    type EstadoTramo,
    type RegistroHistorialAvance,
    type SalidaGuiaResumen,
} from "../../services/guiaService";
import {
    IconoCerrar,
    IconoSincronizar,
    IconoWifiOff,
} from "./IconosGuia";
import { siguienteOrdenAviso, type SincronizacionAvances } from "./useSincronizacionAvances";

type VistaAvancesProps = {
    salidaActual: SalidaGuiaResumen | null;
    detalleSalida: DetalleSalidaGuia | null;
    sincronizacion: SincronizacionAvances;
    cargando?: boolean;
};

/** Reconstruye el historial combinando avances confirmados del servidor y pendientes offline (FE-08) */
function construirListaHistorial(
    detalle: DetalleSalidaGuia | null,
    idSalida: number,
    avancesPendientesLocales: AvanceOffline[] = [],
): RegistroHistorialAvance[] {
    if (idSalida <= 0) return [];

    // Avances confirmados registrados en el servidor
    const delServidor: RegistroHistorialAvance[] = (detalle?.itinerario ?? [])
        .filter((e) => e.estadoTramo !== null && e.estadoTramo !== undefined)
        .map((e) => ({
            id: `serv_${e.numeroOrden}`,
            etapa: `Etapa ${e.numeroOrden}: ${e.puntoInicio} → ${e.puntoFin}`,
            estadoTramo: (e.estadoTramo as EstadoTramo) ?? "COMPLETADO",
            fechaHora: e.fechaHoraLlegada
                ? formatearFechaHora(e.fechaHoraLlegada)
                : "Completado previamente",
            offline: false,
        }));

    // Pendientes offline (aún sin confirmar), uno por avance, del más reciente al más antiguo
    const pendientes: RegistroHistorialAvance[] = [...avancesPendientesLocales]
        .reverse()
        .map((item) => ({
            id: item.idLocal,
            etapa: item.etapaNombre,
            estadoTramo: item.estadoTramo,
            // FE-41: en hora local, como los del servidor (el ISO está en UTC)
            fechaHora: `${formatearFechaHora(item.fechaHoraLlegada)} (Offline)`,
            offline: true,
        }));
    const idsPendientes = new Set(pendientes.map((p) => p.id));

    // Historial local (más reciente primero): trae TODOS los avances enviados desde este dispositivo,
    // incluidos los DEMORADO que el itinerario del servidor ya no muestra. Un offline que ya no está
    // en la cola se sincronizó, y los pendientes ya van arriba.
    const locales = obtenerHistorialLocalAvances(idSalida)
        .filter((l) => !idsPendientes.has(l.id))
        .map((l) => ({ ...l, offline: false }));

    // El servidor solo informa el último estado de cada etapa: se omite si ya está en el historial local
    const clave = (r: RegistroHistorialAvance) => `${r.etapa}|${r.estadoTramo}`;
    const clavesLocales = new Set(locales.map(clave));
    const soloServidor = [...delServidor]
        .reverse()
        .filter((r) => !clavesLocales.has(clave(r)));

    return [...pendientes, ...locales, ...soloServidor];
}

/** Futura, anterior al inicio o anterior a la llegada de la etapa previa (servidor o cola sin enviar) */
function validarHoraLlegada(
    llegada: Date,
    detalle: DetalleSalidaGuia | null | undefined,
    pendientes: AvanceOffline[],
    numeroOrden: number,
): string | null {
    if (Number.isNaN(llegada.getTime())) return "Revisá la fecha y la hora de llegada.";
    if (llegada.getTime() > Date.now() + 60_000) return "La fecha y hora de llegada no puede ser futura.";
    const inicioReal = detalle?.salida.fechaHoraInicioReal;
    if (inicioReal) {
        const inicio = new Date(inicioReal);
        inicio.setSeconds(0, 0);
        if (llegada < inicio) return "La fecha y hora de llegada es anterior al inicio de la salida.";
    }
    const previas = [
        ...(detalle?.itinerario ?? [])
            .filter((e) => e.numeroOrden === numeroOrden - 1 && e.estadoTramo === "COMPLETADO" && e.fechaHoraLlegada)
            .map((e) => e.fechaHoraLlegada!),
        ...pendientes.filter((p) => p.numeroOrden === numeroOrden - 1 && p.estadoTramo === "COMPLETADO").map((p) => p.fechaHoraLlegada),
    ];
    if (previas.some((f) => llegada < new Date(new Date(f).setSeconds(0, 0)))) return "La fecha y hora de llegada es anterior a la de la etapa previa.";
    return null;
}

export function VistaAvances({
    salidaActual,
    detalleSalida,
    sincronizacion,
    cargando = false,
}: VistaAvancesProps) {
    const idsalida = salidaActual?.idsalida ?? 0;
    const registrarAvanceMutation = useRegistrarAvance();

    const [modalHistorialAbierto, setModalHistorialAbierto] = useState(false);
    const [mensajeFeedback, setMensajeFeedback] = useState<{
        tipo: "exito" | "error" | "advertencia" | "informacion";
        texto: string;
        orden: number;
    } | null>(null);

    // FE-38: se muestra el aviso más reciente, sea de esta vista o de la sincronización
    const aviso =
        mensajeFeedback && sincronizacion.mensaje
            ? mensajeFeedback.orden > sincronizacion.mensaje.orden
                ? mensajeFeedback
                : sincronizacion.mensaje
            : (mensajeFeedback ?? sincronizacion.mensaje);

    // FE-38: la cola y su sincronización viven en el portal (useSincronizacionAvances)
    const avancesPendientes = sincronizacion.pendientes;

    // Historial reactivo calculado directamente desde el detalle del servidor y pendientes offline (FE-08)
    const historialAvances = useMemo(
        () => construirListaHistorial(detalleSalida, idsalida, avancesPendientes),
        [detalleSalida, idsalida, avancesPendientes],
    );


    // Cargar valores iniciales / borrador guardado
    const fechaHoy = fechaLocalHoy();
    const horaActual = new Date().toTimeString().slice(0, 5);

    const borrador = idsalida > 0 ? obtenerBorradorAvance(idsalida) : null;

    const {
        register,
        handleSubmit,
        control,
        reset,
        setValue,
        formState: { errors, dirtyFields },
    } = useForm<DatosAvanceForm>({
        resolver: zodResolver(esquemaAvance),
        // FE-37: la fecha y la hora de llegada nunca salen del borrador, siempre son las actuales
        defaultValues: {
            numeroOrden: borrador?.numeroOrden ?? undefined,
            estadoTramo: borrador?.estadoTramo ?? "COMPLETADO",
            fechaLlegada: fechaHoy,
            horaLlegada: horaActual,
        },
    });

    const valoresFormulario = useWatch({ control });

    // Guardado automático del borrador en localStorage, solo si el guía tocó el formulario (FE-37).
    // dirtyFields y no isDirty: la etapa sugerida con setValue también marca isDirty
    const tocado = Object.keys(dirtyFields).length > 0;
    useEffect(() => {
        if (idsalida > 0 && tocado) {
            guardarBorradorAvance(idsalida, {
                numeroOrden: valoresFormulario.numeroOrden,
                estadoTramo: valoresFormulario.estadoTramo,
            });
        }
    }, [valoresFormulario, idsalida, tocado]);

    const etapasDisponibles = detalleSalida?.itinerario ?? [];

    // Siguiente etapa sugerida: primera etapa que NO esté completada
    // Un tramo DEMORADO no avanza la etapa en el backend y debe seguir proponiéndose hasta completarse (FE-09)
    const etapasConPendientes = etapasDisponibles.map((etapa) => {
        // La cola está en orden de llegada: vale el pendiente más reciente de la etapa
        const pendiente = [...avancesPendientes]
            .reverse()
            .find((p) => p.numeroOrden === etapa.numeroOrden);
        if (pendiente) {
            return {
                ...etapa,
                estadoTramo: pendiente.estadoTramo,
            };
        }
        return etapa;
    });

    const siguienteEtapa = etapasConPendientes.find(
        (e) => e.estadoTramo !== "COMPLETADO",
    );

    // Solo se aplica cuando cambia el NÚMERO sugerido: no pisa la etapa elegida a mano en cada render.
    // La primera sugerencia respeta el borrador guardado, salvo que esa etapa ya esté completada (FE-37).
    const sugerida = siguienteEtapa?.numeroOrden;
    const borradorCompletado =
        etapasConPendientes.find((e) => e.numeroOrden === borrador?.numeroOrden)?.estadoTramo === "COMPLETADO";
    // FE-37: con todas las etapas completadas no queda ninguna para proponer: se descarta el borrador
    // y no queda elegida una etapa ya completada (0 marca que ya se limpió)
    const todasCompletadas = etapasConPendientes.length > 0 && sugerida === undefined;
    const ultimaSugerida = useRef<number | undefined>(undefined);
    useEffect(() => {
        if (todasCompletadas && ultimaSugerida.current !== 0) {
            ultimaSugerida.current = 0;
            limpiarBorradorAvance(idsalida);
            setValue("numeroOrden", undefined as unknown as number);
            return;
        }
        if (sugerida === undefined || ultimaSugerida.current === sugerida) return;
        const esPrimera = ultimaSugerida.current === undefined;
        ultimaSugerida.current = sugerida;
        if (esPrimera && borradorCompletado) limpiarBorradorAvance(idsalida);
        // La primera vez se fija el borrador (si hay): al cargar el formulario las etapas todavía no estaban
        const usarBorrador = esPrimera && borrador?.numeroOrden && !borradorCompletado;
        setValue("numeroOrden", usarBorrador ? borrador.numeroOrden! : sugerida);
    }, [sugerida, todasCompletadas, borrador?.numeroOrden, borradorCompletado, idsalida, setValue]);

    if (!salidaActual || idsalida <= 0) {
        return (
            <section aria-label="Registrar avances y novedades" className="space-y-6">
                <header className="border-b border-borde/60 pb-4">
                    <h1 className="text-2xl font-bold text-navegacion md:text-3xl">
                        Registrar avances y novedades del recorrido
                    </h1>
                </header>
                <div className="rounded-tarjeta border border-borde bg-white p-8 text-center text-sm text-texto-suave shadow-tarjeta">
                    {cargando
                        ? "Cargando información de la salida..."
                        : "No tenés una salida asignada seleccionada para registrar avances."}
                </div>
            </section>
        );
    }

    async function enviarAvance(datos: DatosAvanceForm) {
        setMensajeFeedback(null);
        sincronizacion.limpiarMensaje();

        // Sin señal el back no puede avisar del salto: se aceptaba y se descartaba al sincronizar
        if (sugerida !== undefined && Number(datos.numeroOrden) > sugerida) {
            setMensajeFeedback({
                orden: siguienteOrdenAviso(),
                tipo: "error",
                texto: `Antes hay que informar la etapa ${sugerida}.`,
            });
            return;
        }

        // Si no tocó la fecha ni la hora, es "ahora" exacto: la hora de la pantalla era la de cuando se abrió,
        // y justo después de iniciar quedaba antes del inicio real
        const llegada =
            dirtyFields.fechaLlegada || dirtyFields.horaLlegada
                ? new Date(`${datos.fechaLlegada}T${datos.horaLlegada}:00`)
                : new Date();
        const fechaHoraIso = llegada.toISOString();

        // Las mismas reglas de hora que el back: sin señal, un avance que el back rechaza se pierde al sincronizar
        // y arrastra a los que vienen detrás
        const errorHora = validarHoraLlegada(llegada, detalleSalida, avancesPendientes, Number(datos.numeroOrden));
        if (errorHora) {
            setMensajeFeedback({ orden: siguienteOrdenAviso(), tipo: "error", texto: errorHora });
            return;
        }

        const etapaActual = etapasDisponibles.find(
            (e) => e.numeroOrden === Number(datos.numeroOrden),
        );
        const etapaNombre = etapaActual
            ? `Etapa ${etapaActual.numeroOrden}: ${etapaActual.puntoInicio} → ${etapaActual.puntoFin}`
            : `Etapa ${datos.numeroOrden}`;

        // Modo Offline explícito o sin conectividad
        const estaOnline = typeof navigator !== "undefined" ? navigator.onLine : true;

        if (!estaOnline) {
            const guardado = guardarAvanceOffline(idsalida, {
                idsalida,
                numeroOrden: Number(datos.numeroOrden),
                etapaNombre,
                estadoTramo: datos.estadoTramo,
                fechaHoraLlegada: fechaHoraIso,
                fechaHoraReporte: new Date().toISOString(),
            });

            const nuevoRegistro: RegistroHistorialAvance = {
                id: guardado.idLocal,
                etapa: etapaNombre,
                estadoTramo: datos.estadoTramo,
                fechaHora: `${formatearFechaHora(fechaHoraIso)} (Offline)`,
                offline: true,
            };

            agregarHistorialLocalAvance(idsalida, nuevoRegistro);
            sincronizacion.refrescar();
            limpiarBorradorAvance(idsalida);

            setMensajeFeedback({
                orden: siguienteOrdenAviso(),
                tipo: "advertencia",
                texto: "Sin conexión: el avance se guardó localmente en tu dispositivo y se enviará al servidor cuando recuperes señal.",
            });

            // Si fue DEMORADO se mantiene la misma etapa; si fue COMPLETADO se propone la siguiente pendiente
            const siguienteNumeroOffline =
                datos.estadoTramo === "DEMORADO"
                    ? Number(datos.numeroOrden)
                    : (etapasConPendientes.find(
                          (e) =>
                              e.numeroOrden > Number(datos.numeroOrden) &&
                              e.estadoTramo !== "COMPLETADO",
                      )?.numeroOrden ?? undefined);

            reset({
                numeroOrden: siguienteNumeroOffline,
                estadoTramo: "COMPLETADO",
                fechaLlegada: fechaLocalHoy(),
                horaLlegada: new Date().toTimeString().slice(0, 5),
            });
            return;
        }

        // Intento de envío normal a la API. FE-38: primero sale lo que estaba en cola, para respetar el orden de etapas
        if (avancesPendientes.length > 0) await sincronizacion.sincronizar();
        try {
            const respuesta = await registrarAvanceMutation.mutateAsync({
                idsalida,
                payload: {
                    numeroOrden: Number(datos.numeroOrden),
                    estadoTramo: datos.estadoTramo,
                    fechaHoraLlegada: fechaHoraIso,
                },
            });

            const idAvanceGenerado = String(
                respuesta.data?.avance?.idavance ?? datos.numeroOrden,
            );

            const nuevoRegistro: RegistroHistorialAvance = {
                id: `reg_${idAvanceGenerado}`,
                etapa: etapaNombre,
                estadoTramo: datos.estadoTramo,
                fechaHora: formatearFechaHora(fechaHoraIso),
                offline: false,
            };

            agregarHistorialLocalAvance(idsalida, nuevoRegistro);
            limpiarBorradorAvance(idsalida);

            setMensajeFeedback({
                orden: siguienteOrdenAviso(),
                tipo: "exito",
                texto: "Avance registrado exitosamente en el historial del recorrido.",
            });

            // Resetear para próxima etapa (si fue DEMORADO, se mantiene la misma etapa; si fue COMPLETADO, la siguiente etapa pendiente)
            const siguienteNumero =
                datos.estadoTramo === "DEMORADO"
                    ? Number(datos.numeroOrden)
                    : (etapasConPendientes.find(
                          (e) =>
                              e.numeroOrden > Number(datos.numeroOrden) &&
                              e.estadoTramo !== "COMPLETADO",
                      )?.numeroOrden ?? undefined);

            reset({
                numeroOrden: siguienteNumero,
                estadoTramo: "COMPLETADO",
                fechaLlegada: fechaLocalHoy(),
                horaLlegada: new Date().toTimeString().slice(0, 5),
            });
        } catch (error: unknown) {
            const mensajeError =
                error instanceof Error
                    ? error.message
                    : typeof error === "string"
                      ? error
                      : "Ocurrió un error inesperado.";
            // FE-39: todo error que no es una respuesta del servidor es de red ("Load failed" en Safari, etc.)
            const esErrorConexion = !(error instanceof ErrorApi) || !navigator.onLine;

            if (esErrorConexion) {
                const guardado = guardarAvanceOffline(idsalida, {
                    idsalida,
                    numeroOrden: Number(datos.numeroOrden),
                    etapaNombre,
                    estadoTramo: datos.estadoTramo,
                    fechaHoraLlegada: fechaHoraIso,
                    fechaHoraReporte: new Date().toISOString(),
                });

                const nuevoRegistro: RegistroHistorialAvance = {
                    id: guardado.idLocal,
                    etapa: etapaNombre,
                    estadoTramo: datos.estadoTramo,
                    fechaHora: `${formatearFechaHora(fechaHoraIso)} (Offline)`,
                    offline: true,
                };

                agregarHistorialLocalAvance(idsalida, nuevoRegistro);
                sincronizacion.refrescar();
                limpiarBorradorAvance(idsalida);

                setMensajeFeedback({
                    orden: siguienteOrdenAviso(),
                    tipo: "advertencia",
                    texto: "Falla de señal detectada: el avance fue guardado localmente de manera segura en tu dispositivo para ser sincronizado luego.",
                });

                const siguienteNumeroOffline =
                    datos.estadoTramo === "DEMORADO"
                        ? Number(datos.numeroOrden)
                        : (etapasConPendientes.find(
                              (e) =>
                                  e.numeroOrden > Number(datos.numeroOrden) &&
                                  e.estadoTramo !== "COMPLETADO",
                          )?.numeroOrden ?? undefined);

                reset({
                    numeroOrden: siguienteNumeroOffline,
                    estadoTramo: "COMPLETADO",
                    fechaLlegada: fechaLocalHoy(),
                    horaLlegada: new Date().toTimeString().slice(0, 5),
                });
            } else {
                setMensajeFeedback({
                    orden: siguienteOrdenAviso(),
                    tipo: "error",
                    texto: mensajeError || "No se pudo registrar el avance.",
                });
            }
        }
    }

    return (
        <section aria-label="Registrar avances y novedades" className="space-y-6">
            <header className="border-b border-borde/60 pb-4">
                <h1 className="text-2xl font-bold text-navegacion md:text-3xl">
                    Registrar avances y novedades del recorrido
                </h1>
            </header>

            {/* Alerta de avances pendientes de sincronización (Modo Offline) */}
            {avancesPendientes.length > 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-tarjeta border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 shadow-xs">
                    <div className="flex items-center gap-2">
                        <IconoWifiOff tamano={18} />
                        <span>
                            <b>{avancesPendientes.length}</b> avance(s) guardado(s) localmente pendientes de señal.
                        </span>
                    </div>
                    <Boton
                        variante="secundario"
                        className="text-xs"
                        onClick={sincronizacion.sincronizar}
                        cargando={sincronizacion.sincronizando}
                    >
                        <span className="flex items-center gap-1.5">
                            <IconoSincronizar tamano={14} />
                            Sincronizar ahora
                        </span>
                    </Boton>
                </div>
            ) : null}

            {/* Formulario + Historial */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.2fr_0.8fr]">
                {/* Columna Izquierda: Formulario */}
                <article className="rounded-tarjeta border border-borde bg-white p-6 shadow-tarjeta">
                    <h2 className="border-b border-borde/70 pb-3 text-base font-bold text-navegacion">
                        Registrar avance o novedad para {salidaActual.nroSalida}
                    </h2>

                    {admiteRegistros(salidaActual.estado) ? null : (
                        <div className="mt-5">
                            {salidaActual.estado === "PUBLICADA" || salidaActual.estado === "CERRADA" ? (
                                <IniciarSalida salida={salidaActual} motivo="Para registrar avances primero hay que iniciar la salida." />
                            ) : (
                                <Alerta tipo="informacion">Esta salida ya terminó: no admite avances nuevos.</Alerta>
                            )}
                        </div>
                    )}

                    <form onSubmit={handleSubmit(enviarAvance)} noValidate className="mt-5">
                    <fieldset disabled={!admiteRegistros(salidaActual.estado)} className="min-w-0 space-y-4 disabled:opacity-60">
                        {aviso ? (
                            <Alerta tipo={aviso.tipo}>
                                {aviso.texto}
                            </Alerta>
                        ) : null}

                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                            {/* Etapa */}
                            <label className="col-span-full grid min-w-0 grid-cols-1 gap-1.5 text-xs font-bold text-texto">
                                <span>Etapa (el tramo del circuito) *</span>
                                <select
                                    {...register("numeroOrden", { valueAsNumber: true })}
                                    className="min-h-11 w-full min-w-0 rounded-control border border-borde bg-white px-3 py-2 text-base text-texto outline-none md:text-sm focus:border-marca focus:ring-2 focus:ring-marca/20"
                                >
                                    <option value="">Selecciona una etapa</option>
                                    {etapasConPendientes.map((etapa) => {
                                        const estaCompletada = etapa.estadoTramo === "COMPLETADO";
                                        const esSugerida = etapa.numeroOrden === siguienteEtapa?.numeroOrden;
                                        return (
                                            <option
                                                key={etapa.numeroOrden}
                                                value={etapa.numeroOrden}
                                                disabled={estaCompletada || etapa.numeroOrden > (sugerida ?? 0)}
                                            >
                                                Etapa {etapa.numeroOrden}: {etapa.puntoInicio} → {etapa.puntoFin}
                                                {etapa.estadoTramo ? ` (${formatearEstadoSalidaGuia(etapa.estadoTramo)})` : ""}
                                                {esSugerida && !estaCompletada ? " — Sugerida" : ""}
                                            </option>
                                        );
                                    })}
                                </select>
                                {errors.numeroOrden ? (
                                    <span className="text-xs font-normal text-peligro">
                                        {errors.numeroOrden.message}
                                    </span>
                                ) : null}
                            </label>

                            {/* Fecha de llegada */}
                            <label className="grid min-w-0 grid-cols-1 gap-1.5 text-xs font-bold text-texto">
                                <span>Fecha de llegada *</span>
                                <input
                                    type="date"
                                    {...register("fechaLlegada")}
                                    className="min-h-11 w-full min-w-0 rounded-control border border-borde bg-white px-3 py-2 text-base text-texto outline-none md:text-sm focus:border-marca focus:ring-2 focus:ring-marca/20"
                                />
                                {errors.fechaLlegada ? (
                                    <span className="text-xs font-normal text-peligro">
                                        {errors.fechaLlegada.message}
                                    </span>
                                ) : null}
                            </label>

                            {/* Hora de llegada */}
                            <label className="grid min-w-0 grid-cols-1 gap-1.5 text-xs font-bold text-texto">
                                <span>Hora de llegada *</span>
                                <input
                                    type="time"
                                    {...register("horaLlegada")}
                                    className="min-h-11 w-full min-w-0 rounded-control border border-borde bg-white px-3 py-2 text-base text-texto outline-none md:text-sm focus:border-marca focus:ring-2 focus:ring-marca/20"
                                />
                                {errors.horaLlegada ? (
                                    <span className="text-xs font-normal text-peligro">
                                        {errors.horaLlegada.message}
                                    </span>
                                ) : null}
                            </label>

                            {/* Estado del tramo */}
                            <label className="col-span-full grid min-w-0 grid-cols-1 gap-1.5 text-xs font-bold text-texto">
                                <span>Estado del Tramo *</span>
                                <select
                                    {...register("estadoTramo")}
                                    className="min-h-11 w-full min-w-0 rounded-control border border-borde bg-white px-3 py-2 text-base text-texto outline-none md:text-sm focus:border-marca focus:ring-2 focus:ring-marca/20"
                                >
                                    <option value="COMPLETADO">Completado</option>
                                    <option value="DEMORADO">Atrasado / Demorado</option>
                                </select>
                                {errors.estadoTramo ? (
                                    <span className="text-xs font-normal text-peligro">
                                        {errors.estadoTramo.message}
                                    </span>
                                ) : null}
                            </label>
                        </div>

                        <div className="rounded-xl bg-[#edf7f8] p-3 text-xs leading-relaxed text-[#426170]">
                            <b>Nota:</b> La fecha y hora ingresada debe corresponder al momento de la llegada real al final de la etapa seleccionada. La información queda preservada en este dispositivo en caso de no contar con conexión a internet.
                        </div>

                        <div className="flex justify-end pt-2">
                            <Boton
                                type="submit"
                                variante="principal"
                                cargando={registrarAvanceMutation.isPending}
                            >
                                Registrar Avance
                            </Boton>
                        </div>
                    </fieldset>
                    </form>
                </article>

                {/* Columna Derecha: Historial de avances */}
                <aside className="flex flex-col justify-between rounded-tarjeta border border-borde bg-white p-6 shadow-tarjeta">
                    <div>
                        <div className="flex items-start justify-between border-b border-borde/70 pb-3">
                            <div>
                                <h2 className="text-base font-bold text-navegacion">
                                    Historial de avances
                                </h2>
                                <p className="text-xs text-texto-suave">
                                    Últimos registros del recorrido
                                </p>
                            </div>
                            {historialAvances.length > 0 ? (
                                <button
                                    type="button"
                                    onClick={() => setModalHistorialAbierto(true)}
                                    className="text-xs font-bold text-marca hover:underline"
                                >
                                    Ver todo
                                </button>
                            ) : null}
                        </div>

                        <div className="mt-4 divide-y divide-borde/50">
                            {historialAvances.slice(0, 4).map((item) => (
                                <div key={item.id} className="py-3 text-xs">
                                    <div className="flex items-center justify-between">
                                        <p className="font-bold text-texto">{item.etapa}</p>
                                        <span
                                            className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                                                item.estadoTramo === "COMPLETADO"
                                                    ? "bg-emerald-100 text-emerald-800"
                                                    : "bg-amber-100 text-amber-800"
                                            }`}
                                        >
                                            {formatearEstadoSalidaGuia(item.estadoTramo)}
                                        </span>
                                    </div>
                                    <div className="mt-1 flex items-center justify-between text-xs text-texto-suave">
                                        <span>{item.fechaHora}</span>
                                        {item.offline ? (
                                            <span className="font-semibold text-amber-700">
                                                (Pendiente de envío)
                                            </span>
                                        ) : null}
                                    </div>
                                </div>
                            ))}

                            {historialAvances.length === 0 ? (
                                <p className="py-6 text-center text-xs text-texto-suave">
                                    No hay avances registrados en esta salida
                                </p>
                            ) : null}
                        </div>
                    </div>

                    <div className="mt-6 border-t border-borde/50 pt-3 text-center text-xs text-texto-suave">
                        {avancesPendientes.length > 0 ? (
                            <span className="text-amber-800 font-semibold">
                                Hay {avancesPendientes.length} avance(s) pendiente(s) de señal
                            </span>
                        ) : (
                            <span>Todos los avances están sincronizados</span>
                        )}
                    </div>
                </aside>
            </div>

            {/* Modal Historial Completo de Avances */}
            {modalHistorialAbierto ? (
                <Modal
                    onCerrar={() => setModalHistorialAbierto(false)}
                    etiqueta="Historial de avances y novedades"
                    tamano="sm"
                    className="p-6"
                >
                        <div className="flex items-start justify-between border-b border-borde pb-4">
                            <div>
                                <p className="text-xs font-bold uppercase tracking-wider text-marca">
                                    {salidaActual.circuito}
                                </p>
                                <h2 className="text-lg font-bold text-navegacion">
                                    Historial de avances y novedades
                                </h2>
                            </div>
                            <button
                                type="button"
                                onClick={() => setModalHistorialAbierto(false)}
                                aria-label="Cerrar"
                                className="rounded-lg p-1 text-texto-suave hover:bg-slate-100 hover:text-texto"
                            >
                                <IconoCerrar tamano={20} />
                            </button>
                        </div>

                        <div className="mt-4 divide-y divide-borde/50">
                            {historialAvances.map((item) => (
                                <div key={item.id} className="py-3 text-xs">
                                    <div className="flex items-center justify-between">
                                        <p className="font-bold text-texto">{item.etapa}</p>
                                        <span
                                            className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                                                item.estadoTramo === "COMPLETADO"
                                                    ? "bg-emerald-100 text-emerald-800"
                                                    : "bg-amber-100 text-amber-800"
                                            }`}
                                        >
                                            {formatearEstadoSalidaGuia(item.estadoTramo)}
                                        </span>
                                    </div>
                                    <div className="mt-1 flex items-center justify-between text-xs text-texto-suave">
                                        <span>{item.fechaHora}</span>
                                        {item.offline ? (
                                            <span className="font-semibold text-amber-700">
                                                (Pendiente de sincronizar)
                                            </span>
                                        ) : null}
                                    </div>
                                </div>
                            ))}
                            {historialAvances.length === 0 ? (
                                <p className="py-6 text-center text-xs text-texto-suave">
                                    No hay avances registrados en esta salida
                                </p>
                            ) : null}
                        </div>

                        <div className="mt-6 flex justify-end">
                            <Boton
                                variante="principal"
                                onClick={() => setModalHistorialAbierto(false)}
                            >
                                Cerrar
                            </Boton>
                        </div>
                </Modal>
            ) : null}
        </section>
    );
}
