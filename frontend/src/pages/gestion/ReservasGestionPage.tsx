import { useEffect, useState } from "react";
import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import Alerta from "../../components/Alerta";
import MenuAcciones from "../../components/MenuAcciones";
import EstadoListado from "../../components/EstadoListado";
import ModalCancelarReserva from "../../components/ModalCancelarReserva";
import ModalDetalleReserva from "../../components/ModalDetalleReserva";
import Paginacion from "../../components/Paginacion";
import Tabla from "../../components/Tabla";
import { solicitarApi } from "../../services/clienteApi";
import {
    estilosEstadoReserva,
    etiquetaEstadoReserva,
    formatearMontoUsd,
    obtenerComprobanteMiReserva,
    reservaAdmiteCancelacion,
    type ReservaClienteResumen,
} from "../../services/clientePortalService";
import { descargarComprobantePdf } from "../../services/pdf";

const POR_PAGINA = 20;

type ReservaGestion = ReservaClienteResumen & {
    id: number;
    titular: { nombre: string; apellido: string; email: string };
};
type Filtros = { q: string; fechaDesde: string; fechaHasta: string; estado: string };

async function listarReservas(filtros: Filtros, pagina: number, limite = POR_PAGINA) {
    const parametros = new URLSearchParams({ limite: String(limite), pagina: String(pagina) });
    for (const [clave, valor] of Object.entries(filtros)) {
        if (valor.trim()) parametros.set(clave, valor.trim());
    }
    const res = await solicitarApi<{ data: ReservaGestion[]; total: number }>(`/reservas?${parametros}`);
    return { reservas: res.data.map((r) => ({ ...r, id: r.idreserva })), total: res.total };
}

const FILTROS_VACIOS: Filtros = { q: "", fechaDesde: "", fechaHasta: "", estado: "" };

const PESTANIAS_ESTADO = [
    { valor: "", etiqueta: "Todas" },
    { valor: "CONFIRMADA", etiqueta: "Confirmadas" },
    { valor: "CANCELADA", etiqueta: "Canceladas" },
] as const;

// "3 nov", "10 al 13 dic": las fechas de la salida se leen en UTC, la de compra en hora local
const diaMes = (iso: string, utc = true) =>
    new Date(iso).toLocaleDateString("es-AR", { day: "numeric", month: "short", ...(utc && { timeZone: "UTC" }) }).replace(".", "");
const rangoSalida = (inicio: string, fin: string) => {
    const [d1, m1] = diaMes(inicio).split(" ");
    const [d2, m2] = diaMes(fin).split(" ");
    return m1 === m2 ? `${d1} al ${d2} ${m2}` : `${d1} ${m1} al ${d2} ${m2}`;
};

function textoPago(r: ReservaGestion) {
    const reintegro = r.reintegro ?? 0;
    if (reintegro <= 0) return { principal: `Pagado ${formatearMontoUsd(r.pagado)}` };
    const neto = Math.max(0, r.pagado - reintegro);
    if (neto === 0) return { principal: `Reintegrado ${formatearMontoUsd(reintegro)}` };
    return { principal: `De ${formatearMontoUsd(r.pagado)}`, detalle: `(−${formatearMontoUsd(reintegro)})` };
}

const campo = "h-11 w-full rounded-xl border border-linea bg-white px-4 text-body-md text-indigo";
const etiquetaCampo = "block text-body-sm font-bold text-indigo";

