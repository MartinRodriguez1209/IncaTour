import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Calendar, CheckCircle2, ChevronDown, Clock, MapPin, Package, TrainFront, Users, X } from "lucide-react";
import ListaPaginada from "../../components/ListaPaginada";
import Modal from "../../components/Modal";
import {
    formatearEstadoSalidaGuia,
    formatearFechaSalida,
    ordenarSalidasGuia,
    type DetalleSalidaGuia,
    type SalidaGuiaResumen,
} from "../../services/guiaService";
import {
    IconoBolsaDormir,
    IconoCarpa,
    IconoCocina,
} from "./IconosGuia";
import { IniciarSalida } from "./IniciarSalida";
import { formatearFechaHora } from "../../services/formato";

// Una salida terminada ya no tiene recorrido: avances e incidentes no tienen a dónde llevar
const terminada = (estado: string) => estado === "FINALIZADA" || estado === "CANCELADA";
const AVISO_TERMINADA = "La salida ya terminó: no admite avances ni incidentes";

function estilosPastillaEstadoModerna(estado?: string | null): string {
    switch (estado?.trim().toUpperCase()) {
        case "EN_CURSO":
            return "border border-chilca/25 bg-chilca-tint text-chilca";
        case "CERRADA":
        case "PROGRAMADA":
            return "border border-espera/25 bg-espera-tint text-espera";
        case "PUBLICADA":
            return "border border-linea bg-indigo-claro text-indigo";
        case "CANCELADA":
            return "border border-critico/25 bg-critico-tint text-critico-ink";
        default:
            return "border border-linea bg-piedra text-indigo-2";
    }
}

type VistaSalidasProps = {
    salidaActual: SalidaGuiaResumen | null;
    detalleSalida: DetalleSalidaGuia | null;
    salidas: SalidaGuiaResumen[];
    onSeleccionarSalida: (idsalida: number) => void;
    cargando: boolean;
};

