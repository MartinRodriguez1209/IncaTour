import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import Alerta from "../../components/Alerta";
import Boton from "../../components/Boton";
import EstadoListado from "../../components/EstadoListado";
import ListaPaginada from "../../components/ListaPaginada";
import Modal from "../../components/Modal";
import {
    criticosEnCurso,
    estilosEstadoSalida,
    etiquetasTipoIncidente,
    fechaLocalHoy,
    formatearEstadoSalida,
    useIncidentes,
    type IncidenteAdmin,
} from "../../services/guiaService";
import { useSalidas } from "../../services/salidaService";
import { obtenerUsuario } from "../../services/sesionService";
import { listarSolicitudesPendientes } from "../../services/solicitudService";
import {
    etiquetaGravedad,
    formatearFechaHora,
    formatearFechaUtcCorta,
} from "../../services/formato";

const estiloGravedad: Record<string, string> = {
    CRITICO: "bg-peligro text-white",
    MEDIO: "bg-amber-50 text-advertencia",
    BAJO: "bg-marca-activa text-marca-oscura",
};

const INCIDENTES_EN_RESUMEN = 5;

function FilaIncidente({ incidente: inc }: { incidente: IncidenteAdmin }) {
    return (
        <div className="px-6 py-4">
            <div className="flex flex-wrap items-center gap-2">
                <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${estiloGravedad[inc.nivelGravedad] ?? estiloGravedad.BAJO}`}
                >
                    {etiquetaGravedad(inc.nivelGravedad)}
                </span>
                <p className="text-sm font-semibold text-texto">
                    {inc.salida.nroSalida} · {etiquetasTipoIncidente[inc.tipoIncidente as keyof typeof etiquetasTipoIncidente] ?? inc.tipoIncidente}
                </p>
            </div>
            <p className="mt-1 line-clamp-2 text-xs text-texto">{inc.descripcion}</p>
            <p className="mt-1 text-xs text-texto-suave">
                {inc.pasajeros.length > 0
                    ? `Afectados: ${inc.pasajeros.map((p) => p.pasajero.nombreCompleto).join(", ")} · `
                    : ""}
                {formatearFechaHora(inc.fechaHoraReporte)}
            </p>
        </div>
    );
}

// Según la hora local: hasta las 12 buen día, hasta las 20 buenas tardes
const saludo = (hora = new Date().getHours()) =>
    hora >= 5 && hora < 12 ? "Buen día" : hora >= 12 && hora < 20 ? "Buenas tardes" : "Buenas noches";

function InicioGestionPage() {
    const nombre = obtenerUsuario()?.nombre;
    const navigate = useNavigate();
    const [verIncidentes, setVerIncidentes] = useState(false);
    const salidasQ = useSalidas();
    const solicitudesQ = useQuery({ queryKey: ["solicitudes"], queryFn: listarSolicitudesPendientes });
    const incidentesQ = useIncidentes();

    const salidas = salidasQ.data ?? [];
    const hoy = fechaLocalHoy();
    const futuras = salidas
        .filter(
            (s) =>
                (s.estado === "PUBLICADA" || s.estado === "CERRADA") &&
                s.fechaInicio.slice(0, 10) >= hoy,
        )
        .sort((a, b) => a.fechaInicio.localeCompare(b.fechaInicio));
    const enCurso = salidas.filter((s) => s.estado === "EN_CURSO").length;
    // Lo cobrado en las salidas que todavía no terminaron (programadas y en curso)
    const vendidoActivas = salidas
        .filter((s) => futuras.includes(s) || s.estado === "EN_CURSO")
        .reduce((t, s) => t + (s.totalVendido ?? 0), 0);
    const conAlertas = salidas.filter((s) => s.alertas?.length > 0).length;
    const incidentes = incidentesQ.data ?? [];
    // El resumen arranca por los que cuenta el aviso rojo del menú y sigue por lo reciente
    const criticos = criticosEnCurso(incidentes, salidas);
    const resumen = [...criticos, ...incidentes.filter((i) => !criticos.includes(i))].slice(0, INCIDENTES_EN_RESUMEN);
    // El listado completo arranca por lo grave
    const incidentesPorGravedad = [...incidentes].sort(
        (a, b) => Number(b.nivelGravedad === "CRITICO") - Number(a.nivelGravedad === "CRITICO"),
    );

    const metricas = [
        { etiqueta: "Salidas programadas", valor: futuras.length, cargando: salidasQ.isPending },
        { etiqueta: "Salidas en curso", valor: enCurso, cargando: salidasQ.isPending },
        { etiqueta: "Solicitudes de alojamiento pendientes", valor: solicitudesQ.data?.length, cargando: solicitudesQ.isPending },
        { etiqueta: "Salidas con alertas", valor: conAlertas, cargando: salidasQ.isPending },
        { etiqueta: "Vendido en salidas activas", valor: `USD ${Math.round(vendidoActivas).toLocaleString("es-AR")}`, cargando: salidasQ.isPending },
    ];

    return (
        <section className="mx-auto max-w-7xl space-y-8">
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-navegacion">
                        {saludo()}
                        {nombre ? `, ${nombre}` : ""}
                    </h1>
                </div>

            </header>

            {(salidasQ.isError || solicitudesQ.isError) && (
                <Alerta tipo="error">No se pudieron cargar algunos indicadores del resumen.</Alerta>
            )}

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                {metricas.map((metrica) => (
                    <article
                        className="rounded-tarjeta border border-borde bg-white p-5 shadow-tarjeta"
                        key={metrica.etiqueta}
                    >
                        <p className="text-sm font-semibold text-texto-suave">{metrica.etiqueta}</p>
                        <p className="mt-2 whitespace-nowrap text-3xl font-bold text-navegacion">
                            {metrica.cargando ? "…" : (metrica.valor ?? "—")}
                        </p>
                    </article>
                ))}
            </div>

            <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
                <article className="rounded-tarjeta border border-borde bg-white shadow-tarjeta">
                    <div className="flex items-center justify-between border-b border-borde px-6 py-5">
                        <div>
                            <h2 className="font-bold text-navegacion">Próximas salidas</h2>
                        </div>
                        <Boton
                            className="px-3 py-1.5 text-xs"
                            variante="fantasma"
                            onClick={() => navigate("/gestion/salidas")}
                        >
                            Ver todas
                        </Boton>
                    </div>

                    {salidasQ.isPending ? (
                        <EstadoListado estado="cargando" />
                    ) : salidasQ.isError ? (
                        <EstadoListado estado="error" mensaje="No se pudieron cargar las salidas." />
                    ) : futuras.length === 0 ? (
                        <EstadoListado estado="vacio" mensaje="No hay salidas próximas programadas." />
                    ) : (
                        <div className="divide-y divide-borde">
                            {futuras.slice(0, 5).map((salida) => (
                                <div
                                    className="flex flex-wrap items-center justify-between gap-3 px-6 py-4"
                                    key={salida.idsalida}
                                >
                                    <div>
                                        <p className="text-sm font-bold text-texto">
                                            {salida.paquete.circuito.nombreCircuito}
                                        </p>
                                        <p className="mt-1 text-xs text-texto-suave">
                                            {salida.paquete.nombrePaquete} ·{" "}
                                            {formatearFechaUtcCorta(salida.fechaInicio)}
                                        </p>
                                    </div>
                                    <div className="text-right">
                                        <span
                                            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${estilosEstadoSalida(salida.estado)}`}
                                        >
                                            {formatearEstadoSalida(salida.estado)}
                                        </span>
                                        <p className="mt-1 text-xs text-texto-suave">
                                            {salida.pasajerosConfirmados} / {salida.tamanoMaximo} pasajeros
                                        </p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </article>

                <article className="rounded-tarjeta border border-borde bg-white shadow-tarjeta">
                    <div className="flex items-center justify-between border-b border-borde px-6 py-5">
                        <div>
                            <h2 className="font-bold text-navegacion">Incidentes recientes</h2>
                            {criticos.length > 0 ? (
                                <p className="mt-1 text-sm font-semibold text-peligro">
                                    {criticos.length === 1
                                        ? "1 crítico en una salida en curso"
                                        : `${criticos.length} críticos en salidas en curso`}
                                </p>
                            ) : null}
                            <p className="mt-1 text-sm text-texto-suave">
                                {incidentes.length > INCIDENTES_EN_RESUMEN
                                    ? `Los últimos ${INCIDENTES_EN_RESUMEN} de ${incidentes.length}`
                                    : null}
                            </p>
                        </div>
                        {incidentes.length > INCIDENTES_EN_RESUMEN ? (
                            <Boton
                                className="px-3 py-1.5 text-xs"
                                variante="fantasma"
                                onClick={() => setVerIncidentes(true)}
                            >
                                Ver todos
                            </Boton>
                        ) : null}
                    </div>

                    {incidentesQ.isPending ? (
                        <EstadoListado estado="cargando" />
                    ) : incidentesQ.isError ? (
                        <EstadoListado estado="error" mensaje="No se pudieron cargar los incidentes." />
                    ) : incidentes.length === 0 ? (
                        <EstadoListado estado="vacio" mensaje="No hay incidentes reportados" />
                    ) : (
                        <div className="divide-y divide-borde">
                            {resumen.map((inc) => (
                                <FilaIncidente key={inc.idincidente} incidente={inc} />
                            ))}
                        </div>
                    )}
                </article>
            </div>

            {verIncidentes ? (
                <Modal onCerrar={() => setVerIncidentes(false)} etiquetaId="titulo-incidentes" tamano="lg" className="p-6">
                    <div className="mb-3 flex items-center justify-between gap-3">
                        <h2 id="titulo-incidentes" className="text-lg font-bold text-navegacion">
                            Incidentes ({incidentes.length})
                        </h2>
                        <Boton variante="secundario" className="px-3 py-1.5 text-xs" onClick={() => setVerIncidentes(false)}>
                            Cerrar
                        </Boton>
                    </div>
                    <ListaPaginada
                        items={incidentesPorGravedad}
                        porPagina={8}
                        className="divide-y divide-borde"
                        renderizar={(inc) => <FilaIncidente key={inc.idincidente} incidente={inc} />}
                    />
                </Modal>
            ) : null}

        </section>
    );
}

export default InicioGestionPage;
