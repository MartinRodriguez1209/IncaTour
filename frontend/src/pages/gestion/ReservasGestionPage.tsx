import { useState, type FormEvent } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Alerta from "../../components/Alerta";
import Boton, { BotonFila } from "../../components/Boton";
import MenuAcciones from "../../components/MenuAcciones";
import EstadoListado from "../../components/EstadoListado";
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

function ReservasGestionPage() {
    const [borrador, setBorrador] = useState(FILTROS_VACIOS);
    const [filtros, setFiltros] = useState(FILTROS_VACIOS);
    const [pagina, setPagina] = useState(1);
    const [errorComprobante, setErrorComprobante] = useState<string | null>(null);
    const [idDetalle, setIdDetalle] = useState<number | null>(null);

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

    const total = data?.total ?? 0;
    const hayFiltros = Object.values(filtros).some(Boolean);

    return (
        <section className="mx-auto max-w-7xl space-y-6">
            <header>
                <h1 className="text-3xl font-bold text-navegacion">Reservas y pagos</h1>
            </header>

            <form onSubmit={buscar} className="flex flex-wrap items-end gap-3 rounded-tarjeta border border-borde bg-white p-4">
                <label className="grid gap-1 text-xs font-semibold text-texto-suave">
                    Reserva o salida
                    <input
                        type="search"
                        value={borrador.numero}
                        onChange={(e) => setBorrador({ ...borrador, numero: e.target.value })}
                        placeholder="RES-… o SAL-…"
                        className="rounded-control border border-borde px-3 py-2 text-sm font-normal text-texto"
                    />
                </label>
                <label className="grid gap-1 text-xs font-semibold text-texto-suave">
                    Titular
                    <input
                        type="search"
                        value={borrador.titular}
                        onChange={(e) => setBorrador({ ...borrador, titular: e.target.value })}
                        placeholder="Nombre o correo"
                        className="rounded-control border border-borde px-3 py-2 text-sm font-normal text-texto"
                    />
                </label>
                <label className="grid gap-1 text-xs font-semibold text-texto-suave">
                    Pasajero
                    <input
                        type="search"
                        value={borrador.pasajero}
                        onChange={(e) => setBorrador({ ...borrador, pasajero: e.target.value })}
                        placeholder="Nombre o pasaporte"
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
                <label className="grid gap-1 text-xs font-semibold text-texto-suave">
                    Estado
                    <select
                        value={borrador.estado}
                        onChange={(e) => aplicar({ estado: e.target.value })}
                        className="rounded-control border border-borde bg-white px-3 py-2 text-sm font-normal text-texto"
                    >
                        <option value="">Todas</option>
                        <option value="CONFIRMADA">Confirmadas</option>
                        <option value="CANCELADA">Canceladas</option>
                    </select>
                </label>
                <Boton type="submit">Buscar</Boton>
                {hayFiltros ? (
                    <Boton type="button" variante="fantasma" onClick={() => aplicar(FILTROS_VACIOS)}>
                        Limpiar
                    </Boton>
                ) : null}
            </form>

            {errorComprobante ? <Alerta tipo="error">{errorComprobante}</Alerta> : null}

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
                                clave: "nroReserva",
                                titulo: "Reserva",
                                renderizar: (r) => (
                                    <div>
                                        <p className="font-mono text-xs font-bold text-navegacion">{r.nroReserva}</p>
                                        <p className="text-xs text-texto-suave">
                                            {formatearFechaLocalCorta(r.fechaRealizacion)}
                                        </p>
                                    </div>
                                ),
                            },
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
                                            {r.salida.nroSalida} · {etiquetaEstadoSalidaCliente(r.salida.estado)}
                                        </p>
                                        <p className="text-xs text-texto-suave">
                                            {formatearRangoFechasUtc(r.salida.fechaInicio, r.salida.fechaFin)}
                                        </p>
                                    </div>
                                ),
                            },
                            {
                                clave: "cantidadPasajeros",
                                titulo: "Pasajeros",
                            },
                            {
                                clave: "pagado",
                                titulo: "Pagos",
                                renderizar: (r) => (
                                    <div className="text-xs">
                                        <p className="font-semibold text-texto">Abonado: {formatearMontoUsd(r.pagado)}</p>
                                        {r.reintegro ? (
                                            <>
                                                <p className="font-semibold text-peligro">
                                                    Reintegro: {formatearMontoUsd(r.reintegro)}
                                                </p>
                                                <p className="text-texto-suave">
                                                    Neto: {formatearMontoUsd(Math.max(0, r.pagado - r.reintegro))}
                                                </p>
                                            </>
                                        ) : null}
                                    </div>
                                ),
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
                                            acciones={[{ tipo: "boton", id: "comprobante", etiqueta: "Descargar comprobante", onClick: () => descargarComprobante(r.idreserva) }]}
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
                <ModalDetalleReserva idreserva={idDetalle} onCerrar={() => setIdDetalle(null)} />
            ) : null}
        </section>
    );
}

export default ReservasGestionPage;
