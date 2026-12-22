import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Calendar, CheckCircle2, Copy, Download, Eye, Compass, Sparkles, XCircle } from "lucide-react";
import Alerta from "../../components/Alerta";
import MenuAcciones from "../../components/MenuAcciones";
import ModalCancelarReserva from "../../components/ModalCancelarReserva";
import ModalDetalleReserva from "../../components/ModalDetalleReserva";
import EstadoListado from "../../components/EstadoListado";
import Paginacion from "../../components/Paginacion";
import {
    etiquetaEstadoReserva,
    etiquetaEstadoSalidaCliente,
    formatearFechaLocalCorta,
    formatearMontoUsd,
    formatearRangoFechasUtc,
    obtenerComprobanteMiReserva,
    reservaAdmiteCancelacion,
    textoAlojamiento,
    useMisReservas,
    type EstadoReservaCliente,
    type ReservaClienteResumen,
    type ResultadoCancelacionReserva,
} from "../../services/clientePortalService";
import { descargarComprobantePdf } from "../../services/pdf";

type FilaReservaLista = ReservaClienteResumen & {
    pasajerosTexto: string;
};

type FiltroViaje = "" | "PROXIMOS" | "PASADOS";

const FILAS_POR_PAGINA = 8;

function calcularTextoCuentaRegresiva(fechaInicioIso: string, fechaFinIso: string, hoyIso: string): string {
    const inicio = fechaInicioIso.slice(0, 10);
    const fin = fechaFinIso.slice(0, 10);
    if (hoyIso > inicio && hoyIso <= fin) return "En curso";
    if (hoyIso === inicio) return "Sale hoy";
    const msInicio = Date.parse(`${inicio}T00:00:00Z`);
    const msHoy = Date.parse(`${hoyIso}T00:00:00Z`);
    const dias = Math.round((msInicio - msHoy) / 86_400_000);
    if (dias === 1) return "Sale mañana";
    if (dias > 1) return `Faltan ${dias} días`;
    return "Próxima salida";
}

function estilosPastillaEstadoModerna(estado: string): string {
    if (estado === "CONFIRMADA") {
        return "border border-chilca/25 bg-chilca-tint text-chilca";
    }
    return "border border-critico/25 bg-critico-tint text-critico-ink";
}

