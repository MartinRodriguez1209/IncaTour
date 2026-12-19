import { useState } from "react";
import { Link } from "react-router-dom";
import { PasajerosSalida } from "./ModalPasajerosSalida";
import EstadoListado from "./EstadoListado";
import MenuAcciones, { type AccionMenu } from "./MenuAcciones";
import { etiquetasTipoIncidente, fechaLocalHoy, formatearEstadoSalida, formatearFechaHora, useIncidentes } from "../services/guiaService";
import { etiquetaGravedad } from "../services/formato";
import { formatearMontoUsd } from "../services/clientePortalService";
import type { Salida } from "../services/salidaService";

// Ficha de una salida (rediseño de Stitch): todo lo de una salida en una página.
// Las acciones las arma SalidasPage (accionesDe) y abren los mismos paneles y modales de siempre.

export type AccionesFicha = {
    principal: { etiqueta: string; ariaLabel: string; onClick: () => void; tono: "destacado" | "bloqueado" | "normal" } | null;
    menu: AccionMenu[];
    deshabilitado: boolean;
    equipoDevuelto: boolean;
    puedeCancelarSalida: boolean;
    puedeModificarLogistica: boolean;
    puedeReemplazarPersonal: boolean;
    tieneSolicitudes: boolean;
} | null;

type Props = {
    salida: Salida | undefined;
    cargando: boolean;
    acciones: AccionesFicha;
    onCancelar: () => void;
    onModificarLogistica: () => void;
    onReemplazarPersonal: () => void;
};

const DIA_MS = 86_400_000;
const diaUtc = (t: string) => Date.parse(`${t.slice(0, 10)}T00:00:00Z`);
const diasEntre = (desde: string, hasta: string) => Math.round((diaUtc(hasta) - diaUtc(desde)) / DIA_MS);
const fechaLarga = (t: string) => new Date(diaUtc(t)).toLocaleDateString("es-AR", { day: "numeric", month: "long", timeZone: "UTC" });
function rango(inicio: string, fin: string) {
    const [d1, , m1] = fechaLarga(inicio).split(" ");
    const [d2, , m2] = fechaLarga(fin).split(" ");
    return m1 === m2 ? `${d1} al ${d2} de ${m2}` : `${d1} de ${m1} al ${d2} de ${m2}`;
}

// Mismos tonos que Hoy y el calendario
const PILDORA = {
    critico: "bg-critico-tint text-critico",
    riesgo: "bg-riesgo-tint text-riesgo",
    espera: "bg-espera-tint text-espera",
    chilca: "bg-chilca-tint text-chilca",
    neutro: "bg-indigo-claro text-indigo",
} as const;
type Tono = keyof typeof PILDORA;
const PUNTO: Record<Tono, string> = { critico: "bg-critico", riesgo: "bg-riesgo", espera: "bg-espera", chilca: "bg-chilca", neutro: "bg-indigo-2" };

