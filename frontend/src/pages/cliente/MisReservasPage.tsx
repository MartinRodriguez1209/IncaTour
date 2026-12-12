import { useCallback, useEffect, useMemo, useState } from "react";
import Modal from "../../components/Modal";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useNavigate } from "react-router-dom";
import Alerta from "../../components/Alerta";
import Boton, { BotonFila } from "../../components/Boton";
import MenuAcciones from "../../components/MenuAcciones";
import DialogoConfirmacion from "../../components/DialogoConfirmacion";
import ModalDetalleReserva from "../../components/ModalDetalleReserva";
import EstadoListado from "../../components/EstadoListado";
import Paginacion from "../../components/Paginacion";
import Tabla from "../../components/Tabla";
import {
    esquemaCancelarReserva,
    estilosEstadoReserva,
    etiquetaEstadoReserva,
    etiquetaEstadoSalidaCliente,
    formatearFechaLocalCorta,
    formatearMontoUsd,
    formatearRangoFechasUtc,
    obtenerComprobanteMiReserva,
    reservaAdmiteCancelacion,
    textoAlojamiento,
    useConfirmarCancelacionReserva,
    useLiquidacionCancelacion,
    useMisReservas,
    type DatosCancelarReservaForm,
    type EstadoReservaCliente,
    type ReservaClienteResumen,
    type ResultadoCancelacionReserva,
} from "../../services/clientePortalService";
import { descargarComprobantePdf } from "../../services/pdf";

type FilaReservaTabla = ReservaClienteResumen & {
    id: number;
    viajeTexto: string;
    pasajerosTexto: string;
    importeTexto: string;
    acciones: string;
};

type FiltroViaje = "" | "PROXIMOS" | "PASADOS";

const FILAS_POR_PAGINA = 8;

