import { useEffect, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Star } from "lucide-react";
import EstadoListado from "./EstadoListado";
import Paginacion from "./Paginacion";
import { obtenerReseniasPaquete } from "../services/catalogoCompraService";
import { formatearFechaUtcCorta } from "../services/formato";

const ESTRELLAS = [5, 4, 3, 2, 1] as const;

function EstrellasQolle({
    valor,
    tamano = "size-4",
}: {
    valor: number;
    tamano?: string;
}) {
    return (
        <span
            className="inline-flex items-center gap-0.5"
            role="img"
            aria-label={`${valor} de 5 estrellas`}
        >
            {[1, 2, 3, 4, 5].map((n) => (
                <Star
                    key={n}
                    aria-hidden="true"
                    className={`${tamano} ${
                        n <= Math.round(valor)
                            ? "fill-qolle text-qolle"
                            : "text-linea"
                    }`}
                />
            ))}
        </span>
    );
}

/** Todas las reseñas de un paquete con filtro por estrellas; se muestra dentro de la ficha del viaje */
function PanelResenias({
    idpaquete,
    onVolver,
}: {
    idpaquete: number;
    onVolver: () => void;
}) {
    const [estrellas, setEstrellas] = useState<number | null>(null);
    const inicio = useRef<HTMLElement>(null);
    const [pagina, setPagina] = useState(1);

    const { data, isPending, error } = useQuery({
        queryKey: ["resenias-paquete", idpaquete, estrellas, pagina],
        queryFn: () => obtenerReseniasPaquete(idpaquete, estrellas, pagina),
        placeholderData: keepPreviousData,
    });
    const cargado = Boolean(data);
    useEffect(() => {
        if (cargado) inicio.current?.scrollIntoView({ block: "start" });
    }, [cargado]);

    function filtrar(valor: number | null) {
        setEstrellas((actual) => (actual === valor ? null : valor));
        setPagina(1);
    }

    if (isPending) return <EstadoListado estado="cargando" />;
    if (error instanceof Error)
        return <EstadoListado estado="error" mensaje={error.message} />;
    if (!data) return null;

    const { resumen } = data;
    const maximo = Math.max(
        1,
        ...ESTRELLAS.map((n) => resumen.porEstrella[n] ?? 0),
    );
    const totalPaginas = Math.max(1, Math.ceil(data.total / data.porPagina));

    return (
        <section
            ref={inicio}
            className="portal-moderna space-y-6 bg-algodon p-6 md:p-8"
        >
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-linea pb-4">
                <div>
                    <p className="text-xs font-bold tracking-[0.07em] text-cochinilla uppercase">
                        Experiencias reales
                    </p>
                    <h2 className="mt-1 font-headline text-2xl font-extrabold text-indigo md:text-3xl">
                        Reseñas de {data.paquete.nombre}
                    </h2>
                </div>
                <button
                    type="button"
                    onClick={onVolver}
                    className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full border border-linea bg-white px-5 text-sm font-bold text-indigo transition hover:bg-indigo-claro"
                >
                    ← Volver a la ficha
                </button>
            </header>

            <div className="grid gap-6 rounded-3xl border border-linea bg-white p-6 md:grid-cols-[auto_1fr]">
                <div className="flex flex-col items-start justify-center gap-1.5 md:min-w-44 md:border-r md:border-linea md:pr-6">
                    {resumen.promedio !== null ? (
                        <>
                            <p className="cifra font-headline text-5xl font-extrabold text-indigo">
                                {resumen.promedio.toLocaleString("es-AR")}
                            </p>
                            <EstrellasQolle
                                valor={resumen.promedio}
                                tamano="size-4"
                            />
                        </>
                    ) : null}
                    <p className="cifra text-sm font-medium text-indigo-2">
                        {resumen.cantidad}{" "}
                        {resumen.cantidad === 1 ? "reseña" : "reseñas"}
                    </p>
                </div>

                {/* Distribución por estrellas */}
                <div
                    className="space-y-2"
                    role="group"
                    aria-label="Filtrar por estrellas"
                >
                    {ESTRELLAS.map((n) => {
                        const cantidad = resumen.porEstrella[n] ?? 0;
                        const activa = estrellas === n;
                        return (
                            <button
                                key={n}
                                type="button"
                                onClick={() => filtrar(n)}
                                disabled={cantidad === 0}
                                aria-pressed={activa}
                                className={`grid w-full cursor-pointer grid-cols-[5.75rem_1fr_2.5rem] items-center gap-3 rounded-xl px-3 py-1.5 text-left text-sm transition disabled:cursor-default disabled:opacity-45 ${
                                    activa
                                        ? "bg-indigo-claro ring-2 ring-indigo"
                                        : "hover:bg-algodon"
                                }`}
                            >
                                <span className="whitespace-nowrap font-bold text-indigo">
                                    {n} {n === 1 ? "estrella" : "estrellas"}
                                </span>
                                <span className="h-2.5 overflow-hidden rounded-full bg-piedra">
                                    <span
                                        className="block h-full rounded-full bg-qolle transition-all"
                                        style={{
                                            width: `${(cantidad / maximo) * 100}%`,
                                        }}
                                    />
                                </span>
                                <span className="cifra text-right font-bold text-indigo-2">
                                    {cantidad}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <p className="font-medium text-indigo-2">
                    {estrellas
                        ? `${data.total} ${data.total === 1 ? "reseña" : "reseñas"} de ${estrellas} ${estrellas === 1 ? "estrella" : "estrellas"}`
                        : "Todas las reseñas, de la más reciente a la más antigua"}
                </p>
                {estrellas ? (
                    <button
                        type="button"
                        onClick={() => filtrar(null)}
                        className="cursor-pointer rounded-full border border-indigo px-4 py-1 text-xs font-bold text-indigo transition hover:bg-indigo-claro"
                    >
                        Ver todas
                    </button>
                ) : null}
            </div>

            {data.data.length === 0 ? (
                <EstadoListado
                    estado="vacio"
                    mensaje="Este paquete todavía no tiene reseñas."
                />
            ) : (
                <ul className="space-y-3">
                    {data.data.map((r, i) => (
                        <li
                            key={`${pagina}-${i}`}
                            className="space-y-2 rounded-2xl border border-linea bg-white p-5"
                        >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <EstrellasQolle valor={r.valoracion} />
                                <span className="cifra text-xs font-medium text-indigo-2">
                                    {r.autor} ·{" "}
                                    {formatearFechaUtcCorta(r.fecha)}
                                </span>
                            </div>
                            {r.comentario ? (
                                <p className="font-headline text-base leading-relaxed text-indigo">
                                    “{r.comentario}”
                                </p>
                            ) : null}
                        </li>
                    ))}
                </ul>
            )}

            {totalPaginas > 1 ? (
                <Paginacion
                    paginaActual={pagina}
                    totalPaginas={totalPaginas}
                    onCambiarPagina={setPagina}
                    total={data.total}
                />
            ) : null}
        </section>
    );
}

export default PanelResenias;
