import { useState } from "react";
import { Calendar, CheckCircle2, CreditCard, MapPin, ShieldCheck, Users, X, XCircle } from "lucide-react";
import Alerta from "./Alerta";
import EstadoListado from "./EstadoListado";
import Modal from "./Modal";
import ModalBajaPasajero from "./ModalBajaPasajero";
import {
    etiquetaEstadoReserva,
    etiquetaEstadoSalidaCliente,
    formatearFechaUtcCorta,
    formatearMontoUsd,
    formatearRangoFechasUtc,
    reservaAdmiteCancelacion,
    textoAlojamiento,
    useDetalleMiReserva,
} from "../services/clientePortalService";
import { etiquetaMedioPago } from "../services/formato";

type Props = {
    idreserva: number;
    onCerrar: () => void;
    // Solo el cliente cancela desde acá; sin esto no se muestra el botón
    onCancelar?: (idreserva: number) => void;
};

function inicialesPasajero(nombreCompleto: string): string {
    const partes = nombreCompleto.trim().split(/\s+/).filter(Boolean);
    if (partes.length === 0) return "P";
    if (partes.length === 1) return partes[0]!.slice(0, 2).toUpperCase();
    return `${partes[0]!.charAt(0)}${partes[partes.length - 1]!.charAt(0)}`.toUpperCase();
}

