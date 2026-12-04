import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { estilosEstadoSalida, fechaLocalHoy, formatearEstadoSalida } from "../services/guiaService";
import type { Salida } from "../services/salidaService";

const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Las salidas de un mes, cada una en el día en que empieza */
function CalendarioSalidas({ salidas, onElegir }: { salidas: Salida[]; onElegir: (s: Salida) => void }) {
    const hoy = fechaLocalHoy();
    const [mes, setMes] = useState(() => new Date(Date.UTC(Number(hoy.slice(0, 4)), Number(hoy.slice(5, 7)) - 1, 1)));

    // La grilla arranca el lunes de la semana del día 1 y cubre semanas completas
    const inicio = new Date(mes);
    inicio.setUTCDate(1 - ((mes.getUTCDay() + 6) % 7));
    const ultimo = new Date(Date.UTC(mes.getUTCFullYear(), mes.getUTCMonth() + 1, 0));
    const semanas = Math.ceil(((ultimo.getTime() - inicio.getTime()) / 86_400_000 + 1) / 7);
    const dias = Array.from({ length: semanas * 7 }, (_, i) => {
        const d = new Date(inicio);
        d.setUTCDate(inicio.getUTCDate() + i);
        return d;
    });

    const porDia = new Map<string, Salida[]>();
    for (const s of salidas) {
        const dia = s.fechaInicio.slice(0, 10);
        porDia.set(dia, [...(porDia.get(dia) ?? []), s]);
    }

    const moverMes = (delta: number) => setMes(new Date(Date.UTC(mes.getUTCFullYear(), mes.getUTCMonth() + delta, 1)));
    const mesLargo = mes.toLocaleDateString("es-AR", { month: "long", year: "numeric", timeZone: "UTC" });
    const titulo = mesLargo.charAt(0).toUpperCase() + mesLargo.slice(1);

    return (
        <div className="rounded-tarjeta border border-borde bg-white shadow-tarjeta">
            <div className="flex items-center justify-between gap-3 border-b border-borde px-4 py-3">
                <h2 className="text-base font-bold text-navegacion">{titulo}</h2>
                <div className="flex items-center gap-1">
                    <button type="button" onClick={() => moverMes(-1)} aria-label="Mes anterior" className="rounded-control p-1.5 text-texto-suave hover:bg-slate-100">
                        <ChevronLeft className="size-5" aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        onClick={() => setMes(new Date(Date.UTC(Number(hoy.slice(0, 4)), Number(hoy.slice(5, 7)) - 1, 1)))}
                        className="rounded-control px-2.5 py-1 text-sm font-semibold text-texto-suave hover:bg-slate-100"
                    >
                        Hoy
                    </button>
                    <button type="button" onClick={() => moverMes(1)} aria-label="Mes siguiente" className="rounded-control p-1.5 text-texto-suave hover:bg-slate-100">
                        <ChevronRight className="size-5" aria-hidden="true" />
                    </button>
                </div>
            </div>

            <div className="overflow-x-auto">
                <div className="grid min-w-[720px] grid-cols-7">
                    {DIAS.map((d) => (
                        <div key={d} className="border-b border-borde px-2 py-1.5 text-xs font-semibold text-texto-suave">
                            {d}
                        </div>
                    ))}
                    {dias.map((d) => {
                        const clave = iso(d);
                        const delMes = d.getUTCMonth() === mes.getUTCMonth();
                        const delDia = porDia.get(clave) ?? [];
                        return (
                            <div key={clave} className={`min-h-24 border-b border-r border-borde p-1.5 ${delMes ? "" : "bg-slate-50"}`}>
                                <p
                                    className={`mb-1 text-xs ${
                                        clave === hoy
                                            ? "inline-flex size-6 items-center justify-center rounded-full bg-primario font-bold text-white"
                                            : delMes
                                              ? "text-texto"
                                              : "text-texto-suave/60"
                                    }`}
                                >
                                    {d.getUTCDate()}
                                </p>
                                <div className="space-y-1">
                                    {delDia.map((s) => (
                                        <button
                                            key={s.idsalida}
                                            type="button"
                                            onClick={() => onElegir(s)}
                                            title={`${s.nroSalida} · ${formatearEstadoSalida(s.estado)} · ${s.pasajerosConfirmados}/${s.tamanoMaximo} pax`}
                                            className={`block w-full truncate rounded px-1.5 py-0.5 text-left text-[11px] font-semibold hover:brightness-95 ${estilosEstadoSalida(s.estado)}`}
                                        >
                                            {s.paquete.nombrePaquete}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}

export default CalendarioSalidas;
