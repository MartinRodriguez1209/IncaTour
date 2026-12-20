import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, Calendar, CheckCircle2, Clock, Flag, Tent } from "lucide-react";
import {
    admiteRegistros,
    formatearEstadoSalidaGuia,
    formatearFechaHora,
    formatearFechaSalida,
    type DetalleSalidaGuia,
    type SalidaGuiaResumen,
} from "../../services/guiaService";
import { IniciarSalida } from "./IniciarSalida";

type VistaInicioProps = {
    salidaActual: SalidaGuiaResumen | null;
    proximaSalida: SalidaGuiaResumen | null;
    detalleSalida: DetalleSalidaGuia | null;
    cargando: boolean;
};

export function VistaInicio({
    salidaActual,
    proximaSalida,
    detalleSalida,
    cargando,
}: VistaInicioProps) {
    const navegar = useNavigate();

    const etapasTotales = detalleSalida?.itinerario?.length ?? 0;
    const etapasCompletadas =
        detalleSalida?.itinerario?.filter(
            (e) => e.estadoTramo === "COMPLETADO",
        ).length ?? 0;
    const porcentajeProgreso =
        etapasTotales > 0
            ? Math.round((etapasCompletadas / etapasTotales) * 100)
            : 0;

    const nominaCompleta = detalleSalida?.nomina ?? [];
    const totalPasajeros = nominaCompleta.length || salidaActual?.pasajeros || 0;
    const pasajerosResumen = nominaCompleta.slice(0, 4);

    const tramosInformados = (detalleSalida?.itinerario ?? []).filter(
        (e) => e.estadoTramo !== null,
    );
    const proximoTramo = detalleSalida?.itinerario?.find(
        (e) => e.estadoTramo !== "COMPLETADO",
    );

    const sinSalidas = !cargando && !salidaActual && !proximaSalida;
    const salidaTerminada =
        salidaActual?.estado === "FINALIZADA" || salidaActual?.estado === "CANCELADA";
    const enCurso = admiteRegistros(salidaActual?.estado);

    return (
        <section aria-label="Inicio del Portal del Guía" className="space-y-4">
            {cargando ? (
                <div className="rounded-3xl border border-linea bg-white p-6 text-center text-sm font-medium text-indigo-2">
                    Cargando información operativa...
                </div>
            ) : sinSalidas ? (
                <div className="rounded-3xl border border-linea bg-white p-6 text-center text-sm leading-relaxed text-indigo-2">
                    Todavía no tenés salidas asignadas. Cuando el administrador te asigne una, vas a ver acá el recorrido, los pasajeros y las novedades.
                </div>
            ) : (
                <>
                    {/* ACCIONES RÁPIDAS DE TERRENO */}
                    {salidaActual && !salidaTerminada ? (
                        <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                            <button
                                type="button"
                                onClick={() => navegar("/guia/novedades", { replace: true })}
                                className="inline-flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-full bg-indigo px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-hover"
                            >
                                <Flag className="size-4 shrink-0" aria-hidden />
                                <span>Registrar avance</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => navegar("/guia/incidentes", { replace: true })}
                                className="inline-flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-full bg-cochinilla px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-cochinilla-hover"
                            >
                                <AlertTriangle className="size-4 shrink-0" aria-hidden />
                                <span>Notificar incidente</span>
                            </button>
                        </div>
                    ) : null}

                    {/* INICIAR SALIDA (CU-49) */}
                    {salidaActual ? <IniciarSalida salida={salidaActual} /> : null}

                    {/* TARJETA DE RECORRIDO */}
                    {salidaActual ? (
                        <article className="space-y-4 rounded-3xl border border-linea bg-white p-5 shadow-[0_10px_26px_rgba(35,40,80,0.05)]">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <h2 className="font-headline text-xl font-bold text-indigo">
                                    Recorrido
                                </h2>
                                {etapasTotales > 0 ? (
                                    <span className="cifra rounded-full bg-indigo-claro px-3 py-1 text-xs font-extrabold text-indigo">
                                        {proximoTramo
                                            ? `Etapa ${proximoTramo.numeroOrden} de ${etapasTotales}`
                                            : `${etapasTotales} de ${etapasTotales} tramos`}
                                    </span>
                                ) : null}
                            </div>

                            {etapasTotales > 0 ? (
                                <div className="space-y-1.5">
                                    <div className="flex items-center justify-between text-xs font-bold text-indigo-2">
                                        <span>Avance del circuito</span>
                                        <span className="cifra font-extrabold text-chilca">
                                            {porcentajeProgreso}%
                                        </span>
                                    </div>
                                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-indigo-claro">
                                        <div
                                            className="h-full rounded-full bg-indigo transition-all"
                                            style={{ width: `${porcentajeProgreso}%` }}
                                        />
                                    </div>
                                </div>
                            ) : null}

                            {/* Últimos tramos registrados */}
                            {tramosInformados.length > 0 ? (
                                <div className="space-y-2.5">
                                    {tramosInformados.slice(-2).map((etapa) => {
                                        const demorado = etapa.estadoTramo === "DEMORADO";
                                        return (
                                            <div
                                                key={etapa.numeroOrden}
                                                className="flex items-start gap-3"
                                            >
                                                {demorado ? (
                                                    <Clock
                                                        className="mt-0.5 size-5 shrink-0 text-espera"
                                                        aria-hidden
                                                    />
                                                ) : (
                                                    <CheckCircle2
                                                        className="mt-0.5 size-5 shrink-0 text-chilca"
                                                        aria-hidden
                                                    />
                                                )}
                                                <div className="min-w-0">
                                                    <p className="text-sm font-bold text-indigo">
                                                        {etapa.puntoInicio} → {etapa.puntoFin}
                                                    </p>
                                                    <p
                                                        className={`cifra text-xs font-semibold ${
                                                            demorado ? "text-espera" : "text-chilca"
                                                        }`}
                                                    >
                                                        {formatearEstadoSalidaGuia(etapa.estadoTramo)}
                                                        {etapa.fechaHoraLlegada
                                                            ? ` · ${formatearFechaHora(etapa.fechaHoraLlegada)}`
                                                            : ""}
                                                    </p>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : null}

                            {/* Próximo tramo destacado */}
                            {proximoTramo ? (
                                <div className="space-y-3 rounded-2xl border border-linea bg-indigo-claro/75 p-4">
                                    <div>
                                        <p className="text-sm font-extrabold text-indigo">
                                            {proximoTramo.puntoInicio} → {proximoTramo.puntoFin}
                                        </p>
                                        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs font-medium text-indigo-2">
                                            <span>
                                                {enCurso ? "En tramo" : "Próximo tramo"} · Etapa{" "}
                                                {proximoTramo.numeroOrden}
                                            </span>
                                            {proximoTramo.campamentoPrevisto ? (
                                                <>
                                                    <span aria-hidden>·</span>
                                                    <span className="inline-flex items-center gap-1">
                                                        <Tent className="size-3.5 shrink-0" aria-hidden />
                                                        <span>{proximoTramo.campamentoPrevisto}</span>
                                                    </span>
                                                </>
                                            ) : null}
                                        </p>
                                    </div>

                                    {enCurso ? (
                                        <button
                                            type="button"
                                            onClick={() => navegar("/guia/novedades", { replace: true })}
                                            className="inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center rounded-full bg-indigo px-5 py-2.5 text-sm font-bold text-white transition hover:bg-indigo-hover"
                                        >
                                            Marcar llegada de etapa
                                        </button>
                                    ) : (
                                        <Link
                                            to="/guia/recorridos"
                                            replace
                                            className="inline-flex min-h-[42px] w-full items-center justify-center rounded-full border-2 border-indigo bg-white px-4 py-2 text-xs font-bold text-indigo transition hover:bg-white/80"
                                        >
                                            Ver itinerario completo →
                                        </Link>
                                    )}
                                </div>
                            ) : etapasTotales > 0 ? (
                                <div className="rounded-2xl border border-chilca/25 bg-chilca-tint p-3.5 text-xs font-bold text-chilca">
                                    Recorrido completado en todas sus etapas.
                                </div>
                            ) : (
                                <p className="text-xs text-indigo-2">Sin tramos para mostrar.</p>
                            )}
                        </article>
                    ) : null}

                    {/* NÓMINA RESUMIDA DE PASAJEROS */}
                    {salidaActual ? (
                        <article className="space-y-3.5 rounded-3xl border border-linea bg-white p-5 shadow-[0_10px_26px_rgba(35,40,80,0.05)]">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <h2 className="cifra font-headline text-xl font-bold text-indigo">
                                    Pasajeros ({totalPasajeros})
                                </h2>
                                <Link
                                    to="/guia/salidas"
                                    replace
                                    className="text-xs font-extrabold text-indigo transition hover:text-cochinilla"
                                >
                                    Ver nómina →
                                </Link>
                            </div>

                            {pasajerosResumen.length > 0 ? (
                                <ul className="divide-y divide-linea">
                                    {pasajerosResumen.map((p) => (
                                        <li
                                            key={p.idpasajero}
                                            className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                                        >
                                            <div className="min-w-0">
                                                <p className="truncate text-sm font-bold text-indigo">
                                                    {p.nombreCompleto}
                                                </p>
                                                <p className="cifra text-xs text-indigo-2">
                                                    {p.nroPasaporte}
                                                    {p.nacionalidad ? ` · ${p.nacionalidad}` : ""}
                                                </p>
                                            </div>
                                            <span className="shrink-0 rounded-full border border-chilca/25 bg-chilca-tint px-2.5 py-0.5 text-[11px] font-bold text-chilca">
                                                Pasaporte OK
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <p className="py-3 text-center text-xs text-indigo-2">
                                    No hay pasajeros registrados para esta salida.
                                </p>
                            )}
                        </article>
                    ) : null}

                    {/* PRÓXIMA SALIDA ASIGNADA */}
                    {proximaSalida ? (
                        <article className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-linea bg-white p-5">
                            <div className="flex min-w-0 items-start gap-3">
                                <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-indigo-claro text-indigo">
                                    <Calendar className="size-5" aria-hidden />
                                </span>
                                <div className="min-w-0">
                                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-2">
                                        Próxima salida asignada
                                    </p>
                                    <p className="truncate font-headline text-lg font-bold text-indigo">
                                        {proximaSalida.paquete || proximaSalida.circuito}
                                    </p>
                                    <p className="cifra text-xs font-semibold text-indigo-2">
                                        Inicio: {formatearFechaSalida(proximaSalida.fechaInicio)} ·{" "}
                                        {proximaSalida.nroSalida}
                                    </p>
                                </div>
                            </div>
                            <Link
                                to="/guia/salidas"
                                replace
                                className="inline-flex min-h-[38px] items-center justify-center rounded-full border border-linea bg-algodon px-4 py-1.5 text-xs font-bold text-indigo transition hover:border-indigo/40 hover:bg-indigo-claro"
                            >
                                Ver salidas
                            </Link>
                        </article>
                    ) : null}
                </>
            )}
        </section>
    );
}
