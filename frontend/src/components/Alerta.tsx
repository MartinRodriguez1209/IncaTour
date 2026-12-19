import type { ReactNode } from "react";

type AlertaTipo = "informacion" | "exito" | "advertencia" | "error";

type AlertaProps = {
    tipo?: AlertaTipo;
    titulo?: string;
    children: ReactNode;
};

const estilosPorTipo: Record<AlertaTipo, string> = {
    informacion: "border-marca/30 bg-marca-suave text-texto admin:border-linea",
    exito: "border-exito/30 bg-exito/15 text-texto admin:border-chilca/25 admin:bg-chilca-tint",
    advertencia: "border-advertencia/30 bg-advertencia/15 text-texto admin:border-espera/25 admin:bg-espera-tint",
    error: "border-peligro/30 bg-peligro/10 text-texto admin:border-critico/25 admin:bg-critico-tint",
};

function Alerta({
    tipo = "informacion",
    titulo,
    children,
}: AlertaProps) {
    return (
        <div
            role={tipo === "error" ? "alert" : "status"}
            className={`rounded-control border p-4 text-sm admin:text-body-md ${estilosPorTipo[tipo]}`}
        >
            {titulo ? <p className="mb-1 font-semibold admin:font-bold">{titulo}</p> : null}
            <div>{children}</div>
        </div>
    );
}

export default Alerta;
