import { useEffect, useMemo, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, ChevronDown, Clock, RefreshCw, Save, WifiOff, X } from "lucide-react";
import Modal from "../../components/Modal";
import { IniciarSalida } from "./IniciarSalida";
import Alerta from "../../components/Alerta";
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
    if (llegada.getTime() > Date.now() + 60_000)
        return "La fecha y hora de llegada no puede ser futura.";
    const inicioReal = detalle?.salida.fechaHoraInicioReal;
    if (inicioReal) {
        const inicio = new Date(inicioReal);
        inicio.setSeconds(0, 0);
        if (llegada < inicio)
            return "La fecha y hora de llegada es anterior al inicio de la salida.";
    }
    const previas = [
        ...(detalle?.itinerario ?? [])
            .filter(
                (e) =>
                    e.numeroOrden === numeroOrden - 1 &&
                    e.estadoTramo === "COMPLETADO" &&
                    e.fechaHoraLlegada,
            )
            .map((e) => e.fechaHoraLlegada!),
        ...pendientes
            .filter((p) => p.numeroOrden === numeroOrden - 1 && p.estadoTramo === "COMPLETADO")
            .map((p) => p.fechaHoraLlegada),
    ];
    if (previas.some((f) => llegada < new Date(new Date(f).setSeconds(0, 0))))
        return "La fecha y hora de llegada es anterior a la de la etapa previa.";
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
    const enviandoRef = useRef(false);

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
    const estadoSeleccionado = valoresFormulario.estadoTramo ?? "COMPLETADO";

    // Guardado automático del borrador en localStorage, solo si el guía tocó el formulario (FE-37).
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
    const etapasConPendientes = etapasDisponibles.map((etapa) => {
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

    const sugerida = siguienteEtapa?.numeroOrden;
    const borradorCompletado =
        etapasConPendientes.find((e) => e.numeroOrden === borrador?.numeroOrden)?.estadoTramo ===
        "COMPLETADO";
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
        const usarBorrador = esPrimera && borrador?.numeroOrden && !borradorCompletado;
        setValue("numeroOrden", usarBorrador ? borrador.numeroOrden! : sugerida);
    }, [sugerida, todasCompletadas, borrador?.numeroOrden, borradorCompletado, idsalida, setValue]);

    if (!salidaActual || idsalida <= 0) {
        return (
            <section aria-label="Registrar avances y novedades" className="space-y-4">
                <header>
                    <h1 className="font-headline text-3xl font-bold tracking-tight text-indigo">
                        Registrar avance o novedad
                    </h1>
                </header>
                <div className="rounded-3xl border border-linea bg-white p-8 text-center text-sm text-indigo-2">
                    {cargando
                        ? "Cargando información de la salida..."
                        : "No tenés una salida asignada seleccionada para registrar avances."}
                </div>
            </section>
        );
    }

    async function enviarAvance(datos: DatosAvanceForm) {
        if (enviandoRef.current) return;
        enviandoRef.current = true;

        try {
            setMensajeFeedback(null);
            sincronizacion.limpiarMensaje();

            if (sugerida !== undefined && Number(datos.numeroOrden) > sugerida) {
                setMensajeFeedback({
                    orden: siguienteOrdenAviso(),
                    tipo: "error",
                    texto: `Antes hay que informar la etapa ${sugerida}.`,
                });
                return;
            }

            const llegada =
                dirtyFields.fechaLlegada || dirtyFields.horaLlegada
                    ? new Date(`${datos.fechaLlegada}T${datos.horaLlegada}:00`)
                    : new Date();
            const fechaHoraIso = llegada.toISOString();

            const errorHora = validarHoraLlegada(
                llegada,
                detalleSalida,
                avancesPendientes,
                Number(datos.numeroOrden),
            );
            if (errorHora) {
                setMensajeFeedback({
                    orden: siguienteOrdenAviso(),
                    tipo: "error",
                    texto: errorHora,
                });
                return;
            }

            const etapaActual = etapasDisponibles.find(
                (e) => e.numeroOrden === Number(datos.numeroOrden),
            );
            const etapaNombre = etapaActual
                ? `Etapa ${etapaActual.numeroOrden}: ${etapaActual.puntoInicio} → ${etapaActual.puntoFin}`
                : `Etapa ${datos.numeroOrden}`;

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
        } finally {
            enviandoRef.current = false;
        }
    }

    const ultimoPendiente = avancesPendientes[avancesPendientes.length - 1] ?? null;

    return (
        <section aria-label="Registrar avances y novedades" className="space-y-4">
            <header className="space-y-1">
                <h1 className="font-headline text-3xl font-bold tracking-tight text-indigo">
                    Registrar avance o novedad
                </h1>
                <p className="cifra text-sm font-medium text-indigo-2">
                    Salida {salidaActual.nroSalida} · {salidaActual.circuito}
                </p>
            </header>

            {/* COLA OFFLINE PENDIENTE DE ENVÍO */}
            {avancesPendientes.length > 0 ? (
                <div className="space-y-3 rounded-3xl border border-espera/35 bg-espera-tint p-5 text-espera">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="cifra inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider">
                            <WifiOff className="size-3.5 shrink-0" aria-hidden />
                            <span>Pendientes de envío · {avancesPendientes.length}</span>
                        </span>
                        <span className="rounded-full border border-espera/30 bg-white px-2.5 py-0.5 text-[11px] font-extrabold text-espera">
                            Offline
                        </span>
                    </div>

                    {ultimoPendiente ? (
                        <div>
                            <p className="font-headline text-xl font-bold text-espera">
                                {ultimoPendiente.etapaNombre}
                            </p>
                            <p className="cifra mt-0.5 text-xs font-semibold opacity-90">
                                {formatearEstadoSalidaGuia(ultimoPendiente.estadoTramo)} ·{" "}
                                {formatearFechaHora(ultimoPendiente.fechaHoraLlegada)} · Guardado en
                                este dispositivo
                            </p>
                        </div>
                    ) : null}

                    <button
                        type="button"
                        onClick={sincronizacion.sincronizar}
                        disabled={sincronizacion.sincronizando}
                        className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-full border-2 border-espera/60 bg-white px-5 py-2 text-sm font-bold text-espera transition hover:bg-white/80 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                        <RefreshCw
                            className={`size-4 shrink-0 ${
                                sincronizacion.sincronizando ? "animate-spin" : ""
                            }`}
                            aria-hidden
                        />
                        <span>
                            {sincronizacion.sincronizando
                                ? "Sincronizando…"
                                : "Reintentar envío ahora"}
                        </span>
                    </button>
                </div>
            ) : null}

            {/* TARJETA FORMULARIO: NUEVO REGISTRO DE TRAMO */}
            <article className="space-y-4 rounded-3xl border border-linea bg-white p-5 shadow-[0_10px_26px_rgba(35,40,80,0.05)] sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-linea pb-3.5">
                    <h2 className="font-headline text-2xl font-bold text-indigo">
                        Nuevo registro de tramo
                    </h2>
                    <span className="cifra text-xs font-extrabold uppercase tracking-wider text-indigo-2">
                        {salidaActual.nroSalida}
                    </span>
                </div>

                {admiteRegistros(salidaActual.estado) ? null : (
                    <div>
                        {salidaActual.estado === "PUBLICADA" ||
                        salidaActual.estado === "CERRADA" ? (
                            <IniciarSalida
                                salida={salidaActual}
                                motivo="Para registrar avances primero hay que iniciar la salida."
                            />
                        ) : (
                            <Alerta tipo="informacion">
                                Esta salida ya terminó: no admite avances nuevos.
                            </Alerta>
                        )}
                    </div>
                )}

                <form onSubmit={(e) => void handleSubmit(enviarAvance)(e)} noValidate>
                    <fieldset
                        disabled={!admiteRegistros(salidaActual.estado)}
                        className="min-w-0 space-y-4 disabled:opacity-60"
                    >
                        {aviso ? <Alerta tipo={aviso.tipo}>{aviso.texto}</Alerta> : null}

                        {/* Etapa */}
                        <label className="grid min-w-0 gap-1.5 text-xs font-bold text-indigo sm:text-sm">
                            <span>Etapa (tramo del circuito) *</span>
                            <div className="relative">
                                <select
                                    {...register("numeroOrden", { valueAsNumber: true })}
                                    className="min-h-12 w-full min-w-0 appearance-none rounded-full border border-piedra-borde/60 bg-algodon py-2.5 pr-10 pl-4 text-base font-semibold text-indigo outline-none transition focus:border-indigo focus:bg-white focus:ring-2 focus:ring-indigo/15 sm:text-sm"
                                >
                                    <option value="">Selecciona una etapa</option>
                                    {etapasConPendientes.map((etapa) => {
                                        const estaCompletada = etapa.estadoTramo === "COMPLETADO";
                                        const esSugerida =
                                            etapa.numeroOrden === siguienteEtapa?.numeroOrden;
                                        return (
                                            <option
                                                key={etapa.numeroOrden}
                                                value={etapa.numeroOrden}
                                                disabled={
                                                    estaCompletada ||
                                                    etapa.numeroOrden > (sugerida ?? 0)
                                                }
                                            >
                                                Etapa {etapa.numeroOrden}: {etapa.puntoInicio} →{" "}
                                                {etapa.puntoFin}
                                                {etapa.estadoTramo
                                                    ? ` (${formatearEstadoSalidaGuia(etapa.estadoTramo)})`
                                                    : ""}
                                                {esSugerida && !estaCompletada ? " — Sugerida" : ""}
                                            </option>
                                        );
                                    })}
                                </select>
                                <ChevronDown
                                    className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-indigo-2"
                                    aria-hidden
                                />
                            </div>
                            {errors.numeroOrden ? (
                                <span className="text-xs font-semibold text-critico">
                                    {errors.numeroOrden.message}
                                </span>
                            ) : null}
                        </label>

                        {/* Fecha y hora */}
                        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                            <label className="grid min-w-0 gap-1.5 text-xs font-bold text-indigo sm:text-sm">
                                <span>Fecha de llegada *</span>
                                <input
                                    type="date"
                                    {...register("fechaLlegada")}
                                    className="cifra min-h-12 w-full min-w-0 rounded-full border border-piedra-borde/60 bg-algodon px-4 py-2.5 text-base font-semibold text-indigo outline-none transition focus:border-indigo focus:bg-white focus:ring-2 focus:ring-indigo/15 sm:text-sm"
                                />
                                {errors.fechaLlegada ? (
                                    <span className="text-xs font-semibold text-critico">
                                        {errors.fechaLlegada.message}
                                    </span>
                                ) : null}
                            </label>

                            <label className="grid min-w-0 gap-1.5 text-xs font-bold text-indigo sm:text-sm">
                                <span>Hora de llegada *</span>
                                <input
                                    type="time"
                                    {...register("horaLlegada")}
                                    className="cifra min-h-12 w-full min-w-0 rounded-full border border-piedra-borde/60 bg-algodon px-4 py-2.5 text-base font-semibold text-indigo outline-none transition focus:border-indigo focus:bg-white focus:ring-2 focus:ring-indigo/15 sm:text-sm"
                                />
                                {errors.horaLlegada ? (
                                    <span className="text-xs font-semibold text-critico">
                                        {errors.horaLlegada.message}
                                    </span>
                                ) : null}
                            </label>
                        </div>

                        {/* Estado del Tramo (etiqueta exacta para getByLabel("Estado del Tramo *").selectOption()) */}
                        <label className="grid min-w-0 gap-1.5 text-xs font-bold text-indigo sm:text-sm">
                            <span>Estado del Tramo *</span>
                            <div className="relative">
                                <select
                                    {...register("estadoTramo")}
                                    className={`min-h-12 w-full min-w-0 appearance-none rounded-full border-2 py-2.5 pr-10 pl-4 text-base font-extrabold outline-none transition sm:text-sm ${
                                        estadoSeleccionado === "DEMORADO"
                                            ? "border-espera bg-espera-tint text-espera"
                                            : "border-chilca bg-chilca-tint text-chilca"
                                    }`}
                                >
                                    <option value="COMPLETADO">✓ Completado</option>
                                    <option value="DEMORADO">⏱ Atrasado / Demorado</option>
                                </select>
                                <ChevronDown
                                    className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 opacity-75"
                                    aria-hidden
                                />
                            </div>
                            {errors.estadoTramo ? (
                                <span className="text-xs font-semibold text-critico">
                                    {errors.estadoTramo.message}
                                </span>
                            ) : null}
                        </label>

                        <div className="rounded-2xl border border-linea bg-algodon p-3.5 text-xs leading-relaxed text-indigo-2">
                            <strong className="font-bold text-indigo">Nota:</strong> ingresá la
                            fecha y hora real de llegada al cierre de la etapa. Si no tenés señal,
                            queda guardado en tu teléfono y se sincroniza solo.
                        </div>

                        <div className="pt-1">
                            <button
                                type="submit"
                                disabled={
                                    !admiteRegistros(salidaActual.estado) ||
                                    registrarAvanceMutation.isPending
                                }
                                className="inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-indigo px-6 py-3 text-base font-bold text-white shadow-sm transition hover:bg-indigo-hover disabled:cursor-not-allowed disabled:opacity-55"
                            >
                                <Save className="size-4.5 shrink-0" aria-hidden />
                                <span>
                                    {registrarAvanceMutation.isPending
                                        ? "Guardando…"
                                        : "Registrar Avance"}
                                </span>
                            </button>
                        </div>
                    </fieldset>
                </form>
            </article>

            {/* HISTORIAL DE AVANCES */}
            <aside className="space-y-3 rounded-3xl border border-linea bg-white p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h2 className="cifra font-headline text-xl font-bold text-indigo">
                            Historial enviado ({historialAvances.length})
                        </h2>
                        <p className="text-xs text-indigo-2">Últimos registros del recorrido</p>
                    </div>
                    {historialAvances.length > 4 ? (
                        <button
                            type="button"
                            onClick={() => setModalHistorialAbierto(true)}
                            className="cursor-pointer text-xs font-extrabold text-indigo hover:text-cochinilla"
                        >
                            Ver todo →
                        </button>
                    ) : null}
                </div>

                {historialAvances.length > 0 ? (
                    <div className="divide-y divide-linea">
                        {historialAvances.slice(0, 4).map((item) => {
                            const demorado = item.estadoTramo === "DEMORADO";
                            return (
                                <div
                                    key={item.id}
                                    className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-1 last:pb-0"
                                >
                                    <div className="min-w-0">
                                        <p className="text-sm font-bold text-indigo">
                                            {item.etapa}
                                        </p>
                                        <p className="cifra mt-0.5 text-xs text-indigo-2">
                                            {item.fechaHora}
                                        </p>
                                    </div>

                                    {item.offline ? (
                                        <span className="inline-flex items-center gap-1 rounded-full border border-espera/30 bg-espera-tint px-2.5 py-0.5 text-xs font-bold text-espera">
                                            <Clock className="size-3" aria-hidden />
                                            <span>Pendiente de envío</span>
                                        </span>
                                    ) : demorado ? (
                                        <span className="rounded-full border border-espera/30 bg-espera-tint px-2.5 py-0.5 text-xs font-bold text-espera">
                                            {formatearEstadoSalidaGuia(item.estadoTramo)}
                                        </span>
                                    ) : (
                                        <span className="inline-flex items-center gap-1 rounded-full border border-chilca/25 bg-chilca-tint px-2.5 py-0.5 text-xs font-bold text-chilca">
                                            <span>Enviado</span>
                                            <Check className="size-3 stroke-[2.8]" aria-hidden />
                                        </span>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <p className="py-4 text-center text-xs text-indigo-2">
                        No hay avances registrados en esta salida.
                    </p>
                )}
            </aside>

            {/* MODAL HISTORIAL COMPLETO */}
            {modalHistorialAbierto ? (
                <Modal
                    onCerrar={() => setModalHistorialAbierto(false)}
                    etiqueta="Historial de avances y novedades"
                    tamano="sm"
                    className="portal-moderna rounded-3xl p-5 sm:p-6"
                >
                    <div className="flex items-start justify-between gap-3 border-b border-linea pb-4">
                        <div>
                            <p className="text-xs font-extrabold uppercase tracking-wider text-cochinilla">
                                {salidaActual.circuito}
                            </p>
                            <h2 className="font-headline text-2xl font-bold text-indigo">
                                Historial de avances
                            </h2>
                        </div>
                        <button
                            type="button"
                            onClick={() => setModalHistorialAbierto(false)}
                            aria-label="Cerrar"
                            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-full border border-linea bg-algodon px-3 py-1 text-xs font-bold text-indigo hover:bg-indigo-claro"
                        >
                            <X className="size-4" aria-hidden />
                        </button>
                    </div>

                    <div className="mt-4 divide-y divide-linea">
                        {historialAvances.map((item) => (
                            <div key={item.id} className="py-3 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-sm font-bold text-indigo">{item.etapa}</p>
                                    <span
                                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                            item.estadoTramo === "COMPLETADO"
                                                ? "border border-chilca/25 bg-chilca-tint text-chilca"
                                                : "border border-espera/30 bg-espera-tint text-espera"
                                        }`}
                                    >
                                        {formatearEstadoSalidaGuia(item.estadoTramo)}
                                    </span>
                                </div>
                                <div className="cifra mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-2">
                                    <span>{item.fechaHora}</span>
                                    {item.offline ? (
                                        <span className="font-bold text-espera">
                                            Pendiente de sincronizar
                                        </span>
                                    ) : null}
                                </div>
                            </div>
                        ))}
                    </div>

                    <div className="mt-6 flex justify-end border-t border-linea pt-4">
                        <button
                            type="button"
                            onClick={() => setModalHistorialAbierto(false)}
                            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full bg-indigo px-6 py-2 text-sm font-bold text-white transition hover:bg-indigo-hover"
                        >
                            Cerrar
                        </button>
                    </div>
                </Modal>
            ) : null}
        </section>
    );
}
