import {
    estilosEstadoSalida,
    formatearEstadoSalidaGuia,
    formatearFechaHora,
    formatearFechaSalida,
    type DetalleSalidaGuia,
    type SalidaGuiaResumen,
} from "../../services/guiaService";
import { Link } from "react-router-dom";
import { IconoCalendario } from "./IconosGuia";
import { IniciarSalida } from "./IniciarSalida";

type VistaInicioProps = {
    salidaActual: SalidaGuiaResumen | null;
    proximaSalida: SalidaGuiaResumen | null;
    detalleSalida: DetalleSalidaGuia | null;
    nombreGuia?: string;
    cargando: boolean;
};

export function VistaInicio({
    salidaActual,
    proximaSalida,
    detalleSalida,
    nombreGuia,
    cargando,
}: VistaInicioProps) {
    const etapasTotales = detalleSalida?.itinerario?.length ?? 0;
    const etapasCompletadas =
        detalleSalida?.itinerario?.filter(
            (e) => e.estadoTramo === "COMPLETADO",
        ).length ?? 0;
    const porcentajeProgreso =
        etapasTotales > 0
            ? Math.round((etapasCompletadas / etapasTotales) * 100)
            : 0;

    const pasajerosResumen = detalleSalida?.nomina?.slice(0, 5) ?? [];

    const novedadesReales = (detalleSalida?.itinerario ?? [])
        .filter((e) => e.estadoTramo !== null)
        .map((e) => ({
            id: `etapa_${e.numeroOrden}`,
            titulo: `Etapa ${e.numeroOrden}: ${formatearEstadoSalidaGuia(e.estadoTramo)}`,
            subtitulo: `${e.puntoInicio} → ${e.puntoFin}${
                e.fechaHoraLlegada
                    ? ` · Llegada: ${formatearFechaHora(e.fechaHoraLlegada)}`
                    : ""
            }`,
            demorado: e.estadoTramo === "DEMORADO",
        }));

    const proximoTramo = detalleSalida?.itinerario?.find((e) => e.estadoTramo !== "COMPLETADO");
    const sinSalidas = !cargando && !salidaActual && !proximaSalida;

    return (
        <section aria-label="Inicio del Portal del Guía" className="space-y-6">
            <header>
                <h1 className="text-2xl font-bold text-navegacion md:text-3xl">
                    {nombreGuia ? `Hola, ${nombreGuia}` : "Hola"}
                </h1>
            </header>

            {cargando ? (
                <div className="rounded-tarjeta border border-borde bg-white p-6 text-center text-sm text-texto-suave shadow-tarjeta">
                    Cargando información operativa...
                </div>
            ) : sinSalidas ? (
                <div className="rounded-tarjeta border border-borde bg-white p-6 text-center text-sm text-texto-suave shadow-tarjeta">
                    Todavía no tenés salidas asignadas. Cuando el administrador te asigne una, vas a ver acá el recorrido, los pasajeros y las novedades.
                </div>
            ) : salidaActual ? (
                <article className="grid grid-cols-1 items-center gap-4 rounded-tarjeta border border-borde bg-white p-5 shadow-tarjeta md:grid-cols-[1fr_auto]">
                    <div>
                        <h2 className="text-base font-bold text-navegacion">
                            {salidaActual.paquete || salidaActual.circuito}
                        </h2>
                        <p className="text-xs text-texto-suave">{salidaActual.nroSalida}</p>
                    </div>
                    <div>
                        <span
                            className={`inline-flex rounded-full px-3 py-1 text-xs font-bold ${estilosEstadoSalida(
                                salidaActual.estado,
                            )}`}
                        >
                            {formatearEstadoSalidaGuia(salidaActual.estado)}
                        </span>
                    </div>

                    <div className="col-span-full flex flex-wrap items-center justify-between gap-4 border-t border-borde/50 pt-3 md:col-span-full">
                        <div className="flex gap-6 text-xs">
                            <div>
                                <span className="block font-semibold text-texto-suave">
                                    Fecha de inicio
                                </span>
                                <span className="font-bold text-texto">
                                    {formatearFechaSalida(salidaActual.fechaInicio)}
                                </span>
                            </div>
                            <div>
                                <span className="block font-semibold text-texto-suave">
                                    Pasajeros
                                </span>
                                <span className="font-bold text-texto">
                                    {detalleSalida?.nomina.length ?? salidaActual.pasajeros}/
                                    {salidaActual.pasajeros}
                                </span>
                            </div>
                        </div>

                        <div className="w-full md:max-w-xs">
                            <div className="flex justify-between text-xs font-semibold text-texto-suave">
                                <span>Avance del circuito</span>
                                <span>{porcentajeProgreso}%</span>
                            </div>
                            <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                                <div
                                    className="h-full rounded-full bg-gradient-to-r from-[#16d6dc] to-[#1b9fc7] transition-all"
                                    style={{ width: `${porcentajeProgreso}%` }}
                                />
                            </div>
                        </div>
                    </div>
                </article>
            ) : (
                <div className="rounded-tarjeta border border-borde bg-white p-6 text-center text-sm text-texto-suave shadow-tarjeta">
                    No tenés una salida asignada en curso en este momento.
                </div>
            )}

            {cargando || !salidaActual ? null : <IniciarSalida salida={salidaActual} />}

            {sinSalidas ? null : <>
            <div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {/* Próxima salida */}
                    <article className="rounded-tarjeta border border-borde bg-white p-4 shadow-tarjeta">
                        <div className="mb-2 grid size-9 place-items-center rounded-lg bg-[#1b9fc7]/15 text-[#1b9fc7]">
                            <IconoCalendario tamano={18} />
                        </div>
                        <h3 className="text-sm font-bold text-navegacion">
                            Próxima salida asignada
                        </h3>
                        {proximaSalida ? (
                            <>
                                <p className="mt-1 text-xs text-texto-suave">
                                    {proximaSalida.circuito}{" "}
                                    {proximaSalida.paquete ? `· ${proximaSalida.paquete}` : ""}
                                </p>
                                <p className="mt-2 text-xs font-semibold text-texto">
                                    {formatearFechaSalida(proximaSalida.fechaInicio)}
                                </p>
                            </>
                        ) : (
                            <p className="mt-2 text-xs text-texto-suave">
                                No hay próximas salidas asignadas
                            </p>
                        )}
                    </article>

                    {/* Recorrido real de la salida */}
                    <article className="rounded-tarjeta border border-borde bg-white p-4 shadow-tarjeta">
                        <h3 className="text-sm font-bold text-navegacion">
                            Recorrido
                        </h3>
                        {etapasTotales > 0 ? (
                            <>
                                <p className="mt-1 text-xs text-texto-suave">
                                    {etapasCompletadas} de {etapasTotales} etapas completadas
                                </p>
                                <p className="mt-2 text-xs font-semibold text-texto">
                                    {proximoTramo
                                        ? `Próximo tramo: ${proximoTramo.puntoInicio} → ${proximoTramo.puntoFin}`
                                        : "Recorrido completado"}
                                </p>
                            </>
                        ) : (
                            <p className="mt-2 text-xs text-texto-suave">
                                Sin tramos para mostrar
                            </p>
                        )}
                    </article>
                </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.3fr_0.9fr]">
                {/* Resumen de pasajeros */}
                <article className="rounded-tarjeta border border-borde bg-white p-5 shadow-tarjeta">
                    <h3 className="border-b border-borde/70 pb-3 text-sm font-bold text-navegacion">
                        Pasajeros
                    </h3>
                    <div className="mt-3 overflow-x-auto">
                        <table className="w-full text-left text-xs" aria-label="Resumen de pasajeros">
                            <thead>
                                <tr className="border-b border-borde text-xs font-bold text-texto-suave">
                                    <th className="py-2">Nombre</th>
                                    <th className="py-2">Pasaporte</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-borde/50">
                                {pasajerosResumen.map((p) => (
                                    <tr key={p.idpasajero}>
                                        <td className="py-2.5 font-medium text-texto">
                                            {p.nombreCompleto}
                                        </td>
                                        <td className="py-2.5 text-texto-suave">
                                            {p.nroPasaporte}
                                        </td>
                                    </tr>
                                ))}
                                {pasajerosResumen.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={2}
                                            className="py-6 text-center text-xs text-texto-suave"
                                        >
                                            No hay pasajeros registrados para esta salida
                                        </td>
                                    </tr>
                                ) : null}
                            </tbody>
                        </table>
                    </div>
                    {(detalleSalida?.nomina.length ?? 0) > pasajerosResumen.length ? (
                        <div className="mt-3 flex items-center justify-between border-t border-borde/50 pt-3 text-xs">
                            <span className="font-bold text-texto">
                                {pasajerosResumen.length} de {detalleSalida?.nomina.length} pasajeros
                            </span>
                            <Link to="/guia/salidas" replace className="font-bold text-marca hover:underline">
                                Ver nómina completa
                            </Link>
                        </div>
                    ) : null}
                </article>

                {/* Novedades recientes */}
                <article className="rounded-tarjeta border border-borde bg-white p-5 shadow-tarjeta">
                    <h3 className="border-b border-borde/70 pb-3 text-sm font-bold text-navegacion">
                        Novedades recientes
                    </h3>
                    <div className="mt-3 space-y-3">
                        {novedadesReales.map((item) => (
                            <div
                                key={item.id}
                                className="flex items-start gap-3 border-b border-borde/50 pb-3 last:border-b-0 last:pb-0"
                            >
                                <span
                                    className={`mt-1 size-2.5 shrink-0 rounded-full ${
                                        item.demorado
                                            ? "bg-amber-500 ring-4 ring-amber-100"
                                            : "bg-emerald-500 ring-4 ring-emerald-100"
                                    }`}
                                />
                                <div>
                                    <p className="text-xs font-bold text-navegacion">
                                        {item.titulo}
                                    </p>
                                    <p className="text-xs text-texto-suave">
                                        {item.subtitulo}
                                    </p>
                                </div>
                            </div>
                        ))}

                        {novedadesReales.length === 0 ? (
                            <p className="py-6 text-center text-xs text-texto-suave">
                                No hay novedades recientes registradas
                            </p>
                        ) : null}
                    </div>
                </article>
            </div>
            </>}
        </section>
    );
}
