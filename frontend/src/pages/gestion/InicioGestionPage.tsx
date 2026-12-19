import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import Alerta from "../../components/Alerta";
import Boton from "../../components/Boton";
import EstadoListado from "../../components/EstadoListado";
import ListaPaginada from "../../components/ListaPaginada";
import Modal from "../../components/Modal";
import {
    criticosEnCurso,
    etiquetasTipoIncidente,
    fechaLocalHoy,
    formatearEstadoSalida,
    useIncidentes,
    type IncidenteAdmin,
} from "../../services/guiaService";
import { useSalidas, type Salida } from "../../services/salidaService";
import { listarSolicitudesPendientes } from "../../services/solicitudService";
import { etiquetaGravedad, formatearFechaHora } from "../../services/formato";

// ── Tonos del diseño: cada aviso dice qué tan urgente es con un punto de color y su texto ──
type Tono = "critico" | "riesgo" | "espera" | "chilca" | "neutro";

const TONO_PILDORA: Record<Tono, string> = {
    critico: "bg-critico-tint text-critico",
    riesgo: "bg-riesgo-tint text-riesgo",
    espera: "bg-espera-tint text-espera",
    chilca: "bg-chilca-tint text-chilca",
    neutro: "bg-indigo-claro text-indigo",
};
const TONO_TEXTO: Record<Tono, string> = {
    critico: "text-critico",
    riesgo: "text-riesgo",
    espera: "text-espera",
    chilca: "text-chilca",
    neutro: "text-indigo",
};
const TONO_PUNTO: Record<Tono, string> = {
    critico: "bg-critico",
    riesgo: "bg-riesgo",
    espera: "bg-espera",
    chilca: "bg-chilca",
    neutro: "bg-indigo-2",
};