function ReservasGestionPage() {
    const [texto, setTexto] = useState("");
    const [filtros, setFiltros] = useState(FILTROS_VACIOS);
    const [pagina, setPagina] = useState(1);
    const [errorComprobante, setErrorComprobante] = useState<string | null>(null);
    const [avisoCopia, setAvisoCopia] = useState<string | null>(null);
    const [idDetalle, setIdDetalle] = useState<number | null>(null);
    const [idACancelar, setIdACancelar] = useState<number | null>(null);
    const [avisoCancelacion, setAvisoCancelacion] = useState<string | null>(null);

    function aplicar(cambios: Partial<Filtros>) {
        setFiltros((f) => ({ ...f, ...cambios }));
        setPagina(1);
    }

    // El buscador filtra mientras se escribe, con una pausa corta para no pedir en cada tecla
    useEffect(() => {
        const t = setTimeout(() => {
            if (texto.trim() !== filtros.q) aplicar({ q: texto.trim() });
        }, 300);
        return () => clearTimeout(t);
    }, [texto, filtros.q]);

    function abrirCancelacion(idreserva: number) {
        setAvisoCancelacion(null);
        setIdDetalle(null);
        setIdACancelar(idreserva);
    }

    const { data, isPending, error } = useQuery({
        queryKey: ["reservas-gestion", filtros, pagina],
        queryFn: () => listarReservas(filtros, pagina),
        placeholderData: keepPreviousData,
    });
    // Cuántas hay en cada pestaña con la misma búsqueda (solo el total: una fila por pedido)
    const conteos = useQueries({
        queries: PESTANIAS_ESTADO.map((tab) => ({
            queryKey: ["reservas-gestion", "conteo", { ...filtros, estado: tab.valor }],
            queryFn: () => listarReservas({ ...filtros, estado: tab.valor }, 1, 1).then((r) => r.total),
            placeholderData: keepPreviousData,
        })),
    });

    async function descargarComprobante(idreserva: number) {
        try {
            setErrorComprobante(null);
            await descargarComprobantePdf(await obtenerComprobanteMiReserva(idreserva));
        } catch {
            setErrorComprobante("No se pudo generar el comprobante.");
        }
    }

    async function copiarLocalizador(nroReserva: string) {
        try {
            await navigator.clipboard.writeText(nroReserva);
            setAvisoCopia(`Se copió el localizador ${nroReserva}.`);
            setTimeout(() => setAvisoCopia(null), 2500);
        } catch {
            // Si el navegador bloquea el portapapeles, no interrumpe la vista
        }
    }

    const total = data?.total ?? 0;
    const hayFiltros = Boolean(filtros.q || filtros.fechaDesde || filtros.fechaHasta);

    return (
        <section className="mx-auto max-w-[1160px] space-y-8">
            <header>
                <p className="text-label-sm font-bold uppercase text-cochinilla">Ventas y cobros</p>
                <h1 className="text-headline-lg font-extrabold text-indigo">Reservas</h1>
                <p className="mt-0.5 text-body-md text-indigo-2">Todas las compras, con lo que se pagó y lo que se devolvió.</p>
            </header>

            <div className="space-y-5">
                <div className="inline-flex flex-wrap items-center gap-1 rounded-full bg-indigo-claro p-1" role="tablist" aria-label="Filtrar por estado">
                    {PESTANIAS_ESTADO.map((tab, i) => {
                        const activo = filtros.estado === tab.valor;
                        const cantidad = conteos[i]?.data;
                        return (
                            <button
                                key={tab.valor || "TODAS"}
                                type="button"
                                role="tab"
                                aria-selected={activo}
                                onClick={() => aplicar({ estado: tab.valor })}
                                className={`inline-flex cursor-pointer items-center gap-2 rounded-full px-5 py-2 text-body-sm font-bold transition-colors ${
                                    activo ? "bg-indigo text-white" : "text-indigo-2 hover:text-indigo"
                                }`}
                            >
                                {tab.etiqueta}
                                {cantidad !== undefined ? (
                                    <span className={`cifra rounded-full px-2 py-0.5 text-label-sm ${activo ? "bg-white/20 text-white" : "bg-white text-indigo"}`}>
                                        {cantidad}
                                    </span>
                                ) : null}
                            </button>
                        );
                    })}
                </div>

                <form role="search" onSubmit={(e) => e.preventDefault()} className="grid grid-cols-1 items-end gap-4 md:grid-cols-[minmax(0,1fr)_180px_180px_auto]">
                    <div className="space-y-1.5">
                        <label htmlFor="buscar-reserva" className={etiquetaCampo}>Buscar</label>
                        <input
                            id="buscar-reserva"
                            type="search"
                            value={texto}
                            onChange={(e) => setTexto(e.target.value)}
                            placeholder="Localizador, salida, titular, pasajero o paquete"
                            className={campo}
                        />
                    </div>
                    <div className="space-y-1.5">
                        <label htmlFor="viajan-desde" className={etiquetaCampo}>Viajan desde</label>
                        <input
                            id="viajan-desde"
                            type="date"
                            value={filtros.fechaDesde}
                            max={filtros.fechaHasta || undefined}
                            onChange={(e) => aplicar({ fechaDesde: e.target.value })}
                            className={`${campo} px-3.5`}
                        />
                    </div>
                    <div className="space-y-1.5">
                        <label htmlFor="viajan-hasta" className={etiquetaCampo}>Hasta</label>
                        <input
                            id="viajan-hasta"
                            type="date"
                            value={filtros.fechaHasta}
                            min={filtros.fechaDesde || undefined}
                            onChange={(e) => aplicar({ fechaHasta: e.target.value })}
                            className={`${campo} px-3.5`}
                        />
                    </div>
                    {hayFiltros ? (
                        <button
                            type="button"
                            onClick={() => {
                                setTexto("");
                                aplicar({ q: "", fechaDesde: "", fechaHasta: "" });
                            }}
                            className="h-11 cursor-pointer px-2 text-body-md font-bold text-indigo underline underline-offset-4"
                        >
                            Limpiar
                        </button>
                    ) : null}
                </form>

                {errorComprobante ? <Alerta tipo="error">{errorComprobante}</Alerta> : null}
                {avisoCancelacion ? <Alerta tipo="exito">{avisoCancelacion}</Alerta> : null}
                {avisoCopia ? <Alerta tipo="informacion">{avisoCopia}</Alerta> : null}

                {isPending ? (
                    <EstadoListado estado="cargando" />
                ) : error instanceof Error ? (
                    <EstadoListado estado="error" mensaje={error.message} />
                ) : total === 0 ? (
                    <EstadoListado estado="vacio" mensaje={hayFiltros ? "No hay reservas que coincidan con la búsqueda." : "Todavía no hay reservas."} />
                ) : (
                    <div className="cifra">
                        <Tabla
                            filas={data?.reservas ?? []}
                            columnas={[
                                {
                                    clave: "nroReserva",
                                    titulo: "Localizador",
                                    renderizar: (r) => (
                                        <div className="whitespace-nowrap">
                                            <strong className="text-indigo">{r.nroReserva}</strong>
                                            <span className="block text-body-sm text-indigo-2">Compró el {diaMes(r.fechaRealizacion, false)}</span>
                                        </div>
                                    ),
                                },
                                {
                                    clave: "titular",
                                    titulo: "Titular",
                                    renderizar: (r) => (
                                        <div>
                                            {r.titular.nombre} {r.titular.apellido}
                                            <span className="block text-body-sm text-indigo-2">{r.titular.email}</span>
                                        </div>
                                    ),
                                },
                                {
                                    clave: "paquete",
                                    titulo: "Paquete y salida",
                                    renderizar: (r) => (
                                        <div>
                                            {r.paquete.nombrePaquete}
                                            <span className="block whitespace-nowrap text-body-sm text-indigo-2">
                                                {rangoSalida(r.salida.fechaInicio, r.salida.fechaFin)} ·{" "}
                                                <Link to={`/gestion/salidas?buscar=${encodeURIComponent(r.salida.nroSalida)}`} className="hover:underline">
                                                    {r.salida.nroSalida}
                                                </Link>
                                            </span>
                                        </div>
                                    ),
                                },
                                {
                                    clave: "cantidadPasajeros",
                                    titulo: "Pasajeros",
                                    renderizar: (r) => <span className="block md:text-right">{r.cantidadPasajeros}</span>,
                                },
                                {
                                    clave: "pagado",
                                    titulo: "Pago",
                                    renderizar: (r) => {
                                        const pago = textoPago(r);
                                        return (
                                            <span className="whitespace-nowrap">
                                                {pago.principal}
                                                {pago.detalle ? <span className="text-critico"> {pago.detalle}</span> : null}
                                            </span>
                                        );
                                    },
                                },
                                {
                                    clave: "estado",
                                    titulo: "Estado",
                                    renderizar: (r) => (
                                        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-body-sm font-bold ${estilosEstadoReserva(r.estado)}`}>
                                            <span aria-hidden="true" className="size-2 rounded-full bg-current" />
                                            {etiquetaEstadoReserva(r.estado)}
                                        </span>
                                    ),
                                },
                                {
                                    clave: "id",
                                    titulo: "Acciones",
                                    sinTituloEnCelular: true,
                                    renderizar: (r) => (
                                        <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                                            <button
                                                type="button"
                                                aria-label={`Ver detalle de la reserva ${r.nroReserva}`}
                                                onClick={() => setIdDetalle(r.idreserva)}
                                                className="cursor-pointer text-body-sm font-bold text-indigo underline underline-offset-4"
                                            >
                                                Ver detalle
                                            </button>
                                            <MenuAcciones
                                                titulo={r.nroReserva}
                                                acciones={[
                                                    { tipo: "boton", id: "comprobante", etiqueta: "Descargar comprobante", onClick: () => descargarComprobante(r.idreserva) },
                                                    { tipo: "boton", id: "copiar", etiqueta: "Copiar localizador", onClick: () => copiarLocalizador(r.nroReserva) },
                                                    ...(reservaAdmiteCancelacion(r)
                                                        ? [{ tipo: "boton" as const, id: "cancelar", etiqueta: "Cancelar reserva", tono: "peligro" as const, onClick: () => abrirCancelacion(r.idreserva) }]
                                                        : []),
                                                ]}
                                            />
                                        </div>
                                    ),
                                },
                            ]}
                        />
                        <Paginacion
                            paginaActual={pagina}
                            totalPaginas={Math.max(1, Math.ceil(total / POR_PAGINA))}
                            total={total}
                            onCambiarPagina={setPagina}
                        />
                    </div>
                )}
            </div>

            {idDetalle !== null ? (
                <ModalDetalleReserva idreserva={idDetalle} onCerrar={() => setIdDetalle(null)} onCancelar={abrirCancelacion} />
            ) : null}

            {/* CU-32: el administrador cancela la reserva completa (reintegro del 100%) */}
            {idACancelar !== null ? (
                <ModalCancelarReserva
                    idreserva={idACancelar}
                    destinatarioConstancia="al correo del titular"
                    onCerrar={() => setIdACancelar(null)}
                    onCancelada={(resultado, mensaje) => {
                        setIdACancelar(null);
                        setAvisoCancelacion(`${mensaje.replace(/\.?$/, ".")} Reintegro: ${formatearMontoUsd(resultado.reembolso.montoReembolsado)}.`);
                    }}
                />
            ) : null}
        </section>
    );
}

export default ReservasGestionPage;