/** Detalle completo de una reserva (CU-31: GET /api/reservas/:idreserva). Lo usan el cliente y el administrador. */
function ModalDetalleReserva({ idreserva, onCerrar, onCancelar }: Props) {
    const [pasajeroEnBaja, setPasajeroEnBaja] = useState<{
        idpasajero: number;
        nombreCompleto: string;
    } | null>(null);
    const [avisoBaja, setAvisoBaja] = useState<string | null>(null);

    const {
        data: detalleReserva,
        isLoading: cargandoDetalle,
        isError: errorDetalle,
        error: objErrorDetalle,
    } = useDetalleMiReserva(idreserva);

    const admiteBajaIndividual =
        Boolean(detalleReserva) &&
        reservaAdmiteCancelacion(detalleReserva!) &&
        detalleReserva!.pasajeros.length > 1;

    const totalReembolsado = detalleReserva
        ? detalleReserva.reembolsos.reduce((acum, r) => acum + r.montoReembolsado, 0)
        : 0;
    const hayReembolsos = Boolean(detalleReserva && detalleReserva.reembolsos.length > 0);
    const saldoNeto = detalleReserva ? Math.max(0, detalleReserva.pagado - totalReembolsado) : 0;

    function separarMotivoReembolso(motivo: string): { encabezado: string | null; detalle: string } {
        if (motivo.startsWith("Baja de pasajero ")) {
            const idx = motivo.indexOf(": ");
            if (idx !== -1) {
                return {
                    encabezado: motivo.slice(0, idx).trim(),
                    detalle: motivo.slice(idx + 2).trim(),
                };
            }
            return { encabezado: motivo.trim(), detalle: "" };
        }
        return { encabezado: null, detalle: motivo };
    }

    return (
        <Modal
            onCerrar={onCerrar}
            etiquetaId="modal-detalle-reserva-titulo"
            tamano="lg"
            className="portal-moderna p-5 sm:p-7 md:rounded-3xl"
        >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-linea pb-4">
                <div className="min-w-0">
                    <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-cochinilla">
                        Detalle de reserva
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2.5">
                        <h2
                            id="modal-detalle-reserva-titulo"
                            className="cifra font-headline text-2xl font-bold text-indigo"
                        >
                            {detalleReserva ? `Reserva ${detalleReserva.nroReserva}` : "Reserva"}
                        </h2>
                        {detalleReserva ? (
                            <span
                                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-xs font-bold ${
                                    detalleReserva.estado === "CONFIRMADA"
                                        ? "border border-chilca/25 bg-chilca-tint text-chilca"
                                        : "border border-critico/25 bg-critico-tint text-critico-ink"
                                }`}
                            >
                                {detalleReserva.estado === "CONFIRMADA" ? (
                                    <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
                                ) : (
                                    <XCircle className="size-3.5 shrink-0" aria-hidden />
                                )}
                                <span>{etiquetaEstadoReserva(detalleReserva.estado)}</span>
                            </span>
                        ) : null}
                    </div>
                </div>
                <button
                    type="button"
                    onClick={() => onCerrar()}
                    className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border border-linea bg-algodon px-3.5 py-1.5 text-xs font-bold text-indigo transition hover:border-indigo/35 hover:bg-indigo-claro"
                >
                    <X className="size-3.5 shrink-0" aria-hidden />
                    <span>Cerrar</span>
                </button>
            </div>

            <div className="mt-5 space-y-5">
                {cargandoDetalle ? (
                    <EstadoListado estado="cargando" />
                ) : errorDetalle || !detalleReserva ? (
                    <EstadoListado
                        estado="error"
                        mensaje={
                            objErrorDetalle instanceof Error
                                ? objErrorDetalle.message
                                : "No se pudo cargar el detalle de la reserva."
                        }
                    />
                ) : (
                    <>
                        {avisoBaja ? <Alerta tipo="exito">{avisoBaja}</Alerta> : null}

                        {/* RESUMEN GENERAL */}
                        <div
                            className={`grid gap-3 rounded-2xl border border-linea bg-algodon p-4 ${
                                hayReembolsos
                                    ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
                                    : "grid-cols-2 sm:grid-cols-4"
                            }`}
                        >
                            <div>
                                <p className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-2">
                                    Alojamiento
                                </p>
                                <p className="mt-1 text-xs font-bold text-indigo">
                                    {textoAlojamiento(detalleReserva.estadoAlojamiento, detalleReserva.estado)}
                                </p>
                            </div>
                            <div>
                                <p className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-2">
                                    Pasajeros
                                </p>
                                <p className="cifra mt-1 text-base font-bold text-indigo">
                                    {detalleReserva.cantidadPasajeros}
                                </p>
                            </div>
                            <div>
                                <p className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-2">
                                    {hayReembolsos ? "Saldo neto" : "Precio congelado"}
                                </p>
                                <p className="cifra mt-1 text-base font-bold text-indigo">
                                    {formatearMontoUsd(
                                        hayReembolsos ? saldoNeto : detalleReserva.precioCongelado,
                                    )}
                                </p>
                            </div>
                            <div>
                                <p className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-2">
                                    Total abonado
                                </p>
                                <p className="cifra mt-1 text-base font-bold text-chilca">
                                    {formatearMontoUsd(detalleReserva.pagado)}
                                </p>
                            </div>
                            {hayReembolsos ? (
                                <div>
                                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-critico">
                                        Reintegrado
                                    </p>
                                    <p className="cifra mt-1 text-base font-bold text-critico">
                                        {totalReembolsado > 0
                                            ? `−${formatearMontoUsd(totalReembolsado)}`
                                            : formatearMontoUsd(0)}
                                    </p>
                                </div>
                            ) : null}
                        </div>

                        {/* QUIÉNES VIAJAN · NÓMINA Y PERMISOS */}
                        <div className="space-y-3 rounded-2xl border border-linea bg-white p-4 sm:p-5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="inline-flex items-center gap-2 font-headline text-lg font-bold text-indigo">
                                    <Users className="size-4 text-cochinilla" aria-hidden />
                                    <span>
                                        Quiénes viajan y permisos ({detalleReserva.pasajeros.length})
                                    </span>
                                </p>
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-2">
                                    <ShieldCheck className="size-3.5 text-chilca" aria-hidden />
                                    <span>Trámite ante la autoridad</span>
                                </span>
                            </div>

                            <div className="grid gap-2.5 sm:grid-cols-2">
                                {detalleReserva.pasajeros.map((pasajero) => {
                                    const permiso = detalleReserva.permisos.find(
                                        (perm) => perm.idpasajero === pasajero.idpasajero,
                                    );
                                    const emitido = Boolean(
                                        permiso && permiso.estadoTramite.toUpperCase().includes("EMIT"),
                                    );
                                    return (
                                        <div
                                            key={pasajero.idpasajero}
                                            className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-linea bg-algodon/75 p-3"
                                        >
                                            <div className="flex min-w-0 items-center gap-2.5">
                                                <span
                                                    aria-hidden
                                                    className="grid size-9 shrink-0 place-items-center rounded-full bg-indigo text-xs font-extrabold text-white"
                                                >
                                                    {inicialesPasajero(pasajero.nombreCompleto)}
                                                </span>
                                                <div className="min-w-0">
                                                    <p className="truncate text-sm font-bold text-indigo">
                                                        {pasajero.nombreCompleto}
                                                    </p>
                                                    <p className="cifra text-xs text-indigo-2">
                                                        Pasaporte{" "}
                                                        <span className="font-bold text-indigo">
                                                            {pasajero.nroPasaporte}
                                                        </span>{" "}
                                                        · {pasajero.nacionalidad}
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="flex flex-wrap items-center gap-2">
                                                <span
                                                    className={`cifra rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                                        emitido
                                                            ? "border border-chilca/25 bg-chilca-tint text-chilca"
                                                            : permiso
                                                              ? "border border-espera/25 bg-espera-tint text-espera"
                                                              : "border border-linea bg-indigo-claro text-indigo-2"
                                                    }`}
                                                >
                                                    {permiso
                                                        ? `${permiso.estadoTramite}${permiso.nroPermiso ? ` (${permiso.nroPermiso})` : ""}`
                                                        : "No emitido"}
                                                </span>
                                                {admiteBajaIndividual ? (
                                                    <button
                                                        type="button"
                                                        aria-label={`Dar de baja a ${pasajero.nombreCompleto}`}
                                                        onClick={() => {
                                                            setAvisoBaja(null);
                                                            setPasajeroEnBaja({
                                                                idpasajero: pasajero.idpasajero,
                                                                nombreCompleto: pasajero.nombreCompleto,
                                                            });
                                                        }}
                                                        className="cursor-pointer rounded-full border border-critico/35 bg-white px-3 py-1 text-xs font-bold text-critico transition hover:bg-critico-tint"
                                                    >
                                                        Dar de baja
                                                    </button>
                                                ) : null}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* PAQUETE, SALIDA E ITINERARIO */}
                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-2.5 rounded-2xl border border-linea bg-white p-4 text-xs sm:p-5">
                                <p className="inline-flex items-center gap-1.5 font-headline text-base font-bold text-indigo">
                                    <Calendar className="size-4 text-cochinilla" aria-hidden />
                                    <span>Paquete y salida</span>
                                </p>
                                <div className="space-y-1.5 text-sm text-indigo-2">
                                    <p>
                                        <strong className="font-bold text-indigo">Paquete:</strong>{" "}
                                        {detalleReserva.paquete.nombrePaquete}
                                    </p>
                                    <p>
                                        <strong className="font-bold text-indigo">Salida:</strong>{" "}
                                        {etiquetaEstadoSalidaCliente(detalleReserva.salida.estado)}
                                    </p>
                                    <p className="cifra">
                                        <strong className="font-bold text-indigo">Fechas:</strong>{" "}
                                        {formatearRangoFechasUtc(
                                            detalleReserva.salida.fechaInicio,
                                            detalleReserva.salida.fechaFin,
                                        )}
                                    </p>
                                    <p>
                                        <strong className="font-bold text-indigo">Titular:</strong>{" "}
                                        {detalleReserva.titular.nombre} {detalleReserva.titular.apellido} (
                                        {detalleReserva.titular.email})
                                    </p>
                                </div>
                                {detalleReserva.condicionesComerciales ? (
                                    <p className="rounded-xl border border-linea bg-algodon p-2.5 text-xs leading-relaxed text-indigo-2">
                                        {detalleReserva.condicionesComerciales}
                                    </p>
                                ) : null}
                            </div>

                            <div className="space-y-2.5 rounded-2xl border border-linea bg-white p-4 text-xs sm:p-5">
                                <p className="inline-flex items-center gap-1.5 font-headline text-base font-bold text-indigo">
                                    <MapPin className="size-4 text-cochinilla" aria-hidden />
                                    <span>
                                        Itinerario: {detalleReserva.itinerario.nombreCircuito} (
                                        {detalleReserva.itinerario.duracionDias} días)
                                    </span>
                                </p>
                                {detalleReserva.itinerario.etapas.length === 0 ? (
                                    <p className="text-sm text-indigo-2">Sin etapas registradas.</p>
                                ) : (
                                    <ul className="space-y-2">
                                        {detalleReserva.itinerario.etapas.map((etapa) => (
                                            <li
                                                key={etapa.numeroOrden}
                                                className="flex items-start gap-2.5 rounded-xl border border-linea bg-algodon/75 p-2.5"
                                            >
                                                <span className="cifra mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-indigo text-[11px] font-extrabold text-white">
                                                    {etapa.numeroOrden}
                                                </span>
                                                <div className="min-w-0">
                                                    <p className="text-xs font-bold text-indigo">
                                                        Día {etapa.numeroOrden}: {etapa.puntoInicio} →{" "}
                                                        {etapa.puntoFin}
                                                    </p>
                                                    {etapa.campamentoPrevisto ? (
                                                        <p className="text-[11px] text-indigo-2">
                                                            Campamento: {etapa.campamentoPrevisto}
                                                        </p>
                                                    ) : null}
                                                </div>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        </div>

                        {/* PAGOS Y REEMBOLSOS */}
                        <div
                            className={`space-y-3 rounded-2xl border p-4 text-xs sm:p-5 ${
                                hayReembolsos ? "border-critico/30 bg-white" : "border-linea bg-white"
                            }`}
                        >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="inline-flex items-center gap-1.5 font-headline text-base font-bold text-indigo">
                                    <CreditCard className="size-4 text-cochinilla" aria-hidden />
                                    <span>Pagos y reembolsos</span>
                                </p>
                                {hayReembolsos ? (
                                    <span className="cifra inline-flex items-center rounded-full border border-critico/25 bg-critico-tint px-3 py-0.5 text-xs font-bold text-critico-ink">
                                        {detalleReserva.reembolsos.length}{" "}
                                        {detalleReserva.reembolsos.length === 1
                                            ? "baja / reembolso registrado"
                                            : "bajas / reembolsos registrados"}
                                        {" · "}
                                        {totalReembolsado > 0
                                            ? `Reintegrado ${formatearMontoUsd(totalReembolsado)}`
                                            : "Sin devolución monetaria"}
                                    </span>
                                ) : null}
                            </div>

                            {detalleReserva.pagos.length === 0 ? (
                                <p className="text-sm text-indigo-2">
                                    No hay transacciones de pago registradas.
                                </p>
                            ) : (
                                <ul
                                    className={`grid gap-2 ${
                                        detalleReserva.pagos.length > 1 ? "sm:grid-cols-2" : ""
                                    }`}
                                >
                                    {detalleReserva.pagos.map((pago, idx) => (
                                        <li
                                            key={pago.idpago ?? idx}
                                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-linea bg-algodon/75 px-3.5 py-2.5"
                                        >
                                            <p className="cifra text-sm font-bold text-indigo">
                                                {formatearMontoUsd(pago.monto)} ·{" "}
                                                {etiquetaMedioPago(pago.medioPago)}
                                            </p>
                                            <p className="cifra text-xs text-indigo-2">
                                                Pago N° {pago.nrotransaccion} ·{" "}
                                                {formatearFechaUtcCorta(pago.fechahora)}
                                            </p>
                                        </li>
                                    ))}
                                </ul>
                            )}

                            {hayReembolsos ? (
                                <div className="space-y-2.5 border-t border-critico/20 pt-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <p className="text-xs font-extrabold uppercase tracking-wider text-critico">
                                            Detalle de reembolsos y bajas
                                        </p>
                                        <p className="cifra text-xs font-semibold text-indigo-2">
                                            Saldo neto vigente:{" "}
                                            <span className="font-bold text-indigo">
                                                {formatearMontoUsd(saldoNeto)}
                                            </span>
                                        </p>
                                    </div>

                                    <div
                                        className={`grid gap-2.5 ${
                                            detalleReserva.reembolsos.length > 1 ? "sm:grid-cols-2" : ""
                                        }`}
                                    >
                                        {detalleReserva.reembolsos.map((reemb) => {
                                            const { encabezado, detalle } = separarMotivoReembolso(
                                                reemb.motivo,
                                            );
                                            return (
                                                <div
                                                    key={reemb.idreembolso}
                                                    className="space-y-1.5 rounded-xl border border-critico/25 border-l-4 border-l-critico bg-critico-tint/55 p-3"
                                                >
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <span className="cifra text-sm font-bold text-critico-ink">
                                                            Reintegro:{" "}
                                                            {formatearMontoUsd(reemb.montoReembolsado)}
                                                        </span>
                                                        {reemb.fechaReembolso ? (
                                                            <span className="cifra text-[11px] font-medium text-indigo-2">
                                                                {formatearFechaUtcCorta(
                                                                    reemb.fechaReembolso,
                                                                )}
                                                            </span>
                                                        ) : null}
                                                    </div>

                                                    {encabezado ? (
                                                        <p className="text-xs font-bold text-indigo">
                                                            {encabezado}
                                                        </p>
                                                    ) : null}

                                                    {detalle ? (
                                                        <p className="text-xs text-indigo">
                                                            <span className="font-semibold text-indigo-2">
                                                                Motivo:{" "}
                                                            </span>
                                                            {detalle}
                                                        </p>
                                                    ) : null}

                                                    {reemb.condicionAplicada ? (
                                                        <p className="text-[11px] text-indigo-2">
                                                            {reemb.condicionAplicada}
                                                        </p>
                                                    ) : null}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            ) : null}
                        </div>
                    </>
                )}
            </div>

            <div className="mt-6 flex flex-wrap justify-end gap-3 border-t border-linea pt-4">
                {onCancelar && detalleReserva && reservaAdmiteCancelacion(detalleReserva) ? (
                    <button
                        type="button"
                        onClick={() => {
                            onCerrar();
                            onCancelar(detalleReserva.idreserva);
                        }}
                        className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full border-2 border-critico/35 bg-critico-tint px-5 py-2 text-sm font-bold text-critico-ink transition hover:border-critico hover:bg-critico hover:text-white"
                    >
                        Solicitar cancelación
                    </button>
                ) : null}
                <button
                    type="button"
                    onClick={() => onCerrar()}
                    className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full bg-indigo px-6 py-2 text-sm font-bold text-white transition hover:bg-indigo-hover"
                >
                    Entendido
                </button>
            </div>

            {pasajeroEnBaja ? (
                <ModalBajaPasajero
                    idreserva={idreserva}
                    idpasajero={pasajeroEnBaja.idpasajero}
                    nombrePasajero={pasajeroEnBaja.nombreCompleto}
                    onCerrar={() => setPasajeroEnBaja(null)}
                    onExito={(mensaje) => {
                        setPasajeroEnBaja(null);
                        setAvisoBaja(mensaje);
                    }}
                />
            ) : null}
        </Modal>
    );
}

export default ModalDetalleReserva;