function Pildora({ tono, children }: { tono: Tono; children: string }) {
    return (
        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-body-sm font-bold ${TONO_PILDORA[tono]}`}>
            <span aria-hidden="true" className={`size-2 rounded-full ${TONO_PUNTO[tono]}`} />
            {children}
        </span>
    );
}

// ── Fechas ──
const DIA_MS = 86_400_000;
const diaUtc = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
const diasEntre = (desde: string, hasta: string) => Math.round((diaUtc(hasta) - diaUtc(desde)) / DIA_MS);
const fechaLarga = (iso: string) =>
    new Date(diaUtc(iso)).toLocaleDateString("es-AR", { day: "numeric", month: "long", timeZone: "UTC" });
const fechaTabla = (iso: string) => {
    const d = new Date(diaUtc(iso));
    const dia = d.toLocaleDateString("es-AR", { weekday: "short", timeZone: "UTC" }).replace(".", "");
    return `${dia.charAt(0).toUpperCase()}${dia.slice(1)} ${d.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", timeZone: "UTC" })}`;
};
const hoyLargo = () => {
    const t = new Date().toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" });
    return t.charAt(0).toUpperCase() + t.slice(1);
};
function plazo(hoy: string, s: Salida, desdeElFin = false) {
    const d = diasEntre(hoy, s.fechaInicio);
    if (desdeElFin) {
        const fin = -diasEntre(hoy, s.fechaFin);
        return fin <= 0 ? "Termina hoy" : fin === 1 ? "Terminó ayer" : `Terminó hace ${fin} días`;
    }
    if (d > 1) return `Sale en ${d} días`;
    if (d === 1) return "Sale mañana";
    if (d === 0) return "Sale hoy";
    // Ya pasó la fecha: si no se inició es un atraso; si terminó, cuenta desde el fin
    return d === -1 ? "Debía salir ayer" : `Debía salir hace ${-d} días`;
}
const titulo = (s: Salida) => `${s.paquete.circuito.nombreCircuito}, ${fechaLarga(s.fechaInicio)}`;
const enlaceSalida = (s: Salida) => `/gestion/salidas?buscar=${encodeURIComponent(s.nroSalida)}`;

// ── Para resolver: cada alerta de una salida es una tarjeta en su columna ──
type Columna = "ventas" | "hoteles" | "despues";
type Pendiente = {
    clave: string;
    columna: Columna;
    tono: Tono;
    etiqueta: string;
    salida: Salida;
    detalle: string;
    accion: { texto: string; ruta: string; principal?: boolean };
};

// Más tarjetas alargan la columna sin ayudar a decidir: el resto se ve en Salidas → Con alertas
const POR_COLUMNA = 4;

const COLUMNAS: { id: Columna; titulo: string }[] = [
    { id: "ventas", titulo: "Ventas y cierre" },
    { id: "hoteles", titulo: "Hoteles y equipo" },
    { id: "despues", titulo: "Después del viaje" },
];

function pendientesDe(s: Salida): Pendiente[] {
    const avisos = (alerta: string) => (s.avisos ?? []).filter((a) => a.alerta === alerta).map((a) => a.mensaje);
    const resumen = (mensajes: string[], porDefecto: string) =>
        mensajes.length === 0 ? porDefecto : mensajes.length === 1 ? mensajes[0] : `${mensajes[0]} Y ${mensajes.length - 1} más.`;
    const verSalida = { texto: "Ver salida", ruta: enlaceSalida(s) };
    const lista: Pendiente[] = [];
    const sumar = (p: Omit<Pendiente, "clave" | "salida">) => lista.push({ ...p, salida: s, clave: `${s.idsalida}-${p.etiqueta}` });

    for (const alerta of s.alertas ?? []) {
        switch (alerta) {
            case "PENDIENTE_CONFIRMAR":
                sumar({
                    columna: "ventas", tono: "espera", etiqueta: "Lista para confirmar",
                    detalle: `Cerró la venta con ${s.pasajerosConfirmados} de ${s.tamanoMaximo} pasajeros.`,
                    accion: { texto: "Revisar y confirmar", ruta: `/gestion/salidas?vista=confirmar&buscar=${encodeURIComponent(s.nroSalida)}` },
                });
                break;
            case "SIN_INICIAR":
                sumar({
                    columna: "ventas", tono: "riesgo", etiqueta: "Sin iniciar",
                    detalle: "Llegó la fecha y el guía todavía no la inició.", accion: verSalida,
                });
                break;
            case "PERMISOS_SIN_CONFIRMAR":
                sumar({
                    columna: "ventas", tono: "riesgo", etiqueta: "Permisos sin emitir",
                    detalle: `${s.permisosFaltantes} ${s.permisosFaltantes === 1 ? "permiso" : "permisos"} sin emitir ante la autoridad.`,
                    accion: verSalida,
                });
                break;
            case "SOLICITUD_PENDIENTE":
                sumar({
                    columna: "hoteles", tono: "espera", etiqueta: "Hotel sin respuesta",
                    detalle: "Hay solicitudes de alojamiento esperando respuesta del hotel.",
                    accion: { texto: "Ver solicitudes", ruta: "/gestion/solicitudes" },
                });
                break;
            case "FALTA_RECURSO":
                sumar({
                    columna: "hoteles", tono: "riesgo", etiqueta: "Falta equipo",
                    detalle: resumen(avisos(alerta), "Falta equipo, transporte o plazas."), accion: verSalida,
                });
                break;
            case "PERSONAL_NO_APTO":
                sumar({
                    columna: "hoteles", tono: "riesgo", etiqueta: "Personal no apto",
                    detalle: resumen(avisos(alerta), "Alguien del personal asignado dejó de estar apto."), accion: verSalida,
                });
                break;
            case "RIESGO_STOCK":
                sumar({
                    columna: "hoteles", tono: "neutro", etiqueta: "Equipo justo",
                    detalle: resumen(avisos(alerta), "Si se vende completa, faltaría equipo."), accion: verSalida,
                });
                break;
            case "DEVOLUCION_PENDIENTE":
                sumar({
                    columna: "despues", tono: "neutro", etiqueta: "Devolución de equipo",
                    detalle: "Registrar lo que volvió del equipamiento y si hubo daños o faltantes.",
                    accion: { texto: "Completar", ruta: enlaceSalida(s) },
                });
                break;
        }
    }
    if (s.lugaresPorLiberar > 0) {
        sumar({
            columna: "ventas", tono: "riesgo", etiqueta: "Lugares sin liberar",
            detalle: `La autoridad todavía no liberó ${s.lugaresPorLiberar === 1 ? "el lugar que sobró" : `los ${s.lugaresPorLiberar} lugares que sobraron`}.`,
            accion: verSalida,
        });
    }
    return lista;
}

// ── En la montaña: qué pasa con cada salida en curso ──
function estadoEnCurso(s: Salida, critico: IncidenteAdmin | undefined, hoy: string) {
    if (critico) {
        return {
            tono: "critico" as Tono,
            etiqueta: "Incidente crítico",
            detalle: `${critico.descripcion} Informado el ${formatearFechaHora(critico.fechaHoraReporte)}.`,
        };
    }
    if (s.alertas?.includes("SIN_FINALIZAR")) {
        return { tono: "riesgo" as Tono, etiqueta: "Vencida sin cerrar", detalle: `Terminaba el ${fechaLarga(s.fechaFin)} y el guía no la cerró.` };
    }
    if (s.alertas?.includes("SIN_AVANCES")) {
        return { tono: "riesgo" as Tono, etiqueta: "Sin avances del guía", detalle: "Todavía no informó ninguna etapa. Puede ser falta de señal." };
    }
    const etapas = s.paquete.circuito._count.etapas;
    const etapa = s.paquete.circuito.etapas?.find((e) => e.numeroOrden === s.etapaInformada);
    return {
        tono: "chilca" as Tono,
        etiqueta: s.etapaDesfasada ? "Atrasada" : "En camino",
        detalle: s.etapaInformada
            ? `Etapa ${s.etapaInformada} de ${etapas}${etapa ? `: llegó a ${etapa.puntoFin}` : ""}.`
            : `Salió el ${fechaLarga(s.fechaInicio)}${diasEntre(s.fechaInicio, hoy) === 0 ? ", hoy" : ""}.`,
    };
}

function FilaIncidente({ incidente: inc }: { incidente: IncidenteAdmin }) {
    const tono: Tono = inc.nivelGravedad === "CRITICO" ? "critico" : inc.nivelGravedad === "MEDIO" ? "espera" : "neutro";
    return (
        <div className="space-y-1 py-4">
            <div className="flex flex-wrap items-center gap-2">
                <Pildora tono={tono}>{etiquetaGravedad(inc.nivelGravedad)}</Pildora>
                <p className="font-bold text-indigo">
                    {inc.salida.nroSalida} · {etiquetasTipoIncidente[inc.tipoIncidente as keyof typeof etiquetasTipoIncidente] ?? inc.tipoIncidente}
                </p>
            </div>
            <p className="text-body-md text-indigo">{inc.descripcion}</p>
            <p className="text-body-sm text-indigo-2">
                {inc.pasajeros.length > 0 ? `Afectados: ${inc.pasajeros.map((p) => p.pasajero.nombreCompleto).join(", ")} · ` : ""}
                {formatearFechaHora(inc.fechaHoraReporte)}
            </p>
        </div>
    );
}

const botonPrincipal =
    "inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full px-6 text-body-md font-bold transition-colors";
const botonContorno =
    "inline-flex h-9 items-center justify-center rounded-full border border-indigo px-4 text-body-sm font-bold text-indigo transition-colors hover:bg-indigo-claro";
const enlace = "font-bold text-indigo underline underline-offset-4";

function TituloSeccion({ id, titulo, children }: { id: string; titulo: string; children?: ReactNode }) {
    return (
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id={id} className="font-display text-headline-md font-bold text-indigo">{titulo}</h2>
            {children}
        </div>
    );
}

function InicioGestionPage() {
    const [verIncidentes, setVerIncidentes] = useState(false);
    const salidasQ = useSalidas();
    const solicitudesQ = useQuery({ queryKey: ["solicitudes"], queryFn: listarSolicitudesPendientes });
    const incidentesQ = useIncidentes();

    const hoy = fechaLocalHoy();
    const salidas = salidasQ.data ?? [];
    const incidentes = incidentesQ.data ?? [];
    const criticos = criticosEnCurso(incidentes, salidas);
    const incidentesPorGravedad = [...incidentes].sort(
        (a, b) => Number(b.nivelGravedad === "CRITICO") - Number(a.nivelGravedad === "CRITICO"),
    );

    // 1. En la montaña: lo crítico primero
    const enCurso = salidas
        .filter((s) => s.estado === "EN_CURSO")
        .map((s) => ({ salida: s, estado: estadoEnCurso(s, criticos.find((i) => i.salida.nroSalida === s.nroSalida), hoy) }))
        .sort((a, b) => Number(b.estado.tono === "critico") - Number(a.estado.tono === "critico") || Number(b.estado.tono === "riesgo") - Number(a.estado.tono === "riesgo"));

    // 2. Para resolver: lo que vence antes, primero
    const pendientes = salidas
        .filter((s) => s.estado !== "EN_CURSO")
        .flatMap(pendientesDe)
        .sort((a, b) => a.salida.fechaInicio.localeCompare(b.salida.fechaInicio));
    const porColumna = (c: Columna) => pendientes.filter((p) => p.columna === c);
    const aResolver = enCurso.filter((e) => e.estado.tono !== "chilca").length + pendientes.length;

    // 3. Lo que viene: las próximas 6 semanas
    const futuras = salidas
        .filter((s) => (s.estado === "PUBLICADA" || s.estado === "CERRADA") && s.fechaInicio.slice(0, 10) >= hoy)
        .sort((a, b) => a.fechaInicio.localeCompare(b.fechaInicio));
    const seisSemanas = futuras.filter((s) => diasEntre(hoy, s.fechaInicio) <= 42);
    const vendidos = seisSemanas.reduce((t, s) => t + s.pasajerosConfirmados, 0);
    const lugares = seisSemanas.reduce((t, s) => t + s.tamanoMaximo, 0);
    const confirmadas = seisSemanas.filter((s) => s.estado === "CERRADA").length;
    const cobrado = salidas
        .filter((s) => futuras.includes(s) || s.estado === "EN_CURSO")
        .reduce((t, s) => t + (s.totalVendido ?? 0), 0);

    const estadoTabla = (s: Salida): { tono: Tono; texto: string } => {
        if (s.estado === "CERRADA") return { tono: "chilca", texto: "Confirmada" };
        if (s.alertas?.includes("PENDIENTE_CONFIRMAR")) return { tono: "espera", texto: "Venta cerrada, falta confirmar" };
        if (s.ventaAbierta) return { tono: "neutro", texto: `A la venta hasta el ${fechaLarga(s.ultimoDiaVenta ?? s.fechaInicio)}` };
        return { tono: "neutro", texto: formatearEstadoSalida(s.estado) };
    };

    const cargando = salidasQ.isPending;

    return (
        <section className="mx-auto max-w-[1160px] space-y-10">
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <p className="text-label-sm font-bold uppercase text-cochinilla">Panel operativo</p>
                    <h1 className="font-display text-headline-lg font-extrabold text-indigo">Hoy</h1>
                    <p className="mt-0.5 text-body-md text-indigo-2">
                        {hoyLargo()}
                        {cargando ? "" : aResolver === 0 ? " · Nada pendiente." : ` · ${aResolver} ${aResolver === 1 ? "cosa" : "cosas"} para resolver.`}
                    </p>
                </div>
                <Link to="/gestion/salidas?nueva=1" className={`${botonPrincipal} bg-indigo text-white hover:bg-indigo-hover`}>
                    <Plus size={18} aria-hidden="true" />
                    Nueva salida
                </Link>
            </header>

            {(salidasQ.isError || solicitudesQ.isError || incidentesQ.isError) && (
                <Alerta tipo="error">No se pudo cargar parte del panel. Probá recargar la página.</Alerta>
            )}

            {/* 1. EN LA MONTAÑA */}
            <section className="space-y-4" aria-labelledby="t-montana">
                <TituloSeccion id="t-montana" titulo="En la montaña">
                    <span className="flex flex-wrap items-baseline gap-x-4 text-body-sm font-medium text-indigo-2">
                        {enCurso.length === 1 ? "1 salida en curso" : `${enCurso.length} salidas en curso`}
                        {incidentes.length > 0 ? (
                            <button type="button" onClick={() => setVerIncidentes(true)} className={`${enlace} cursor-pointer`}>
                                Incidentes reportados ({incidentes.length})
                            </button>
                        ) : null}
                    </span>
                </TituloSeccion>
                {cargando ? (
                    <EstadoListado estado="cargando" />
                ) : enCurso.length === 0 ? (
                    <p className="rounded-2xl border border-linea bg-white px-6 py-5 text-body-md text-indigo-2">
                        No hay grupos en la montaña ahora.
                    </p>
                ) : (
                    <ul className="space-y-3">
                        {enCurso.map(({ salida: s, estado }) => {
                            const dia = Math.min(s.paquete.circuito.duracionDias, diasEntre(s.fechaInicio, hoy) + 1);
                            return (
                                <li key={s.idsalida} className="flex flex-col justify-between gap-4 rounded-2xl border border-linea bg-white p-5 md:flex-row md:items-center md:px-6">
                                    <div className="space-y-1">
                                        <Pildora tono={estado.tono}>{estado.etiqueta}</Pildora>
                                        <p className="text-body-lg font-bold text-indigo">
                                            {s.paquete.circuito.nombreCircuito}, día {dia} de {s.paquete.circuito.duracionDias}
                                        </p>
                                        <p className="text-body-md text-indigo-2">
                                            {estado.detalle} {s.guias.length > 0 ? `Guía: ${s.guias.join(", ")}.` : ""}
                                        </p>
                                    </div>
                                    {estado.tono === "critico" ? (
                                        <button type="button" onClick={() => setVerIncidentes(true)} className={`${botonPrincipal} cursor-pointer bg-cochinilla text-white hover:bg-cochinilla-hover`}>
                                            Ver incidente
                                        </button>
                                    ) : (
                                        <Link to={enlaceSalida(s)} className={`${enlace} shrink-0 px-2`}>Ver salida</Link>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>

            {/* 2. PARA RESOLVER */}
            <section className="space-y-5" aria-labelledby="t-resolver">
                <TituloSeccion id="t-resolver" titulo="Para resolver">
                    <span className="text-body-sm text-indigo-2">Lo que vence antes, primero</span>
                </TituloSeccion>
                {cargando ? (
                    <EstadoListado estado="cargando" />
                ) : (
                    <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-2 xl:grid-cols-3">
                        {COLUMNAS.map((col) => {
                            const items = porColumna(col.id);
                            return (
                                <div key={col.id} className="space-y-3">
                                    <h3 className="flex items-center gap-2 border-b border-linea pb-2 text-body-lg font-extrabold text-indigo">
                                        <span>{col.titulo}</span>
                                        <span className="cifra rounded-full bg-indigo-claro px-2.5 py-0.5 text-body-sm">{items.length}</span>
                                    </h3>
                                    {items.length === 0 ? (
                                        <p className="px-1 py-2 text-body-sm text-indigo-2">Nada pendiente.</p>
                                    ) : (
                                        <ul className="space-y-3">
                                            {items.slice(0, POR_COLUMNA).map((p) => (
                                                <li key={p.clave} className="space-y-2.5 rounded-2xl border border-linea bg-white p-5">
                                                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                                                        <span className={`inline-flex items-center gap-1.5 text-body-sm font-extrabold ${TONO_TEXTO[p.tono]}`}>
                                                            {p.tono !== "neutro" ? <span aria-hidden="true" className={`size-2 rounded-full ${TONO_PUNTO[p.tono]}`} /> : null}
                                                            {p.etiqueta}
                                                        </span>
                                                        <span className="cifra whitespace-nowrap text-body-sm font-bold text-indigo-2">{plazo(hoy, p.salida, p.columna === "despues")}</span>
                                                    </div>
                                                    <p className="font-bold text-indigo">{titulo(p.salida)}</p>
                                                    <p className="text-body-sm text-indigo-2">{p.detalle}</p>
                                                    <Link to={p.accion.ruta} className={p.tono === "neutro" ? `${enlace} text-body-sm` : botonContorno}>
                                                        {p.accion.texto}
                                                    </Link>
                                                </li>
                                            ))}
                                            {items.length > POR_COLUMNA ? (
                                                <li className="px-1">
                                                    <Link to="/gestion/salidas?vista=alertas" className={`${enlace} text-body-sm`}>
                                                        Ver {items.length - POR_COLUMNA === 1 ? "1 más" : `${items.length - POR_COLUMNA} más`}
                                                    </Link>
                                                </li>
                                            ) : null}
                                        </ul>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
                {(solicitudesQ.data?.length ?? 0) > 0 ? (
                    <p className="text-body-sm text-indigo-2">
                        {solicitudesQ.data!.length === 1 ? "Hay 1 solicitud de alojamiento" : `Hay ${solicitudesQ.data!.length} solicitudes de alojamiento`} esperando respuesta.{" "}
                        <Link to="/gestion/solicitudes" className={enlace}>Ver solicitudes</Link>
                    </p>
                ) : null}
            </section>

            {/* 3. LO QUE VIENE */}
            <section className="space-y-5" aria-labelledby="t-viene">
                <TituloSeccion id="t-viene" titulo="Lo que viene">
                    <Link to="/gestion/salidas?vista=calendario" className={`${enlace} text-body-md`}>Ver el calendario de salidas</Link>
                </TituloSeccion>

                <dl className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                    <div className="rounded-2xl border border-linea bg-white p-6">
                        <dt className="text-body-sm text-indigo-2">Cobrado en salidas activas</dt>
                        <dd className="cifra mt-1 font-display text-headline-lg font-extrabold text-indigo">
                            {cargando ? "…" : `USD ${Math.round(cobrado).toLocaleString("es-AR")}`}
                        </dd>
                    </div>
                    <div className="rounded-2xl border border-linea bg-white p-6">
                        <dt className="text-body-sm text-indigo-2">Lugares vendidos, próximas 6 semanas</dt>
                        <dd className="cifra mt-1 font-display text-headline-lg font-extrabold text-indigo">
                            {cargando ? "…" : vendidos} <span className="font-body text-body-lg font-normal text-indigo-2">de {lugares}</span>
                        </dd>
                    </div>
                    <div className="rounded-2xl border border-linea bg-white p-6">
                        <dt className="text-body-sm text-indigo-2">Salidas confirmadas, próximas 6 semanas</dt>
                        <dd className="cifra mt-1 font-display text-headline-lg font-extrabold text-indigo">
                            {cargando ? "…" : confirmadas} <span className="font-body text-body-lg font-normal text-indigo-2">de {seisSemanas.length}</span>
                        </dd>
                    </div>
                </dl>

                {cargando ? null : futuras.length === 0 ? (
                    <p className="rounded-2xl border border-linea bg-white px-6 py-5 text-body-md text-indigo-2">No hay salidas programadas.</p>
                ) : (
                    <div className="overflow-x-auto rounded-2xl border border-linea bg-white">
                        <table className="cifra w-full border-collapse text-body-md">
                            <thead>
                                <tr className="bg-indigo-claro/60 text-left text-body-sm text-indigo-2">
                                    <th scope="col" className="px-5 py-3 font-bold">Sale</th>
                                    <th scope="col" className="px-5 py-3 font-bold">Circuito</th>
                                    <th scope="col" className="px-5 py-3 text-right font-bold">Pasajeros</th>
                                    <th scope="col" className="px-5 py-3 font-bold">Estado</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-linea">
                                {futuras.slice(0, 8).map((s) => {
                                    const e = estadoTabla(s);
                                    const pronto = diasEntre(hoy, s.fechaInicio) <= 7;
                                    return (
                                        <tr key={s.idsalida} className="hover:bg-algodon">
                                            <td className={`whitespace-nowrap px-5 py-3.5 ${pronto ? "font-bold" : ""}`}>{fechaTabla(s.fechaInicio)}</td>
                                            <td className="px-5 py-3.5">
                                                <Link to={enlaceSalida(s)} className="font-bold text-indigo hover:underline">
                                                    {s.paquete.circuito.nombreCircuito}
                                                </Link>
                                            </td>
                                            <td className="whitespace-nowrap px-5 py-3.5 text-right">{s.pasajerosConfirmados} de {s.tamanoMaximo}</td>
                                            <td className="px-5 py-3.5"><Pildora tono={e.tono}>{e.texto}</Pildora></td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            {verIncidentes ? (
                <Modal onCerrar={() => setVerIncidentes(false)} etiquetaId="titulo-incidentes" tamano="lg" className="p-6">
                    <div className="mb-2 flex items-center justify-between gap-3">
                        <h2 id="titulo-incidentes" className="font-display text-headline-sm font-bold text-indigo">
                            Incidentes ({incidentes.length})
                        </h2>
                        <Boton variante="secundario" className="px-3 py-1.5 text-xs" onClick={() => setVerIncidentes(false)}>
                            Cerrar
                        </Boton>
                    </div>
                    <ListaPaginada
                        items={incidentesPorGravedad}
                        porPagina={8}
                        className="divide-y divide-linea"
                        renderizar={(inc) => <FilaIncidente key={inc.idincidente} incidente={inc} />}
                    />
                </Modal>
            ) : null}
        </section>
    );
}

export default InicioGestionPage;
