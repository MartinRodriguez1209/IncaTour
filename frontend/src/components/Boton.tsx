import type { ButtonHTMLAttributes } from "react";

type BotonVariante = "principal" | "secundario" | "peligro" | "peligroSuave" | "fantasma";

type BotonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
    variante?: BotonVariante;
    cargando?: boolean;
};

const estilosPorVariante: Record<BotonVariante, string> = {
    principal:
        "bg-primario text-white hover:bg-marca-oscura focus-visible:outline-marca",
    secundario:
        "border border-borde bg-white text-texto hover:bg-fondo focus-visible:outline-marca admin:border-indigo admin:text-indigo admin:hover:bg-indigo-claro",
    peligro:
        "bg-peligro text-white hover:bg-peligro/90 focus-visible:outline-peligro",
    peligroSuave:
        "bg-transparent text-peligro shadow-none hover:bg-peligro/10 focus-visible:outline-peligro",
    fantasma:
        "bg-transparent text-texto shadow-none hover:bg-fondo focus-visible:outline-marca",
};

function Boton({
    variante = "principal",
    cargando = false,
    children,
    disabled,
    className = "",
    ...props
}: BotonProps) {
    return (
        <button
            type="button"
            aria-busy={cargando}
            disabled={disabled || cargando}
            className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-control px-4 py-2 text-sm font-semibold shadow-sm transition-colors admin:rounded-full admin:font-bold admin:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${estilosPorVariante[variante]} ${className}`}
            {...props}
        >
            {cargando ? "Procesando..." : children}
        </button>
    );
}

/** Acción dentro de una fila de tabla: mismo tamaño en todas; llena solo si es lo pendiente de esa fila (en rojo si todavía no se puede) */
export function BotonFila({
    destacado = false,
    bloqueado = false,
    className = "",
    ...props
}: Omit<BotonProps, "variante"> & { destacado?: boolean; bloqueado?: boolean }) {
    return (
        <Boton
            variante={bloqueado ? "peligro" : destacado ? "principal" : "secundario"}
            className={`px-2.5 py-1.5 text-xs whitespace-nowrap shadow-none ${className}`}
            {...props}
        />
    );
}

export default Boton;
