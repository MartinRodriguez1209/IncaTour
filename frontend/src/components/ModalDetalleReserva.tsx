import { useState } from "react";
import { X } from "lucide-react";
import Alerta from "./Alerta";
import Boton from "./Boton";
import EstadoListado from "./EstadoListado";
import Modal from "./Modal";
import ModalBajaPasajero from "./ModalBajaPasajero";
import {
    estilosEstadoReserva,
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
        <Modal onCerrar={onCerrar} etiquetaId="modal-detalle-reserva-titulo" tamano="lg" className="p-6">
            <div className="flex items-start justify-between gap-4 border-b border-borde pb-4">
                <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-marca">
                        Detalle de reserva
                    </p>
                    <h2
                        id="modal-detalle-reserva-titulo"
                        className="text-xl font-bold text-navegacion"
                    >
                        {detalleReserva
                            ? `Reserva ${detalleReserva.nroReserva}`
                            : "Reserva"}
                    </h2>
                </div>
                <button
                    type="button"
                    onClick={() => onCerrar()}
                    className="inline-flex items-center gap-1 rounded-control border border-borde px-2.5 py-1 text-xs font-semibold text-texto-suave hover:bg-fondo"
                >
                    <X className="h-3.5 w-3.5 shrink-0" aria-hidden /> Cerrar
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
                        {avisoBaja ? (
                            <Alerta tipo="exito">{avisoBaja}</Alerta>
                        ) : null}

                        {/* RESUMEN GENERAL */}
                        <div
                            className={`grid gap-3 rounded-control border border-borde bg-fondo/50 p-4 ${
                                hayReembolsos ? "sm:grid-cols-6" : "sm:grid-cols-5"
                            }`}
                        >
                            <div>
                                <p className="text-[11px] font-semibold uppercase text-texto-suave">
                                    Estado reserva
                                </p>
                                <span
                                    className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${estilosEstadoReserva(
                                        detalleReserva.estado,
                                    )}`}
                                >
                                    {etiquetaEstadoReserva(
                                        detalleReserva.estado,
                                    )}
                                </span>
                            </div>
                            <div>
                                <p className="text-[11px] font-semibold uppercase text-texto-suave">
                                    Alojamiento
                                </p>
                                <p className="mt-1 text-xs font-bold text-navegacion">
                                    {textoAlojamiento(detalleReserva.estadoAlojamiento, detalleReserva.estado)}
                                </p>
                            </div>
                            <div>
                                <p className="text-[11px] font-semibold uppercase text-texto-suave">
                                    Pasajeros
                                </p>
                                <p className="mt-1 text-sm font-bold text-navegacion">
                                    {detalleReserva.cantidadPasajeros}
                                </p>
                            </div>
                            <div>
                                <p className="text-[11px] font-semibold uppercase text-texto-suave">
                                    {hayReembolsos ? "Saldo neto" : "Precio congelado"}
                                </p>
                                <p className="mt-1 text-sm font-bold text-marca-oscura">
                                    {formatearMontoUsd(
                                        hayReembolsos ? saldoNeto : detalleReserva.precioCongelado,
                                    )}
                                </p>
                            </div>
                            <div>
                                <p className="text-[11px] font-semibold uppercase text-texto-suave">
                                    Total abonado
                                </p>
                                <p className="mt-1 text-sm font-bold text-exito">
                                    {formatearMontoUsd(
                                        detalleReserva.pagado,
                                    )}
                                </p>
                            </div>
                            {hayReembolsos ? (
                                <div>
                                    <p className="text-[11px] font-semibold uppercase text-peligro">
                                        Reintegrado
                                    </p>
                                    <p className="mt-1 text-sm font-bold text-peligro">
                                        {totalReembolsado > 0
                                            ? `−${formatearMontoUsd(totalReembolsado)}`
                                            : formatearMontoUsd(0)}
                                    </p>
                                </div>
                            ) : null}
                        </div>

                        {/* PAQUETE, SALIDA E ITINERARIO */}
                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="rounded-control border border-borde p-4 text-xs space-y-1.5">
                                <p className="font-bold uppercase tracking-wide text-navegacion">
                                    Paquete y salida
                                </p>
                                <p>
                                    <strong>Paquete:</strong>{" "}
                                    {
                                        detalleReserva.paquete
                                            .nombrePaquete
                                    }
                                </p>
                                <p>
                                    <strong>Salida:</strong>{" "}
                                    {etiquetaEstadoSalidaCliente(
                                        detalleReserva.salida
                                            .estado,
                                    )}
                                </p>
                                <p>
                                    <strong>Fechas:</strong>{" "}
                                    {formatearRangoFechasUtc(
                                        detalleReserva.salida
                                            .fechaInicio,
                                        detalleReserva.salida
                                            .fechaFin,
                                    )}
                                </p>
                                <p>
                                    <strong>Titular:</strong>{" "}
                                    {detalleReserva.titular.nombre}{" "}
                                    {
                                        detalleReserva.titular
                                            .apellido
                                    }{" "}
                                    ({detalleReserva.titular.email})
                                </p>
                                {detalleReserva.condicionesComerciales ? (
                                    <p className="pt-1 text-texto-suave">
                                        {
                                            detalleReserva.condicionesComerciales
                                        }
                                    </p>
                                ) : null}
                            </div>

                            <div className="rounded-control border border-borde p-4 text-xs space-y-2">
                                <p className="font-bold uppercase tracking-wide text-navegacion">
                                    Itinerario:{" "}
                                    {
                                        detalleReserva.itinerario
                                            .nombreCircuito
                                    }{" "}
                                    (
                                    {
                                        detalleReserva.itinerario
                                            .duracionDias
                                    }{" "}
                                    días)
                                </p>
                                {detalleReserva.itinerario.etapas
                                    .length === 0 ? (
                                    <p className="text-texto-suave">
                                        Sin etapas registradas.
                                    </p>
                                ) : (
                                    <ul className="space-y-1.5">
                                        {detalleReserva.itinerario.etapas.map(
                                            (etapa) => (
                                                <li
                                                    key={
                                                        etapa.numeroOrden
                                                    }
                                                    className="rounded border border-borde bg-fondo/40 p-2"
                                                >
                                                    <p className="font-semibold text-navegacion">
                                                        Día{" "}
                                                        {
                                                            etapa.numeroOrden
                                                        }
                                                        :{" "}
                                                        {
                                                            etapa.puntoInicio
                                                        }{" "}
                                                        →{" "}
                                                        {
                                                            etapa.puntoFin
                                                        }
                                                    </p>
                                                    {etapa.campamentoPrevisto ? (
                                                        <p className="text-xs text-texto-suave">
                                                            Campamento:{" "}
                                                            {
                                                                etapa.campamentoPrevisto
                                                            }
                                                        </p>
                                                    ) : null}
                                                </li>
                                            ),
                                        )}
                                    </ul>
                                )}
                            </div>
                        </div>

                        {/* NÓMINA DE PASAJEROS Y PERMISOS */}
                        <div className="rounded-control border border-borde p-4 text-xs space-y-2">
                            <p className="font-bold uppercase tracking-wide text-navegacion">
                                Pasajeros y permisos ante la
                                autoridad ({detalleReserva.pasajeros.length})
                            </p>
                            <div className="grid gap-2 sm:grid-cols-2">
                                {detalleReserva.pasajeros.map(
                                    (pasajero) => {
                                        const permiso =
                                            detalleReserva.permisos.find(
                                                (perm) =>
                                                    perm.idpasajero ===
                                                    pasajero.idpasajero,
                                            );
                                        return (
                                            <div
                                                key={
                                                    pasajero.idpasajero
                                                }
                                                className="flex flex-wrap items-center justify-between gap-2 rounded border border-borde bg-fondo/30 p-2.5"
                                            >
                                                <div>
                                                    <p className="font-bold text-navegacion">
                                                        {
                                                            pasajero.nombreCompleto
                                                        }
                                                    </p>
                                                    <p className="text-xs text-texto-suave">
                                                        Pasaporte:{" "}
                                                        <span className="font-mono">
                                                            {
                                                                pasajero.nroPasaporte
                                                            }
                                                        </span>{" "}
                                                        ·{" "}
                                                        {
                                                            pasajero.nacionalidad
                                                        }
                                                    </p>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <span className="rounded-full bg-marca-suave px-2 py-0.5 text-xs font-bold text-marca-oscura">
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
                                                            className="cursor-pointer rounded-control border border-peligro/30 bg-white px-2.5 py-1 text-xs font-semibold text-peligro transition hover:bg-peligro/10"
                                                        >
                                                            Dar de baja
                                                        </button>
                                                    ) : null}
                                                </div>
                                            </div>
                                        );
                                    },
                                )}
                            </div>
                        </div>

                        {/* PAGOS Y REEMBOLSOS (ANCHO COMPLETO) */}
                        <div
                            className={`rounded-control border p-4 text-xs space-y-3 ${
                                hayReembolsos ? "border-peligro/35 bg-white" : "border-borde"
                            }`}
                        >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="font-bold uppercase tracking-wide text-navegacion">
                                    Pagos y reembolsos
                                </p>
                                {hayReembolsos ? (
                                    <span className="inline-flex items-center rounded-full border border-peligro/30 bg-peligro/10 px-2.5 py-0.5 text-xs font-bold text-peligro">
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
                                <p className="text-texto-suave">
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
                                            className="flex flex-wrap items-center justify-between gap-2 rounded border border-borde bg-fondo/30 px-3 py-2.5"
                                        >
                                            <p className="font-semibold text-navegacion">
                                                {formatearMontoUsd(pago.monto)} · {etiquetaMedioPago(pago.medioPago)}
                                            </p>
                                            <p className="text-xs text-texto-suave">
                                                Pago N° {pago.nrotransaccion} · {formatearFechaUtcCorta(pago.fechahora)}
                                            </p>
                                        </li>
                                    ))}
                                </ul>
                            )}

                            {hayReembolsos ? (
                                <div className="border-t border-peligro/20 pt-3 space-y-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <p className="text-xs font-bold uppercase tracking-wide text-peligro">
                                            Detalle de reembolsos y bajas
                                        </p>
                                        <p className="text-xs font-semibold text-texto-suave">
                                            Saldo neto vigente:{" "}
                                            <span className="font-bold text-navegacion">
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
                                            const { encabezado, detalle } = separarMotivoReembolso(reemb.motivo);
                                            return (
                                                <div
                                                    key={reemb.idreembolso}
                                                    className="rounded border border-peligro/30 border-l-4 border-l-peligro bg-peligro/5 p-3 space-y-1.5"
                                                >
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <span className="text-sm font-bold text-peligro">
                                                            Reintegro: {formatearMontoUsd(reemb.montoReembolsado)}
                                                        </span>
                                                        {reemb.fechaReembolso ? (
                                                            <span className="text-[11px] font-medium text-texto-suave">
                                                                {formatearFechaUtcCorta(reemb.fechaReembolso)}
                                                            </span>
                                                        ) : null}
                                                    </div>

                                                    {encabezado ? (
                                                        <p className="text-xs font-bold text-navegacion">
                                                            {encabezado}
                                                        </p>
                                                    ) : null}

                                                    {detalle ? (
                                                        <p className="text-xs text-texto">
                                                            <span className="font-semibold text-texto-suave">
                                                                Motivo:{" "}
                                                            </span>
                                                            {detalle}
                                                        </p>
                                                    ) : null}

                                                    {reemb.condicionAplicada ? (
                                                        <p className="text-[11px] text-texto-suave">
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

            <div className="mt-6 flex flex-wrap justify-end gap-3 border-t border-borde pt-4">
                {onCancelar && detalleReserva &&
                reservaAdmiteCancelacion(detalleReserva) ? (
                    <Boton
                        variante="peligro"
                        onClick={() => {
                            onCerrar();
                            onCancelar(detalleReserva.idreserva);
                        }}
                    >
                        Solicitar cancelación
                    </Boton>
                ) : null}
                <Boton onClick={() => onCerrar()}>
                    Entendido
                </Boton>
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
