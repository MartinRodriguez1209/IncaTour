import { useId, useState, type FormEvent } from "react";
import Alerta from "./Alerta";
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
            className="portal-moderna p-5 sm:p-7 md:rounded-3xl"
        >
            <div className="border-b border-linea pb-4">
                <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-critico">
                    Baja de pasajero
                </p>
                <h2
                    id={tituloId}
                    className="mt-1 font-headline text-2xl font-bold text-indigo"
                >
                    Dar de baja a {nombrePasajero}
                </h2>
                <p className="mt-1 text-sm text-indigo-2">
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
                            <button
                                type="button"
                                onClick={manejarCerrar}
                                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full border-2 border-indigo bg-white px-5 py-2 text-sm font-bold text-indigo transition hover:bg-indigo-claro"
                            >
                                Volver
                            </button>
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

                        <div className="grid gap-3 rounded-2xl border border-linea bg-algodon p-4 text-xs sm:grid-cols-2">
                            <div>
                                <p className="font-bold uppercase tracking-wider text-indigo-2">
                                    Pasajero
                                </p>
                                <p className="mt-1 text-sm font-bold text-indigo">
                                    {liquidacion.pasajero.nombreCompleto}
                                </p>
                                <p className="cifra text-xs text-indigo-2">
                                    Pasaporte {liquidacion.pasajero.nroPasaporte}
                                </p>
                            </div>
                            <div>
                                <p className="font-bold uppercase tracking-wider text-indigo-2">
                                    Grupo resultante
                                </p>
                                <p className="mt-1 text-sm font-bold text-indigo">
                                    {liquidacion.cantidadPasajerosRestantes}{" "}
                                    {liquidacion.cantidadPasajerosRestantes === 1
                                        ? "pasajero sigue viajando"
                                        : "pasajeros siguen viajando"}
                                </p>
                                <p className="cifra text-xs text-indigo-2">
                                    Nuevo total reserva:{" "}
                                    {formatearMontoUsd(liquidacion.nuevoPrecioCongelado)}
                                </p>
                            </div>
                            <div>
                                <p className="font-bold uppercase tracking-wider text-indigo-2">
                                    Importe del pasajero
                                </p>
                                <p className="cifra mt-1 text-base font-bold text-indigo">
                                    {formatearMontoUsd(liquidacion.importePasajero)}
                                </p>
                            </div>
                            <div>
                                <p className="font-bold uppercase tracking-wider text-indigo-2">
                                    Monto a reintegrar
                                </p>
                                <p className="cifra mt-1 text-base font-bold text-chilca">
                                    {formatearMontoUsd(liquidacion.montoAReintegrar)}
                                </p>
                            </div>
                        </div>

                        <label className="grid gap-1.5 text-xs font-bold text-indigo">
                            <span>Motivo (opcional)</span>
                            <textarea
                                rows={2}
                                maxLength={300}
                                value={motivo}
                                onChange={(e) => setMotivo(e.target.value)}
                                placeholder="Ej: Imprevisto laboral o médico"
                                className="rounded-2xl border border-piedra-borde/55 bg-algodon px-3.5 py-2.5 text-sm font-normal text-indigo outline-none transition focus:border-indigo focus:bg-white focus:ring-2 focus:ring-indigo/15"
                            />
                        </label>

                        <div className="flex flex-wrap justify-end gap-3 border-t border-linea pt-4">
                            <button
                                type="button"
                                onClick={manejarCerrar}
                                disabled={confirmarMutacion.isPending}
                                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full border-2 border-indigo bg-white px-5 py-2 text-sm font-bold text-indigo transition hover:bg-indigo-claro disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                Volver
                            </button>
                            <button
                                type="submit"
                                disabled={confirmarMutacion.isPending}
                                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full bg-cochinilla px-5 py-2 text-sm font-bold text-white transition hover:bg-cochinilla-hover disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                {confirmarMutacion.isPending ? "Confirmando…" : "Confirmar baja"}
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </Modal>
    );
}

export default ModalBajaPasajero;