function MisReservasPage() {
    const navegar = useNavigate();

    const [filtroViaje, setFiltroViaje] = useState<FiltroViaje>("");
    const [filtroEstado, setFiltroEstado] = useState<"" | EstadoReservaCliente>("");
    const [busqueda, setBusqueda] = useState("");
    const [fechaDesde, setFechaDesde] = useState("");
    const [fechaHasta, setFechaHasta] = useState("");
    const [paginaActual, setPaginaActual] = useState(1);
    const [codigoCopiado, setCodigoCopiado] = useState<string | null>(null);

    // Estado para ver el detalle de una reserva (CU-31)
    const [idReservaDetalle, setIdReservaDetalle] = useState<number | null>(null);

    // Estado para el flujo de cancelación de 2 pasos (CU-32)
    const [idReservaACancelar, setIdReservaACancelar] = useState<number | null>(null);
    const [confirmacionFinalAbierta, setConfirmacionFinalAbierta] = useState(false);

    // Estado de descarga de comprobante y notificaciones
    const [idDescargandoComprobante, setIdDescargandoComprobante] = useState<number | null>(null);
    const [avisoExito, setAvisoExito] = useState<string | null>(null);
    const [errorAccion, setErrorAccion] = useState<string | null>(null);
    const [resultadoCancelacion, setResultadoCancelacion] = useState<ResultadoCancelacionReserva | null>(null);

    const {
        data: reservas = [],
        isLoading: cargandoReservas,
        isError: hayErrorReservas,
        error: errorReservas,
    } = useMisReservas();

    const {
        data: liquidacionCancelacion,
        isLoading: cargandoLiquidacion,
        isError: errorLiquidacion,
        error: objErrorLiquidacion,
    } = useLiquidacionCancelacion(idReservaACancelar);

    const confirmarCancelacionMutacion = useConfirmarCancelacionReserva();

    const {
        register,
        handleSubmit,
        reset: resetFormularioCancelacion,
        getValues,
        formState: { errors: erroresCancelacion },
    } = useForm<DatosCancelarReservaForm>({
        resolver: zodResolver(esquemaCancelarReserva),
        defaultValues: { motivo: "" },
    });

    useEffect(() => {
        document.title = "Mis reservas · IncaTour";
    }, []);

    const hoy = useMemo(() => new Date().toLocaleDateString("en-CA"), []);

    // Un viaje próximo es uno que sigue en pie: una reserva cancelada de un viaje futuro solo aparece en "Todos"
    const esProximo = useCallback(
        (r: ReservaClienteResumen) => r.salida.fechaFin.slice(0, 10) >= hoy && r.estado !== "CANCELADA",
        [hoy],
    );
    const esPasado = useCallback((r: ReservaClienteResumen) => r.salida.fechaFin.slice(0, 10) < hoy, [hoy]);

    const contadoresViaje = useMemo(
        () => ({ todos: reservas.length, proximos: reservas.filter(esProximo).length, pasados: reservas.filter(esPasado).length }),
        [reservas, esProximo, esPasado],
    );

    const reservasFiltradas = useMemo(() => {
        const termino = busqueda.trim().toLowerCase();

        return reservas
            .filter((r) => {
                const inicioSalida = r.salida.fechaInicio.slice(0, 10);
                const finSalida = r.salida.fechaFin.slice(0, 10);
                if (filtroEstado && r.estado !== filtroEstado) return false;
                if (filtroViaje === "PROXIMOS" && !esProximo(r)) return false;
                if (filtroViaje === "PASADOS" && !esPasado(r)) return false;
                if (fechaDesde && finSalida < fechaDesde) return false;
                if (fechaHasta && inicioSalida > fechaHasta) return false;
                if (
                    termino &&
                    !r.nroReserva.toLowerCase().includes(termino) &&
                    !r.paquete.nombrePaquete.toLowerCase().includes(termino) &&
                    !r.salida.nroSalida.toLowerCase().includes(termino)
                ) {
                    return false;
                }
                return true;
            })
            .sort((a, b) => {
                if (filtroViaje === "PROXIMOS") {
                    return a.salida.fechaInicio.localeCompare(b.salida.fechaInicio);
                }
                if (filtroViaje === "PASADOS") {
                    return b.salida.fechaInicio.localeCompare(a.salida.fechaInicio);
                }
                return Number(esProximo(b)) - Number(esProximo(a));
            });
    }, [reservas, busqueda, filtroEstado, filtroViaje, fechaDesde, fechaHasta, esProximo, esPasado]);

    const hayFiltrosActivos = Boolean(busqueda.trim() || filtroViaje || filtroEstado || fechaDesde || fechaHasta);

    function limpiarFiltros() {
        setBusqueda("");
        setFiltroViaje("");
        setFiltroEstado("");
        setFechaDesde("");
        setFechaHasta("");
        setPaginaActual(1);
    }

    const totalPaginas = Math.max(1, Math.ceil(reservasFiltradas.length / FILAS_POR_PAGINA));
    const paginaSegura = Math.min(paginaActual, totalPaginas);

    const filasPaginadas: FilaReservaTabla[] = useMemo(() => {
        const inicio = (paginaSegura - 1) * FILAS_POR_PAGINA;
        return reservasFiltradas.slice(inicio, inicio + FILAS_POR_PAGINA).map((r) => ({
            ...r,
            id: r.idreserva,
            viajeTexto: r.paquete.nombrePaquete,
            pasajerosTexto: `${r.cantidadPasajeros} ${r.cantidadPasajeros === 1 ? "pasajero" : "pasajeros"}`,
            importeTexto: formatearMontoUsd(r.precioCongelado),
            acciones: "",
        }));
    }, [reservasFiltradas, paginaSegura]);

    async function copiarLocalizador(nroReserva: string) {
        try {
            await navigator.clipboard.writeText(nroReserva);
            setCodigoCopiado(nroReserva);
            setTimeout(() => setCodigoCopiado((actual) => (actual === nroReserva ? null : actual)), 2000);
        } catch {
            // Si el navegador bloquea portapapeles, no interrumpe la vista
        }
    }

    async function manejarDescargarComprobante(reserva: ReservaClienteResumen) {
        try {
            setErrorAccion(null);
            setIdDescargandoComprobante(reserva.idreserva);
            const comprobante = await obtenerComprobanteMiReserva(reserva.idreserva);
            await descargarComprobantePdf(comprobante);
            setAvisoExito(`Se descargó el comprobante de la reserva ${comprobante.nroReserva}.`);
        } catch (err) {
            setErrorAccion(
                err instanceof Error
                    ? err.message
                    : "No se pudo descargar el comprobante de la reserva.",
            );
        } finally {
            setIdDescargandoComprobante(null);
        }
    }

    function abrirModalCancelacion(idreserva: number) {
        setAvisoExito(null);
        setErrorAccion(null);
        setResultadoCancelacion(null);
        confirmarCancelacionMutacion.reset();
        resetFormularioCancelacion({ motivo: "" });
        setIdReservaACancelar(idreserva);
    }

    function cerrarModalCancelacion() {
        if (confirmarCancelacionMutacion.isPending) return;
        setConfirmacionFinalAbierta(false);
        setIdReservaACancelar(null);
        confirmarCancelacionMutacion.reset();
        resetFormularioCancelacion({ motivo: "" });
    }

    function pasarAConfirmacionFinal() {
        confirmarCancelacionMutacion.reset();
        setConfirmacionFinalAbierta(true);
    }

    function ejecutarCancelacionConfirmada() {
        if (!idReservaACancelar) return;
        const motivo = getValues("motivo")?.trim();
        confirmarCancelacionMutacion.mutate(
            {
                idreserva: idReservaACancelar,
                motivo: motivo || undefined,
            },
            {
                onSuccess: (respuesta) => {
                    setConfirmacionFinalAbierta(false);
                    setIdReservaACancelar(null);
                    setResultadoCancelacion(respuesta.data);
                    setAvisoExito(respuesta.mensaje);
                },
                onError: () => {
                    setConfirmacionFinalAbierta(false);
                },
            },
        );
    }

    const pestaniasViaje: { valor: FiltroViaje; etiqueta: string; cantidad: number }[] = [
        { valor: "", etiqueta: "Todos", cantidad: contadoresViaje.todos },
        { valor: "PROXIMOS", etiqueta: "Próximos viajes", cantidad: contadoresViaje.proximos },
        { valor: "PASADOS", etiqueta: "Viajes pasados", cantidad: contadoresViaje.pasados },
    ];

    return (
        <section aria-labelledby="bookings-title" className="space-y-5">
            <header className="flex flex-wrap items-center justify-between gap-3">
                <h1 id="bookings-title" className="text-2xl font-bold text-navegacion md:text-3xl">
                    Mis reservas
                </h1>
                {!cargandoReservas && !hayErrorReservas && reservas.length > 0 ? (
                    <span className="text-sm font-medium text-texto-suave">
                        {reservasFiltradas.length}{" "}
                        {reservasFiltradas.length === 1 ? "reserva" : "reservas"}
                    </span>
                ) : null}
            </header>

            {/* ALERTAS DE ÉXITO O ERROR */}
            {avisoExito ? (
                <Alerta tipo="exito" titulo="Listo">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <span>{avisoExito}</span>
                        <button
                            type="button"
                            onClick={() => {
                                setAvisoExito(null);
                                setResultadoCancelacion(null);
                            }}
                            className="text-xs font-semibold underline"
                        >
                            Cerrar aviso
                        </button>
                    </div>
                    {resultadoCancelacion ? (
                        <div className="mt-3 grid gap-3 rounded-control border border-exito/30 bg-white/80 p-3 text-xs sm:grid-cols-4">
                            <div>
                                <p className="font-semibold text-texto-suave">Reserva cancelada</p>
                                <p className="font-mono font-bold text-navegacion">
                                    {resultadoCancelacion.nroReserva}
                                </p>
                            </div>
                            <div>
                                <p className="font-semibold text-texto-suave">Monto reembolsado</p>
                                <p className="font-bold text-navegacion">
                                    {formatearMontoUsd(resultadoCancelacion.reembolso.montoReembolsado)}
                                </p>
                            </div>
                            <div>
                                <p className="font-semibold text-texto-suave">Motivo registrado</p>
                                <p className="text-texto">{resultadoCancelacion.reembolso.motivo}</p>
                            </div>
                            <div>
                                <p className="font-semibold text-texto-suave">Nota</p>
                                <p className="text-texto-suave">{resultadoCancelacion.reembolso.nota}</p>
                            </div>
                        </div>
                    ) : null}
                </Alerta>
            ) : null}

            {errorAccion ? (
                <Alerta tipo="error" titulo="No se pudo completar la acción">
                    {errorAccion}
                </Alerta>
            ) : null}

            {/* PESTAÑAS RÁPIDAS POR MOMENTO DEL VIAJE */}
            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filtrar por momento del viaje">
                {pestaniasViaje.map((tab) => {
                    const activo = filtroViaje === tab.valor;
                    return (
                        <button
                            key={tab.valor || "TODOS"}
                            type="button"
                            role="tab"
                            aria-selected={activo}
                            onClick={() => {
                                setFiltroViaje(tab.valor);
                                setPaginaActual(1);
                            }}
                            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
                                activo
                                    ? "border-primario bg-primario text-white"
                                    : "border-borde bg-white text-texto-suave hover:bg-slate-100"
                            }`}
                        >
                            <span>{tab.etiqueta}</span>
                            {!cargandoReservas && !hayErrorReservas ? (
                                <span
                                    className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold ${
                                        activo ? "bg-white/20 text-white" : "bg-slate-100 text-texto-suave"
                                    }`}
                                >
                                    {tab.cantidad}
                                </span>
                            ) : null}
                        </button>
                    );
                })}
            </div>

            {/* BARRA DE FILTROS */}
            <div className="flex flex-wrap items-end gap-3 rounded-tarjeta border border-borde bg-white p-4">
                <label
                    htmlFor="filtro-busqueda-reserva"
                    className="grid min-w-0 flex-1 basis-52 gap-1 text-xs font-semibold text-texto-suave"
                >
                    Paquete o localizador
                    <input
                        id="filtro-busqueda-reserva"
                        type="search"
                        value={busqueda}
                        onChange={(e) => {
                            setBusqueda(e.target.value);
                            setPaginaActual(1);
                        }}
                        placeholder="Ej.: Salkantay o RES-4829…"
                        className="w-full min-w-0 rounded-control border border-borde bg-white px-3 py-2 text-sm font-normal text-texto outline-none focus:border-marca"
                    />
                </label>

                <label
                    htmlFor="filtro-fecha-desde-reserva"
                    className="grid min-w-0 flex-1 basis-36 sm:flex-initial gap-1 text-xs font-semibold text-texto-suave"
                >
                    Viaje desde
                    <input
                        id="filtro-fecha-desde-reserva"
                        type="date"
                        value={fechaDesde}
                        max={fechaHasta || undefined}
                        onChange={(e) => {
                            setFechaDesde(e.target.value);
                            setPaginaActual(1);
                        }}
                        className="w-full min-w-0 rounded-control border border-borde bg-white px-3 py-2 text-sm font-normal text-texto outline-none focus:border-marca"
                    />
                </label>

                <label
                    htmlFor="filtro-fecha-hasta-reserva"
                    className="grid min-w-0 flex-1 basis-36 sm:flex-initial gap-1 text-xs font-semibold text-texto-suave"
                >
                    Viaje hasta
                    <input
                        id="filtro-fecha-hasta-reserva"
                        type="date"
                        value={fechaHasta}
                        min={fechaDesde || undefined}
                        onChange={(e) => {
                            setFechaHasta(e.target.value);
                            setPaginaActual(1);
                        }}
                        className="w-full min-w-0 rounded-control border border-borde bg-white px-3 py-2 text-sm font-normal text-texto outline-none focus:border-marca"
                    />
                </label>

                <label
                    htmlFor="filtro-estado-reserva"
                    className="grid min-w-0 flex-1 basis-36 sm:flex-initial gap-1 text-xs font-semibold text-texto-suave"
                >
                    Estado
                    <select
                        id="filtro-estado-reserva"
                        value={filtroEstado}
                        onChange={(e) => {
                            setFiltroEstado(e.target.value as "" | EstadoReservaCliente);
                            setPaginaActual(1);
                        }}
                        className="w-full min-w-0 rounded-control border border-borde bg-white px-3 py-2 text-sm font-normal text-texto outline-none focus:border-marca"
                    >
                        <option value="">Todas</option>
                        <option value="CONFIRMADA">Confirmadas</option>
                        <option value="CANCELADA">Canceladas</option>
                    </select>
                </label>

                {hayFiltrosActivos ? (
                    <Boton type="button" variante="fantasma" onClick={limpiarFiltros}>
                        Limpiar
                    </Boton>
                ) : null}
            </div>

            {/* LISTADO DE RESERVAS */}
            {cargandoReservas ? (
                <EstadoListado estado="cargando" />
            ) : hayErrorReservas ? (
                <EstadoListado
                    estado="error"
                    mensaje={
                        errorReservas instanceof Error
                            ? errorReservas.message
                            : "No se pudieron consultar tus reservas."
                    }
                />
            ) : reservas.length === 0 ? (
                <div className="rounded-tarjeta border border-borde bg-white p-8 text-center">
                    <p className="text-base font-semibold text-navegacion">Todavía no tenés reservas registradas</p>
                    <p className="mt-1 text-sm text-texto-suave">
                        Explorá las próximas salidas disponibles en nuestro catálogo para reservar tu aventura.
                    </p>
                    <div className="mt-4">
                        <Boton onClick={() => navegar("/catalogo")}>Explorar catálogo</Boton>
                    </div>
                </div>
            ) : filasPaginadas.length === 0 ? (
                <EstadoListado
                    estado="vacio"
                    mensaje="No se encontraron reservas para los filtros seleccionados."
                />
            ) : (
                <div>
                    <Tabla<FilaReservaTabla>
                        filas={filasPaginadas}
                        columnas={[
                            {
                                clave: "viajeTexto",
                                titulo: "Viaje",
                                renderizar: (fila) => (
                                    <div>
                                        <p className="text-sm font-bold text-navegacion">
                                            {fila.paquete.nombrePaquete}
                                        </p>
                                        <p className="mt-0.5 text-xs text-texto-suave">
                                            <span className="font-medium text-texto">
                                                {formatearRangoFechasUtc(
                                                    fila.salida.fechaInicio,
                                                    fila.salida.fechaFin,
                                                )}
                                            </span>
                                            {" · "}
                                            {etiquetaEstadoSalidaCliente(fila.salida.estado)}
                                        </p>
                                    </div>
                                ),
                            },
                            {
                                clave: "nroReserva",
                                titulo: "Localizador",
                                renderizar: (fila) => {
                                    const copiado = codigoCopiado === fila.nroReserva;
                                    return (
                                        <div>
                                            <button
                                                type="button"
                                                onClick={() => copiarLocalizador(fila.nroReserva)}
                                                title="Clic para copiar el localizador"
                                                className="inline-block cursor-pointer whitespace-nowrap rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-bold tracking-wide text-navegacion transition-colors hover:border-primario/40 hover:bg-slate-100"
                                            >
                                                {copiado ? "Copiado" : fila.nroReserva}
                                            </button>
                                            <p className="mt-0.5 text-xs text-texto-suave">
                                                Comprada el {formatearFechaLocalCorta(fila.fechaRealizacion)}
                                            </p>
                                        </div>
                                    );
                                },
                            },
                            {
                                clave: "pasajerosTexto",
                                titulo: "Pasajeros",
                                renderizar: (fila) => (
                                    <span className="text-sm font-medium text-texto">
                                        {fila.pasajerosTexto}
                                    </span>
                                ),
                            },
                            {
                                clave: "importeTexto",
                                titulo: "Importe",
                                renderizar: (fila) => {
                                    const reintegro = fila.reintegro ?? 0;
                                    const pagado = fila.pagado > 0 ? fila.pagado : fila.precioCongelado;
                                    const neto = Math.max(0, pagado - reintegro);
                                    if (reintegro <= 0) {
                                        return (
                                            <p className="whitespace-nowrap text-sm font-bold text-marca-oscura">
                                                {formatearMontoUsd(fila.precioCongelado)}
                                            </p>
                                        );
                                    }
                                    if (neto === 0) {
                                        return (
                                            <div>
                                                <p className="whitespace-nowrap text-sm font-semibold text-texto-suave">
                                                    {formatearMontoUsd(0)}
                                                </p>
                                                <p className="whitespace-nowrap text-xs font-semibold text-peligro">
                                                    Reintegrado {formatearMontoUsd(reintegro)}
                                                </p>
                                            </div>
                                        );
                                    }
                                    return (
                                        <div>
                                            <p className="whitespace-nowrap text-sm font-bold text-marca-oscura">
                                                {formatearMontoUsd(neto)}
                                            </p>
                                            <p className="whitespace-nowrap text-xs text-texto-suave">
                                                De {formatearMontoUsd(pagado)}{" "}
                                                <span className="font-medium text-peligro">
                                                    (−{formatearMontoUsd(reintegro)})
                                                </span>
                                            </p>
                                        </div>
                                    );
                                },
                            },
                            {
                                clave: "estado",
                                titulo: "Estado",
                                renderizar: (fila) => (
                                    <div className="space-y-1">
                                        <span
                                            className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${estilosEstadoReserva(
                                                fila.estado,
                                            )}`}
                                        >
                                            {etiquetaEstadoReserva(fila.estado)}
                                        </span>
                                        <p className="text-xs text-texto-suave">
                                            {textoAlojamiento(fila.estadoAlojamiento, fila.estado)}
                                        </p>
                                    </div>
                                ),
                            },
                            {
                                clave: "acciones",
                                titulo: "Acciones",
                                sinTituloEnCelular: true,
                                renderizar: (fila) => {
                                    const puedeCancelar = reservaAdmiteCancelacion(fila);
                                    const puedeIrAResenar =
                                        fila.estado === "CONFIRMADA" &&
                                        fila.salida.estado === "FINALIZADA";

                                    return (
                                        <div className="flex items-center justify-end gap-1.5">
                                            {puedeIrAResenar ? (
                                                <BotonFila
                                                    destacado
                                                    onClick={() => navegar(`/mis-resenias?idsalida=${fila.salida.idsalida}`)}
                                                >
                                                    Reseñar
                                                </BotonFila>
                                            ) : (
                                                <BotonFila
                                                    aria-label={`Ver detalles de ${fila.nroReserva}`}
                                                    onClick={() => setIdReservaDetalle(fila.idreserva)}
                                                >
                                                    Ver detalle
                                                </BotonFila>
                                            )}
                                            <MenuAcciones
                                                titulo={fila.nroReserva}
                                                acciones={[
                                                    ...(puedeIrAResenar
                                                        ? [{ tipo: "boton" as const, id: "detalle", etiqueta: "Ver detalle", onClick: () => setIdReservaDetalle(fila.idreserva) }]
                                                        : []),
                                                    {
                                                        tipo: "boton",
                                                        id: "comprobante",
                                                        etiqueta: idDescargandoComprobante === fila.idreserva ? "Descargando…" : "Descargar comprobante",
                                                        deshabilitado: idDescargandoComprobante === fila.idreserva,
                                                        onClick: () => manejarDescargarComprobante(fila),
                                                    },
                                                    {
                                                        tipo: "boton",
                                                        id: "copiar",
                                                        etiqueta: "Copiar localizador",
                                                        onClick: () => copiarLocalizador(fila.nroReserva),
                                                    },
                                                    ...(puedeCancelar
                                                        ? [{ tipo: "boton" as const, id: "cancelar", etiqueta: "Cancelar reserva", tono: "peligro" as const, onClick: () => abrirModalCancelacion(fila.idreserva) }]
                                                        : []),
                                                ]}
                                            />
                                        </div>
                                    );
                                },
                            },
                        ]}
                    />

                    {totalPaginas > 1 ? (
                        <Paginacion
                            paginaActual={paginaSegura}
                            totalPaginas={totalPaginas}
                            total={reservasFiltradas.length}
                            onCambiarPagina={setPaginaActual}
                        />
                    ) : null}
                </div>
            )}

            {/* MODAL DE DETALLE COMPLETO DE RESERVA (CU-31: GET /api/reservas/:idreserva) */}
            {idReservaDetalle !== null ? (
                <ModalDetalleReserva
                    idreserva={idReservaDetalle}
                    onCerrar={() => setIdReservaDetalle(null)}
                    onCancelar={abrirModalCancelacion}
                />
            ) : null}

            {/* MODAL DE LIQUIDACIÓN PREVIA A CANCELAR (CU-32 PASO 1: GET /api/reservas/:idreserva/cancelacion) */}
            {idReservaACancelar !== null && !confirmacionFinalAbierta ? (
                <Modal
                    onCerrar={cerrarModalCancelacion}
                    etiquetaId="modal-liquidacion-titulo"
                    className="p-6"
                >
                    <div className="border-b border-borde pb-4">
                        <p className="text-xs font-bold uppercase tracking-wider text-peligro">
                            Cancelar reserva
                        </p>
                        <h2
                            id="modal-liquidacion-titulo"
                            className="mt-1 text-xl font-bold text-navegacion"
                        >
                            Resumen de liquidación previa
                        </h2>
                        <p className="mt-1 text-xs text-texto-suave">
                            Revisá las condiciones de reintegro antes de confirmar la cancelación definitiva.
                        </p>
                    </div>

                    <div className="mt-5 space-y-4">
                        {cargandoLiquidacion ? (
                            <EstadoListado estado="cargando" />
                        ) : errorLiquidacion || !liquidacionCancelacion ? (
                            <Alerta tipo="error" titulo="No es posible cancelar esta reserva">
                                {objErrorLiquidacion instanceof Error
                                    ? objErrorLiquidacion.message
                                    : "No se pudo obtener la liquidación de cancelación."}
                            </Alerta>
                        ) : (
                            <form
                                id="form-cancelar-reserva"
                                onSubmit={handleSubmit(pasarAConfirmacionFinal)}
                                noValidate
                                className="space-y-4"
                            >
                                {liquidacionCancelacion.advertencia ? (
                                    <Alerta
                                        tipo="advertencia"
                                        titulo="Permisos ya emitidos ante la autoridad"
                                    >
                                        {liquidacionCancelacion.advertencia}
                                    </Alerta>
                                ) : liquidacionCancelacion.montoAReintegrar <
                                  liquidacionCancelacion.importeAbonado ? (
                                    <Alerta tipo="advertencia" titulo="No corresponde reintegro">
                                        {liquidacionCancelacion.condicionAplicada}. Los cupos volverán a estar disponibles.
                                    </Alerta>
                                ) : (
                                    <Alerta tipo="informacion" titulo="Reintegro del 100% disponible">
                                        Los permisos aún no fueron emitidos. Corresponde el reintegro total de lo abonado y los cupos volverán a estar disponibles.
                                    </Alerta>
                                )}

                                <div className="grid gap-3 rounded-control border border-borde bg-fondo/50 p-4 text-xs sm:grid-cols-2">
                                    <div>
                                        <p className="font-semibold text-texto-suave">Localizador</p>
                                        <p className="mt-0.5 font-mono text-sm font-bold text-navegacion">
                                            {liquidacionCancelacion.nroReserva}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="font-semibold text-texto-suave">Importe abonado</p>
                                        <p className="mt-0.5 text-sm font-bold text-texto">
                                            {formatearMontoUsd(liquidacionCancelacion.importeAbonado)}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="font-semibold text-texto-suave">Monto a reintegrar</p>
                                        <p className="mt-0.5 text-sm font-bold text-marca-oscura">
                                            {formatearMontoUsd(liquidacionCancelacion.montoAReintegrar)}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="font-semibold text-texto-suave">
                                            Permisos emitidos / Cupos
                                        </p>
                                        <p className="mt-0.5 font-semibold text-texto">
                                            {liquidacionCancelacion.permisosEmitidos
                                                ? "Emitidos · No vuelven a la venta"
                                                : "No emitidos · Vuelven a la venta"}
                                        </p>
                                    </div>
                                </div>

                                <div>
                                    <label
                                        htmlFor="motivo-cancelacion"
                                        className="mb-1.5 block text-xs font-semibold text-texto"
                                    >
                                        Motivo de cancelación (opcional, máx. 300 caracteres)
                                    </label>
                                    <textarea
                                        id="motivo-cancelacion"
                                        rows={3}
                                        placeholder="Ej.: Cambio de fechas del viaje o imprevisto personal"
                                        {...register("motivo")}
                                        className="w-full rounded-control border border-borde bg-white p-3 text-xs text-texto outline-none focus:border-marca focus:ring-2 focus:ring-marca/20"
                                    />
                                    {erroresCancelacion.motivo ? (
                                        <p role="alert" className="mt-1 text-xs text-peligro">
                                            {erroresCancelacion.motivo.message}
                                        </p>
                                    ) : null}
                                </div>
                            </form>
                        )}

                        {confirmarCancelacionMutacion.isError ? (
                            <Alerta tipo="error">
                                {confirmarCancelacionMutacion.error.message}
                            </Alerta>
                        ) : null}
                    </div>

                    <div className="mt-6 flex justify-end gap-3 border-t border-borde pt-4">
                        <Boton variante="secundario" onClick={cerrarModalCancelacion}>
                            Volver sin cancelar
                        </Boton>
                        {liquidacionCancelacion ? (
                            <Boton
                                type="submit"
                                form="form-cancelar-reserva"
                                variante="peligro"
                            >
                                Continuar con la cancelación
                            </Boton>
                        ) : null}
                    </div>
                </Modal>
            ) : null}

            {/* DIÁLOGO DE CONFIRMACIÓN FINAL REUTILIZANDO DialogoConfirmacion.tsx (CU-32 PASO 2) */}
            <DialogoConfirmacion
                abierto={
                    confirmacionFinalAbierta &&
                    idReservaACancelar !== null &&
                    Boolean(liquidacionCancelacion)
                }
                titulo={`¿Confirmás la cancelación de la reserva ${liquidacionCancelacion?.nroReserva ?? ""}?`}
                descripcion={`Esta operación es irreversible. Se asentará la baja de la reserva con un reintegro de ${formatearMontoUsd(liquidacionCancelacion?.montoAReintegrar ?? 0)} y se enviará la constancia a tu correo electrónico.`}
                textoConfirmar="Sí, cancelar reserva"
                textoCancelar="Volver atrás"
                cargando={confirmarCancelacionMutacion.isPending}
                onConfirmar={ejecutarCancelacionConfirmada}
                onCancelar={() => setConfirmacionFinalAbierta(false)}
            />
        </section>
    );
}

export default MisReservasPage;
