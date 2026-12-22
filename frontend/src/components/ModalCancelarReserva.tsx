import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import Alerta from "./Alerta";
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
function ModalCancelarReserva({
    idreserva,
    onCerrar,
    onCancelada,
    destinatarioConstancia = "a tu correo electrónico",
}: Props) {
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
                    className="portal-moderna p-5 sm:p-7 md:rounded-3xl"
                >
                    <div className="border-b border-linea pb-4">
                        <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-critico">
                            Cancelar reserva
                        </p>
                        <h2
                            id="modal-liquidacion-titulo"
                            className="mt-1 font-headline text-2xl font-bold text-indigo"
                        >
                            Resumen de liquidación previa
                        </h2>
                        <p className="mt-1 text-sm text-indigo-2">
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
                                        {liquidacionCancelacion.condicionAplicada}. Los cupos volverán a estar
                                        disponibles.
                                    </Alerta>
                                ) : (
                                    <Alerta tipo="informacion" titulo="Reintegro del 100% disponible">
                                        Los permisos aún no fueron emitidos. Corresponde el reintegro total de lo
                                        abonado y los cupos volverán a estar disponibles.
                                    </Alerta>
                                )}

                                <div className="grid gap-3 rounded-2xl border border-linea bg-algodon p-4 text-xs sm:grid-cols-2">
                                    <div>
                                        <p className="font-bold uppercase tracking-wider text-indigo-2">
                                            Localizador
                                        </p>
                                        <p className="cifra mt-1 text-base font-bold text-indigo">
                                            {liquidacionCancelacion.nroReserva}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="font-bold uppercase tracking-wider text-indigo-2">
                                            Importe abonado
                                        </p>
                                        <p className="cifra mt-1 text-base font-bold text-indigo">
                                            {formatearMontoUsd(liquidacionCancelacion.importeAbonado)}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="font-bold uppercase tracking-wider text-indigo-2">
                                            Monto a reintegrar
                                        </p>
                                        <p className="cifra mt-1 text-base font-bold text-chilca">
                                            {formatearMontoUsd(liquidacionCancelacion.montoAReintegrar)}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="font-bold uppercase tracking-wider text-indigo-2">
                                            Permisos emitidos / Cupos
                                        </p>
                                        <p className="mt-1 text-xs font-bold text-indigo">
                                            {liquidacionCancelacion.permisosEmitidos
                                                ? "Emitidos · No vuelven a la venta"
                                                : "No emitidos · Vuelven a la venta"}
                                        </p>
                                    </div>
                                </div>

                                <div>
                                    <label
                                        htmlFor="motivo-cancelacion"
                                        className="mb-1.5 block text-xs font-bold text-indigo"
                                    >
                                        Motivo de cancelación (opcional, máx. 300 caracteres)
                                    </label>
                                    <textarea
                                        id="motivo-cancelacion"
                                        rows={3}
                                        placeholder="Ej.: Cambio de fechas del viaje o imprevisto personal"
                                        {...register("motivo")}
                                        className="w-full rounded-2xl border border-piedra-borde/55 bg-algodon p-3.5 text-sm text-indigo outline-none transition focus:border-indigo focus:bg-white focus:ring-2 focus:ring-indigo/15"
                                    />
                                    {erroresCancelacion.motivo ? (
                                        <p role="alert" className="mt-1 text-xs font-semibold text-critico">
                                            {erroresCancelacion.motivo.message}
                                        </p>
                                    ) : null}
                                </div>
                            </form>
                        )}

                        {confirmarCancelacionMutacion.isError ? (
                            <Alerta tipo="error">{confirmarCancelacionMutacion.error.message}</Alerta>
                        ) : null}
                    </div>

                    <div className="mt-6 flex flex-wrap justify-end gap-3 border-t border-linea pt-4">
                        <button
                            type="button"
                            onClick={cerrar}
                            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full border-2 border-indigo bg-white px-5 py-2 text-sm font-bold text-indigo transition hover:bg-indigo-claro"
                        >
                            Volver sin cancelar
                        </button>
                        {liquidacionCancelacion ? (
                            <button
                                type="submit"
                                form="form-cancelar-reserva"
                                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full bg-cochinilla px-5 py-2 text-sm font-bold text-white transition hover:bg-cochinilla-hover"
                            >
                                Continuar con la cancelación
                            </button>
                        ) : null}
                    </div>
                </Modal>
            ) : null}

            {/* DIÁLOGO DE CONFIRMACIÓN FINAL REUTILIZANDO DialogoConfirmacion.tsx (CU-32 PASO 2) */}
            <DialogoConfirmacion
                abierto={confirmacionFinalAbierta && Boolean(liquidacionCancelacion)}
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
