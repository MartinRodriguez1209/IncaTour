import { useEffect, useMemo, useState } from "react";
import Modal from "../../components/Modal";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useSearchParams } from "react-router-dom";
import Alerta from "../../components/Alerta";
import Boton from "../../components/Boton";
import EstadoListado from "../../components/EstadoListado";
import Paginacion from "../../components/Paginacion";
import Tabla from "../../components/Tabla";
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

type FilaHistorialTabla = ItemHistorialResenia & {
    id: number;
    recorridoTexto: string;
    fechasTexto: string;
    estadoSalidaTexto: string;
    miValoracionTexto: string;
    acciones: string;
};

const FILAS_POR_PAGINA = 6;

const ETIQUETAS_ESTRELLAS: Record<number, string> = {
    1: "1 estrella · Muy insatisfecho",
    2: "2 estrellas · Insatisfecho",
    3: "3 estrellas · Aceptable",
    4: "4 estrellas · Muy buena experiencia",
    5: "5 estrellas · Excelente e inolvidable",
};

function renderizarEstrellas(valoracion: number): string {
    const llenas = Math.max(0, Math.min(5, Math.round(valoracion)));
    return "★".repeat(llenas) + "☆".repeat(5 - llenas);
}

function MisReseniasPage() {
    const [searchParams, setSearchParams] = useSearchParams();
    const idSalidaPreseleccionada = Number(searchParams.get("idsalida") || 0);

    const [paginaActual, setPaginaActual] = useState(1);
    const [itemSeleccionado, setItemSeleccionado] =
        useState<ItemHistorialResenia | null>(null);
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

    // Si viene ?idsalida=... en la URL y esa salida es reseñable, abre el formulario automáticamente
    useEffect(() => {
        if (!idSalidaPreseleccionada || historial.length === 0) return;
        const itemsSalida = historial.filter(
            (item) => item.salida.idsalida === idSalidaPreseleccionada,
        );
        const candidato = itemsSalida.find((item) => item.puedeResenar);
        if (candidato) {
            abrirFormularioResenia(candidato);
        } else if (itemsSalida.some((item) => item.resenia)) {
            setMensajeExito("Ya reseñaste esta salida.");
        }
        setSearchParams({}, { replace: true });
    }, [idSalidaPreseleccionada, historial, setSearchParams]);

    function abrirFormularioResenia(item: ItemHistorialResenia) {
        setMensajeExito(null);
        publicarMutacion.reset();
        setItemSeleccionado(item);
        reset({
            idsalida: item.salida.idsalida,
            valoracion: 5,
            comentario: "",
        });
    }

    function cerrarFormularioResenia() {
        if (publicarMutacion.isPending) return;
        setItemSeleccionado(null);
        reset({
            idsalida: 0,
            valoracion: 5,
            comentario: "",
        });
    }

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
                    setItemSeleccionado(null);
                },
            },
        );
    }

    const totalPaginas = Math.max(
        1,
        Math.ceil(historial.length / FILAS_POR_PAGINA),
    );
    const paginaSegura = Math.min(paginaActual, totalPaginas);

    const filasPaginadas: FilaHistorialTabla[] = useMemo(() => {
        const inicio = (paginaSegura - 1) * FILAS_POR_PAGINA;
        // Lo que falta reseñar primero: si no, queda repartido entre las páginas
        return [...historial]
            .sort((a, b) => Number(b.puedeResenar) - Number(a.puedeResenar))
            .slice(inicio, inicio + FILAS_POR_PAGINA)
            .map((item) => ({
                ...item,
                id: item.idreserva,
                recorridoTexto: item.salida.paquete.nombrePaquete,
                fechasTexto: formatearRangoFechasUtc(
                    item.salida.fechaInicio,
                    item.salida.fechaFin,
                ),
                estadoSalidaTexto: etiquetaEstadoSalidaCliente(
                    item.salida.estado,
                ),
                miValoracionTexto: item.resenia
                    ? `${item.resenia.valoracion}/5`
                    : "Sin reseña",
                acciones: "",
            }));
    }, [historial, paginaSegura]);

    return (
        <section
            aria-labelledby="resenias-cliente-titulo"
            className="space-y-6"
        >
            <header className="flex flex-wrap items-start justify-between gap-4 border-b border-borde/60 pb-4">
                <div>
                    <h1
                        id="resenias-cliente-titulo"
                        className="text-2xl font-bold text-navegacion md:text-3xl"
                    >
                        Publicar reseña
                    </h1>
                </div>
            </header>

            {mensajeExito ? (
                <Alerta tipo="exito" titulo="Reseña registrada">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <span>{mensajeExito}</span>
                        <button
                            type="button"
                            onClick={() => setMensajeExito(null)}
                            className="text-xs font-semibold underline"
                        >
                            Cerrar aviso
                        </button>
                    </div>
                </Alerta>
            ) : null}

            {/* LISTADO DEL HISTORIAL DE RESERVAS PARA RESEÑAR */}
            <article className="rounded-tarjeta border border-borde bg-white p-6 shadow-tarjeta">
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
                ) : filasPaginadas.length === 0 ? (
                    <EstadoListado
                        estado="vacio"
                        mensaje="Todavía no tenés reservas registradas en tu historial."
                    />
                ) : (
                    <>
                        <div className="overflow-x-auto">
                            <Tabla<FilaHistorialTabla>
                                filas={filasPaginadas}
                                columnas={[
                                    {
                                        clave: "recorridoTexto",
                                        titulo: "Viaje",
                                        renderizar: (fila) => (
                                            <div>
                                                <p className="text-sm font-bold text-navegacion">
                                                    {
                                                        fila.salida.paquete
                                                            .nombrePaquete
                                                    }
                                                </p>
                                                <p className="text-xs text-texto-suave">
                                                    {formatearRangoFechasUtc(fila.salida.fechaInicio, fila.salida.fechaFin)}
                                                </p>
                                            </div>
                                        ),
                                    },
                                    {
                                        clave: "miValoracionTexto",
                                        titulo: "Tu reseña",
                                        renderizar: (fila) =>
                                            fila.resenia ? (
                                                <div className="max-w-xs space-y-1">
                                                    <p className="text-sm font-bold text-amber-500">
                                                        {renderizarEstrellas(
                                                            fila.resenia
                                                                .valoracion,
                                                        )}{" "}
                                                        <span className="text-xs text-navegacion">
                                                            (
                                                            {
                                                                fila.resenia
                                                                    .valoracion
                                                            }
                                                            /5)
                                                        </span>
                                                    </p>
                                                    {fila.resenia.comentario ? (
                                                        <p className="text-xs text-texto">
                                                            “
                                                            {
                                                                fila.resenia
                                                                    .comentario
                                                            }
                                                            ”
                                                        </p>
                                                    ) : (
                                                        <p className="text-xs italic text-texto-suave">
                                                            Sin comentario
                                                            escrito
                                                        </p>
                                                    )}
                                                    <p className="text-xs text-texto-suave">
                                                        Publicada el{" "}
                                                        {formatearFechaUtcCorta(
                                                            fila.resenia
                                                                .fechaEnvio,
                                                        )}
                                                    </p>
                                                </div>
                                            ) : (
                                                <span className="text-xs text-texto-suave">
                                                    —
                                                </span>
                                            ),
                                    },
                                    {
                                        clave: "acciones",
                                        titulo: "Acciones",
                                        sinTituloEnCelular: true,
                                        renderizar: (fila) => {
                                            if (fila.resenia) {
                                                return (
                                                    <span className="inline-flex items-center rounded-full bg-[#e0f4e8] px-2.5 py-1 text-xs font-bold text-[#216442]">
                                                        Enviada
                                                    </span>
                                                );
                                            }
                                            if (fila.puedeResenar) {
                                                return (
                                                    <Boton
                                                        className="px-3 py-1.5 text-xs"
                                                        onClick={() =>
                                                            abrirFormularioResenia(
                                                                fila,
                                                            )
                                                        }
                                                    >
                                                        Publicar reseña
                                                    </Boton>
                                                );
                                            }
                                            return (
                                                <span className="text-xs text-texto-suave">
                                                    {fila.estadoReserva !==
                                                    "CONFIRMADA"
                                                        ? "Reserva cancelada"
                                                        : "Al terminar el viaje"}
                                                </span>
                                            );
                                        },
                                    },
                                ]}
                            />
                        </div>

                        {totalPaginas > 1 ? (
                            <Paginacion
                                paginaActual={paginaSegura}
                                totalPaginas={totalPaginas}
                                onCambiarPagina={setPaginaActual}
                            />
                        ) : null}
                    </>
                )}
            </article>

            {/* MODAL PARA PUBLICAR RESEÑA (CU-47 PASO 2: POST /api/resenias) */}
            {itemSeleccionado ? (
                <Modal
                    onCerrar={cerrarFormularioResenia}
                    etiquetaId="modal-publicar-resenia-titulo"
                    tamano="sm"
                    className="p-6"
                >
                        <div className="border-b border-borde pb-4">
                            <p className="text-xs font-bold uppercase tracking-wider text-marca">
                                Calificar experiencia
                            </p>
                            <h2
                                id="modal-publicar-resenia-titulo"
                                className="mt-1 text-xl font-bold text-navegacion"
                            >
                                {
                                    itemSeleccionado.salida.paquete
                                        .nombrePaquete
                                }
                            </h2>
                            <p className="mt-1 text-xs text-texto-suave">
                                Salida del{" "}
                                {formatearRangoFechasUtc(
                                    itemSeleccionado.salida.fechaInicio,
                                    itemSeleccionado.salida.fechaFin,
                                )}
                            </p>
                        </div>

                        <form
                            onSubmit={handleSubmit(enviarResenia)}
                            noValidate
                            className="mt-5 space-y-5"
                        >
                            {publicarMutacion.isError ? (
                                <Alerta tipo="error">
                                    {publicarMutacion.error.message}
                                </Alerta>
                            ) : null}

                            <input
                                type="hidden"
                                {...register("idsalida", {
                                    valueAsNumber: true,
                                })}
                            />

                            <div>
                                <span className="mb-2 block text-xs font-semibold text-texto">
                                    Valoración general (1 a 5 estrellas) *
                                </span>
                                <div
                                    role="radiogroup"
                                    aria-label="Valoración de 1 a 5 estrellas"
                                    className="flex items-center gap-2"
                                >
                                    {[1, 2, 3, 4, 5].map((estrella) => {
                                        const activa =
                                            estrella <= valoracionActual;
                                        return (
                                            <button
                                                key={estrella}
                                                type="button"
                                                role="radio"
                                                aria-checked={
                                                    valoracionActual ===
                                                    estrella
                                                }
                                                aria-label={`${estrella} ${estrella === 1 ? "estrella" : "estrellas"}`}
                                                onClick={() =>
                                                    setValue(
                                                        "valoracion",
                                                        estrella,
                                                        {
                                                            shouldValidate: true,
                                                        },
                                                    )
                                                }
                                                className={`grid size-11 place-items-center rounded-xl border text-2xl transition ${
                                                    activa
                                                        ? "border-amber-400 bg-amber-50 text-amber-500 shadow-xs"
                                                        : "border-borde bg-white text-slate-300 hover:border-amber-300 hover:text-amber-400"
                                                }`}
                                            >
                                                ★
                                            </button>
                                        );
                                    })}
                                </div>
                                <p className="mt-2 text-xs font-semibold text-navegacion">
                                    {ETIQUETAS_ESTRELLAS[valoracionActual] ??
                                        `${valoracionActual} estrellas`}
                                </p>
                                {errors.valoracion ? (
                                    <p
                                        role="alert"
                                        className="mt-1 text-xs text-peligro"
                                    >
                                        {errors.valoracion.message}
                                    </p>
                                ) : null}
                            </div>

                            <div>
                                <div className="mb-1.5 flex items-center justify-between">
                                    <label
                                        htmlFor="comentario-resenia"
                                        className="text-xs font-semibold text-texto"
                                    >
                                        Comentario sobre tu experiencia
                                        (opcional)
                                    </label>
                                    <span className="text-xs text-texto-suave">
                                        {comentarioActual.length}/1000
                                    </span>
                                </div>
                                <textarea
                                    id="comentario-resenia"
                                    rows={4}
                                    placeholder="Contanos qué te parecieron el circuito, los campamentos, los guías y la organización..."
                                    {...register("comentario")}
                                    className="w-full rounded-control border border-borde bg-white p-3 text-xs text-texto outline-none focus:border-marca focus:ring-2 focus:ring-marca/20"
                                />
                                {errors.comentario ? (
                                    <p
                                        role="alert"
                                        className="mt-1 text-xs text-peligro"
                                    >
                                        {errors.comentario.message}
                                    </p>
                                ) : null}
                            </div>

                            <div className="flex justify-end gap-3 border-t border-borde pt-4">
                                <Boton
                                    variante="secundario"
                                    onClick={cerrarFormularioResenia}
                                    disabled={publicarMutacion.isPending}
                                >
                                    Cancelar
                                </Boton>
                                <Boton
                                    type="submit"
                                    cargando={publicarMutacion.isPending}
                                >
                                    Publicar reseña
                                </Boton>
                            </div>
                        </form>
                </Modal>
            ) : null}
        </section>
    );
}

export default MisReseniasPage;