function Pildora({ tono, children }: { tono: Tono; children: string }) {
    return (
        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-body-sm font-bold ${PILDORA[tono]}`}>
            <span aria-hidden="true" className={`size-2 rounded-full ${PUNTO[tono]}`} />
            {children}
        </span>
    );
}

const tonoEstado = (estado: string): Tono =>
    estado === "CERRADA" || estado === "EN_CURSO" ? "chilca" : estado === "CANCELADA" ? "critico" : "neutro";

// Lo que falta resolver, con su acción
function alertasDe(s: Salida, ir: (pestania: Pestania) => void, acciones: AccionesFicha) {
    const mensajes = (codigo: string) => (s.avisos ?? []).filter((a) => a.alerta === codigo).map((a) => a.mensaje);
    const lista: { tono: Tono; titulo: string; detalle: string; accion?: { texto: string; onClick?: () => void; to?: string } }[] = [];
    const al = s.alertas ?? [];
    if (al.includes("SIN_FINALIZAR")) lista.push({ tono: "riesgo", titulo: "Vencida sin cerrar", detalle: `Terminaba el ${fechaLarga(s.fechaFin)} y el guía no la cerró.` });
    if (al.includes("SIN_AVANCES")) lista.push({ tono: "riesgo", titulo: "Sin avances del guía", detalle: "Todavía no informó ninguna etapa. Puede ser falta de señal." });
    if (al.includes("SIN_INICIAR")) lista.push({ tono: "riesgo", titulo: "Sin iniciar", detalle: "Llegó la fecha y el guía no la inició. Si no va a salir, cancelala." });
    if (al.includes("PERMISOS_SIN_CONFIRMAR"))
        lista.push({
            tono: "riesgo",
            titulo: "Permisos sin emitir",
            detalle: `${s.permisosFaltantes} ${s.permisosFaltantes === 1 ? "persona todavía no tiene" : "personas todavía no tienen"} permiso de la autoridad.`,
            accion: { texto: "Ver pasajeros", onClick: () => ir("pasajeros") },
        });
    for (const m of mensajes("FALTA_RECURSO"))
        lista.push({ tono: "riesgo", titulo: "Falta equipo o transporte", detalle: m, accion: acciones?.puedeModificarLogistica ? { texto: "Resolver", onClick: () => ir("recursos") } : undefined });
    for (const m of mensajes("PERSONAL_NO_APTO"))
        lista.push({ tono: "riesgo", titulo: "Personal no apto", detalle: m, accion: acciones?.puedeReemplazarPersonal ? { texto: "Reemplazar", onClick: () => ir("recursos") } : undefined });
    for (const m of mensajes("RIESGO_STOCK")) lista.push({ tono: "espera", titulo: "Equipo justo", detalle: m, accion: { texto: "Ver equipo", onClick: () => ir("recursos") } });
    if (acciones?.tieneSolicitudes)
        lista.push({
            tono: "espera",
            titulo: "Solicitudes de hotel pendientes",
            detalle: "Hay reservas que esperan la respuesta del hotel.",
            accion: { texto: "Resolver", to: `/gestion/solicitudes?salida=${s.nroSalida}` },
        });
    if ((s.lugaresPorLiberar ?? 0) > 0)
        lista.push({ tono: "riesgo", titulo: "Lugares sin liberar", detalle: `La autoridad todavía no liberó ${s.lugaresPorLiberar} ${s.lugaresPorLiberar === 1 ? "lugar" : "lugares"} que sobraron.` });
    if (al.includes("DEVOLUCION_PENDIENTE")) lista.push({ tono: "neutro", titulo: "Devolución de equipo", detalle: "Registrar lo que volvió del equipamiento y si hubo daños o faltantes." });
    return lista;
}

type Pestania = "recursos" | "pasajeros" | "incidentes";

function FichaSalida({ salida: s, cargando, acciones, onCancelar, onModificarLogistica, onReemplazarPersonal }: Props) {
    const [pestania, setPestania] = useState<Pestania>("recursos");
    const incidentesQ = useIncidentes();

    if (cargando) return <EstadoListado estado="cargando" />;
    if (!s) {
        return (
            <div className="space-y-4">
                <EstadoListado estado="vacio" mensaje="No encontramos esa salida." />
                <Link to="/gestion/salidas" className="font-bold text-indigo underline underline-offset-4">Volver a Salidas</Link>
            </div>
        );
    }

    const hoy = fechaLocalHoy();
    const circuito = s.paquete.circuito.nombreCircuito;
    const faltan = diasEntre(hoy, s.fechaInicio);
    const cuando =
        s.estado === "EN_CURSO"
            ? { etiqueta: "Va por", valor: `Día ${Math.min(s.paquete.circuito.duracionDias, -faltan + 1)} de ${s.paquete.circuito.duracionDias}` }
            : faltan > 0
              ? { etiqueta: "Sale en", valor: faltan === 1 ? "1 día" : `${faltan} días` }
              : faltan === 0
                ? { etiqueta: "Sale", valor: "Hoy" }
                : { etiqueta: "Salió hace", valor: -faltan === 1 ? "1 día" : `${-faltan} días` };
    const ocupacion = s.tamanoMaximo > 0 ? Math.min(100, Math.round((s.pasajerosConfirmados / s.tamanoMaximo) * 100)) : 0;
    const alertas = alertasDe(s, setPestania, acciones);
    const incidentes = (incidentesQ.data ?? []).filter((i) => i.salida.nroSalida === s.nroSalida);
    const guias = s.personalAsignado.filter((a) => a.personal.rol === "Guía").map((a) => a.personal.nombreCompleto);
    const otros = s.personalAsignado.filter((a) => a.personal.rol !== "Guía");
    const porRol = otros.reduce<Record<string, number>>((m, a) => ({ ...m, [a.personal.rol]: (m[a.personal.rol] ?? 0) + 1 }), {});
    const transporte = s.servicios.find((x) => x.tipo === "TRANSPORTE");
    const hoteles = s.servicios.filter((x) => x.tipo === "ALOJAMIENTO");

    // Línea de tiempo: dónde está la salida
    const pasos = [
        { clave: "PUBLICADA", titulo: "Publicada", detalle: s.ventaAbierta ? `A la venta hasta el ${fechaLarga(s.ultimoDiaVenta ?? s.fechaInicio)}` : "La venta ya cerró" },
        { clave: "CERRADA", titulo: "Confirmada", detalle: s.estado === "PUBLICADA" ? "Falta confirmar la salida" : "Personal y permisos listos" },
        { clave: "EN_CURSO", titulo: "En curso", detalle: `La inicia el guía el ${fechaLarga(s.fechaInicio)}` },
        { clave: "FINALIZADA", titulo: "Finalizada", detalle: "Devolución de equipo y evaluaciones" },
    ];
    const actual = s.estado === "CANCELADA" ? -1 : pasos.findIndex((p) => p.clave === s.estado);

    const botonPrincipal =
        acciones?.principal?.tono === "bloqueado"
            ? "bg-cochinilla text-white hover:bg-cochinilla-hover"
            : acciones?.principal?.tono === "destacado"
              ? "bg-indigo text-white hover:bg-indigo-hover"
              : "border-2 border-indigo text-indigo hover:bg-indigo-claro";
    const botonFila = "inline-flex h-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-indigo px-4 text-body-sm font-bold text-indigo transition-colors hover:bg-indigo-claro disabled:cursor-not-allowed disabled:opacity-50";

    const pestanias: { id: Pestania; titulo: string; cantidad?: number }[] = [
        { id: "recursos", titulo: s.estado === "PUBLICADA" ? "Cierre y recursos" : "Recursos" },
        { id: "pasajeros", titulo: "Pasajeros y manifiesto", cantidad: s.pasajerosConfirmados },
        { id: "incidentes", titulo: "Incidentes", cantidad: incidentes.length },
    ];

    return (
        <article className="mx-auto max-w-[1160px] space-y-8">
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <p className="text-body-sm text-indigo-2">
                        <Link to="/gestion/salidas" className="font-bold text-indigo underline underline-offset-4">Salidas</Link> / {s.nroSalida}
                    </p>
                    <h1 className="mt-1 text-headline-lg font-extrabold text-indigo">
                        {circuito}, {rango(s.fechaInicio, s.fechaFin)}
                    </h1>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-body-md text-indigo-2">
                        <Pildora tono={tonoEstado(s.estado)}>{formatearEstadoSalida(s.estado)}</Pildora>
                        <span>{s.paquete.nombrePaquete}</span>
                        {s.requierePermiso === false ? <span>· Acceso libre, sin permisos</span> : null}
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                    {acciones?.puedeCancelarSalida && acciones.principal?.etiqueta !== "Cancelar salida" ? (
                        <button type="button" onClick={onCancelar} disabled={acciones.deshabilitado} className="cursor-pointer px-2 text-body-md font-bold text-cochinilla underline underline-offset-4 disabled:opacity-50">
                            Cancelar salida
                        </button>
                    ) : null}
                    {acciones && acciones.menu.length > 0 ? <MenuAcciones titulo={s.nroSalida} acciones={acciones.menu} deshabilitado={acciones.deshabilitado} /> : null}
                </div>
            </header>

            {/* CIFRAS CLAVE */}
            <section aria-label="La salida en cifras">
                <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                    <li className="rounded-2xl border border-linea bg-white p-5">
                        <span className="text-body-sm text-indigo-2">Pasajeros</span>
                        <strong className="cifra mt-1 block font-display text-headline-md font-extrabold text-indigo">
                            {s.pasajerosConfirmados} de {s.tamanoMaximo}
                        </strong>
                        <div className="mt-2 h-2 overflow-hidden rounded-full bg-indigo-claro" role="img" aria-label={`${s.pasajerosConfirmados} de ${s.tamanoMaximo} lugares vendidos`}>
                            <span className="block h-full rounded-full bg-qolle" style={{ width: `${ocupacion}%` }} />
                        </div>
                    </li>
                    <li className="rounded-2xl border border-linea bg-white p-5">
                        <span className="text-body-sm text-indigo-2">{cuando.etiqueta}</span>
                        <strong className="cifra mt-1 block font-display text-headline-md font-extrabold text-indigo">{cuando.valor}</strong>
                        <span className="text-body-sm text-indigo-2">{s.ventaAbierta ? `Venta abierta hasta el ${fechaLarga(s.ultimoDiaVenta ?? s.fechaInicio)}` : "Venta cerrada"}</span>
                    </li>
                    <li className="rounded-2xl border border-linea bg-white p-5">
                        <span className="text-body-sm text-indigo-2">Cobrado</span>
                        <strong className="cifra mt-1 block font-display text-headline-md font-extrabold text-indigo">{formatearMontoUsd(s.totalVendido ?? 0)}</strong>
                        <span className="text-body-sm text-indigo-2">Ya descuenta los reintegros</span>
                    </li>
                    <li className="rounded-2xl border border-linea bg-white p-5">
                        <span className="text-body-sm text-indigo-2">Precio por pasajero</span>
                        <strong className="cifra mt-1 block font-display text-headline-md font-extrabold text-indigo">
                            {s.precioPorPasajero ? formatearMontoUsd(s.precioPorPasajero.monto) : "—"}
                        </strong>
                        <span className="text-body-sm text-indigo-2">{s.precioPorPasajero ? `Temporada ${s.precioPorPasajero.temporada.toLowerCase()}` : ""}</span>
                    </li>
                </ul>
            </section>

            {/* LO QUE FALTA RESOLVER */}
            {alertas.length > 0 ? (
                <section aria-label="Lo que falta resolver">
                    <ul className="space-y-3">
                        {alertas.map((a, i) => (
                            <li key={i} className="flex flex-col justify-between gap-3 rounded-2xl border border-linea bg-white p-5 md:flex-row md:items-center md:px-6">
                                <div className="space-y-1">
                                    <Pildora tono={a.tono}>{a.titulo}</Pildora>
                                    <p className="text-body-md text-indigo-2">{a.detalle}</p>
                                </div>
                                {a.accion?.to ? (
                                    <Link to={a.accion.to} className={botonFila}>{a.accion.texto}</Link>
                                ) : a.accion?.onClick ? (
                                    <button type="button" onClick={a.accion.onClick} className={botonFila}>{a.accion.texto}</button>
                                ) : null}
                            </li>
                        ))}
                    </ul>
                </section>
            ) : null}

            {/* LÍNEA DE TIEMPO */}
            {s.estado === "CANCELADA" ? (
                <p className="rounded-2xl border border-critico/25 bg-critico-tint px-6 py-4 text-body-md font-bold text-critico">Esta salida se canceló.</p>
            ) : (
                <ol aria-label="Etapas de la salida" className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                    {pasos.map((p, i) => {
                        const hecho = i < actual;
                        const esActual = i === actual;
                        return (
                            <li
                                key={p.clave}
                                aria-current={esActual ? "step" : undefined}
                                className={`rounded-2xl border p-4 ${esActual ? "border-indigo bg-white" : "border-linea bg-white/60"}`}
                            >
                                <div className="flex items-center gap-2.5">
                                    <span
                                        className={`cifra flex size-7 items-center justify-center rounded-full text-body-sm font-bold ${
                                            hecho ? "bg-chilca text-white" : esActual ? "bg-indigo text-white" : "bg-indigo-claro text-indigo-2"
                                        }`}
                                    >
                                        {hecho ? "✓" : i + 1}
                                    </span>
                                    <p className={`font-bold ${esActual ? "text-indigo" : "text-indigo-2"}`}>{p.titulo}</p>
                                </div>
                                <p className="mt-1.5 text-body-sm text-indigo-2">{p.detalle}</p>
                            </li>
                        );
                    })}
                </ol>
            )}

            {/* PESTAÑAS */}
            <section className="space-y-6">
                <div role="tablist" aria-label="Secciones de la salida" className="flex flex-wrap gap-x-6 border-b border-linea">
                    {pestanias.map((p) => (
                        <button
                            key={p.id}
                            type="button"
                            role="tab"
                            id={`tab-${p.id}`}
                            aria-controls={`panel-${p.id}`}
                            aria-selected={pestania === p.id}
                            onClick={() => setPestania(p.id)}
                            className={`-mb-px inline-flex cursor-pointer items-center gap-2 border-b-[3px] pb-3 pt-1 text-body-lg font-bold transition-colors ${
                                pestania === p.id ? "border-qolle text-indigo" : "border-transparent text-indigo-2 hover:text-indigo"
                            }`}
                        >
                            {p.titulo}
                            {p.cantidad ? <span className="cifra rounded-full bg-indigo-claro px-2 py-0.5 text-label-sm text-indigo">{p.cantidad}</span> : null}
                        </button>
                    ))}
                </div>

                {pestania === "recursos" ? (
                    <section id="panel-recursos" role="tabpanel" aria-labelledby="tab-recursos" className="space-y-5">
                        <ul className="divide-y divide-linea rounded-2xl border border-linea bg-white">
                            {[
                                {
                                    titulo: "Guías",
                                    valor: guias.length > 0 ? guias.join(" y ") : "Sin guía asignado",
                                    detalle: guias.length > 0 ? `${guias.length === 1 ? "Un guía" : `${guias.length} guías`} para ${s.pasajerosConfirmados} pasajeros.` : "Se asigna al confirmar la salida.",
                                    accion: acciones?.puedeReemplazarPersonal ? { texto: "Cambiar", onClick: onReemplazarPersonal } : undefined,
                                },
                                {
                                    titulo: "Equipo de apoyo",
                                    valor: Object.keys(porRol).length > 0 ? Object.entries(porRol).map(([rol, n]) => `${n} ${rol.toLowerCase()}${n === 1 ? "" : rol.endsWith("r") ? "es" : "s"}`).join(", ") : "Sin asignar",
                                    detalle: "Según la dotación del circuito.",
                                    accion: acciones?.puedeReemplazarPersonal ? { texto: "Cambiar", onClick: onReemplazarPersonal } : undefined,
                                },
                                {
                                    titulo: "Transporte",
                                    valor: transporte ? transporte.servicio.nombreServicio : "Sin transporte",
                                    detalle: transporte?.comprobanteReserva ? `Comprobante de la empresa: ${transporte.comprobanteReserva}.` : transporte ? "Reservado al crear la salida." : "",
                                    accion: acciones?.puedeModificarLogistica ? { texto: "Cambiar", onClick: onModificarLogistica } : undefined,
                                },
                                {
                                    titulo: "Hotel",
                                    valor: hoteles.length > 0 ? hoteles.map((h) => h.servicio.nombreServicio).join(", ") : "Sin hotel asignado",
                                    detalle: acciones?.tieneSolicitudes ? "Hay reservas que esperan la confirmación del hotel." : hoteles.length > 0 ? "Plazas reservadas para el grupo." : "",
                                    accion: acciones?.tieneSolicitudes
                                        ? { texto: "Resolver", to: `/gestion/solicitudes?salida=${s.nroSalida}` }
                                        : acciones?.puedeModificarLogistica
                                          ? { texto: "Cambiar", onClick: onModificarLogistica }
                                          : undefined,
                                },
                                {
                                    titulo: "Equipo",
                                    valor: (s.avisos ?? []).some((a) => a.alerta === "FALTA_RECURSO") ? "Falta equipo" : s.tieneEquipamientoAsignado === false ? "Sin equipo asignado" : "Reservado para la salida",
                                    detalle: s.equipamientoDevuelto ? "Ya se registró la devolución." : "Carpas, bolsas y lo que pide el circuito.",
                                    accion: acciones?.puedeModificarLogistica ? { texto: "Ver y cambiar", onClick: onModificarLogistica } : undefined,
                                },
                            ].map((r) => (
                                <li key={r.titulo} className="flex flex-col gap-3 p-5 md:flex-row md:items-center md:gap-6 md:px-6">
                                    <h3 className="w-36 shrink-0 font-bold text-indigo-2">{r.titulo}</h3>
                                    <div className="min-w-0 flex-1">
                                        <p className="font-bold text-indigo">{r.valor}</p>
                                        {r.detalle ? <p className="text-body-sm text-indigo-2">{r.detalle}</p> : null}
                                    </div>
                                    {r.accion?.to ? (
                                        <Link to={r.accion.to} className={botonFila}>{r.accion.texto}</Link>
                                    ) : r.accion?.onClick ? (
                                        <button type="button" onClick={r.accion.onClick} disabled={acciones?.deshabilitado} className={botonFila}>{r.accion.texto}</button>
                                    ) : null}
                                </li>
                            ))}
                        </ul>

                        {acciones?.principal ? (
                            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-linea bg-white p-5 md:flex-row md:items-center md:px-6">
                                <p className="text-body-md text-indigo-2">
                                    {
                                        {
                                            "Cancelar salida": "Pasó la fecha y nadie la inició: lo único que queda es cancelarla y reintegrar lo cobrado.",
                                            "Confirmar salida":
                                                acciones.principal.tono === "bloqueado"
                                                    ? "La venta cerró, pero falta resolver algo antes de confirmar. Abrila para ver qué."
                                                    : s.requierePermiso === false
                                                      ? "Al confirmar, el personal queda asignado. Es de acceso libre: no hay permisos que emitir."
                                                      : "Al confirmar, el personal queda asignado y se emiten los permisos ante la autoridad.",
                                            "Qué falta confirmar": "Todavía se vende. Podés revisar qué falta para confirmarla cuando cierre la venta.",
                                            "Liberar sobrantes": "Sobraron lugares con cupo de la autoridad: liberalos para que no queden retenidos.",
                                            "Liberar cupos": "La salida se canceló, pero la autoridad todavía retiene sus cupos.",
                                            "Devolver equipo": "La salida terminó: registrá lo que volvió del equipamiento.",
                                        }[acciones.principal.etiqueta.replace("Liberando…", "Liberar sobrantes")] ?? "Este es el próximo paso de la salida."
                                    }
                                </p>
                                <button
                                    type="button"
                                    aria-label={acciones.principal.ariaLabel}
                                    onClick={acciones.principal.onClick}
                                    disabled={acciones.deshabilitado}
                                    className={`inline-flex h-11 shrink-0 cursor-pointer items-center justify-center rounded-full px-7 text-body-md font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${botonPrincipal}`}
                                >
                                    {acciones.principal.etiqueta}
                                </button>
                            </div>
                        ) : acciones?.equipoDevuelto ? (
                            <p className="text-body-md text-indigo-2">El equipo de esta salida ya se devolvió.</p>
                        ) : null}
                    </section>
                ) : pestania === "pasajeros" ? (
                    <section id="panel-pasajeros" role="tabpanel" aria-labelledby="tab-pasajeros">
                        <PasajerosSalida idsalida={s.idsalida} />
                    </section>
                ) : (
                    <section id="panel-incidentes" role="tabpanel" aria-labelledby="tab-incidentes">
                        {incidentes.length === 0 ? (
                            <p className="rounded-2xl border border-linea bg-white px-6 py-5 text-body-md text-indigo-2">Sin incidentes registrados en esta salida.</p>
                        ) : (
                            <ul className="divide-y divide-linea rounded-2xl border border-linea bg-white">
                                {incidentes.map((inc) => (
                                    <li key={inc.idincidente} className="space-y-1 p-5 md:px-6">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <Pildora tono={inc.nivelGravedad === "CRITICO" ? "critico" : inc.nivelGravedad === "MEDIO" ? "espera" : "neutro"}>
                                                {etiquetaGravedad(inc.nivelGravedad)}
                                            </Pildora>
                                            <p className="font-bold text-indigo">
                                                {etiquetasTipoIncidente[inc.tipoIncidente as keyof typeof etiquetasTipoIncidente] ?? inc.tipoIncidente}
                                            </p>
                                        </div>
                                        <p className="text-body-md text-indigo">{inc.descripcion}</p>
                                        <p className="text-body-sm text-indigo-2">
                                            {inc.pasajeros.length > 0 ? `Afectados: ${inc.pasajeros.map((p) => p.pasajero.nombreCompleto).join(", ")} · ` : ""}
                                            {formatearFechaHora(inc.fechaHoraReporte)}
                                        </p>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                )}
            </section>
        </article>
    );
}

export default FichaSalida;
