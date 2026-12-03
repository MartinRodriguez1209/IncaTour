import { useEffect, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Estrellas from "./Estrellas";
import EstadoListado from "./EstadoListado";
import Paginacion from "./Paginacion";
import { obtenerReseniasPaquete } from "../services/catalogoCompraService";
import { formatearFechaUtcCorta } from "../services/formato";

const ESTRELLAS = [5, 4, 3, 2, 1] as const;

/** Todas las reseñas de un paquete con filtro por estrellas; se muestra dentro del modal del paquete */
function PanelResenias({ idpaquete, onVolver }: { idpaquete: number; onVolver: () => void }) {
    const [estrellas, setEstrellas] = useState<number | null>(null);
    // Al entrar desde el detalle, el modal queda scrolleado abajo: arrancar arriba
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
    if (error instanceof Error) return <EstadoListado estado="error" mensaje={error.message} />;
    if (!data) return null;

    const { resumen } = data;
    const maximo = Math.max(1, ...ESTRELLAS.map((n) => resumen.porEstrella[n] ?? 0));
    const totalPaginas = Math.max(1, Math.ceil(data.total / data.porPagina));

    return (
        <section ref={inicio} className="space-y-5 p-6">
            <header className="space-y-2">
                <button type="button" onClick={onVolver} className="text-sm font-semibold text-marca hover:underline">
                    ← Volver al detalle
                </button>
                <h2 className="text-2xl font-bold text-navegacion">Reseñas de {data.paquete.nombre}</h2>
            </header>

            <div className="grid gap-6 rounded-tarjeta border border-borde bg-white p-5 md:grid-cols-[auto_1fr]">
                <div className="flex flex-col items-start gap-1 md:min-w-40">
                    {resumen.promedio !== null ? (
                        <>
                            <p className="text-4xl font-bold text-navegacion">{resumen.promedio.toLocaleString("es-AR")}</p>
                            <Estrellas valor={resumen.promedio} tamano="size-4" />
                        </>
                    ) : null}
                    <p className="text-sm text-texto-suave">
                        {resumen.cantidad} {resumen.cantidad === 1 ? "reseña" : "reseñas"}
                    </p>
                </div>

                {/* Distribución: cada fila filtra la lista; tocarla de nuevo saca el filtro */}
                <div className="space-y-1.5" role="group" aria-label="Filtrar por estrellas">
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
                                className={`grid w-full grid-cols-[5.5rem_1fr_2.5rem] items-center gap-3 rounded-control px-2 py-1 text-left text-sm transition disabled:cursor-default disabled:opacity-50 ${
                                    activa ? "bg-marca-suave ring-1 ring-marca" : "hover:bg-fondo"
                                }`}
                            >
                                <span className="whitespace-nowrap font-semibold text-texto">
                                    {n} {n === 1 ? "estrella" : "estrellas"}
                                </span>
                                <span className="h-2 overflow-hidden rounded-full bg-fondo">
                                    <span
                                        className="block h-full rounded-full bg-amber-400"
                                        style={{ width: `${(cantidad / maximo) * 100}%` }}
                                    />
                                </span>
                                <span className="text-right tabular-nums text-texto-suave">{cantidad}</span>
                            </button>
                        );
                    })}
                </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <p className="text-texto-suave">
                    {estrellas
                        ? `${data.total} ${data.total === 1 ? "reseña" : "reseñas"} de ${estrellas} ${estrellas === 1 ? "estrella" : "estrellas"}`
                        : "Todas las reseñas, de la más nueva a la más vieja"}
                </p>
                {estrellas ? (
                    <button type="button" onClick={() => filtrar(null)} className="font-semibold text-marca hover:underline">
                        Ver todas
                    </button>
                ) : null}
            </div>

            {data.data.length === 0 ? (
                <EstadoListado estado="vacio" mensaje="Este paquete todavía no tiene reseñas." />
            ) : (
                <ul className="divide-y divide-borde rounded-tarjeta border border-borde bg-white">
                    {data.data.map((r, i) => (
                        <li key={`${pagina}-${i}`} className="space-y-1.5 p-5">
                            <Estrellas valor={r.valoracion} />
                            {r.comentario ? <p className="text-sm text-texto">“{r.comentario}”</p> : null}
                            <p className="text-xs text-texto-suave">
                                {r.autor} · {formatearFechaUtcCorta(r.fecha)}
                            </p>
                        </li>
                    ))}
                </ul>
            )}

            {totalPaginas > 1 ? (
                <Paginacion paginaActual={pagina} totalPaginas={totalPaginas} onCambiarPagina={setPagina} total={data.total} />
            ) : null}
        </section>
    );
}

export default PanelResenias;
