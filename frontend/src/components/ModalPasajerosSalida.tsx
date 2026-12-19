import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import Alerta from "./Alerta";
import Boton from "./Boton";
import EstadoListado from "./EstadoListado";
import Modal from "./Modal";
import { formatearMontoUsd } from "../services/clientePortalService";
import { formatearFechaUtcCorta } from "../services/formato";
import { descargarManifiestoPdf } from "../services/pdf";
import { obtenerPasajerosSalida } from "../services/salidaService";

const normalizar = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Punto 6: quiénes viajan en la salida, con búsqueda y manifiesto en PDF. Va en la ficha de la salida o dentro del modal. */
export function PasajerosSalida({ idsalida }: { idsalida: number }) {
    const [busqueda, setBusqueda] = useState("");
    const [errorPdf, setErrorPdf] = useState<string | null>(null);
    const { data, isPending, error } = useQuery({
        queryKey: ["pasajeros-salida", idsalida],
        queryFn: () => obtenerPasajerosSalida(idsalida),
    });

    const visibles = useMemo(() => {
        const q = normalizar(busqueda.trim());
        if (!data || !q) return data?.pasajeros ?? [];
        return data.pasajeros.filter((p) =>
            [p.nombreCompleto, p.nroPasaporte, p.nroReserva, p.titular, p.emailTitular, p.nacionalidad].some((v) => normalizar(v).includes(q)),
        );
    }, [data, busqueda]);

    const vencenAntes = data?.pasajeros.filter((p) => p.pasaporteVenceAntes).length ?? 0;

    async function descargar() {
        if (!data) return;
        try {
            setErrorPdf(null);
            await descargarManifiestoPdf(data);
        } catch {
            setErrorPdf("No se pudo generar el manifiesto.");
        }
    }

    const permiso = (nro: string | null) =>
        nro ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-chilca-tint px-2.5 py-0.5 text-body-sm font-bold text-chilca">
                <span aria-hidden="true" className="size-2 rounded-full bg-chilca" />
                {nro}
            </span>
        ) : data?.salida.requierePermiso === false ? (
            <span className="text-body-sm text-indigo-2">No requiere</span>
        ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-espera-tint px-2.5 py-0.5 text-body-sm font-bold text-espera">
                <span aria-hidden="true" className="size-2 rounded-full bg-espera" />
                Sin emitir
            </span>
        );

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="w-full max-w-md space-y-1.5">
                    <label htmlFor={`buscar-pax-${idsalida}`} className="block text-body-sm font-bold text-indigo">
                        Buscar pasajero
                    </label>
                    <input
                        id={`buscar-pax-${idsalida}`}
                        type="search"
                        value={busqueda}
                        onChange={(e) => setBusqueda(e.target.value)}
                        placeholder="Nombre, pasaporte, número de reserva o titular"
                        className="h-11 w-full rounded-xl border border-linea px-4 text-body-md text-indigo"
                    />
                </div>
                <button
                    type="button"
                    onClick={descargar}
                    disabled={!data || data.pasajeros.length === 0}
                    className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full border-2 border-indigo px-5 text-body-md font-bold text-indigo transition-colors hover:bg-indigo-claro disabled:cursor-not-allowed disabled:opacity-50"
                >
                    <Download size={18} aria-hidden="true" />
                    Descargar manifiesto (PDF)
                </button>
            </div>

            {errorPdf ? <Alerta tipo="error">{errorPdf}</Alerta> : null}

            {isPending ? (
                <EstadoListado estado="cargando" />
            ) : error instanceof Error ? (
                <EstadoListado estado="error" mensaje={error.message} />
            ) : !data || data.pasajeros.length === 0 ? (
                <EstadoListado estado="vacio" mensaje="Esta salida todavía no tiene pasajeros confirmados." />
            ) : (
                <>
                    {vencenAntes > 0 ? (
                        <Alerta tipo="advertencia">
                            {vencenAntes === 1
                                ? "1 pasaporte vence antes de que termine la salida."
                                : `${vencenAntes} pasaportes vencen antes de que termine la salida.`}
                        </Alerta>
                    ) : null}
                    <p className="text-body-sm text-indigo-2">
                        {busqueda.trim() ? `${visibles.length} de ${data.pasajeros.length} pasajeros` : `${data.pasajeros.length} pasajeros`}
                    </p>
                    <div className="overflow-x-auto rounded-2xl border border-linea bg-white">
                        <table className="cifra w-full border-collapse text-left text-body-md">
                            <thead>
                                <tr className="bg-indigo-claro/60 text-body-sm text-indigo-2">
                                    <th scope="col" className="px-4 py-3 font-bold">Pasajero</th>
                                    <th scope="col" className="px-4 py-3 font-bold">Pasaporte</th>
                                    <th scope="col" className="px-4 py-3 font-bold">Permiso</th>
                                    <th scope="col" className="px-4 py-3 font-bold">Reserva</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-linea">
                                {visibles.map((p) => (
                                    <tr key={`${p.nroReserva}-${p.idpasajero}`} className="hover:bg-algodon">
                                        <td className="px-4 py-3.5 font-bold text-indigo">{p.nombreCompleto}</td>
                                        <td className="px-4 py-3.5">
                                            {p.nroPasaporte}, {p.nacionalidad}
                                            <span className={`block text-body-sm ${p.pasaporteVenceAntes ? "font-bold text-critico" : "text-indigo-2"}`}>
                                                {p.pasaporteVenceAntes ? "Vence antes de volver: " : "Vence el "}
                                                {formatearFechaUtcCorta(p.vencimientoPasaporte)}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3.5">{permiso(p.nroPermiso)}</td>
                                        <td className="px-4 py-3.5">
                                            <span className="font-bold text-indigo">{p.nroReserva}</span>
                                            <span className="block text-body-sm text-indigo-2">
                                                {p.titular} ·{" "}
                                                <a href={`mailto:${p.emailTitular}`} className="underline underline-offset-2">
                                                    {p.emailTitular}
                                                </a>
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                                {visibles.length === 0 ? (
                                    <tr>
                                        <td colSpan={4} className="px-4 py-6 text-center text-indigo-2">
                                            Ningún pasajero coincide con la búsqueda.
                                        </td>
                                    </tr>
                                ) : null}
                            </tbody>
                        </table>
                    </div>
                </>
            )}

            {data && data.canceladas.length > 0 ? (
                <div className="space-y-3">
                    <h3 className="text-headline-sm font-bold text-indigo">Reservas canceladas</h3>
                    <div className="overflow-x-auto rounded-2xl border border-linea bg-white">
                        <table className="cifra w-full border-collapse text-left text-body-md">
                            <thead>
                                <tr className="bg-indigo-claro/60 text-body-sm text-indigo-2">
                                    <th scope="col" className="px-4 py-3 font-bold">Titular</th>
                                    <th scope="col" className="px-4 py-3 font-bold">Reserva</th>
                                    <th scope="col" className="px-4 py-3 text-right font-bold">Reintegro</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-linea">
                                {data.canceladas.map((r) => (
                                    <tr key={r.nroReserva}>
                                        <td className="px-4 py-3.5">
                                            {r.titular}
                                            <a href={`mailto:${r.emailTitular}`} className="block text-body-sm text-indigo-2 underline underline-offset-2">
                                                {r.emailTitular}
                                            </a>
                                        </td>
                                        <td className="px-4 py-3.5">
                                            {r.nroReserva}
                                            <span className="block text-body-sm text-indigo-2">
                                                {r.cantidadPasajeros === 1 ? "1 pasajero" : `${r.cantidadPasajeros} pasajeros`}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3.5 text-right">
                                            {r.reembolsado > 0 ? formatearMontoUsd(r.reembolsado) : "Sin reintegro"}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            ) : null}
        </div>
    );
}

function ModalPasajerosSalida({ idsalida, onCerrar }: { idsalida: number; onCerrar: () => void }) {
    return (
        <Modal onCerrar={onCerrar} etiquetaId="titulo-pasajeros-salida" tamano="xl">
            <section className="space-y-4 p-6">
                <header className="flex items-start justify-between gap-3">
                    <h2 id="titulo-pasajeros-salida" className="text-xl font-bold text-navegacion">
                        Pasajeros y manifiesto
                    </h2>
                    <Boton variante="fantasma" onClick={onCerrar}>
                        Cerrar
                    </Boton>
                </header>
                <PasajerosSalida idsalida={idsalida} />
            </section>
        </Modal>
    );
}

export default ModalPasajerosSalida;
