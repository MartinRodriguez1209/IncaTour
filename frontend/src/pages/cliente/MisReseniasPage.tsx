import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useSearchParams } from "react-router-dom";
import { Calendar, CheckCircle2, Clock, Compass, MessageSquareQuote, Sparkles, Star } from "lucide-react";
import Alerta from "../../components/Alerta";
import EstadoListado from "../../components/EstadoListado";
import Paginacion from "../../components/Paginacion";
import {
    esquemaPublicarResenia,
    etiquetaEstadoSalidaCliente,
    formatearFechaUtcCorta,
    formatearRangoFechasUtc,
    useHistorialReservasResenia,
    usePublicarReseniaCliente,
    type DatosPublicarReseniaForm,
    type ItemHistorialResenia,
} from "../../services/clientePortalService";

const FILAS_POR_PAGINA = 6;

const ETIQUETAS_ESTRELLAS: Record<number, string> = {
    1: "1 de 5 · Muy insatisfecho",
    2: "2 de 5 · Insatisfecho",
    3: "3 de 5 · Aceptable",
    4: "4 de 5 · Muy buena experiencia",
    5: "5 de 5 · Excelente e inolvidable",
};

function EstrellasVisuales({ valoracion }: { valoracion: number }) {
    const llenas = Math.max(0, Math.min(5, Math.round(valoracion)));
    return (
        <span
            className="inline-flex items-center gap-0.5"
            aria-label={`${llenas} de 5 estrellas`}
        >
            {[1, 2, 3, 4, 5].map((n) => (
                <Star
                    key={n}
                    aria-hidden
                    className={`size-4 ${
                        n <= llenas
                            ? "fill-qolle text-qolle"
                            : "fill-transparent text-piedra-borde/45"
                    }`}
                />
            ))}
        </span>
    );
}

