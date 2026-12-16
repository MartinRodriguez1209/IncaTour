import { useState, type FormEvent } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Alerta from "../../components/Alerta";
import Boton, { BotonFila } from "../../components/Boton";
import MenuAcciones from "../../components/MenuAcciones";
import EstadoListado from "../../components/EstadoListado";
import ModalCancelarReserva from "../../components/ModalCancelarReserva";
import ModalDetalleReserva from "../../components/ModalDetalleReserva";
import Paginacion from "../../components/Paginacion";
import Tabla from "../../components/Tabla";
import { solicitarApi } from "../../services/clienteApi";
import { listarPaquetes } from "../../services/paqueteService";
import {
    estilosEstadoReserva,
    etiquetaEstadoReserva,
    etiquetaEstadoSalidaCliente,
    formatearFechaLocalCorta,
    formatearMontoUsd,
    formatearRangoFechasUtc,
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
type Filtros = {
    numero: string;
    titular: string;
    pasajero: string;
    idpaquete: string;
    fechaDesde: string;
    fechaHasta: string;
    estado: string;
};

async function listarReservas(filtros: Filtros, pagina: number) {
    const parametros = new URLSearchParams({ limite: String(POR_PAGINA), pagina: String(pagina) });
    for (const [clave, valor] of Object.entries(filtros)) {
        if (valor.trim()) parametros.set(clave, valor.trim());
    }
    const res = await solicitarApi<{ data: ReservaGestion[]; total: number }>(`/reservas?${parametros}`);
    return { reservas: res.data.map((r) => ({ ...r, id: r.idreserva })), total: res.total };
}

const FILTROS_VACIOS: Filtros = { numero: "", titular: "", pasajero: "", idpaquete: "", fechaDesde: "", fechaHasta: "", estado: "" };

const PESTANIAS_ESTADO = [
    { valor: "", etiqueta: "Todas" },
    { valor: "CONFIRMADA", etiqueta: "Confirmadas" },
    { valor: "CANCELADA", etiqueta: "Canceladas" },
] as const;

function ReservasGestionPage() {
    const [borrador, setBorrador] = useState(FILTROS_VACIOS);
    const [filtros, setFiltros] = useState(FILTROS_VACIOS);
    const [pagina, setPagina] = useState(1);
    const [errorComprobante, setErrorComprobante] = useState<string | null>(null);
    const [codigoCopiado, setCodigoCopiado] = useState<string | null>(null);
    const [idDetalle, setIdDetalle] = useState<number | null>(null);
    const [idACancelar, setIdACancelar] = useState<number | null>(null);
    const [avisoCancelacion, setAvisoCancelacion] = useState<string | null>(null);

    function abrirCancelacion(idreserva: number) {
        setAvisoCancelacion(null);
        setIdDetalle(null);
        setIdACancelar(idreserva);
    }

    const { data: paquetes = [] } = useQuery({ queryKey: ["paquetes-filtro-reservas"], queryFn: () => listarPaquetes() });
    const { data, isPending, error } = useQuery({
        queryKey: ["reservas-gestion", filtros, pagina],
        queryFn: () => listarReservas(filtros, pagina),
        placeholderData: keepPreviousData,
    });

    function aplicar(cambios: Partial<Filtros>) {
        const nuevos = { ...borrador, ...cambios };
        setBorrador(nuevos);
        setFiltros(nuevos);
        setPagina(1);
    }

    function buscar(evento: FormEvent) {
        evento.preventDefault();
        aplicar({});
    }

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
            setCodigoCopiado(nroReserva);
            setTimeout(() => setCodigoCopiado((actual) => (actual === nroReserva ? null : actual)), 2000);
        } catch {
            // Si el navegador bloquea clipboard, no interrumpe la vista
        }
    }

    const total = data?.total ?? 0;
    const hayFiltros = Object.values(filtros).some(Boolean);

    return (
        <section className="mx-auto max-w-7xl space-y-5">
            <header className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-3xl font-bold text-navegacion">Reservas y pagos</h1>
                {!isPending && !error ? (
                    <span className="text-sm font-medium text-texto-suave">
                        {total} {total === 1 ? "reserva encontrada" : "reservas encontradas"}
                    </span>
                ) : null}
            </header>

            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filtrar reservas por estado">
                {PESTANIAS_ESTADO.map((tab) => {
                    const activo = filtros.estado === tab.valor;
                    return (
                        <button
                            key={tab.valor || "TODAS"}
                            type="button"
                            role="tab"
                            aria-selected={activo}
                            onClick={() => aplicar({ estado: tab.valor })}
                            className={`inline-flex cursor-pointer items-center rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors ${
                                activo
                                    ? "border-primario bg-primario text-white"
                                    : "border-borde bg-white text-texto-suave hover:bg-slate-100"
                            }`}
                        >
                            {tab.etiqueta}
                        </button>
                    );
                })}
            </div>

            <form onSubmit={buscar} className="flex flex-wrap items-end gap-3 rounded-tarjeta border border-borde bg-white p-4">
                <label className="grid min-w-44 flex-1 gap-1 text-xs font-semibold text-texto-suave">
                    Titular
                    <input
                        type="search"
                        value={borrador.titular}
                        onChange={(e) => setBorrador({ ...borrador, titular: e.target.value })}
                        placeholder="Nombre o correo"
                        className="rounded-control border border-borde px-3 py-2 text-sm font-normal text-texto"
                    />
                </label>
                <label className="grid min-w-44 flex-1 gap-1 text-xs font-semibold text-texto-suave">
                    Pasajero
                    <input
                        type="search"
                        value={borrador.pasajero}
                        onChange={(e) => setBorrador({ ...borrador, pasajero: e.target.value })}
                        placeholder="Nombre o pasaporte"
                        className="rounded-control border border-borde px-3 py-2 text-sm font-normal text-texto"
                    />
                </label>
                <label className="grid min-w-40 gap-1 text-xs font-semibold text-texto-suave">
                    Localizador o salida
                    <input
                        type="search"
                        value={borrador.numero}
                        onChange={(e) => setBorrador({ ...borrador, numero: e.target.value })}
                        placeholder="RES-4829… o SAL-…"
                        className="rounded-control border border-borde px-3 py-2 text-sm font-normal text-texto"
                    />
                </label>
                <label className="grid gap-1 text-xs font-semibold text-texto-suave">
                    Paquete
                    <select
                        value={borrador.idpaquete}
                        onChange={(e) => aplicar({ idpaquete: e.target.value })}
                        className="max-w-56 rounded-control border border-borde bg-white px-3 py-2 text-sm font-normal text-texto"
                    >
                        <option value="">Todos</option>
                        {paquetes.map((p) => (
                            <option key={p.idpaquete} value={p.idpaquete}>
                                {p.nombrePaquete}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="grid gap-1 text-xs font-semibold text-texto-suave">
                    Salida desde
                    <input
                        type="date"
                        value={borrador.fechaDesde}
                        max={borrador.fechaHasta || undefined}
                        onChange={(e) => aplicar({ fechaDesde: e.target.value })}
                        className="rounded-control border border-borde px-3 py-2 text-sm font-normal text-texto"
                    />
                </label>
                <label className="grid gap-1 text-xs font-semibold text-texto-suave">
                    Salida hasta
                    <input
                        type="date"
                        value={borrador.fechaHasta}
                        min={borrador.fechaDesde || undefined}
                        onChange={(e) => aplicar({ fechaHasta: e.target.value })}
                        className="rounded-control border border-borde px-3 py-2 text-sm font-normal text-texto"
                    />
                </label>
                <Boton type="submit">Buscar</Boton>
                {hayFiltros ? (
                    <Boton type="button" variante="fantasma" onClick={() => aplicar(FILTROS_VACIOS)}>
                        Limpiar
                    </Boton>
                ) : null}
            </form>

            {errorComprobante ? <Alerta tipo="error">{errorComprobante}</Alerta> : null}
            {avisoCancelacion ? <Alerta tipo="exito">{avisoCancelacion}</Alerta> : null}

            {isPending ? (
                <EstadoListado estado="cargando" />
            ) : error instanceof Error ? (
                <EstadoListado estado="error" mensaje={error.message} />
            ) : total === 0 ? (
                <EstadoListado estado="vacio" mensaje="No se encontraron reservas con esos filtros." />
            ) : (
                <div>
                    <Tabla
                        filas={data?.reservas ?? []}
                        columnas={[
                            {
                                clave: "titular",
                                titulo: "Titular",
                                renderizar: (r) => (
                                    <div>
                                        <p className="text-sm font-semibold text-texto">
                                            {r.titular.nombre} {r.titular.apellido}
                                        </p>
                                        <p className="text-xs text-texto-suave">{r.titular.email}</p>
                                    </div>
                                ),
                            },
                            {
                                clave: "paquete",
                                titulo: "Paquete y salida",
                                renderizar: (r) => (
                                    <div>
                                        <p className="text-sm font-semibold text-texto">{r.paquete.nombrePaquete}</p>
                                        <p className="text-xs text-texto-suave">
                                            <span className="font-medium text-navegacion">{r.salida.nroSalida}</span>
                                            {" · "}
                                            {etiquetaEstadoSalidaCliente(r.salida.estado)}
                                            {" · "}
                                            {formatearRangoFechasUtc(r.salida.fechaInicio, r.salida.fechaFin)}
                                        </p>
                                    </div>
                                ),
                            },
                            {
                                clave: "nroReserva",
                                titulo: "Localizador",
                                renderizar: (r) => {
                                    const copiado = codigoCopiado === r.nroReserva;
                                    return (
                                        <div>
                                            <button
                                                type="button"
                                                onClick={() => copiarLocalizador(r.nroReserva)}
                                                title="Clic para copiar el localizador"
                                                className="inline-block cursor-pointer whitespace-nowrap rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-bold tracking-wide text-navegacion transition-colors hover:border-primario/40 hover:bg-slate-100"
                                            >
                                                {copiado ? "Copiado" : r.nroReserva}
                                            </button>
                                            <p className="mt-0.5 text-xs text-texto-suave">
                                                {formatearFechaLocalCorta(r.fechaRealizacion)}
                                            </p>
                                        </div>
                                    );
                                },
                            },
                            {
                                clave: "cantidadPasajeros",
                                titulo: "Pasajeros",
                                renderizar: (r) => (
                                    <span className="text-sm font-medium text-texto">{r.cantidadPasajeros}</span>
                                ),
                            },
                            {
                                clave: "pagado",
                                titulo: "Pago",
                                renderizar: (r) => {
                                    const reintegro = r.reintegro ?? 0;
                                    const neto = Math.max(0, r.pagado - reintegro);
                                    if (reintegro <= 0) {
                                        return (
                                            <p className="whitespace-nowrap text-sm font-semibold text-texto">
                                                {formatearMontoUsd(r.pagado)}
                                            </p>
                                        );
                                    }
                                    if (neto === 0) {
                                        return (
                                            <div>
                                                <p className="whitespace-nowrap text-sm font-semibold text-texto-suave">
                                                    {formatearMontoUsd(0)}
                                                </p>
                                                <p className="whitespace-nowrap text-xs font-medium text-peligro">
                                                    Reintegrado {formatearMontoUsd(reintegro)}
                                                </p>
                                            </div>
                                        );
                                    }
                                    return (
                                        <div>
                                            <p className="whitespace-nowrap text-sm font-semibold text-texto">
                                                {formatearMontoUsd(neto)}
                                            </p>
                                            <p className="whitespace-nowrap text-xs text-texto-suave">
                                                De {formatearMontoUsd(r.pagado)}{" "}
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
                                renderizar: (r) => (
                                    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${estilosEstadoReserva(r.estado)}`}>
                                        {etiquetaEstadoReserva(r.estado)}
                                    </span>
                                ),
                            },
                            {
                                clave: "id",
                                titulo: "Acciones",
                                sinTituloEnCelular: true,
                                renderizar: (r) => (
                                    <div className="flex items-center justify-end gap-1.5">
                                        <BotonFila
                                            aria-label={`Ver detalle de la reserva ${r.nroReserva}`}
                                            onClick={() => setIdDetalle(r.idreserva)}
                                        >
                                            Ver detalle
                                        </BotonFila>
                                        <MenuAcciones
                                            titulo={r.nroReserva}
                                            acciones={[
                                                {
                                                    tipo: "boton",
                                                    id: "comprobante",
                                                    etiqueta: "Descargar comprobante",
                                                    onClick: () => descargarComprobante(r.idreserva),
                                                },
                                                {
                                                    tipo: "boton",
                                                    id: "copiar",
                                                    etiqueta: "Copiar localizador",
                                                    onClick: () => copiarLocalizador(r.nroReserva),
                                                },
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