export function VistaSalidas({
    salidaActual,
    detalleSalida,
    salidas,
    onSeleccionarSalida,
    cargando,
}: VistaSalidasProps) {
    const navegar = useNavigate();
    const [vistaModo, setVistaModo] = useState<"lista" | "detalle">("lista");
    const [modalNominaAbierto, setModalNominaAbierto] = useState(false);
    const [grupo, setGrupo] = useState<"pendientes" | "historial" | null>(null);
    const grupos = ordenarSalidasGuia(salidas);
    // Quien solo tiene salidas terminadas arranca en el historial, no en una lista vacía
    const grupoVisible = grupo ?? (grupos.pendientes.length > 0 ? "pendientes" : "historial");

    const salidaInfo = detalleSalida?.salida ?? salidaActual;
    const nomina = detalleSalida?.nomina ?? [];
    const equipamiento = detalleSalida?.equipamiento ?? [];
    const personal = detalleSalida?.personal ?? [];

    return (
        <section aria-label="Información de la salida asignada" className="space-y-4">
            <header className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="font-headline text-3xl font-bold tracking-tight text-indigo">
                    Mis salidas asignadas
                </h1>

                <div className="inline-flex items-center gap-1 rounded-full border border-linea bg-white p-1">
                    <button
                        type="button"
                        onClick={() => setVistaModo("lista")}
                        className={`cifra min-h-[36px] cursor-pointer rounded-full px-3.5 py-1 text-xs font-bold transition ${
                            vistaModo === "lista"
                                ? "bg-indigo text-white shadow-xs"
                                : "text-indigo-2 hover:text-indigo"
                        }`}
                    >
                        Todas ({salidas.length})
                    </button>
                    {salidaActual ? (
                        <button
                            type="button"
                            onClick={() => setVistaModo("detalle")}
                            className={`min-h-[36px] cursor-pointer rounded-full px-3.5 py-1 text-xs font-bold transition ${
                                vistaModo === "detalle"
                                    ? "bg-indigo text-white shadow-xs"
                                    : "text-indigo-2 hover:text-indigo"
                            }`}
                        >
                            Detalle
                        </button>
                    ) : null}
                </div>
            </header>

            {cargando ? (
                <div className="rounded-3xl border border-linea bg-white p-6 text-center text-sm font-medium text-indigo-2">
                    Cargando salidas…
                </div>
            ) : salidas.length === 0 ? (
                <div className="rounded-3xl border border-linea bg-white p-8 text-center">
                    <p className="font-headline text-xl font-bold text-indigo">
                        No tenés salidas asignadas
                    </p>
                    <p className="mt-1 text-xs text-indigo-2">
                        Cuando el administrador te asigne a un grupo o salida programada, aparecerá listada en esta sección.
                    </p>
                </div>
            ) : vistaModo === "lista" ? (
                <div className="space-y-4">
                    {/* PESTAÑAS SEGMENTADAS ESTILO MODERNA */}
                    <div
                        role="tablist"
                        aria-label="Salidas"
                        className="grid grid-cols-2 gap-1 rounded-full bg-piedra p-1"
                    >
                        {(["pendientes", "historial"] as const).map((opcion) => {
                            const activa = grupoVisible === opcion;
                            return (
                                <button
                                    key={opcion}
                                    type="button"
                                    role="tab"
                                    aria-selected={activa}
                                    onClick={() => setGrupo(opcion)}
                                    className={`cifra min-h-[42px] cursor-pointer rounded-full px-3 py-2 text-xs font-extrabold transition sm:text-sm ${
                                        activa
                                            ? "bg-indigo text-white shadow-xs"
                                            : "text-indigo-2 hover:text-indigo"
                                    }`}
                                >
                                    {opcion === "pendientes" ? "Activas y próximas" : "Finalizadas"} (
                                    {grupos[opcion].length})
                                </button>
                            );
                        })}
                    </div>

                    {grupos[grupoVisible].length === 0 ? (
                        <p className="rounded-3xl border border-linea bg-white p-6 text-center text-sm text-indigo-2">
                            No tenés salidas próximas asignadas.
                        </p>
                    ) : (
                        <ListaPaginada
                            key={grupoVisible}
                            items={grupos[grupoVisible]}
                            porPagina={6}
                            className="grid grid-cols-1 gap-4"
                            renderizar={(s) => {
                                const esActiva = s.idsalida === salidaActual?.idsalida;
                                const esTerminada = terminada(s.estado);

                                return (
                                    <article
                                        key={s.idsalida}
                                        className={`space-y-4 rounded-3xl bg-white p-5 transition ${
                                            esActiva
                                                ? "border-2 border-indigo shadow-[0_12px_28px_rgba(35,40,80,0.08)]"
                                                : "border border-linea hover:border-indigo/35"
                                        }`}
                                    >
                                        <div className="space-y-2">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="cifra text-xs font-extrabold uppercase tracking-wider text-indigo-2">
                                                        {s.nroSalida}
                                                    </span>
                                                    {esActiva ? (
                                                        <span className="rounded-full bg-indigo-claro px-2.5 py-0.5 text-[11px] font-extrabold text-indigo">
                                                            Salida activa
                                                        </span>
                                                    ) : null}
                                                </div>

                                                <span
                                                    className={`rounded-full px-3 py-0.5 text-xs font-bold ${estilosPastillaEstadoModerna(
                                                        s.estado,
                                                    )}`}
                                                >
                                                    {formatearEstadoSalidaGuia(s.estado)}
                                                </span>
                                            </div>

                                            <div>
                                                <h2 className="font-headline text-2xl font-bold leading-snug text-indigo">
                                                    {s.paquete || s.circuito}
                                                </h2>
                                                {s.paquete && s.circuito !== s.paquete ? (
                                                    <p className="text-xs font-semibold text-indigo-2">
                                                        Circuito: {s.circuito}
                                                    </p>
                                                ) : null}
                                            </div>

                                            <p className="cifra flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-indigo-2 sm:text-sm">
                                                <span>
                                                    {formatearFechaSalida(s.fechaInicio)} al{" "}
                                                    {formatearFechaSalida(s.fechaFin)}
                                                </span>
                                                <span aria-hidden>·</span>
                                                <span className="font-bold text-indigo">
                                                    {s.pasajeros}{" "}
                                                    {s.pasajeros === 1 ? "pasajero" : "pasajeros"}
                                                </span>
                                            </p>
                                        </div>

                                        {/* Resumen rápido inline cuando es la salida activa */}
                                        {esActiva && equipamiento.length > 0 ? (
                                            <div className="rounded-2xl border border-linea bg-algodon p-3.5 text-xs">
                                                <p className="inline-flex items-center gap-1.5 font-extrabold text-indigo">
                                                    <Package className="size-3.5 text-cochinilla" aria-hidden />
                                                    <span>Equipamiento asignado</span>
                                                </p>
                                                <p className="cifra mt-1 text-indigo-2">
                                                    {equipamiento
                                                        .map(
                                                            (eq) =>
                                                                `${eq.cantidad} ${eq.tipoEquipamiento ?? eq.nombreServicio}`,
                                                        )
                                                        .join(" · ")}
                                                </p>
                                            </div>
                                        ) : null}

                                        <div className="flex flex-wrap items-center gap-2 border-t border-linea pt-3.5">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    onSeleccionarSalida(s.idsalida);
                                                    setVistaModo("detalle");
                                                }}
                                                className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center rounded-full bg-indigo px-4 py-2 text-xs font-bold text-white transition hover:bg-indigo-hover sm:text-sm"
                                            >
                                                Ver detalle
                                            </button>
                                            <button
                                                type="button"
                                                disabled={esTerminada}
                                                title={esTerminada ? AVISO_TERMINADA : undefined}
                                                onClick={() => {
                                                    onSeleccionarSalida(s.idsalida);
                                                    navegar("/guia/novedades", { replace: true });
                                                }}
                                                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full border border-linea bg-algodon px-4 py-2 text-xs font-bold text-indigo transition hover:border-indigo/40 hover:bg-indigo-claro disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm"
                                            >
                                                Avances
                                            </button>
                                            <button
                                                type="button"
                                                disabled={esTerminada}
                                                title={esTerminada ? AVISO_TERMINADA : undefined}
                                                onClick={() => {
                                                    onSeleccionarSalida(s.idsalida);
                                                    navegar("/guia/incidentes", { replace: true });
                                                }}
                                                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full border border-linea bg-algodon px-4 py-2 text-xs font-bold text-indigo transition hover:border-indigo/40 hover:bg-indigo-claro disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm"
                                            >
                                                Incidentes
                                            </button>
                                        </div>
                                    </article>
                                );
                            }}
                        />
                    )}
                </div>
            ) : salidaInfo ? (
                <div className="space-y-4">
                    {/* VOLVER AL LISTADO */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                            type="button"
                            onClick={() => setVistaModo("lista")}
                            className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border border-linea bg-white px-3.5 py-1.5 text-xs font-bold text-indigo transition hover:border-indigo/40 hover:bg-indigo-claro"
                        >
                            <ArrowLeft className="size-3.5 shrink-0" aria-hidden />
                            <span>Volver al listado de salidas</span>
                        </button>

                        {!terminada(salidaInfo.estado) ? (
                            <button
                                type="button"
                                onClick={() => navegar("/guia/novedades", { replace: true })}
                                className="inline-flex min-h-[38px] cursor-pointer items-center justify-center rounded-full bg-cochinilla px-4 py-1.5 text-xs font-bold text-white transition hover:bg-cochinilla-hover"
                            >
                                Registrar avances →
                            </button>
                        ) : null}
                    </div>

                    <IniciarSalida salida={salidaInfo} />

                    {/* FICHA DE LA SALIDA */}
                    <article className="space-y-4 rounded-3xl border border-linea bg-white p-5 shadow-[0_10px_26px_rgba(35,40,80,0.05)]">
                        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-linea pb-3.5">
                            <div>
                                <p className="cifra text-xs font-extrabold uppercase tracking-wider text-cochinilla">
                                    Salida {salidaInfo.nroSalida}
                                </p>
                                <h2 className="mt-0.5 font-headline text-2xl font-bold text-indigo">
                                    {salidaInfo.paquete || salidaInfo.circuito}
                                </h2>
                                <p className="text-xs font-medium text-indigo-2">
                                    Circuito: {salidaInfo.circuito}
                                </p>
                            </div>
                            <span
                                className={`rounded-full px-3 py-1 text-xs font-bold ${estilosPastillaEstadoModerna(
                                    salidaInfo.estado,
                                )}`}
                            >
                                {formatearEstadoSalidaGuia(salidaInfo.estado)}
                            </span>
                        </div>

                        <div className="grid gap-3 text-xs sm:grid-cols-2">
                            <div className="flex items-center gap-2.5 rounded-2xl bg-algodon p-3">
                                <Calendar className="size-4 shrink-0 text-cochinilla" aria-hidden />
                                <span className="cifra text-indigo">
                                    <strong>Inicio:</strong>{" "}
                                    {formatearFechaSalida(salidaInfo.fechaInicio)} ·{" "}
                                    <strong>Duración:</strong>{" "}
                                    {detalleSalida?.salida.duracionDias ?? 4} días
                                </span>
                            </div>

                            <div className="flex items-center gap-2.5 rounded-2xl bg-algodon p-3">
                                <Clock className="size-4 shrink-0 text-cochinilla" aria-hidden />
                                <span className="text-indigo">
                                    <strong>Estado operativo:</strong>{" "}
                                    {formatearEstadoSalidaGuia(salidaInfo.estado)}
                                </span>
                            </div>

                            {detalleSalida?.tren ? (
                                <div className="flex items-start gap-2.5 rounded-2xl bg-algodon p-3 sm:col-span-2">
                                    <TrainFront
                                        className="mt-0.5 size-4 shrink-0 text-cochinilla"
                                        aria-hidden
                                    />
                                    <span className="cifra text-indigo">
                                        <strong>Tren:</strong> {detalleSalida.tren.nombreServicio} ·
                                        Sale {detalleSalida.tren.horarioSalida}, llega{" "}
                                        {detalleSalida.tren.horarioLlegada}
                                    </span>
                                </div>
                            ) : null}
                        </div>

                        {personal.length > 0 ? (
                            <div className="space-y-1.5 border-t border-linea pt-3 text-xs">
                                <p className="font-extrabold uppercase tracking-wider text-indigo-2">
                                    Equipo asignado ({personal.length})
                                </p>
                                <div className="flex flex-wrap gap-2">
                                    {personal.map((p) => (
                                        <span
                                            key={p.idpersonal}
                                            className="rounded-full border border-linea bg-algodon px-3 py-1 font-semibold text-indigo"
                                        >
                                            {p.nombreCompleto} ·{" "}
                                            <span className="text-indigo-2">{p.rol}</span>
                                        </span>
                                    ))}
                                </div>
                            </div>
                        ) : null}
                    </article>

                    {/* EQUIPAMIENTO ASIGNADO */}
                    <article className="space-y-3 rounded-3xl border border-linea bg-white p-5">
                        <h2 className="inline-flex items-center gap-2 font-headline text-xl font-bold text-indigo">
                            <Package className="size-4.5 text-cochinilla" aria-hidden />
                            <span>Equipamiento asignado</span>
                        </h2>

                        {equipamiento.length > 0 ? (
                            <div className="grid gap-2.5 sm:grid-cols-2">
                                {equipamiento.map((item, idx) => {
                                    const nombreMinuscula = (
                                        item.nombreServicio + (item.tipoEquipamiento ?? "")
                                    ).toLowerCase();
                                    const icono = nombreMinuscula.includes("carpa") ? (
                                        <IconoCarpa />
                                    ) : nombreMinuscula.includes("bolsa") ||
                                      nombreMinuscula.includes("dormir") ? (
                                        <IconoBolsaDormir />
                                    ) : (
                                        <IconoCocina />
                                    );

                                    return (
                                        <div
                                            key={idx}
                                            className="flex items-center gap-3 rounded-2xl border border-linea bg-algodon p-3 text-xs"
                                        >
                                            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-indigo-claro text-indigo">
                                                {icono}
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate text-sm font-bold text-indigo">
                                                    {item.tipoEquipamiento ?? item.nombreServicio}
                                                </p>
                                                <p className="cifra text-xs font-semibold text-indigo-2">
                                                    Cantidad: {item.cantidad}
                                                </p>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <p className="text-xs text-indigo-2">
                                No hay equipamiento registrado para esta salida.
                            </p>
                        )}
                    </article>

                    {/* NÓMINA DE PASAJEROS */}
                    <article className="space-y-3.5 rounded-3xl border border-linea bg-white p-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h2 className="cifra inline-flex items-center gap-2 font-headline text-xl font-bold text-indigo">
                                <Users className="size-4.5 text-cochinilla" aria-hidden />
                                <span>Nómina completa de pasajeros ({nomina.length})</span>
                            </h2>
                        </div>

                        {nomina.length > 0 ? (
                            <div className="divide-y divide-linea rounded-2xl border border-linea bg-algodon/60 px-4">
                                {nomina.slice(0, 5).map((p) => (
                                    <div
                                        key={p.idpasajero}
                                        className="flex items-center justify-between gap-3 py-3"
                                    >
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-bold text-indigo">
                                                {p.nombreCompleto}
                                            </p>
                                            <p className="cifra text-xs text-indigo-2">
                                                {p.nacionalidad ? `${p.nacionalidad} · ` : ""}
                                                Pasaporte {p.nroPasaporte}
                                            </p>
                                        </div>
                                        <CheckCircle2
                                            className="size-5 shrink-0 text-chilca"
                                            aria-hidden
                                        />
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <p className="py-4 text-center text-xs text-indigo-2">
                                No hay pasajeros registrados.
                            </p>
                        )}

                        {nomina.length > 0 ? (
                            <button
                                type="button"
                                onClick={() => setModalNominaAbierto(true)}
                                className="cifra inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border-2 border-indigo bg-white px-5 py-2 text-xs font-bold text-indigo transition hover:bg-indigo-claro sm:text-sm"
                            >
                                <span>
                                    Ver {nomina.length > 5 ? `los ${nomina.length}` : "ficha de"}{" "}
                                    pasajeros y contactos
                                </span>
                                <ChevronDown className="size-4 shrink-0" aria-hidden />
                            </button>
                        ) : null}
                    </article>

                    {/* ITINERARIO TRAMO A TRAMO */}
                    {detalleSalida?.itinerario && detalleSalida.itinerario.length > 0 ? (
                        <article className="space-y-3 rounded-3xl border border-linea bg-white p-5">
                            <h2 className="inline-flex items-center gap-2 font-headline text-xl font-bold text-indigo">
                                <MapPin className="size-4.5 text-cochinilla" aria-hidden />
                                <span>Itinerario tramo a tramo</span>
                            </h2>

                            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                {detalleSalida.itinerario.map((etapa) => (
                                    <div
                                        key={etapa.numeroOrden}
                                        className="rounded-2xl border border-linea bg-algodon p-3.5 text-xs"
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="cifra font-extrabold text-indigo">
                                                Etapa {etapa.numeroOrden}
                                            </span>
                                            {etapa.estadoTramo ? (
                                                <span
                                                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                                        etapa.estadoTramo === "COMPLETADO"
                                                            ? "border border-chilca/25 bg-chilca-tint text-chilca"
                                                            : "border border-espera/25 bg-espera-tint text-espera"
                                                    }`}
                                                >
                                                    {formatearEstadoSalidaGuia(etapa.estadoTramo)}
                                                </span>
                                            ) : (
                                                <span className="rounded-full bg-piedra px-2.5 py-0.5 text-[11px] font-bold text-indigo-2">
                                                    Pendiente
                                                </span>
                                            )}
                                        </div>
                                        <p className="mt-1.5 text-sm font-bold text-indigo">
                                            {etapa.puntoInicio} → {etapa.puntoFin}
                                        </p>
                                        {etapa.campamentoPrevisto ? (
                                            <p className="mt-1 text-xs text-indigo-2">
                                                Campamento: {etapa.campamentoPrevisto}
                                            </p>
                                        ) : null}
                                        {etapa.fechaHoraLlegada ? (
                                            <p className="cifra mt-1 text-xs font-semibold text-chilca">
                                                Llegada: {formatearFechaHora(etapa.fechaHoraLlegada)}
                                            </p>
                                        ) : null}
                                    </div>
                                ))}
                            </div>
                        </article>
                    ) : null}
                </div>
            ) : (
                <div className="rounded-3xl border border-linea bg-white p-6 text-center text-sm text-indigo-2">
                    No hay información de salida disponible.
                </div>
            )}

            {/* MODAL NÓMINA COMPLETA DE PASAJEROS */}
            {modalNominaAbierto ? (
                <Modal
                    onCerrar={() => setModalNominaAbierto(false)}
                    etiqueta="Nómina completa de pasajeros"
                    className="portal-moderna p-5 sm:p-6 md:rounded-3xl"
                >
                    <div className="flex items-start justify-between gap-3 border-b border-linea pb-4">
                        <div>
                            <p className="cifra text-xs font-extrabold uppercase tracking-wider text-cochinilla">
                                {salidaInfo?.nroSalida ?? "Salida actual"}
                            </p>
                            <h2 className="font-headline text-2xl font-bold text-indigo">
                                Nómina completa de pasajeros
                            </h2>
                        </div>
                        <button
                            type="button"
                            onClick={() => setModalNominaAbierto(false)}
                            aria-label="Cerrar"
                            className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-full border border-linea bg-algodon px-3 py-1 text-xs font-bold text-indigo hover:bg-indigo-claro"
                        >
                            <X className="size-4" aria-hidden />
                        </button>
                    </div>

                    <div className="mt-4 space-y-2.5">
                        {nomina.length === 0 ? (
                            <p className="py-6 text-center text-xs text-indigo-2">
                                No hay pasajeros registrados
                            </p>
                        ) : (
                            nomina.map((p) => (
                                <div
                                    key={p.idpasajero}
                                    className="rounded-2xl border border-linea bg-algodon p-3.5 text-xs"
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <p className="text-sm font-bold text-indigo">
                                            {p.nombreCompleto}
                                        </p>
                                        <span className="cifra rounded-full border border-linea bg-white px-2.5 py-0.5 font-bold text-indigo">
                                            {p.nroPasaporte}
                                        </span>
                                    </div>
                                    <p className="mt-1 text-indigo-2">
                                        Nacionalidad: {p.nacionalidad ?? "No especificada"}
                                    </p>
                                    {p.contacto ? (
                                        <p className="mt-0.5 text-indigo-2">
                                            Titular / contacto: <strong>{p.contacto.titular}</strong> (
                                            {p.contacto.email})
                                        </p>
                                    ) : null}
                                </div>
                            ))
                        )}
                    </div>

                    <div className="mt-6 flex justify-end border-t border-linea pt-4">
                        <button
                            type="button"
                            onClick={() => setModalNominaAbierto(false)}
                            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full bg-indigo px-6 py-2 text-sm font-bold text-white transition hover:bg-indigo-hover"
                        >
                            Cerrar
                        </button>
                    </div>
                </Modal>
            ) : null}
        </section>
    );
}
