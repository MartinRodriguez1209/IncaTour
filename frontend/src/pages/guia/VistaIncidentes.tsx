import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Check, CheckCircle2, Clock, Plus, X } from "lucide-react";
import Modal from "../../components/Modal";
import { IniciarSalida } from "./IniciarSalida";
import Alerta from "../../components/Alerta";
import DialogoConfirmacion from "../../components/DialogoConfirmacion";
import { ErrorApi } from "../../services/clienteApi";
import {
    agregarHistorialLocalIncidente,
    esquemaIncidente,
    etiquetasNivelGravedad,
    etiquetasTipoIncidente,
    fechaLocalHoy,
    formatearFechaHora,
    guardarIncidenteOffline,
    nivelesGravedad,
    obtenerHistorialLocalIncidentes,
    admiteRegistros,
    nuevaClaveIncidente,
    tiposIncidente,
    usePasajerosSalida,
    useRegistrarIncidente,
    type DatosIncidenteForm,
    type DetalleSalidaGuia,
    type NivelGravedad,
    type RegistroHistorialIncidente,
    type SalidaGuiaResumen,
} from "../../services/guiaService";
import type { SincronizacionIncidentes } from "./useSincronizacionIncidentes";
import { siguienteOrdenAviso } from "./useSincronizacionAvances";

type VistaIncidentesProps = {
    salidaActual: SalidaGuiaResumen | null;
    detalleSalida: DetalleSalidaGuia | null;
    sincronizacion: SincronizacionIncidentes;
    /** Avisa si hay un incidente a medio cargar, que se perdería al cambiar de salida */
    onCambioEdicion: (enCurso: boolean) => void;
    cargando?: boolean;
};

