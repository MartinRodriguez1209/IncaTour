import { useState } from "react";
import { Play, WifiOff } from "lucide-react";
import Alerta from "../../components/Alerta";
import DialogoConfirmacion from "../../components/DialogoConfirmacion";
import { formatearFechaSalida, puedeIniciarSalida, useIniciarSalida } from "../../services/guiaService";

type IniciarSalidaProps = {
    salida: { idsalida: number; nroSalida: string; estado: string; fechaInicio?: string } | null;
    /** Texto que explica por qué hace falta iniciarla en esta vista */
    motivo?: string;
};

// CU-49: la salida empieza cuando el guía dice que el grupo partió, no con el primer avance.
export function IniciarSalida({ salida, motivo }: IniciarSalidaProps) {
    const [confirmando, setConfirmando] = useState(false);
    const iniciar = useIniciarSalida();

    if (!salida || (salida.estado !== "PUBLICADA" && salida.estado !== "CERRADA")) return null;

    if (salida.estado === "PUBLICADA") {
        return (
            <div className="rounded-2xl border border-linea bg-indigo-claro/80 p-4 text-sm text-indigo">
                <p className="font-semibold">
                    La salida todavía no está confirmada por la agencia. Podrás iniciarla una vez que se confirme y se emitan los permisos.
                </p>
            </div>
        );
    }

    if (!puedeIniciarSalida(salida)) {
        return (
            <div className="rounded-2xl border border-espera/30 bg-espera-tint p-4 text-sm text-espera">
                <p className="font-semibold">
                    {motivo ? `${motivo} ` : ""}La salida se puede iniciar desde el{" "}
                    <span className="cifra font-bold">{formatearFechaSalida(salida.fechaInicio)}</span>.
                </p>
            </div>
        );
    }

    const error = iniciar.error instanceof Error ? iniciar.error.message : null;
    const enLinea = typeof navigator !== "undefined" ? navigator.onLine : true;

    return (
        <div className="space-y-3.5 rounded-3xl border-2 border-indigo bg-white p-5 shadow-[0_10px_26px_rgba(35,40,80,0.06)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center rounded-full border border-espera/25 bg-espera-tint px-3 py-0.5 text-xs font-bold text-espera">
                    Confirmada · Lista para partir
                </span>
                <span className="cifra text-xs font-bold text-indigo-2">{salida.nroSalida}</span>
            </div>

            <p className="text-sm leading-relaxed text-indigo-2">
                {motivo ? `${motivo} ` : ""}Iniciala cuando el grupo parta hacia el primer tramo del sendero.
            </p>

            {error ? <Alerta tipo="error">{error}</Alerta> : null}

            <button
                type="button"
                onClick={() => setConfirmando(true)}
                disabled={!enLinea || iniciar.isPending}
                title={enLinea ? undefined : "Sin conexión: iniciar la salida necesita señal"}
                className="inline-flex min-h-[50px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-cochinilla px-6 py-3 text-base font-bold text-white shadow-sm transition hover:bg-cochinilla-hover disabled:cursor-not-allowed disabled:opacity-55"
            >
                <Play className="size-4 fill-current" aria-hidden />
                <span>{iniciar.isPending ? "Iniciando salida…" : "Iniciar salida"}</span>
            </button>

            {!enLinea ? (
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-espera">
                    <WifiOff className="size-3.5 shrink-0" aria-hidden />
                    <span>Sin conexión: iniciar la salida necesita señal.</span>
                </p>
            ) : null}

            <DialogoConfirmacion
                abierto={confirmando}
                titulo={`¿Iniciar la salida ${salida.nroSalida}?`}
                descripcion="Se registra ahora como la hora de partida del grupo y no se puede deshacer."
                textoConfirmar="Sí, iniciar"
                textoCancelar="Todavía no"
                cargando={iniciar.isPending}
                onConfirmar={() =>
                    iniciar.mutate(salida.idsalida, {
                        onSettled: () => setConfirmando(false),
                    })
                }
                onCancelar={() => setConfirmando(false)}
            />
        </div>
    );
}
