import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Alerta from "./Alerta";
import Boton from "./Boton";
import DialogoConfirmacion from "./DialogoConfirmacion";
import EstadoListado from "./EstadoListado";
import Modal from "./Modal";
import {
    esquemaCancelarReserva,
    formatearMontoUsd,
    useConfirmarCancelacionReserva,
    useLiquidacionCancelacion,
    type DatosCancelarReservaForm,
    type ResultadoCancelacionReserva,
} from "../services/clientePortalService";

type Props = {
    idreserva: number;
    onCerrar: () => void;
    onCancelada: (resultado: ResultadoCancelacionReserva, mensaje: string) => void;
    /** A quién le llega la constancia, para el texto de la confirmación final */
    destinatarioConstancia?: string;
};

/** CU-32: cancelar la reserva completa en 2 pasos (liquidación previa y confirmación final). Lo usan el cliente y el administrador. */
function ModalCancelarReserva({ idreserva, onCerrar, onCancelada, destinatarioConstancia = "a tu correo electrónico" }: Props) {
    const [confirmacionFinalAbierta, setConfirmacionFinalAbierta] = useState(false);
    const {
        data: liquidacionCancelacion,
        isLoading: cargandoLiquidacion,
        isError: errorLiquidacion,
        error: objErrorLiquidacion,
    } = useLiquidacionCancelacion(idreserva);
    const confirmarCancelacionMutacion = useConfirmarCancelacionReserva();
    const {
        register,
        handleSubmit,
        getValues,
        formState: { errors: erroresCancelacion },
    } = useForm<DatosCancelarReservaForm>({
        resolver: zodResolver(esquemaCancelarReserva),
        defaultValues: { motivo: "" },
    });

    function cerrar() {
        if (confirmarCancelacionMutacion.isPending) return;
        onCerrar();
    }

    function pasarAConfirmacionFinal() {
        confirmarCancelacionMutacion.reset();
        setConfirmacionFinalAbierta(true);
    }

    function ejecutarCancelacionConfirmada() {
        const motivo = getValues("motivo")?.trim();
        confirmarCancelacionMutacion.mutate(
            { idreserva, motivo: motivo || undefined },
            {
                onSuccess: (respuesta) => onCancelada(respuesta.data, respuesta.mensaje),
                onError: () => setConfirmacionFinalAbierta(false),
            },
        );
    }

    return (
        <>
        {!confirmacionFinalAbierta ? (
            <Modal
                onCerrar={cerrar}
                etiquetaId="modal-liquidacion-titulo"
                className="p-6"
            >
                <div className="border-b border-borde pb-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-peligro">
                        Cancelar reserva
                    </p>
                    <h2
                        id="modal-liquidacion-titulo"
                        className="mt-1 text-xl font-bold text-navegacion"
                    >
                        Resumen de liquidación previa
                    </h2>
                    <p className="mt-1 text-xs text-texto-suave">
                        Revisá las condiciones de reintegro antes de confirmar la cancelación definitiva.
                    </p>
                </div>

                <div className="mt-5 space-y-4">
                    {cargandoLiquidacion ? (
                        <EstadoListado estado="cargando" />
                    ) : errorLiquidacion || !liquidacionCancelacion ? (
                        <Alerta tipo="error" titulo="No es posible cancelar esta reserva">
                            {objErrorLiquidacion instanceof Error
                                ? objErrorLiquidacion.message
                                : "No se pudo obtener la liquidación de cancelación."}
                        </Alerta>
                    ) : (
                        <form
                            id="form-cancelar-reserva"
                            onSubmit={handleSubmit(pasarAConfirmacionFinal)}
                            noValidate
                            className="space-y-4"
                        >
                            {liquidacionCancelacion.advertencia ? (
                                <Alerta
                                    tipo="advertencia"
                                    titulo="Permisos ya emitidos ante la autoridad"
                                >
                                    {liquidacionCancelacion.advertencia}
                                </Alerta>
                            ) : liquidacionCancelacion.montoAReintegrar <
                              liquidacionCancelacion.importeAbonado ? (
                                <Alerta tipo="advertencia" titulo="No corresponde reintegro">
                                    {liquidacionCancelacion.condicionAplicada}. Los cupos volverán a estar disponibles.
                                </Alerta>
                            ) : (
                                <Alerta tipo="informacion" titulo="Reintegro del 100% disponible">
                                    Los permisos aún no fueron emitidos. Corresponde el reintegro total de lo abonado y los cupos volverán a estar disponibles.
                                </Alerta>
                            )}

                            <div className="grid gap-3 rounded-control border border-borde bg-fondo/50 p-4 text-xs sm:grid-cols-2">
                                <div>
                                    <p className="font-semibold text-texto-suave">Localizador</p>
                                    <p className="mt-0.5 font-mono text-sm font-bold text-navegacion">
                                        {liquidacionCancelacion.nroReserva}
                                    </p>
                                </div>
                                <div>
                                    <p className="font-semibold text-texto-suave">Importe abonado</p>
                                    <p className="mt-0.5 text-sm font-bold text-texto">
                                        {formatearMontoUsd(liquidacionCancelacion.importeAbonado)}
                                    </p>
                                </div>
                                <div>
                                    <p className="font-semibold text-texto-suave">Monto a reintegrar</p>
                                    <p className="mt-0.5 text-sm font-bold text-marca-oscura">
                                        {formatearMontoUsd(liquidacionCancelacion.montoAReintegrar)}
                                    </p>
                                </div>
                                <div>
                                    <p className="font-semibold text-texto-suave">
                                        Permisos emitidos / Cupos
                                    </p>
                                    <p className="mt-0.5 font-semibold text-texto">
                                        {liquidacionCancelacion.permisosEmitidos
                                            ? "Emitidos · No vuelven a la venta"
                                            : "No emitidos · Vuelven a la venta"}
                                    </p>
                                </div>
                            </div>

                            <div>
                                <label
                                    htmlFor="motivo-cancelacion"
                                    className="mb-1.5 block text-xs font-semibold text-texto"
                                >
                                    Motivo de cancelación (opcional, máx. 300 caracteres)
                                </label>
                                <textarea
                                    id="motivo-cancelacion"
                                    rows={3}
                                    placeholder="Ej.: Cambio de fechas del viaje o imprevisto personal"
                                    {...register("motivo")}
                                    className="w-full rounded-control border border-borde bg-white p-3 text-xs text-texto outline-none focus:border-marca focus:ring-2 focus:ring-marca/20"
                                />
                                {erroresCancelacion.motivo ? (
                                    <p role="alert" className="mt-1 text-xs text-peligro">
                                        {erroresCancelacion.motivo.message}
                                    </p>
                                ) : null}
                            </div>
                        </form>
                    )}

                    {confirmarCancelacionMutacion.isError ? (
                        <Alerta tipo="error">
                            {confirmarCancelacionMutacion.error.message}
                        </Alerta>
                    ) : null}
                </div>

                <div className="mt-6 flex justify-end gap-3 border-t border-borde pt-4">
                    <Boton variante="secundario" onClick={cerrar}>
                        Volver sin cancelar
                    </Boton>
                    {liquidacionCancelacion ? (
                        <Boton
                            type="submit"
                            form="form-cancelar-reserva"
                            variante="peligro"
                        >
                            Continuar con la cancelación
                        </Boton>
                    ) : null}
                </div>
            </Modal>
        ) : null}

        {/* DIÁLOGO DE CONFIRMACIÓN FINAL REUTILIZANDO DialogoConfirmacion.tsx (CU-32 PASO 2) */}
        <DialogoConfirmacion
            abierto={
                confirmacionFinalAbierta &&
                Boolean(liquidacionCancelacion)
            }
            titulo={`¿Confirmás la cancelación de la reserva ${liquidacionCancelacion?.nroReserva ?? ""}?`}
            descripcion={`Esta operación es irreversible. Se asentará la baja de la reserva con un reintegro de ${formatearMontoUsd(liquidacionCancelacion?.montoAReintegrar ?? 0)} y se enviará la constancia ${destinatarioConstancia}.`}
            textoConfirmar="Sí, cancelar reserva"
            textoCancelar="Volver atrás"
            cargando={confirmarCancelacionMutacion.isPending}
            onConfirmar={ejecutarCancelacionConfirmada}
            onCancelar={() => setConfirmacionFinalAbierta(false)}
        />
        </>
    );
}

export default ModalCancelarReserva;
