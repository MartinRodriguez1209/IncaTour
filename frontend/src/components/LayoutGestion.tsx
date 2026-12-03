import { Suspense, useEffect, type ReactNode } from "react";
import EstadoListado from "./EstadoListado";
import BarraLateral from "./BarraLateral";
import LimiteDeError from "./LimiteDeError";

type LayoutGestionProps = {
    seccion: string;
    children: ReactNode;
};

function LayoutGestion({ seccion, children }: LayoutGestionProps) {
    useEffect(() => {
        document.title = `${seccion} · Gestión IncaTour`;
    }, [seccion]);

    return (
        <div className="flex min-h-screen flex-col bg-fondo md:flex-row">
            <BarraLateral seccionActiva={seccion} />
            <div className="flex min-w-0 flex-1 flex-col">
                <main className="p-8"><LimiteDeError><Suspense fallback={<EstadoListado estado="cargando" />}>{children}</Suspense></LimiteDeError></main>
            </div>
        </div>
    );
}

export default LayoutGestion;
