import { useId, useState, type FormEvent } from "react";
import Alerta from "./Alerta";
import Boton from "./Boton";
import EstadoListado from "./EstadoListado";
import Modal from "./Modal";
import {
    formatearMontoUsd,
    useConfirmarBajaPasajero,
    useLiquidacionBajaPasajero,
} from "../services/clientePortalService";

type Props = {
    idreserva: number;
    idpasajero: number;
    nombrePasajero: string;
    onCerrar: () => void;
    onExito: (mensaje: string) => void;
};

function ModalBajaPasajero({
    idreserva,
    idpasajero,
    nombrePasajero,
    onCerrar,
    onExito,
}: Props) {
    const tituloId = useId();
    const [motivo, setMotivo] = useState("");
    const [errorLocal, setErrorLocal] = useState<string | null>(null);

    const {
        data: liquidacion,
        isLoading: cargando,
        isError: hayError,
        error: objError,
    } = useLiquidacionBajaPasajero(idreserva, idpasajero);

    const confirmarMutacion = useConfirmarBajaPasajero();

    function manejarCerrar() {
        if (confirmarMutacion.isPending) return;
        onCerrar();
    }

    function manejarConfirmar(evento: FormEvent) {
        evento.preventDefault();
        if (confirmarMutacion.isPending || !liquidacion) return;

        const motivoLimpio = motivo.trim();
        if (motivoLimpio.length > 300) {
            setErrorLocal("El motivo debe tener hasta 300 caracteres.");
            return;
        }
        setErrorLocal(null);

        confirmarMutacion.mutate(
            {
                idreserva,
                idpasajero,
                ...(motivoLimpio ? { motivo: motivoLimpio } : {}),
            },
            {
                onSuccess: (res) => {
                    onExito(res.mensaje);
                },
                onError: (err) => {
                    setErrorLocal(
                        err instanceof Error
                            ? err.message
                            : "No se pudo registrar la baja del pasajero.",
                    );
                },
            },
        );
    }

    return (
        <Modal
            onCerrar={manejarCerrar}
            bloqueado={confirmarMutacion.isPending}
            etiquetaId={tituloId}
            className="p-6"
        >
            <div className="border-b border-borde pb-4">
                <p className="text-xs font-bold uppercase tracking-wider text-peligro">
                    Baja de pasajero
                </p>
                <h2
                    id={tituloId}
                    className="mt-1 text-xl font-bold text-navegacion"
                >
                    Dar de baja a {nombrePasajero}
                </h2>
                <p className="mt-1 text-xs text-texto-suave">
                    El resto de los pasajeros mantendrá su reserva confirmada.
                </p>
            </div>

            <div className="mt-5 space-y-4">
                {cargando ? (
                    <EstadoListado estado="cargando" />
                ) : hayError || !liquidacion ? (
                    <div className="space-y-4">
                        <Alerta
                            tipo="error"
                            titulo="No se puede dar de baja al pasajero"
                        >
                            {objError instanceof Error
                                ? objError.message
                                : "No se pudo consultar la liquidación."}
                        </Alerta>
                        <div className="flex justify-end">
                            <Boton variante="secundario" onClick={manejarCerrar}>
                                Volver
                            </Boton>
                        </div>
                    </div>
                ) : (
                    <form onSubmit={manejarConfirmar} className="space-y-4" noValidate>
                        {errorLocal ? (
                            <Alerta tipo="error">{errorLocal}</Alerta>
                        ) : null}

                        {liquidacion.advertencia ? (
                            <Alerta
                                tipo="advertencia"
                                titulo="Permiso nominal ya emitido"
                            >
                                {liquidacion.advertencia}
                            </Alerta>
                        ) : liquidacion.montoAReintegrar <
                          liquidacion.importePasajero ? (
                            <Alerta
                                tipo="advertencia"
                                titulo="Sin reintegro"
                            >
                                {liquidacion.condicionAplicada}.
                                {liquidacion.lugarVuelveALaVenta
                                    ? " Su lugar volverá a estar disponible."
                                    : ""}
                            </Alerta>
                        ) : (
                            <Alerta
                                tipo="informacion"
                                titulo="Reintegro del 100% del pasajero"
                            >
                                {liquidacion.condicionAplicada}.
                                {liquidacion.lugarVuelveALaVenta
                                    ? " Su lugar volverá a estar disponible."
                                    : ""}
                            </Alerta>
                        )}

                        <div className="grid gap-3 rounded-control border border-borde bg-fondo/50 p-4 text-xs sm:grid-cols-2">
                            <div>
                                <p className="font-semibold text-texto-suave">
                                    Pasajero
                                </p>
                                <p className="mt-0.5 text-sm font-bold text-navegacion">
                                    {liquidacion.pasajero.nombreCompleto}
                                </p>
                                <p className="font-mono text-xs text-texto-suave">
                                    Pasaporte {liquidacion.pasajero.nroPasaporte}
                                </p>
                            </div>
                            <div>
                                <p className="font-semibold text-texto-suave">
                                    Grupo resultante
                                </p>
                                <p className="mt-0.5 text-sm font-bold text-texto">
                                    {liquidacion.cantidadPasajerosRestantes}{" "}
                                    {liquidacion.cantidadPasajerosRestantes === 1
                                        ? "pasajero sigue viajando"
                                        : "pasajeros siguen viajando"}
                                </p>
                                <p className="text-xs text-texto-suave">
                                    Nuevo total reserva:{" "}
                                    {formatearMontoUsd(
                                        liquidacion.nuevoPrecioCongelado,
                                    )}
                                </p>
                            </div>
                            <div>
                                <p className="font-semibold text-texto-suave">
                                    Importe del pasajero
                                </p>
                                <p className="mt-0.5 text-sm font-bold text-texto">
                                    {formatearMontoUsd(liquidacion.importePasajero)}
                                </p>
                            </div>
                            <div>
                                <p className="font-semibold text-texto-suave">
                                    Monto a reintegrar
                                </p>
                                <p className="mt-0.5 text-sm font-bold text-exito">
                                    {formatearMontoUsd(
                                        liquidacion.montoAReintegrar,
                                    )}
                                </p>
                            </div>
                        </div>

                        <label className="grid gap-1 text-xs font-semibold text-texto">
                            Motivo (opcional)
                            <textarea
                                rows={2}
                                maxLength={300}
                                value={motivo}
                                onChange={(e) => setMotivo(e.target.value)}
                                placeholder="Ej: Imprevisto laboral o médico"
                                className="rounded-control border border-borde bg-white px-3 py-2 text-sm font-normal text-texto outline-none focus:border-marca focus:ring-2 focus:ring-marca/20"
                            />
                        </label>

                        <div className="flex flex-wrap justify-end gap-2 border-t border-borde pt-4">
                            <Boton
                                type="button"
                                variante="secundario"
                                onClick={manejarCerrar}
                                disabled={confirmarMutacion.isPending}
                            >
                                Volver
                            </Boton>
                            <Boton
                                type="submit"
                                variante="peligro"
                                cargando={confirmarMutacion.isPending}
                            >
                                Confirmar baja
                            </Boton>
                        </div>
                    </form>
                )}
            </div>
        </Modal>
    );
}

export default ModalBajaPasajero;
