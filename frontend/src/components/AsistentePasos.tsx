import type { ReactNode } from "react";
import Alerta from "./Alerta";
import Boton from "./Boton";

export type DefinicionPaso = {
    titulo: string;
    descripcion?: string;
};

type AsistentePasosProps = {
    titulo: string;
    pasos: DefinicionPaso[];
    pasoActual: number; // 0-indexed
    alCambiarPaso: (nuevoPaso: number) => void;
    alSiguiente: () => void;
    alAtras: () => void;
    alCancelar: () => void;
    textoGuardar: string;
    guardando?: boolean;
    deshabilitarSiguiente?: boolean;
    deshabilitarGuardar?: boolean;
    errorPaso?: string;
    errorServidor?: string;
    /** Rediseño: "Salidas / Nueva salida" arriba de los pasos */
    migas?: ReactNode;
    /** Rediseño: resumen al costado que se actualiza mientras se completa (en pantallas anchas) */
    resumen?: ReactNode;
    /** Lo que ya se eligió en cada paso, para mostrarlo debajo de su nombre cuando quedó atrás */
    resumenPasos?: (string | undefined)[];
    /** En página: todo el paso en una sola tarjeta (si el paso no arma sus propias tarjetas) */
    contenidoEnTarjeta?: boolean;
    children: ReactNode;
};

/**
 * Contenedor reutilizable para los asistentes por pasos (B7, B11):
 * muestra "Paso X de N", permite volver a pasos anteriores y valida antes de avanzar.
 */
function AsistentePasos({
    titulo,
    pasos,
    pasoActual,
    alCambiarPaso,
    alSiguiente,
    alAtras,
    alCancelar,
    textoGuardar,
    guardando = false,
    deshabilitarSiguiente = false,
    deshabilitarGuardar = false,
    errorPaso,
    errorServidor,
    migas,
    resumen,
    resumenPasos,
    contenidoEnTarjeta = false,
    children,
}: AsistentePasosProps) {
    const esPrimero = pasoActual === 0;
    const esUltimo = pasoActual === pasos.length - 1;

    return (
        <div className="space-y-8">
            <header className="space-y-4">
                {migas ? <p className="text-body-sm text-indigo-2">{migas}</p> : null}
                <h2 className="sr-only">{titulo}</h2>
                {/* Pasos como en Stitch: una barra por paso (hecho en verde, actual en índigo); los hechos se pueden volver a abrir */}
                <nav aria-label={`Pasos: ${titulo}`}>
                    <ol className="grid grid-cols-2 gap-3 md:grid-flow-col md:auto-cols-fr md:grid-cols-none">
                        {pasos.map((item, indice) => {
                            const completado = indice < pasoActual;
                            const activo = indice === pasoActual;
                            const detalle = completado ? resumenPasos?.[indice] : undefined;
                            return (
                                <li
                                    key={item.titulo}
                                    aria-current={activo ? "step" : undefined}
                                    className={`border-t-4 pt-2.5 ${completado ? "border-chilca" : activo ? "border-indigo" : "border-linea"}`}
                                >
                                    {completado ? (
                                        <button type="button" onClick={() => alCambiarPaso(indice)} className="cursor-pointer text-left text-body-sm text-indigo-2 hover:text-indigo hover:underline">
                                            {indice + 1}. {item.titulo}
                                        </button>
                                    ) : (
                                        <span className="text-body-sm text-indigo-2">
                                            {indice + 1}. {item.titulo}
                                        </span>
                                    )}
                                    {detalle ? (
                                        <strong className={`block ${completado || activo ? "font-bold text-indigo" : "font-semibold text-indigo-2"}`}>{detalle}</strong>
                                    ) : null}
                                </li>
                            );
                        })}
                    </ol>
                </nav>
            </header>

            <div className={resumen ? "grid grid-cols-1 items-start gap-8 xl:grid-cols-[minmax(0,1fr)_336px]" : ""}>
            <div className="space-y-5">
            {errorPaso ? (
                <Alerta tipo="error" titulo="Revisá este paso antes de continuar">
                    {errorPaso}
                </Alerta>
            ) : null}

            {errorServidor ? (
                <Alerta tipo="error" titulo="No se pudo guardar">
                    {errorServidor}
                </Alerta>
            ) : null}

            {migas || resumen ? (
                // En página: el paso como pregunta y su contenido en una tarjeta
                <div className="space-y-5">
                    {pasos[pasoActual]?.descripcion ? (
                        <h1 className="text-headline-lg font-extrabold text-indigo">{pasos[pasoActual].descripcion}</h1>
                    ) : null}
                    {/* Cada sección del paso trae su propia tarjeta */}
                    <div className={contenidoEnTarjeta ? "space-y-4 rounded-2xl border border-linea bg-white p-6" : "space-y-6"}>{children}</div>
                </div>
            ) : (
                <div className="space-y-4">{children}</div>
            )}

            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-linea pt-5">
                <Boton
                    type="button"
                    variante="fantasma"
                    onClick={alCancelar}
                    disabled={guardando}
                >
                    Cancelar
                </Boton>

                <div className="flex flex-wrap items-center gap-2">
                    {!esPrimero ? (
                        <Boton
                            type="button"
                            variante="secundario"
                            onClick={alAtras}
                            disabled={guardando}
                        >
                            Atrás
                        </Boton>
                    ) : null}

                    {!esUltimo ? (
                        <Boton
                            key="paso-siguiente"
                            type="button"
                            onClick={(evento) => {
                                evento.preventDefault();
                                alSiguiente();
                            }}
                            disabled={guardando || deshabilitarSiguiente}
                        >
                            Siguiente
                        </Boton>
                    ) : (
                        <Boton
                            key="paso-guardar"
                            type="submit"
                            cargando={guardando}
                            disabled={deshabilitarGuardar}
                        >
                            {textoGuardar}
                        </Boton>
                    )}
                </div>
            </footer>
            </div>
            {resumen ? <aside className="xl:sticky xl:top-6">{resumen}</aside> : null}
            </div>
        </div>
    );
}

export default AsistentePasos;
