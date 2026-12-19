import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { fechaLocalHoy, formatearEstadoSalida } from "../services/guiaService";
import type { Salida } from "../services/salidaService";

const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const DIA_MS = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const diaUtc = (texto: string) => Date.parse(`${texto.slice(0, 10)}T00:00:00Z`);

// Cada salida dice en qué está con el tono de la barra (mismos tonos que Hoy)
function tonoDe(s: Salida): { clase: string; texto: string } {
    if (s.estado === "CANCELADA") return { clase: "border-linea bg-algodon text-indigo-2 line-through", texto: "Cancelada" };
    if (s.estado === "FINALIZADA") return { clase: "border-linea bg-algodon text-indigo-2", texto: "Finalizada" };
    if (s.estado === "EN_CURSO") return { clase: "border-indigo bg-indigo text-white", texto: "En curso" };
    const alertas = s.alertas ?? [];
    // La alerta más urgente le pone el nombre a la barra
    const riesgo = (
        [
            ["SIN_INICIAR", "Sin iniciar"],
            ["FALTA_RECURSO", "Falta equipo"],
            ["PERSONAL_NO_APTO", "Personal no apto"],
            ["PERMISOS_SIN_CONFIRMAR", "Permisos sin emitir"],
        ] as const
    ).find(([codigo]) => alertas.includes(codigo));
    if (riesgo) return { clase: "border-riesgo bg-riesgo-tint text-riesgo", texto: riesgo[1] };
    if (alertas.includes("PENDIENTE_CONFIRMAR")) return { clase: "border-espera bg-espera-tint text-espera", texto: "Lista para confirmar" };
    if (s.estado === "CERRADA") return { clase: "border-chilca bg-chilca-tint text-chilca", texto: "Confirmada" };
    return { clase: "border-indigo-2/40 bg-indigo-claro text-indigo", texto: `${s.pasajerosConfirmados} de ${s.tamanoMaximo}` };
}

type Barra = { salida: Salida; desde: number; hasta: number; abreAntes: boolean; sigueDespues: boolean; carril: number };