function MisReservasPage() {
    const navegar = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();

    const [filtroViaje, setFiltroViaje] = useState<FiltroViaje>("");
    const [filtroEstado, setFiltroEstado] = useState<"" | EstadoReservaCliente>("");
    const [busqueda, setBusqueda] = useState(() => searchParams.get("q")?.trim() ?? "");
    const [fechaDesde, setFechaDesde] = useState("");
    const [fechaHasta, setFechaHasta] = useState("");
    const [paginaActual, setPaginaActual] = useState(1);
    const [codigoCopiado, setCodigoCopiado] = useState<string | null>(null);

    // Estado para ver el detalle de una reserva (CU-31)
    const [idReservaDetalle, setIdReservaDetalle] = useState<number | null>(null);

    // Estado para el flujo de cancelación de 2 pasos (CU-32)
    const [idReservaACancelar, setIdReservaACancelar] = useState<number | null>(null);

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

    useEffect(() => {
        document.title = "Mis reservas · IncaTour";
    }, []);

    // Limpia el parámetro ?q= de la URL tras inicializar la búsqueda desde la portada
    useEffect(() => {
        if (searchParams.has("q")) {
            setSearchParams({}, { replace: true });
        }
    }, [searchParams, setSearchParams]);

    const hoy = useMemo(() => new Date().toLocaleDateString("en-CA"), []);

    // Un viaje próximo es uno que sigue en pie: una reserva cancelada de un viaje futuro solo aparece en "Todos"
    const esProximo = useCallback(
        (r: ReservaClienteResumen) => r.salida.fechaFin.slice(0, 10) >= hoy && r.estado !== "CANCELADA",
        [hoy],
    );
    const esPasado = useCallback((r: ReservaClienteResumen) => r.salida.fechaFin.slice(0, 10) < hoy, [hoy]);

    const contadoresViaje = useMemo(
        () => ({
            todos: reservas.length,
            proximos: reservas.filter(esProximo).length,
            pasados: reservas.filter(esPasado).length,
        }),
        [reservas, esProximo, esPasado],
    );

    const proximaDestacada = useMemo(() => {
        const proximas = reservas.filter(esProximo);
        if (proximas.length === 0) return null;
        return [...proximas].sort((a, b) => a.salida.fechaInicio.localeCompare(b.salida.fechaInicio))[0] ?? null;
    }, [reservas, esProximo]);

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

    const filasPaginadas: FilaReservaLista[] = useMemo(() => {
        const inicio = (paginaSegura - 1) * FILAS_POR_PAGINA;
        return reservasFiltradas.slice(inicio, inicio + FILAS_POR_PAGINA).map((r) => ({
            ...r,
            pasajerosTexto: `${r.cantidadPasajeros} ${r.cantidadPasajeros === 1 ? "pasajero" : "pasajeros"}`,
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
        setIdReservaACancelar(idreserva);
    }

    const pestaniasViaje: { valor: FiltroViaje; etiqueta: string; cantidad: number }[] = [
        { valor: "", etiqueta: "Todos", cantidad: contadoresViaje.todos },
        { valor: "PROXIMOS", etiqueta: "Próximos viajes", cantidad: contadoresViaje.proximos },
        { valor: "PASADOS", etiqueta: "Viajes pasados", cantidad: contadoresViaje.pasados },
    ];

    return (
        <section aria-labelledby="bookings-title" className="mx-auto max-w-5xl space-y-6">
            {/* ENCABEZADO EDITORIAL */}
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div className="min-w-0">
                    <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-cochinilla">
                        Mi viaje · Portal del viajero
                    </p>
                    <h1
                        id="bookings-title"
                        className="mt-1 font-headline text-3xl font-bold tracking-tight text-indigo md:text-4xl"
                    >
                        Mis reservas
                    </h1>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                    {!cargandoReservas && !hayErrorReservas && reservas.length > 0 ? (
                        <span className="cifra rounded-full border border-linea bg-white px-3.5 py-1.5 text-xs font-bold text-indigo-2">
                            {reservasFiltradas.length}{" "}
                            {reservasFiltradas.length === 1 ? "reserva" : "reservas"}
                        </span>
                    ) : null}
                    <button
                        type="button"
                        onClick={() => navegar("/catalogo")}
                        className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-full border-2 border-indigo bg-white px-4 py-2 text-sm font-bold text-indigo transition hover:bg-indigo-claro"
                    >
                        <Compass className="size-4 shrink-0" aria-hidden />
                        <span>Explorar rutas</span>
                    </button>
                </div>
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
                            className="cursor-pointer text-xs font-bold underline"
                        >
                            Cerrar aviso
                        </button>
                    </div>
                    {resultadoCancelacion ? (
                        <div className="mt-3 grid gap-3 rounded-2xl border border-chilca/25 bg-white/90 p-3.5 text-xs sm:grid-cols-4">
                            <div>
                                <p className="font-semibold text-indigo-2">Reserva cancelada</p>
                                <p className="cifra mt-0.5 font-bold text-indigo">
                                    {resultadoCancelacion.nroReserva}
                                </p>
                            </div>
                            <div>
                                <p className="font-semibold text-indigo-2">Monto reembolsado</p>
                                <p className="cifra mt-0.5 font-bold text-indigo">
                                    {formatearMontoUsd(resultadoCancelacion.reembolso.montoReembolsado)}
                                </p>
                            </div>
                            <div>
                                <p className="font-semibold text-indigo-2">Motivo registrado</p>
                                <p className="mt-0.5 text-indigo">{resultadoCancelacion.reembolso.motivo}</p>
                            </div>
                            <div>
                                <p className="font-semibold text-indigo-2">Nota</p>
                                <p className="mt-0.5 text-indigo-2">{resultadoCancelacion.reembolso.nota}</p>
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

            {/* TARJETA DESTACADA "MI VIAJE · PRÓXIMA SALIDA" (usa <div> para no interferir con locators tr/article/li del listado) */}
            {!cargandoReservas && !hayErrorReservas && !hayFiltrosActivos && proximaDestacada ? (
                <div className="relative overflow-hidden rounded-3xl border border-linea bg-white shadow-[0_14px_34px_rgba(35,40,80,0.07)]">
                    <div className="h-1.5 w-full bg-gradient-to-r from-indigo via-cochinilla to-qolle" aria-hidden />
                    <div className="p-5 sm:p-7">
                        <div className="flex flex-wrap items-center justify-between gap-2.5">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-white">
                                    <Sparkles className="size-3.5 text-qolle" aria-hidden />
                                    <span>Tu próxima salida</span>
                                </span>
                                <span className="cifra inline-flex items-center rounded-full border border-espera/25 bg-espera-tint px-3 py-1 text-xs font-bold text-espera">
                                    {calcularTextoCuentaRegresiva(
                                        proximaDestacada.salida.fechaInicio,
                                        proximaDestacada.salida.fechaFin,
                                        hoy,
                                    )}
                                </span>
                            </div>

                            <span className="cifra rounded-full border border-linea bg-algodon px-3 py-1 text-xs font-bold text-indigo">
                                Localizador {proximaDestacada.nroReserva}
                            </span>
                        </div>

                        <div className="mt-4 grid gap-5 lg:grid-cols-[1fr_auto] lg:items-end">
                            <div className="min-w-0 space-y-3">
                                <div>
                                    <h2 className="font-headline text-2xl font-bold leading-snug text-indigo sm:text-3xl">
                                        {proximaDestacada.paquete.nombrePaquete}
                                    </h2>
                                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium text-indigo-2">
                                        <Calendar className="size-4 shrink-0 text-cochinilla" aria-hidden />
                                        <span className="cifra font-semibold text-indigo">
                                            {formatearRangoFechasUtc(
                                                proximaDestacada.salida.fechaInicio,
                                                proximaDestacada.salida.fechaFin,
                                            )}
                                        </span>
                                        <span aria-hidden>·</span>
                                        <span>
                                            {proximaDestacada.cantidadPasajeros}{" "}
                                            {proximaDestacada.cantidadPasajeros === 1 ? "pasajero" : "pasajeros"}
                                        </span>
                                        <span aria-hidden>·</span>
                                        <span>{etiquetaEstadoSalidaCliente(proximaDestacada.salida.estado)}</span>
                                    </p>
                                </div>

                                {/* Resumen rápido de estado operativo */}
                                <div className="flex flex-wrap gap-2 pt-1 text-xs font-semibold">
                                    <div className="inline-flex items-center gap-1.5 rounded-full border border-chilca/25 bg-chilca-tint px-3 py-1 text-chilca">
                                        <span className="size-2 rounded-full bg-chilca" aria-hidden />
                                        <span>Reserva confirmada</span>
                                    </div>
                                    <div className="inline-flex items-center gap-1.5 rounded-full border border-linea bg-algodon px-3 py-1 text-indigo">
                                        <span className="size-2 rounded-full bg-qolle" aria-hidden />
                                        <span>
                                            {textoAlojamiento(
                                                proximaDestacada.estadoAlojamiento,
                                                proximaDestacada.estado,
                                            )}
                                        </span>
                                    </div>
                                    <div className="cifra inline-flex items-center gap-1.5 rounded-full border border-linea bg-algodon px-3 py-1 text-indigo">
                                        <span>Total: {formatearMontoUsd(proximaDestacada.precioCongelado)}</span>
                                    </div>
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2.5">
                                <button
                                    type="button"
                                    onClick={() => setIdReservaDetalle(proximaDestacada.idreserva)}
                                    className="inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-full bg-indigo px-5 py-2.5 text-sm font-bold text-white transition hover:bg-indigo-hover"
                                >
                                    <Eye className="size-4 shrink-0" aria-hidden />
                                    <span>Ver detalle e itinerario</span>
                                </button>
                                <button
                                    type="button"
                                    disabled={idDescargandoComprobante === proximaDestacada.idreserva}
                                    onClick={() => manejarDescargarComprobante(proximaDestacada)}
                                    className="inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-full border-2 border-indigo bg-white px-4 py-2.5 text-sm font-bold text-indigo transition hover:bg-indigo-claro disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    <Download className="size-4 shrink-0" aria-hidden />
                                    <span>
                                        {idDescargandoComprobante === proximaDestacada.idreserva
                                            ? "Descargando…"
                                            : "Comprobante PDF"}
                                    </span>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            ) : null}

            {/* PESTAÑAS RÁPIDAS POR MOMENTO DEL VIAJE */}
            <div
                className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-2xl border border-linea bg-indigo-claro/80 p-1.5 sm:rounded-full"
                role="tablist"
                aria-label="Filtrar por momento del viaje"
            >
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
                            className={`inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full px-4 py-1.5 text-sm font-bold transition ${
                                activo
                                    ? "bg-indigo text-white shadow-xs"
                                    : "text-indigo hover:bg-white/75"
                            }`}
                        >
                            <span>{tab.etiqueta}</span>
                            {!cargandoReservas && !hayErrorReservas ? (
                                <span
                                    className={`cifra inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-extrabold ${
                                        activo ? "bg-white/20 text-white" : "bg-white text-indigo-2"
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
            <div className="grid grid-cols-1 items-end gap-3 rounded-3xl border border-linea bg-white p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-[1.5fr_1fr_1fr_0.9fr_auto]">
                <label
                    htmlFor="filtro-busqueda-reserva"
                    className="grid min-w-0 gap-1.5 text-xs font-bold text-indigo"
                >
                    <span>Paquete o localizador</span>
                    <input
                        id="filtro-busqueda-reserva"
                        type="search"
                        value={busqueda}
                        onChange={(e) => {
                            setBusqueda(e.target.value);
                            setPaginaActual(1);
                        }}
                        placeholder="Ej.: Salkantay o RES-4829…"
                        className="h-11 w-full min-w-0 rounded-xl border border-piedra-borde/55 bg-algodon px-3.5 text-sm font-normal text-indigo outline-none transition focus:border-indigo focus:bg-white focus:ring-2 focus:ring-indigo/15"
                    />
                </label>

                <label
                    htmlFor="filtro-fecha-desde-reserva"
                    className="grid min-w-0 gap-1.5 text-xs font-bold text-indigo"
                >
                    <span>Viaje desde</span>
                    <input
                        id="filtro-fecha-desde-reserva"
                        type="date"
                        value={fechaDesde}
                        max={fechaHasta || undefined}
                        onChange={(e) => {
                            setFechaDesde(e.target.value);
                            setPaginaActual(1);
                        }}
                        className="cifra h-11 w-full min-w-0 rounded-xl border border-piedra-borde/55 bg-algodon px-3 text-sm font-normal text-indigo outline-none transition focus:border-indigo focus:bg-white focus:ring-2 focus:ring-indigo/15"
                    />
                </label>

                <label
                    htmlFor="filtro-fecha-hasta-reserva"
                    className="grid min-w-0 gap-1.5 text-xs font-bold text-indigo"
                >
                    <span>Viaje hasta</span>
                    <input
                        id="filtro-fecha-hasta-reserva"
                        type="date"
                        value={fechaHasta}
                        min={fechaDesde || undefined}
                        onChange={(e) => {
                            setFechaHasta(e.target.value);
                            setPaginaActual(1);
                        }}
                        className="cifra h-11 w-full min-w-0 rounded-xl border border-piedra-borde/55 bg-algodon px-3 text-sm font-normal text-indigo outline-none transition focus:border-indigo focus:bg-white focus:ring-2 focus:ring-indigo/15"
                    />
                </label>

                <label
                    htmlFor="filtro-estado-reserva"
                    className="grid min-w-0 gap-1.5 text-xs font-bold text-indigo"
                >
                    <span>Estado</span>
                    <select
                        id="filtro-estado-reserva"
                        value={filtroEstado}
                        onChange={(e) => {
                            setFiltroEstado(e.target.value as "" | EstadoReservaCliente);
                            setPaginaActual(1);
                        }}
                        className="h-11 w-full min-w-0 rounded-xl border border-piedra-borde/55 bg-algodon px-3 text-sm font-normal text-indigo outline-none transition focus:border-indigo focus:bg-white focus:ring-2 focus:ring-indigo/15"
                    >
                        <option value="">Todas</option>
                        <option value="CONFIRMADA">Confirmadas</option>
                        <option value="CANCELADA">Canceladas</option>
                    </select>
                </label>

                {hayFiltrosActivos ? (
                    <button
                        type="button"
                        onClick={limpiarFiltros}
                        className="inline-flex h-11 cursor-pointer items-center justify-center rounded-full border border-linea bg-algodon px-4 text-sm font-bold text-indigo transition hover:border-indigo/40 hover:bg-indigo-claro"
                    >
                        Limpiar
                    </button>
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
                <div className="rounded-3xl border border-linea bg-white p-8 text-center shadow-xs sm:p-10">
                    <p className="font-headline text-xl font-bold text-indigo">
                        Todavía no tenés reservas registradas
                    </p>
                    <p className="mx-auto mt-2 max-w-md text-sm text-indigo-2">
                        Explorá las próximas salidas disponibles en nuestro catálogo para elegir tu fecha en la montaña.
                    </p>
                    <div className="mt-5">
                        <button
                            type="button"
                            onClick={() => navegar("/catalogo")}
                            className="inline-flex min-h-[48px] cursor-pointer items-center justify-center rounded-full bg-cochinilla px-6 py-2.5 text-sm font-bold text-white transition hover:bg-cochinilla-hover"
                        >
                            Explorar catálogo
                        </button>
                    </div>
                </div>
            ) : filasPaginadas.length === 0 ? (
                <EstadoListado
                    estado="vacio"
                    mensaje="No se encontraron reservas para los filtros seleccionados."
                />
            ) : (
                <div className="space-y-4">
                    <ul id="lista-reservas" className="space-y-3.5">
                        {filasPaginadas.map((fila) => {
                            const copiado = codigoCopiado === fila.nroReserva;
                            const puedeCancelar = reservaAdmiteCancelacion(fila);
                            const puedeIrAResenar =
                                fila.estado === "CONFIRMADA" && fila.salida.estado === "FINALIZADA";

                            const reintegro = fila.reintegro ?? 0;
                            const pagado = fila.pagado > 0 ? fila.pagado : fila.precioCongelado;
                            const neto = Math.max(0, pagado - reintegro);

                            return (
                                <li
                                    key={fila.idreserva}
                                    className="rounded-3xl border border-linea bg-white p-5 transition hover:border-indigo/30 hover:shadow-[0_10px_28px_rgba(35,40,80,0.06)] sm:p-6"
                                >
                                    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                                        {/* COLUMNA PRINCIPAL: ESTADO, LOCALIZADOR, PAQUETE Y FECHAS */}
                                        <div className="min-w-0 flex-1 space-y-2">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span
                                                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-xs font-bold ${estilosPastillaEstadoModerna(
                                                        fila.estado,
                                                    )}`}
                                                >
                                                    {fila.estado === "CONFIRMADA" ? (
                                                        <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
                                                    ) : (
                                                        <XCircle className="size-3.5 shrink-0" aria-hidden />
                                                    )}
                                                    <span>{etiquetaEstadoReserva(fila.estado)}</span>
                                                </span>

                                                <button
                                                    type="button"
                                                    onClick={() => copiarLocalizador(fila.nroReserva)}
                                                    title="Clic para copiar el localizador"
                                                    className="cifra inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-linea bg-algodon px-3 py-0.5 text-xs font-bold text-indigo transition hover:border-indigo/40 hover:bg-indigo-claro"
                                                >
                                                    <Copy className="size-3 shrink-0 text-indigo-2" aria-hidden />
                                                    <span>{fila.nroReserva}</span>
                                                    {copiado ? (
                                                        <span className="text-[11px] font-extrabold text-chilca">
                                                            · Copiado
                                                        </span>
                                                    ) : null}
                                                </button>

                                                <span className="cifra text-xs text-indigo-2">
                                                    Comprada el {formatearFechaLocalCorta(fila.fechaRealizacion)}
                                                </span>
                                            </div>

                                            <h3 className="font-headline text-xl font-bold leading-snug text-indigo">
                                                {fila.paquete.nombrePaquete}
                                            </h3>

                                            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-indigo-2">
                                                <span className="cifra font-semibold text-indigo">
                                                    {formatearRangoFechasUtc(
                                                        fila.salida.fechaInicio,
                                                        fila.salida.fechaFin,
                                                    )}
                                                </span>
                                                <span aria-hidden>·</span>
                                                <span className="font-medium text-indigo">{fila.pasajerosTexto}</span>
                                                <span aria-hidden>·</span>
                                                <span>{etiquetaEstadoSalidaCliente(fila.salida.estado)}</span>
                                            </p>

                                            <p className="text-xs font-medium text-indigo-2">
                                                {textoAlojamiento(fila.estadoAlojamiento, fila.estado)}
                                            </p>
                                        </div>

                                        {/* COLUMNA DERECHA: IMPORTE Y ACCIONES */}
                                        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-linea/80 pt-3.5 lg:flex-col lg:items-end lg:justify-center lg:border-t-0 lg:pt-0">
                                            <div className="min-w-0 lg:text-right">
                                                {reintegro <= 0 ? (
                                                    <p className="cifra font-headline text-xl font-bold text-indigo">
                                                        {formatearMontoUsd(fila.precioCongelado)}
                                                    </p>
                                                ) : neto === 0 ? (
                                                    <div>
                                                        <p className="cifra font-headline text-lg font-bold text-indigo-2">
                                                            {formatearMontoUsd(0)}
                                                        </p>
                                                        <p className="cifra text-xs font-bold text-critico">
                                                            Reintegrado {formatearMontoUsd(reintegro)}
                                                        </p>
                                                    </div>
                                                ) : (
                                                    <div>
                                                        <p className="cifra font-headline text-xl font-bold text-indigo">
                                                            {formatearMontoUsd(neto)}
                                                        </p>
                                                        <p className="cifra text-xs text-indigo-2">
                                                            De {formatearMontoUsd(pagado)}{" "}
                                                            <span className="font-bold text-critico">
                                                                (−{formatearMontoUsd(reintegro)})
                                                            </span>
                                                        </p>
                                                    </div>
                                                )}
                                            </div>

                                            <div className="flex flex-wrap items-center gap-2">
                                                {puedeIrAResenar ? (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            navegar(`/mis-resenias?idsalida=${fila.salida.idsalida}`)
                                                        }
                                                        className="inline-flex min-h-[42px] cursor-pointer items-center justify-center rounded-full bg-cochinilla px-4 py-2 text-xs font-bold text-white transition hover:bg-cochinilla-hover sm:text-sm"
                                                    >
                                                        Reseñar
                                                    </button>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        aria-label={`Ver detalles de ${fila.nroReserva}`}
                                                        onClick={() => setIdReservaDetalle(fila.idreserva)}
                                                        className="inline-flex min-h-[42px] cursor-pointer items-center justify-center rounded-full border-2 border-indigo bg-white px-4 py-1.5 text-xs font-bold text-indigo transition hover:bg-indigo-claro sm:text-sm"
                                                    >
                                                        Ver detalle
                                                    </button>
                                                )}

                                                {puedeCancelar ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => abrirModalCancelacion(fila.idreserva)}
                                                        className="inline-flex min-h-[42px] cursor-pointer items-center justify-center rounded-full border border-critico/35 bg-critico-tint/70 px-3.5 py-1.5 text-xs font-bold text-critico-ink transition hover:border-critico hover:bg-critico hover:text-white sm:text-sm"
                                                    >
                                                        Cancelar reserva
                                                    </button>
                                                ) : null}

                                                <MenuAcciones
                                                    titulo={fila.nroReserva}
                                                    acciones={[
                                                        ...(puedeIrAResenar
                                                            ? [
                                                                  {
                                                                      tipo: "boton" as const,
                                                                      id: "detalle",
                                                                      etiqueta: "Ver detalle",
                                                                      onClick: () => setIdReservaDetalle(fila.idreserva),
                                                                  },
                                                              ]
                                                            : []),
                                                        {
                                                            tipo: "boton",
                                                            id: "comprobante",
                                                            etiqueta:
                                                                idDescargandoComprobante === fila.idreserva
                                                                    ? "Descargando…"
                                                                    : "Descargar comprobante",
                                                            deshabilitado:
                                                                idDescargandoComprobante === fila.idreserva,
                                                            onClick: () => manejarDescargarComprobante(fila),
                                                        },
                                                        {
                                                            tipo: "boton",
                                                            id: "copiar",
                                                            etiqueta: "Copiar localizador",
                                                            onClick: () => copiarLocalizador(fila.nroReserva),
                                                        },
                                                        ...(puedeCancelar
                                                            ? [
                                                                  {
                                                                      tipo: "boton" as const,
                                                                      id: "cancelar",
                                                                      etiqueta: "Cancelar reserva",
                                                                      tono: "peligro" as const,
                                                                      onClick: () =>
                                                                          abrirModalCancelacion(fila.idreserva),
                                                                  },
                                                              ]
                                                            : []),
                                                    ]}
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </li>
                            );
                        })}
                    </ul>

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

            {/* CANCELACIÓN DE LA RESERVA COMPLETA (CU-32) */}
            {idReservaACancelar !== null ? (
                <ModalCancelarReserva
                    idreserva={idReservaACancelar}
                    onCerrar={() => setIdReservaACancelar(null)}
                    onCancelada={(resultado, mensaje) => {
                        setIdReservaACancelar(null);
                        setResultadoCancelacion(resultado);
                        setAvisoExito(mensaje);
                    }}
                />
            ) : null}
        </section>
    );
}

export default MisReservasPage;