function MisReseniasPage() {
    const [searchParams, setSearchParams] = useSearchParams();
    const idSalidaPreseleccionada = Number(searchParams.get("idsalida") || 0);

    const [paginaActual, setPaginaActual] = useState(1);
    const [idSalidaActiva, setIdSalidaActiva] = useState<number | null>(null);
    const [mensajeExito, setMensajeExito] = useState<string | null>(null);

    const {
        data: historial = [],
        isLoading: cargandoHistorial,
        isError: errorHistorial,
        error: objErrorHistorial,
    } = useHistorialReservasResenia();

    const publicarMutacion = usePublicarReseniaCliente();

    const {
        register,
        handleSubmit,
        setValue,
        watch,
        reset,
        formState: { errors },
    } = useForm<DatosPublicarReseniaForm>({
        resolver: zodResolver(esquemaPublicarResenia),
        defaultValues: {
            idsalida: 0,
            valoracion: 5,
            comentario: "",
        },
    });

    const valoracionActual = watch("valoracion");
    const comentarioActual = watch("comentario") ?? "";

    useEffect(() => {
        document.title = "Publicar reseña · IncaTour";
    }, []);

    // Salidas pendientes de reseña (deduplicadas por idsalida por si el cliente tiene dos reservas en la misma salida)
    const pendientesDeResenar = useMemo(() => {
        const vistas = new Set<number>();
        const lista: ItemHistorialResenia[] = [];
        for (const item of historial) {
            if (item.puedeResenar && !item.resenia && !vistas.has(item.salida.idsalida)) {
                vistas.add(item.salida.idsalida);
                lista.push(item);
            }
        }
        return lista;
    }, [historial]);

    const itemActivo = useMemo(() => {
        if (pendientesDeResenar.length === 0) return null;
        if (idSalidaActiva !== null) {
            const coincidencia = pendientesDeResenar.find(
                (item) => item.salida.idsalida === idSalidaActiva,
            );
            if (coincidencia) return coincidencia;
        }
        return pendientesDeResenar[0] ?? null;
    }, [pendientesDeResenar, idSalidaActiva]);

    function seleccionarItemParaResenar(item: ItemHistorialResenia) {
        setMensajeExito(null);
        publicarMutacion.reset();
        setIdSalidaActiva(item.salida.idsalida);
        reset({
            idsalida: item.salida.idsalida,
            valoracion: 5,
            comentario: "",
        });
    }

    // Sincroniza el campo oculto idsalida cuando cambia itemActivo (por carga inicial o tras publicar)
    useEffect(() => {
        if (!itemActivo) return;
        setValue("idsalida", itemActivo.salida.idsalida);
    }, [itemActivo, setValue]);

    // Si viene ?idsalida=... en la URL y esa salida es reseñable, la selecciona automáticamente
    useEffect(() => {
        if (!idSalidaPreseleccionada || historial.length === 0) return;
        const itemsSalida = historial.filter(
            (item) => item.salida.idsalida === idSalidaPreseleccionada,
        );
        const candidato = itemsSalida.find((item) => item.puedeResenar && !item.resenia);
        if (candidato) {
            seleccionarItemParaResenar(candidato);
        } else if (itemsSalida.some((item) => item.resenia)) {
            setMensajeExito("Ya reseñaste esta salida.");
        }
        setSearchParams({}, { replace: true });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [idSalidaPreseleccionada, historial, setSearchParams]);

    function enviarResenia(datos: DatosPublicarReseniaForm) {
        publicarMutacion.mutate(
            {
                idsalida: datos.idsalida,
                valoracion: datos.valoracion,
                comentario: datos.comentario?.trim() || null,
            },
            {
                onSuccess: (respuesta) => {
                    setMensajeExito(respuesta.mensaje);
                    setIdSalidaActiva(null);
                    reset({
                        idsalida: 0,
                        valoracion: 5,
                        comentario: "",
                    });
                },
            },
        );
    }

    // Historial complementario: reseñas ya publicadas + viajes próximos o cancelados
    const historialOrdenado = useMemo(() => {
        return [...historial].sort((a, b) => {
            const pesoA = a.resenia ? 2 : a.puedeResenar ? 1 : 0;
            const pesoB = b.resenia ? 2 : b.puedeResenar ? 1 : 0;
            if (pesoB !== pesoA) return pesoB - pesoA;
            return b.salida.fechaInicio.localeCompare(a.salida.fechaInicio);
        });
    }, [historial]);

    const totalPaginas = Math.max(1, Math.ceil(historialOrdenado.length / FILAS_POR_PAGINA));
    const paginaSegura = Math.min(paginaActual, totalPaginas);

    const historialPaginado = useMemo(() => {
        const inicio = (paginaSegura - 1) * FILAS_POR_PAGINA;
        return historialOrdenado.slice(inicio, inicio + FILAS_POR_PAGINA);
    }, [historialOrdenado, paginaSegura]);

    return (
        <section
            aria-labelledby="resenias-cliente-titulo"
            className="mx-auto max-w-4xl space-y-8"
        >
            {/* ENCABEZADO EDITORIAL */}
            <header className="space-y-2">
                <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-cochinilla">
                    Experiencias en la montaña
                </p>
                <h1
                    id="resenias-cliente-titulo"
                    className="font-headline text-3xl font-bold tracking-tight text-indigo md:text-4xl"
                >
                    Publicar reseña
                </h1>
                <p className="max-w-2xl text-sm leading-relaxed text-indigo-2 sm:text-base">
                    Contanos cómo viviste el recorrido, los campamentos y el equipo de guías para orientar a próximos viajeros.
                </p>
            </header>

            {mensajeExito ? (
                <Alerta tipo="exito" titulo="Reseña registrada">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <span>{mensajeExito}</span>
                        <button
                            type="button"
                            onClick={() => setMensajeExito(null)}
                            className="cursor-pointer text-xs font-bold underline"
                        >
                            Cerrar aviso
                        </button>
                    </div>
                </Alerta>
            ) : null}

            {cargandoHistorial ? (
                <EstadoListado estado="cargando" />
            ) : errorHistorial ? (
                <EstadoListado
                    estado="error"
                    mensaje={
                        objErrorHistorial instanceof Error
                            ? objErrorHistorial.message
                            : "No se pudo consultar tu historial de reservas para reseñar."
                    }
                />
            ) : historial.length === 0 ? (
                <div className="rounded-3xl border border-linea bg-white p-8 text-center shadow-xs sm:p-10">
                    <p className="font-headline text-xl font-bold text-indigo">
                        Todavía no tenés viajes registrados en tu historial
                    </p>
                    <p className="mx-auto mt-2 max-w-md text-sm text-indigo-2">
                        Cuando completes una salida confirmada con IncaTour, vas a poder calificar tu experiencia desde acá.
                    </p>
                    <div className="mt-5">
                        <Link
                            to="/catalogo"
                            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-cochinilla px-6 py-2.5 text-sm font-bold text-white transition hover:bg-cochinilla-hover"
                        >
                            <Compass className="size-4 shrink-0" aria-hidden />
                            <span>Explorar catálogo</span>
                        </Link>
                    </div>
                </div>
            ) : (
                <>
                    {/* SECCIÓN 1: FORMULARIO INLINE PARA SALIDAS PENDIENTES DE CALIFICAR */}
                    {itemActivo ? (
                        <div
                            id="formulario-publicar-resenia"
                            className="overflow-hidden rounded-3xl border border-linea bg-white shadow-[0_14px_34px_rgba(35,40,80,0.06)]"
                        >
                            <div
                                className="h-1.5 w-full bg-gradient-to-r from-qolle via-cochinilla to-indigo"
                                aria-hidden
                            />
                            <div className="p-5 sm:p-8">
                                {pendientesDeResenar.length > 1 ? (
                                    <div className="mb-6 space-y-2 border-b border-linea pb-5">
                                        <p className="text-xs font-extrabold uppercase tracking-wider text-indigo-2">
                                            Tenés {pendientesDeResenar.length} viajes listos para calificar
                                        </p>
                                        <div className="flex flex-wrap gap-2">
                                            {pendientesDeResenar.map((opcion) => {
                                                const seleccionada =
                                                    opcion.salida.idsalida === itemActivo.salida.idsalida;
                                                return (
                                                    <button
                                                        key={opcion.salida.idsalida}
                                                        type="button"
                                                        onClick={() => seleccionarItemParaResenar(opcion)}
                                                        className={`inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-bold transition sm:text-sm ${
                                                            seleccionada
                                                                ? "border-indigo bg-indigo text-white"
                                                                : "border-linea bg-algodon text-indigo hover:border-indigo/40 hover:bg-indigo-claro"
                                                        }`}
                                                    >
                                                        <span>{opcion.salida.paquete.nombrePaquete}</span>
                                                        <span className="cifra opacity-80">
                                                            ·{" "}
                                                            {formatearRangoFechasUtc(
                                                                opcion.salida.fechaInicio,
                                                                opcion.salida.fechaFin,
                                                            )}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ) : null}

                                <div className="flex flex-wrap items-center justify-between gap-2.5">
                                    <span className="inline-flex items-center gap-1.5 rounded-full border border-espera/25 bg-espera-tint px-3 py-1 text-xs font-bold text-espera">
                                        <Sparkles className="size-3.5 shrink-0" aria-hidden />
                                        <span>Viaje listo para calificar</span>
                                    </span>
                                    <span className="cifra rounded-full border border-linea bg-algodon px-3 py-1 text-xs font-bold text-indigo">
                                        Reserva {itemActivo.nroReserva}
                                    </span>
                                </div>

                                <div className="mt-3">
                                    <h2
                                        id="modal-publicar-resenia-titulo"
                                        className="font-headline text-2xl font-bold text-indigo sm:text-3xl"
                                    >
                                        {itemActivo.salida.paquete.nombrePaquete}
                                    </h2>
                                    <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-indigo-2">
                                        <Calendar className="size-4 shrink-0 text-cochinilla" aria-hidden />
                                        <span className="cifra font-semibold text-indigo">
                                            Salida del{" "}
                                            {formatearRangoFechasUtc(
                                                itemActivo.salida.fechaInicio,
                                                itemActivo.salida.fechaFin,
                                            )}
                                        </span>
                                    </p>
                                </div>

                                <form
                                    onSubmit={handleSubmit(enviarResenia)}
                                    noValidate
                                    className="mt-6 space-y-6 border-t border-linea pt-6"
                                >
                                    {publicarMutacion.isError ? (
                                        <Alerta tipo="error">
                                            {publicarMutacion.error.message}
                                        </Alerta>
                                    ) : null}

                                    <input
                                        type="hidden"
                                        {...register("idsalida", { valueAsNumber: true })}
                                    />

                                    <div>
                                        <span className="mb-2.5 block text-sm font-bold text-indigo">
                                            ¿Cómo calificarías tu experiencia general? *
                                        </span>
                                        <div className="flex flex-wrap items-center gap-3">
                                            <div
                                                role="radiogroup"
                                                aria-label="Valoración de 1 a 5 estrellas"
                                                className="flex flex-wrap items-center gap-2"
                                            >
                                                {[1, 2, 3, 4, 5].map((estrella) => {
                                                    const activa = estrella <= valoracionActual;
                                                    return (
                                                        <button
                                                            key={estrella}
                                                            type="button"
                                                            role="radio"
                                                            aria-checked={valoracionActual === estrella}
                                                            aria-label={`${estrella} ${
                                                                estrella === 1 ? "estrella" : "estrellas"
                                                            }`}
                                                            onClick={() =>
                                                                setValue("valoracion", estrella, {
                                                                    shouldValidate: true,
                                                                })
                                                            }
                                                            className={`grid size-12 cursor-pointer place-items-center rounded-2xl border-2 transition sm:size-13 ${
                                                                activa
                                                                    ? "border-qolle bg-espera-tint/70 text-qolle shadow-xs"
                                                                    : "border-linea bg-algodon text-piedra-borde/55 hover:border-qolle/60 hover:text-qolle"
                                                            }`}
                                                        >
                                                            <Star
                                                                aria-hidden
                                                                className={`size-6 ${
                                                                    activa
                                                                        ? "fill-qolle text-qolle"
                                                                        : "fill-transparent"
                                                                }`}
                                                            />
                                                        </button>
                                                    );
                                                })}
                                            </div>

                                            <span className="cifra inline-flex items-center rounded-full border border-linea bg-algodon px-3.5 py-1.5 text-xs font-bold text-indigo sm:text-sm">
                                                {ETIQUETAS_ESTRELLAS[valoracionActual] ??
                                                    `${valoracionActual} estrellas`}
                                            </span>
                                        </div>
                                        {errors.valoracion ? (
                                            <p
                                                role="alert"
                                                className="mt-1.5 text-xs font-semibold text-critico"
                                            >
                                                {errors.valoracion.message}
                                            </p>
                                        ) : null}
                                    </div>

                                    <div>
                                        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                                            <label
                                                htmlFor="comentario-resenia"
                                                className="text-sm font-bold text-indigo"
                                            >
                                                Comentario sobre tu experiencia (opcional)
                                            </label>
                                            <span className="cifra text-xs font-semibold text-indigo-2">
                                                {comentarioActual.length} / 1000 caracteres
                                            </span>
                                        </div>
                                        <textarea
                                            id="comentario-resenia"
                                            rows={4}
                                            placeholder="Contanos qué te parecieron el sendero, los campamentos, los guías y la organización..."
                                            {...register("comentario")}
                                            className="w-full rounded-2xl border border-piedra-borde/55 bg-algodon p-3.5 text-sm leading-relaxed text-indigo outline-none transition focus:border-indigo focus:bg-white focus:ring-2 focus:ring-indigo/15"
                                        />
                                        {errors.comentario ? (
                                            <p
                                                role="alert"
                                                className="mt-1.5 text-xs font-semibold text-critico"
                                            >
                                                {errors.comentario.message}
                                            </p>
                                        ) : null}
                                    </div>

                                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                        <p className="text-xs text-indigo-2">
                                            Tu reseña se mostrará junto a la ficha pública de{" "}
                                            <strong className="font-bold text-indigo">
                                                {itemActivo.salida.paquete.nombrePaquete}
                                            </strong>
                                            .
                                        </p>
                                        <button
                                            type="submit"
                                            disabled={publicarMutacion.isPending}
                                            className="inline-flex min-h-[50px] cursor-pointer items-center justify-center rounded-full bg-cochinilla px-7 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-cochinilla-hover disabled:cursor-not-allowed disabled:opacity-60"
                                        >
                                            {publicarMutacion.isPending
                                                ? "Publicando…"
                                                : "Publicar reseña"}
                                        </button>
                                    </div>
                                </form>
                            </div>
                        </div>
                    ) : (
                        <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-linea bg-white p-6">
                            <div className="flex items-start gap-3">
                                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-chilca-tint text-chilca">
                                    <CheckCircle2 className="size-5" aria-hidden />
                                </span>
                                <div>
                                    <h2 className="font-headline text-lg font-bold text-indigo">
                                        Estás al día con tus reseñas
                                    </h2>
                                    <p className="mt-0.5 text-sm text-indigo-2">
                                        Tus próximos viajes confirmados se habilitarán para calificar en cuanto finalice la salida.
                                    </p>
                                </div>
                            </div>
                            <Link
                                to="/mis-reservas"
                                className="inline-flex min-h-[42px] items-center justify-center rounded-full border-2 border-indigo bg-white px-4 py-2 text-xs font-bold text-indigo transition hover:bg-indigo-claro sm:text-sm"
                            >
                                Ver mis reservas
                            </Link>
                        </div>
                    )}

                    {/* SECCIÓN 2: TUS RESEÑAS PUBLICADAS E HISTORIAL DE VIAJES */}
                    <div className="space-y-4">
                        <div className="flex flex-wrap items-end justify-between gap-2">
                            <div>
                                <h2 className="font-headline text-2xl font-bold text-indigo">
                                    Tus reseñas e historial de salidas
                                </h2>
                                <p className="text-xs text-indigo-2 sm:text-sm">
                                    Registro completo de tus viajes finalizados y próximos con IncaTour.
                                </p>
                            </div>
                            <span className="cifra text-xs font-bold text-indigo-2">
                                {historial.length} {historial.length === 1 ? "registro" : "registros"}
                            </span>
                        </div>

                        <div className="space-y-3">
                            {historialPaginado.map((fila) => {
                                const esActivaEnForm =
                                    Boolean(itemActivo) &&
                                    !fila.resenia &&
                                    fila.puedeResenar &&
                                    fila.salida.idsalida === itemActivo?.salida.idsalida;

                                return (
                                    <article
                                        key={fila.idreserva}
                                        className="rounded-3xl border border-linea bg-white p-5 sm:p-6"
                                    >
                                        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                                            <div className="min-w-0 flex-1 space-y-2">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    {fila.resenia ? (
                                                        <span className="inline-flex items-center gap-1.5 rounded-full border border-chilca/25 bg-chilca-tint px-3 py-0.5 text-xs font-bold text-chilca">
                                                            <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
                                                            <span>Publicada</span>
                                                        </span>
                                                    ) : fila.puedeResenar ? (
                                                        <span className="inline-flex items-center gap-1.5 rounded-full border border-espera/25 bg-espera-tint px-3 py-0.5 text-xs font-bold text-espera">
                                                            <Sparkles className="size-3.5 shrink-0" aria-hidden />
                                                            <span>Pendiente de reseña</span>
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center gap-1.5 rounded-full border border-linea bg-algodon px-3 py-0.5 text-xs font-bold text-indigo-2">
                                                            <Clock className="size-3.5 shrink-0" aria-hidden />
                                                            <span>
                                                                {fila.estadoReserva !== "CONFIRMADA"
                                                                    ? "Reserva cancelada"
                                                                    : "Al terminar el viaje"}
                                                            </span>
                                                        </span>
                                                    )}

                                                    <span className="cifra text-xs font-bold text-indigo-2">
                                                        {fila.nroReserva}
                                                    </span>
                                                </div>

                                                <h3 className="font-headline text-xl font-bold text-indigo">
                                                    {fila.salida.paquete.nombrePaquete}
                                                </h3>

                                                <p className="cifra text-xs font-medium text-indigo-2 sm:text-sm">
                                                    {formatearRangoFechasUtc(
                                                        fila.salida.fechaInicio,
                                                        fila.salida.fechaFin,
                                                    )}{" "}
                                                    · {etiquetaEstadoSalidaCliente(fila.salida.estado)}
                                                </p>

                                                {fila.resenia ? (
                                                    <div className="mt-3 space-y-2 rounded-2xl border border-linea bg-algodon/80 p-4">
                                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                                            <div className="flex items-center gap-2">
                                                                <EstrellasVisuales
                                                                    valoracion={fila.resenia.valoracion}
                                                                />
                                                                <span className="cifra text-xs font-extrabold text-indigo">
                                                                    ({fila.resenia.valoracion}/5)
                                                                </span>
                                                            </div>
                                                            <span className="cifra text-xs text-indigo-2">
                                                                Publicada el{" "}
                                                                {formatearFechaUtcCorta(fila.resenia.fechaEnvio)}
                                                            </span>
                                                        </div>

                                                        {fila.resenia.comentario ? (
                                                            <p className="flex items-start gap-2 text-sm leading-relaxed text-indigo">
                                                                <MessageSquareQuote
                                                                    className="mt-0.5 size-4 shrink-0 text-cochinilla"
                                                                    aria-hidden
                                                                />
                                                                <span>“{fila.resenia.comentario}”</span>
                                                            </p>
                                                        ) : (
                                                            <p className="text-xs italic text-indigo-2">
                                                                Sin comentario escrito
                                                            </p>
                                                        )}
                                                    </div>
                                                ) : null}
                                            </div>

                                            {!fila.resenia && fila.puedeResenar && !esActivaEnForm ? (
                                                <div className="shrink-0">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            seleccionarItemParaResenar(fila);
                                                            document
                                                                .getElementById("formulario-publicar-resenia")
                                                                ?.scrollIntoView({ behavior: "smooth" });
                                                        }}
                                                        className="inline-flex min-h-[42px] cursor-pointer items-center justify-center rounded-full border-2 border-indigo bg-white px-4 py-1.5 text-xs font-bold text-indigo transition hover:bg-indigo-claro sm:text-sm"
                                                    >
                                                        Calificar esta salida
                                                    </button>
                                                </div>
                                            ) : null}
                                        </div>
                                    </article>
                                );
                            })}
                        </div>

                        {totalPaginas > 1 ? (
                            <Paginacion
                                paginaActual={paginaSegura}
                                totalPaginas={totalPaginas}
                                onCambiarPagina={setPaginaActual}
                            />
                        ) : null}
                    </div>
                </>
            )}
        </section>
    );
}

export default MisReseniasPage;