/** Las salidas de un mes como barras de inicio a fin, semana por semana */
function CalendarioSalidas({ salidas, onElegir }: { salidas: Salida[]; onElegir: (s: Salida) => void }) {
    const hoy = fechaLocalHoy();
    const mesDeHoy = () => new Date(Date.UTC(Number(hoy.slice(0, 4)), Number(hoy.slice(5, 7)) - 1, 1));
    const [mes, setMes] = useState(mesDeHoy);

    // La grilla arranca el lunes de la semana del día 1 y cubre semanas completas
    const inicio = new Date(mes);
    inicio.setUTCDate(1 - ((mes.getUTCDay() + 6) % 7));
    const ultimo = new Date(Date.UTC(mes.getUTCFullYear(), mes.getUTCMonth() + 1, 0));
    const cantSemanas = Math.ceil(((ultimo.getTime() - inicio.getTime()) / DIA_MS + 1) / 7);

    const semanas = Array.from({ length: cantSemanas }, (_, w) => {
        const lunes = inicio.getTime() + w * 7 * DIA_MS;
        const domingo = lunes + 6 * DIA_MS;
        const dias = Array.from({ length: 7 }, (_, i) => new Date(lunes + i * DIA_MS));
        // Barras de la semana, cada una en el primer carril libre para que no se pisen
        const carriles: number[] = [];
        const barras: Barra[] = salidas
            .filter((s) => diaUtc(s.fechaInicio) <= domingo && diaUtc(s.fechaFin) >= lunes)
            .sort((a, b) => a.fechaInicio.localeCompare(b.fechaInicio) || b.fechaFin.localeCompare(a.fechaFin))
            .map((s) => {
                const desde = Math.max(0, Math.round((diaUtc(s.fechaInicio) - lunes) / DIA_MS));
                const hasta = Math.min(6, Math.round((diaUtc(s.fechaFin) - lunes) / DIA_MS));
                let carril = carriles.findIndex((libreDesde) => libreDesde < desde);
                if (carril === -1) carril = carriles.length;
                carriles[carril] = hasta;
                return { salida: s, desde, hasta, abreAntes: diaUtc(s.fechaInicio) < lunes, sigueDespues: diaUtc(s.fechaFin) > domingo, carril };
            });
        return { dias, barras };
    });

    const moverMes = (delta: number) => setMes(new Date(Date.UTC(mes.getUTCFullYear(), mes.getUTCMonth() + delta, 1)));
    const nombreMes = (d: Date) => {
        const t = d.toLocaleDateString("es-AR", { month: "long", year: "numeric", timeZone: "UTC" }).replace(" de ", " ");
        return t.charAt(0).toUpperCase() + t.slice(1);
    };
    const anterior = new Date(Date.UTC(mes.getUTCFullYear(), mes.getUTCMonth() - 1, 1));
    const siguiente = new Date(Date.UTC(mes.getUTCFullYear(), mes.getUTCMonth() + 1, 1));
    const fechaLarga = (t: string) => new Date(diaUtc(t)).toLocaleDateString("es-AR", { day: "numeric", month: "long", timeZone: "UTC" });

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex items-center gap-2 rounded-full border border-linea bg-white p-1">
                    <button type="button" onClick={() => moverMes(-1)} aria-label={`Mes anterior, ${nombreMes(anterior)}`} className="flex size-9 cursor-pointer items-center justify-center rounded-full text-indigo transition-colors hover:bg-indigo-claro">
                        <ChevronLeft className="size-5" aria-hidden="true" />
                    </button>
                    <h2 id="t-mes" className="min-w-40 px-3 text-center text-headline-sm font-bold text-indigo">{nombreMes(mes)}</h2>
                    <button type="button" onClick={() => moverMes(1)} aria-label={`Mes siguiente, ${nombreMes(siguiente)}`} className="flex size-9 cursor-pointer items-center justify-center rounded-full text-indigo transition-colors hover:bg-indigo-claro">
                        <ChevronRight className="size-5" aria-hidden="true" />
                    </button>
                </div>
                {iso(mes) !== iso(mesDeHoy()) ? (
                    <button type="button" onClick={() => setMes(mesDeHoy())} className="cursor-pointer text-body-md font-bold text-indigo underline underline-offset-4">
                        Volver a este mes
                    </button>
                ) : null}
            </div>

            <div className="overflow-x-auto rounded-2xl border border-linea bg-white">
                <div className="min-w-[760px]" role="grid" aria-labelledby="t-mes">
                    <div className="grid grid-cols-7 border-b border-linea bg-indigo-claro/60 text-body-sm font-bold text-indigo-2" role="row">
                        {DIAS.map((d) => (
                            <span key={d} className="px-3 py-2.5" role="columnheader">{d}</span>
                        ))}
                    </div>
                    {semanas.map(({ dias, barras }, w) => (
                        <div key={w} className={`grid min-h-[120px] grid-cols-7 content-start gap-y-1.5 pb-3 ${w > 0 ? "border-t border-linea" : ""}`} role="row">
                            {dias.map((d, i) => {
                                const clave = iso(d);
                                const delMes = d.getUTCMonth() === mes.getUTCMonth();
                                return clave === hoy ? (
                                    <span key={clave} style={{ gridColumn: i + 1, gridRow: 1 }} aria-current="date" className="cifra flex items-center gap-1.5 px-3 pt-2 text-body-sm font-extrabold text-cochinilla">
                                        {d.getUTCDate()}
                                        <span className="rounded-full bg-critico-tint px-2 py-0.5 text-label-sm">Hoy</span>
                                    </span>
                                ) : (
                                    <span key={clave} style={{ gridColumn: i + 1, gridRow: 1 }} className={`cifra px-3 pt-2 text-body-sm ${delMes ? "font-bold text-indigo" : "text-indigo-2/70"}`}>
                                        {d.getUTCDate()}
                                    </span>
                                );
                            })}
                            {barras.map((b) => {
                                const tono = tonoDe(b.salida);
                                const circuito = b.salida.paquete.circuito.nombreCircuito;
                                return (
                                    <button
                                        key={b.salida.idsalida}
                                        type="button"
                                        onClick={() => onElegir(b.salida)}
                                        style={{ gridColumn: `${b.desde + 1} / ${b.hasta + 2}`, gridRow: b.carril + 2 }}
                                        aria-label={`${circuito}, del ${fechaLarga(b.salida.fechaInicio)} al ${fechaLarga(b.salida.fechaFin)}. ${tono.texto}. ${b.salida.pasajerosConfirmados} de ${b.salida.tamanoMaximo} pasajeros. ${b.salida.nroSalida}`}
                                        title={`${b.salida.nroSalida} · ${formatearEstadoSalida(b.salida.estado)} · ${b.salida.pasajerosConfirmados} de ${b.salida.tamanoMaximo} pasajeros`}
                                        className={`flex min-h-9 cursor-pointer items-center gap-1.5 overflow-hidden whitespace-nowrap border px-2.5 py-1 text-left text-body-sm transition-all hover:brightness-95 ${tono.clase} ${
                                            b.abreAntes ? "rounded-l-none border-l-0" : "ml-1.5 rounded-l-lg"
                                        } ${b.sigueDespues ? "rounded-r-none border-r-0" : "mr-1.5 rounded-r-lg"}`}
                                    >
                                        <strong className={`font-bold ${b.salida.estado === "EN_CURSO" ? "text-white" : "text-indigo"}`}>{circuito}</strong>
                                        <span className="truncate font-semibold">{tono.texto}</span>
                                    </button>
                                );
                            })}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}

export default CalendarioSalidas;