export function VistaIncidentes({
    salidaActual,
    detalleSalida,
    sincronizacion,
    onCambioEdicion,
    cargando = false,
}: VistaIncidentesProps) {
    const idsalida = salidaActual?.idsalida ?? 0;
    const registrarIncidenteMutation = useRegistrarIncidente();
    const { data: pasajerosSalida = [] } = usePasajerosSalida(idsalida);
    const enviandoRef = useRef(false);

    const [modalDescartarAbierto, setModalDescartarAbierto] = useState(false);
    const [modalHistorialAbierto, setModalHistorialAbierto] = useState(false);
    const [modalMasPasajerosAbierto, setModalMasPasajerosAbierto] = useState(false);
    const [mensajeFeedback, setMensajeFeedback] = useState<{
        tipo: "exito" | "error" | "advertencia";
        texto: string;
        orden: number;
    } | null>(null);

    // FE-38: si después se sincronizó la cola, el aviso del portal reemplaza al de esta vista ("Sin conexión…")
    const avisoVisible =
        mensajeFeedback &&
        !(sincronizacion.mensaje && sincronizacion.mensaje.orden > mensajeFeedback.orden)
            ? mensajeFeedback
            : null;

    const [pasajerosSeleccionados, setPasajerosSeleccionados] = useState<number[]>([]);

    const delServidor: RegistroHistorialIncidente[] = (detalleSalida?.incidentes ?? []).map(
        (i) => ({
            id: `inc_${i.idincidente}`,
            tipoIncidente: i.tipoIncidente,
            nivelGravedad: i.nivelGravedad,
            descripcion: i.descripcion,
            fechaHora: formatearFechaHora(i.fechaHoraReporte),
        }),
    );
    const idsDelServidor = new Set(delServidor.map((i) => i.id));
    const idsPendientes = new Set(sincronizacion.pendientes.map((p) => p.idLocal));
    const historialIncidentes = [
        ...obtenerHistorialLocalIncidentes(idsalida).filter(
            (i) =>
                !idsDelServidor.has(i.id) &&
                (!i.id.startsWith("off_") || idsPendientes.has(i.id)),
        ),
        ...delServidor,
    ];

    const fechaHoy = fechaLocalHoy();
    const horaActual = new Date().toTimeString().slice(0, 5);

    const {
        register,
        handleSubmit,
        control,
        reset,
        setValue,
        formState: { errors, isDirty },
    } = useForm<DatosIncidenteForm>({
        resolver: zodResolver(esquemaIncidente),
        defaultValues: {
            tipoIncidente: "ACCIDENTE",
            descripcion: "",
            nivelGravedad: "BAJO",
            fechaOcurrencia: fechaHoy,
            horaOcurrencia: horaActual,
            pasajerosAfectados: [],
        },
    });

    const valoresForm = useWatch({ control });
    const textoDescripcion = valoresForm.descripcion ?? "";
    const tipoActual = valoresForm.tipoIncidente ?? "ACCIDENTE";
    const gravedadActual = valoresForm.nivelGravedad ?? "BAJO";

    const enEdicion = isDirty || pasajerosSeleccionados.length > 0;
    useEffect(() => {
        onCambioEdicion(enEdicion);
        return () => onCambioEdicion(false);
    }, [enEdicion, onCambioEdicion]);

    if (!salidaActual || idsalida <= 0) {
        return (
            <section aria-label="Notificar incidente operativo" className="space-y-4">
                <header>
                    <h1 className="font-headline text-3xl font-bold tracking-tight text-indigo">
                        Notificar incidente
                    </h1>
                </header>
                <div className="rounded-3xl border border-linea bg-white p-8 text-center text-sm text-indigo-2">
                    {cargando
                        ? "Cargando información de la salida..."
                        : "No tenés una salida asignada seleccionada para notificar incidentes."}
                </div>
            </section>
        );
    }

    function alternarPasajero(idpasajero: number) {
        setPasajerosSeleccionados((prev) =>
            prev.includes(idpasajero)
                ? prev.filter((id) => id !== idpasajero)
                : [...prev, idpasajero],
        );
    }

    function descartarFormulario() {
        reset({
            tipoIncidente: "ACCIDENTE",
            descripcion: "",
            nivelGravedad: "BAJO",
            fechaOcurrencia: fechaLocalHoy(),
            horaOcurrencia: new Date().toTimeString().slice(0, 5),
            pasajerosAfectados: [],
        });
        setPasajerosSeleccionados([]);
        setMensajeFeedback(null);
        setModalDescartarAbierto(false);
    }

    async function enviarIncidente(datos: DatosIncidenteForm) {
        if (enviandoRef.current) return;
        enviandoRef.current = true;

        try {
            setMensajeFeedback(null);

            const fechaHoraCombinada = `${datos.fechaOcurrencia}T${datos.horaOcurrencia}:00`;
            const fechaHoraIso = new Date(fechaHoraCombinada).toISOString();
            const payload = {
                tipoIncidente: datos.tipoIncidente,
                descripcion: datos.descripcion.trim(),
                nivelGravedad: datos.nivelGravedad,
                fechaHoraOcurrencia: fechaHoraIso,
                pasajerosAfectados:
                    pasajerosSeleccionados.length > 0 ? pasajerosSeleccionados : undefined,
                // La misma clave va en el envío directo y en la cola sin señal: si la respuesta se pierde, no se duplica
                claveCliente: nuevaClaveIncidente(),
            };

            function registrarEnHistorial(id: string) {
                const item: RegistroHistorialIncidente = {
                    id,
                    tipoIncidente: datos.tipoIncidente,
                    nivelGravedad: datos.nivelGravedad,
                    descripcion: datos.descripcion.trim(),
                    fechaHora: formatearFechaHora(fechaHoraIso),
                };
                agregarHistorialLocalIncidente(idsalida, item);
                descartarFormulario();
            }

            function guardarSinSenal() {
                registrarEnHistorial(guardarIncidenteOffline(idsalida, payload).idLocal);
                sincronizacion.refrescar();
                setMensajeFeedback({
                    orden: siguienteOrdenAviso(),
                    tipo: "advertencia",
                    texto: "Sin conexión: el incidente quedó guardado en tu dispositivo y se enviará cuando recuperes señal.",
                });
            }

            if (!navigator.onLine) {
                guardarSinSenal();
                return;
            }

            try {
                const respuesta = await registrarIncidenteMutation.mutateAsync({
                    idsalida,
                    payload,
                });

                const idGenerado = String(
                    (respuesta.data as { idincidente?: number } | undefined)?.idincidente ??
                        historialIncidentes.length + 1,
                );
                registrarEnHistorial(`inc_${idGenerado}`);

                setMensajeFeedback({
                    orden: siguienteOrdenAviso(),
                    tipo: "exito",
                    texto: "Notificación de incidente enviada exitosamente al equipo de administración.",
                });
            } catch (error: unknown) {
                if (!(error instanceof ErrorApi)) {
                    guardarSinSenal();
                    return;
                }
                setMensajeFeedback({
                    orden: siguienteOrdenAviso(),
                    tipo: "error",
                    texto:
                        error.message || "Ocurrió un error al intentar notificar el incidente.",
                });
            }
        } finally {
            enviandoRef.current = false;
        }
    }

    const listaPasajeros =
        pasajerosSalida.length > 0
            ? pasajerosSalida
            : detalleSalida?.nomina?.map((p) => ({
                  idpasajero: p.idpasajero,
                  nombreCompleto: p.nombreCompleto,
                  nroPasaporte: p.nroPasaporte,
              })) ?? [];

    function clasePastillaGravedad(gravedad: NivelGravedad): string {
        if (gravedad === "CRITICO")
            return "border border-critico/30 bg-critico-tint text-critico-ink";
        if (gravedad === "MEDIO")
            return "border border-espera/30 bg-espera-tint text-espera";
        return "border border-chilca/25 bg-chilca-tint text-chilca";
    }

    const habilitado = admiteRegistros(salidaActual.estado);

    return (
        <section aria-label="Notificar incidente operativo" className="space-y-4">
            <header className="space-y-1">
                <h1 className="font-headline text-3xl font-bold tracking-tight text-indigo">
                    Notificar incidente
                </h1>
                <p className="cifra text-sm leading-relaxed text-indigo-2">
                    Salida {salidaActual.nroSalida} · {salidaActual.circuito} · Si no hay señal,
                    queda guardado y se envía solo.
                </p>
            </header>

            {/* FORMULARIO PRINCIPAL DE INCIDENTE */}
            <article className="space-y-4 rounded-3xl border border-linea bg-white p-5 shadow-[0_10px_26px_rgba(35,40,80,0.05)] sm:p-6">
                <h2 className="font-headline text-2xl font-bold text-indigo">
                    Datos del incidente
                </h2>

                {habilitado ? null : (
                    <div>
                        {salidaActual.estado === "PUBLICADA" ||
                        salidaActual.estado === "CERRADA" ? (
                            <IniciarSalida
                                salida={salidaActual}
                                motivo="Para registrar incidentes primero hay que iniciar la salida."
                            />
                        ) : (
                            <Alerta tipo="informacion">
                                Esta salida ya terminó: no admite incidentes nuevos.
                            </Alerta>
                        )}
                    </div>
                )}

                <form onSubmit={(e) => void handleSubmit(enviarIncidente)(e)} noValidate>
                    <fieldset
                        disabled={!habilitado}
                        className="min-w-0 space-y-5 disabled:opacity-60"
                    >
                        {avisoVisible ? (
                            <Alerta tipo={avisoVisible.tipo}>{avisoVisible.texto}</Alerta>
                        ) : null}

                        <input type="hidden" {...register("tipoIncidente")} />
                        <input type="hidden" {...register("nivelGravedad")} />

                        {/* TIPO DE INCIDENTE (PÍLDORAS TÁCTILES) */}
                        <div className="space-y-2">
                            <span className="block text-xs font-bold text-indigo sm:text-sm">
                                Tipo de incidente *
                            </span>
                            <div
                                role="radiogroup"
                                aria-label="Tipo de incidente"
                                className="grid grid-cols-2 gap-2 sm:grid-cols-3"
                            >
                                {tiposIncidente.map((t) => {
                                    const activo = tipoActual === t;
                                    return (
                                        <button
                                            key={t}
                                            type="button"
                                            role="radio"
                                            aria-checked={activo}
                                            onClick={() =>
                                                setValue("tipoIncidente", t, {
                                                    shouldDirty: true,
                                                    shouldValidate: true,
                                                })
                                            }
                                            className={`min-h-[44px] cursor-pointer rounded-full px-3 py-2 text-xs font-bold transition sm:text-sm ${
                                                activo
                                                    ? "border-2 border-indigo bg-indigo-claro text-indigo shadow-xs"
                                                    : "border border-linea bg-algodon text-indigo-2 hover:border-indigo/40 hover:text-indigo"
                                            }`}
                                        >
                                            {etiquetasTipoIncidente[t]}
                                        </button>
                                    );
                                })}
                            </div>
                            {errors.tipoIncidente ? (
                                <span className="text-xs font-semibold text-critico">
                                    {errors.tipoIncidente.message}
                                </span>
                            ) : null}
                        </div>

                        {/* NIVEL DE GRAVEDAD (PÍLDORAS TÁCTILES SEMÁNTICAS) */}
                        <div className="space-y-2">
                            <span className="block text-xs font-bold text-indigo sm:text-sm">
                                Nivel de gravedad *
                            </span>
                            <div
                                role="radiogroup"
                                aria-label="Nivel de gravedad"
                                className="grid grid-cols-3 gap-2"
                            >
                                {nivelesGravedad.map((g) => {
                                    const activo = gravedadActual === g;
                                    const estiloActivo =
                                        g === "CRITICO"
                                            ? "border-2 border-cochinilla bg-critico-tint text-cochinilla"
                                            : g === "MEDIO"
                                              ? "border-2 border-espera bg-espera-tint text-espera"
                                              : "border-2 border-chilca bg-chilca-tint text-chilca";
                                    return (
                                        <button
                                            key={g}
                                            type="button"
                                            role="radio"
                                            aria-checked={activo}
                                            onClick={() =>
                                                setValue("nivelGravedad", g, {
                                                    shouldDirty: true,
                                                    shouldValidate: true,
                                                })
                                            }
                                            className={`inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-extrabold transition sm:text-sm ${
                                                activo
                                                    ? estiloActivo
                                                    : "border border-linea bg-algodon text-indigo-2 hover:border-indigo/40 hover:text-indigo"
                                            }`}
                                        >
                                            {g === "CRITICO" ? (
                                                <span
                                                    className={`size-2 rounded-full ${
                                                        activo ? "bg-cochinilla" : "bg-cochinilla/60"
                                                    }`}
                                                    aria-hidden
                                                />
                                            ) : null}
                                            <span>{etiquetasNivelGravedad[g]}</span>
                                        </button>
                                    );
                                })}
                            </div>
                            {errors.nivelGravedad ? (
                                <span className="text-xs font-semibold text-critico">
                                    {errors.nivelGravedad.message}
                                </span>
                            ) : null}
                        </div>

                        {/* FECHA Y HORA */}
                        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                            <label className="grid min-w-0 gap-1.5 text-xs font-bold text-indigo sm:text-sm">
                                <span>Fecha del incidente *</span>
                                <input
                                    type="date"
                                    {...register("fechaOcurrencia")}
                                    className="cifra min-h-12 w-full min-w-0 rounded-full border border-piedra-borde/60 bg-algodon px-4 py-2.5 text-base font-semibold text-indigo outline-none transition focus:border-indigo focus:bg-white focus:ring-2 focus:ring-indigo/15 sm:text-sm"
                                />
                                {errors.fechaOcurrencia ? (
                                    <span className="text-xs font-semibold text-critico">
                                        {errors.fechaOcurrencia.message}
                                    </span>
                                ) : null}
                            </label>

                            <label className="grid min-w-0 gap-1.5 text-xs font-bold text-indigo sm:text-sm">
                                <span>Hora del incidente *</span>
                                <input
                                    type="time"
                                    {...register("horaOcurrencia")}
                                    className="cifra min-h-12 w-full min-w-0 rounded-full border border-piedra-borde/60 bg-algodon px-4 py-2.5 text-base font-semibold text-indigo outline-none transition focus:border-indigo focus:bg-white focus:ring-2 focus:ring-indigo/15 sm:text-sm"
                                />
                                {errors.horaOcurrencia ? (
                                    <span className="text-xs font-semibold text-critico">
                                        {errors.horaOcurrencia.message}
                                    </span>
                                ) : null}
                            </label>
                        </div>

                        {/* DESCRIPCIÓN */}
                        <label className="grid min-w-0 gap-1.5 text-xs font-bold text-indigo sm:text-sm">
                            <span>Descripción del incidente *</span>
                            <textarea
                                rows={4}
                                maxLength={1000}
                                placeholder="Describí lo ocurrido y las medidas tomadas en terreno (mínimo 5 caracteres)..."
                                {...register("descripcion")}
                                className="w-full min-w-0 rounded-3xl border border-piedra-borde/60 bg-algodon p-4 text-base leading-relaxed font-normal text-indigo outline-none transition focus:border-indigo focus:bg-white focus:ring-2 focus:ring-indigo/15 sm:text-sm"
                            />
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span>
                                    {errors.descripcion ? (
                                        <span className="font-semibold text-critico">
                                            {errors.descripcion.message}
                                        </span>
                                    ) : (
                                        <span className="font-medium text-indigo-2">
                                            Entre 5 y 1000 caracteres
                                        </span>
                                    )}
                                </span>
                                <span className="cifra font-semibold text-indigo-2">
                                    {textoDescripcion.length}/1000
                                </span>
                            </div>
                        </label>

                        {/* PASAJEROS AFECTADOS (CHIPS TÁCTILES) */}
                        <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-bold text-indigo sm:text-sm">
                                    Pasajeros afectados (opcional)
                                </span>
                                {pasajerosSeleccionados.length > 0 ? (
                                    <span className="cifra text-xs font-extrabold text-cochinilla">
                                        {pasajerosSeleccionados.length} seleccionado(s)
                                    </span>
                                ) : null}
                            </div>

                            {listaPasajeros.length > 0 ? (
                                <div className="flex flex-wrap gap-2">
                                    {listaPasajeros.slice(0, 6).map((p) => {
                                        const seleccionado = pasajerosSeleccionados.includes(
                                            p.idpasajero,
                                        );
                                        return (
                                            <button
                                                key={p.idpasajero}
                                                type="button"
                                                aria-pressed={seleccionado}
                                                aria-label={`Afectado: ${p.nombreCompleto}`}
                                                onClick={() => alternarPasajero(p.idpasajero)}
                                                className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                                                    seleccionado
                                                        ? "border-2 border-indigo bg-indigo-claro text-indigo"
                                                        : "border border-linea bg-algodon text-indigo-2 hover:border-indigo/40 hover:text-indigo"
                                                }`}
                                            >
                                                {seleccionado ? (
                                                    <Check
                                                        className="size-3.5 shrink-0 stroke-[2.8]"
                                                        aria-hidden
                                                    />
                                                ) : null}
                                                <span>{p.nombreCompleto}</span>
                                            </button>
                                        );
                                    })}

                                    {listaPasajeros.length > 6 ? (
                                        <button
                                            type="button"
                                            onClick={() => setModalMasPasajerosAbierto(true)}
                                            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1 rounded-full border border-indigo/35 bg-white px-3.5 py-1.5 text-xs font-extrabold text-indigo transition hover:bg-indigo-claro"
                                        >
                                            <Plus className="size-3.5" aria-hidden />
                                            <span>Seleccionar pasajero ({listaPasajeros.length})</span>
                                        </button>
                                    ) : null}
                                </div>
                            ) : (
                                <p className="text-xs text-indigo-2">
                                    No hay pasajeros registrados para esta salida.
                                </p>
                            )}
                        </div>

                        {/* BOTONES DE ACCIÓN */}
                        <div className="space-y-2.5 pt-1">
                            <button
                                type="submit"
                                disabled={!habilitado || registrarIncidenteMutation.isPending}
                                className="inline-flex min-h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-cochinilla px-6 py-3 text-base font-bold text-white shadow-sm transition hover:bg-cochinilla-hover disabled:cursor-not-allowed disabled:opacity-55"
                            >
                                <span>
                                    {registrarIncidenteMutation.isPending
                                        ? "Enviando…"
                                        : "Enviar Notificación"}
                                </span>
                                <ArrowRight className="size-4.5 shrink-0" aria-hidden />
                            </button>

                            {enEdicion ? (
                                <button
                                    type="button"
                                    onClick={() => setModalDescartarAbierto(true)}
                                    className="inline-flex min-h-[42px] w-full cursor-pointer items-center justify-center rounded-full border border-linea bg-algodon px-4 py-2 text-xs font-bold text-indigo-2 transition hover:border-indigo/40 hover:text-indigo"
                                >
                                    Descartar borrador
                                </button>
                            ) : null}
                        </div>
                    </fieldset>
                </form>
            </article>

            {/* INCIDENTES REPORTADOS EN ESTA SALIDA */}
            <article className="space-y-3.5 rounded-3xl border border-linea bg-white p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="cifra font-headline text-xl font-bold text-indigo">
                        Incidentes reportados en esta salida ({historialIncidentes.length})
                    </h2>
                    {historialIncidentes.length > 3 ? (
                        <button
                            type="button"
                            onClick={() => setModalHistorialAbierto(true)}
                            className="cursor-pointer text-xs font-extrabold text-indigo hover:text-cochinilla"
                        >
                            Ver historial →
                        </button>
                    ) : null}
                </div>

                {historialIncidentes.length > 0 ? (
                    <div className="space-y-3">
                        {historialIncidentes.slice(0, 3).map((item) => {
                            const pendienteEnvio = idsPendientes.has(item.id);
                            return (
                                <div
                                    key={item.id}
                                    className="space-y-2 rounded-2xl border border-linea bg-algodon/75 p-4"
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span
                                            className={`rounded-full px-3 py-0.5 text-xs font-bold ${clasePastillaGravedad(
                                                item.nivelGravedad,
                                            )}`}
                                        >
                                            {etiquetasNivelGravedad[item.nivelGravedad] ??
                                                item.nivelGravedad}{" "}
                                            ·{" "}
                                            {etiquetasTipoIncidente[item.tipoIncidente] ??
                                                item.tipoIncidente}
                                        </span>
                                        <span className="cifra text-xs font-semibold text-indigo-2">
                                            {item.fechaHora}
                                        </span>
                                    </div>

                                    <p className="text-sm leading-relaxed text-indigo">
                                        {item.descripcion}
                                    </p>

                                    <p
                                        className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                                            pendienteEnvio ? "text-espera" : "text-chilca"
                                        }`}
                                    >
                                        {pendienteEnvio ? (
                                            <>
                                                <Clock className="size-3.5 shrink-0" aria-hidden />
                                                <span>Pendiente de envío (guardado en teléfono)</span>
                                            </>
                                        ) : (
                                            <>
                                                <CheckCircle2
                                                    className="size-3.5 shrink-0"
                                                    aria-hidden
                                                />
                                                <span>Recibido por gestión</span>
                                            </>
                                        )}
                                    </p>
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <p className="py-4 text-center text-xs text-indigo-2">
                        No hay incidentes reportados en esta salida.
                    </p>
                )}
            </article>

            {/* MODAL DE DESCARTE */}
            <DialogoConfirmacion
                abierto={modalDescartarAbierto}
                titulo="¿Descartar los datos ingresados?"
                descripcion="Los datos del incidente y los pasajeros seleccionados se limpiarán del formulario."
                textoConfirmar="Sí, descartar"
                textoCancelar="Seguir editando"
                onConfirmar={descartarFormulario}
                onCancelar={() => setModalDescartarAbierto(false)}
            />

            {/* MODAL SELECCIÓN COMPLETA DE PASAJEROS AFECTADOS */}
            {modalMasPasajerosAbierto ? (
                <Modal
                    onCerrar={() => setModalMasPasajerosAbierto(false)}
                    etiqueta="Seleccionar pasajeros afectados"
                    className="portal-moderna p-5 sm:p-6 md:rounded-3xl"
                >
                    <div className="flex items-start justify-between gap-3 border-b border-linea pb-4">
                        <div>
                            <p className="cifra text-xs font-extrabold uppercase tracking-wider text-cochinilla">
                                Salida {salidaActual.nroSalida}
                            </p>
                            <h2 className="font-headline text-2xl font-bold text-indigo">
                                Pasajeros de la salida
                            </h2>
                            <p className="text-xs text-indigo-2">
                                Marcá los pasajeros afectados por el incidente.
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => setModalMasPasajerosAbierto(false)}
                            aria-label="Cerrar"
                            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-full border border-linea bg-algodon px-3 py-1 text-xs font-bold text-indigo hover:bg-indigo-claro"
                        >
                            <X className="size-4" aria-hidden />
                        </button>
                    </div>

                    <div className="mt-4 divide-y divide-linea">
                        {listaPasajeros.map((p) => {
                            const marcado = pasajerosSeleccionados.includes(p.idpasajero);
                            return (
                                <label
                                    key={p.idpasajero}
                                    className="flex cursor-pointer items-center justify-between gap-3 py-3"
                                >
                                    <div className="min-w-0">
                                        <p className="truncate text-sm font-bold text-indigo">
                                            {p.nombreCompleto}
                                        </p>
                                        <p className="cifra text-xs text-indigo-2">
                                            Pasaporte {p.nroPasaporte}
                                        </p>
                                    </div>
                                    <input
                                        type="checkbox"
                                        checked={marcado}
                                        onChange={() => alternarPasajero(p.idpasajero)}
                                        aria-label={`Afectado: ${p.nombreCompleto}`}
                                        className="size-5 rounded border-piedra-borde accent-indigo"
                                    />
                                </label>
                            );
                        })}
                    </div>

                    <div className="mt-6 flex items-center justify-between border-t border-linea pt-4">
                        <span className="cifra text-xs font-bold text-indigo-2">
                            {pasajerosSeleccionados.length} pasajero(s) seleccionado(s)
                        </span>
                        <button
                            type="button"
                            onClick={() => setModalMasPasajerosAbierto(false)}
                            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full bg-indigo px-6 py-2 text-sm font-bold text-white transition hover:bg-indigo-hover"
                        >
                            Listo
                        </button>
                    </div>
                </Modal>
            ) : null}

            {/* MODAL HISTORIAL COMPLETO DE INCIDENTES */}
            {modalHistorialAbierto ? (
                <Modal
                    onCerrar={() => setModalHistorialAbierto(false)}
                    etiqueta="Historial de incidentes de la salida"
                    className="portal-moderna p-5 sm:p-6 md:rounded-3xl"
                >
                    <div className="flex items-start justify-between gap-3 border-b border-linea pb-4">
                        <div>
                            <p className="text-xs font-extrabold uppercase tracking-wider text-cochinilla">
                                {salidaActual.circuito}
                            </p>
                            <h2 className="font-headline text-2xl font-bold text-indigo">
                                Historial de incidentes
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
                        {historialIncidentes.map((item) => (
                            <div key={item.id} className="space-y-1.5 py-3 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span
                                        className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${clasePastillaGravedad(
                                            item.nivelGravedad,
                                        )}`}
                                    >
                                        {etiquetasNivelGravedad[item.nivelGravedad] ??
                                            item.nivelGravedad}{" "}
                                        ·{" "}
                                        {etiquetasTipoIncidente[item.tipoIncidente] ??
                                            item.tipoIncidente}
                                    </span>
                                    <span className="cifra font-semibold text-indigo-2">
                                        {item.fechaHora}
                                        {idsPendientes.has(item.id) ? " (Pendiente de envío)" : ""}
                                    </span>
                                </div>
                                <p className="text-sm text-indigo">{item.descripcion}</p>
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
