import { useNavigate } from "react-router-dom";
import { Check, Clock, Compass, Tent, WifiOff } from "lucide-react";
import {
    admiteRegistros,
    formatearEstadoSalidaGuia,
    formatearFechaHora,
    formatearFechaSalida,
    type AvanceOffline,
    type DetalleSalidaGuia,
} from "../../services/guiaService";

type VistaRecorridosProps = {
    detalleSalida: DetalleSalidaGuia | null;
    avancesPendientes: AvanceOffline[];
};

export function VistaRecorridos({ detalleSalida, avancesPendientes }: VistaRecorridosProps) {
    const navegar = useNavigate();

    // Vale el pendiente más reciente de cada etapa, como en Novedades
    const itinerario = (detalleSalida?.itinerario ?? []).map((etapa) => {
        const pendiente = [...avancesPendientes]
            .reverse()
            .find((p) => p.numeroOrden === etapa.numeroOrden);
        return pendiente
            ? {
                  ...etapa,
                  estadoTramo: pendiente.estadoTramo,
                  fechaHoraLlegada: pendiente.fechaHoraLlegada,
                  esOffline: true,
              }
            : { ...etapa, esOffline: false };
    });

    const salida = detalleSalida?.salida;
    const admiteAvances = admiteRegistros(salida?.estado);
    const siguienteEtapa = itinerario.find((e) => e.estadoTramo !== "COMPLETADO")?.numeroOrden;

    const totalTramos = itinerario.length;
    const tramosCompletados = itinerario.filter((e) => e.estadoTramo === "COMPLETADO").length;
    const porcentaje =
        totalTramos > 0 ? Math.round((tramosCompletados / totalTramos) * 100) : 0;

    return (
        <section aria-label="Recorridos y orientación en terreno" className="space-y-4">
            {/* CABECERA DE ITINERARIO */}
            <header className="space-y-2">
                {salida ? (
                    <span className="cifra inline-flex items-center gap-2 rounded-full border border-linea bg-white px-3.5 py-1 text-xs font-extrabold text-indigo">
                        <span className="size-2 shrink-0 rounded-full bg-chilca" aria-hidden />
                        <span>
                            {salida.nroSalida} · {salida.circuito}
                            {salida.fechaInicio
                                ? ` (${formatearFechaSalida(salida.fechaInicio)})`
                                : ""}
                        </span>
                    </span>
                ) : null}

                <h1 className="font-headline text-3xl font-bold tracking-tight text-indigo">
                    Itinerario de montaña
                </h1>
            </header>

            {/* BARRA DE PROGRESO DEL CIRCUITO */}
            {totalTramos > 0 ? (
                <div className="space-y-2 rounded-3xl border border-linea bg-white p-4 shadow-[0_8px_22px_rgba(35,40,80,0.04)] sm:p-5">
                    <div className="flex items-center justify-between gap-2 text-sm font-bold text-indigo">
                        <span className="cifra">
                            Progreso del circuito: {tramosCompletados} de {totalTramos} tramos
                        </span>
                        <span className="cifra font-extrabold text-chilca">{porcentaje}%</span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-indigo-claro">
                        <div
                            className="h-full rounded-full bg-indigo transition-all"
                            style={{ width: `${porcentaje}%` }}
                        />
                    </div>
                </div>
            ) : null}

            {/* LISTADO DE TRAMOS DEL ITINERARIO */}
            <div className="space-y-3">
                <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-indigo-2">
                    Tramos del itinerario
                </p>

                {itinerario.length > 0 ? (
                    <div className="space-y-3">
                        {itinerario.map((etapa) => {
                            const esCompletado = etapa.estadoTramo === "COMPLETADO";
                            const esDemorado = etapa.estadoTramo === "DEMORADO";
                            const esSiguiente =
                                admiteAvances && etapa.numeroOrden === siguienteEtapa;

                            const bordeTarjeta = etapa.esOffline
                                ? "border-2 border-qolle bg-white"
                                : esSiguiente
                                  ? "border-2 border-indigo bg-white shadow-[0_10px_26px_rgba(35,40,80,0.07)]"
                                  : "border border-linea bg-white";

                            return (
                                <article
                                    key={etapa.numeroOrden}
                                    className={`space-y-2.5 rounded-3xl p-4 sm:p-5 ${bordeTarjeta}`}
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2.5">
                                            {etapa.esOffline || esDemorado ? (
                                                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-espera-tint text-espera">
                                                    <Clock className="size-4" aria-hidden />
                                                </span>
                                            ) : esCompletado ? (
                                                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-chilca text-white">
                                                    <Check className="size-4 stroke-[2.8]" aria-hidden />
                                                </span>
                                            ) : (
                                                <span
                                                    className={`cifra grid size-7 shrink-0 place-items-center rounded-full text-xs font-extrabold ${
                                                        esSiguiente
                                                            ? "bg-indigo text-white"
                                                            : "bg-indigo-claro text-indigo"
                                                    }`}
                                                >
                                                    {etapa.numeroOrden}
                                                </span>
                                            )}

                                            <span className="cifra text-xs font-extrabold text-indigo">
                                                Etapa {etapa.numeroOrden} · Día {etapa.numeroOrden}
                                            </span>
                                        </div>

                                        {etapa.esOffline ? (
                                            <span className="inline-flex items-center gap-1 rounded-full border border-espera/30 bg-espera-tint px-2.5 py-0.5 text-xs font-bold text-espera">
                                                <WifiOff className="size-3" aria-hidden />
                                                <span>Guardado sin señal</span>
                                            </span>
                                        ) : esCompletado ? (
                                            <span className="rounded-full border border-chilca/25 bg-chilca-tint px-2.5 py-0.5 text-xs font-bold text-chilca">
                                                Completado
                                            </span>
                                        ) : esDemorado ? (
                                            <span className="rounded-full border border-espera/30 bg-espera-tint px-2.5 py-0.5 text-xs font-bold text-espera">
                                                {formatearEstadoSalidaGuia(etapa.estadoTramo)}
                                            </span>
                                        ) : esSiguiente ? (
                                            <span className="rounded-full bg-indigo-claro px-2.5 py-0.5 text-xs font-extrabold text-indigo">
                                                Próximo tramo
                                            </span>
                                        ) : (
                                            <span className="rounded-full bg-piedra px-2.5 py-0.5 text-xs font-bold text-indigo-2">
                                                Pendiente
                                            </span>
                                        )}
                                    </div>

                                    <h2 className="font-headline text-xl font-bold leading-snug text-indigo">
                                        {etapa.puntoInicio} → {etapa.puntoFin}
                                    </h2>

                                    {etapa.campamentoPrevisto ? (
                                        <p className="flex items-center gap-1.5 text-xs font-medium text-indigo-2">
                                            <Tent className="size-3.5 shrink-0 text-cochinilla" aria-hidden />
                                            <span>
                                                Campamento previsto:{" "}
                                                <strong className="font-bold text-indigo">
                                                    {etapa.campamentoPrevisto}
                                                </strong>
                                            </span>
                                        </p>
                                    ) : null}

                                    {etapa.fechaHoraLlegada ? (
                                        <p
                                            className={`cifra text-xs font-semibold ${
                                                etapa.esOffline ? "text-espera" : "text-indigo-2"
                                            }`}
                                        >
                                            {etapa.esOffline
                                                ? `Llegada cargada en dispositivo: ${formatearFechaHora(etapa.fechaHoraLlegada)} · Pendiente de sincronizar`
                                                : `Llegada registrada: ${formatearFechaHora(etapa.fechaHoraLlegada)}`}
                                        </p>
                                    ) : null}

                                    {esSiguiente ? (
                                        <div className="pt-1">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    navegar("/guia/novedades", { replace: true })
                                                }
                                                className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center rounded-full bg-indigo px-5 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-indigo-hover"
                                            >
                                                Registrar llegada de Etapa {etapa.numeroOrden} →
                                            </button>
                                        </div>
                                    ) : null}
                                </article>
                            );
                        })}
                    </div>
                ) : (
                    <div className="rounded-3xl border border-linea bg-white p-6 text-center text-sm text-indigo-2">
                        No hay tramos configurados para esta salida.
                    </div>
                )}
            </div>

            {/* RECORDATORIO OPERATIVO DE SEÑAL EN RUTA */}
            <aside className="flex items-start gap-3 rounded-3xl border border-linea bg-indigo-claro/70 p-4 text-xs leading-relaxed text-indigo">
                <Compass className="mt-0.5 size-4.5 shrink-0 text-cochinilla" aria-hidden />
                <p>
                    <strong className="font-bold">Operación sin cobertura:</strong> si te quedás sin señal en los pasos altos, registrá igual los avances y los incidentes. Quedan guardados en tu teléfono y se envían solos al recuperar conexión.
                </p>
            </aside>
        </section>
    );
}
