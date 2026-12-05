import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Alerta from "./Alerta";
import Boton from "./Boton";
import EstadoListado from "./EstadoListado";
import Modal from "./Modal";
import { formatearMontoUsd } from "../services/clientePortalService";
import { formatearFechaUtcCorta } from "../services/formato";
import { descargarManifiestoPdf } from "../services/pdf";
import { obtenerPasajerosSalida } from "../services/salidaService";

const normalizar = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Punto 6: quiénes viajan en la salida, con búsqueda y manifiesto en PDF */
function ModalPasajerosSalida({ idsalida, onCerrar }: { idsalida: number; onCerrar: () => void }) {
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

    return (
        <Modal onCerrar={onCerrar} etiquetaId="titulo-pasajeros-salida" tamano="xl">
            <section className="space-y-4 p-6">
                <header className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <h2 id="titulo-pasajeros-salida" className="text-xl font-bold text-navegacion">
                            Pasajeros {data ? `de ${data.salida.nroSalida}` : ""}
                        </h2>
                        {data ? (
                            <p className="text-sm text-texto-suave">
                                {data.salida.paquete} · {formatearFechaUtcCorta(data.salida.fechaInicio)} al{" "}
                                {formatearFechaUtcCorta(data.salida.fechaFin)}
                            </p>
                        ) : null}
                    </div>
                    <div className="flex gap-2">
                        <Boton variante="secundario" onClick={descargar} disabled={!data || data.pasajeros.length === 0}>
                            Descargar manifiesto
                        </Boton>
                        <Boton variante="fantasma" onClick={onCerrar}>
                            Cerrar
                        </Boton>
                    </div>
                </header>

                {errorPdf ? <Alerta tipo="error">{errorPdf}</Alerta> : null}

                {isPending ? (
                    <EstadoListado estado="cargando" />
                ) : error instanceof Error ? (
                    <EstadoListado estado="error" mensaje={error.message} />
                ) : !data || data.pasajeros.length === 0 ? (
                    <EstadoListado estado="vacio" mensaje="Esta salida no tiene pasajeros confirmados." />
                ) : (
                    <>
                        {vencenAntes > 0 ? (
                            <Alerta tipo="advertencia">
                                {vencenAntes === 1
                                    ? "1 pasaporte vence antes de que termine la salida."
                                    : `${vencenAntes} pasaportes vencen antes de que termine la salida.`}
                            </Alerta>
                        ) : null}

                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <label htmlFor="buscar-pasajero" className="sr-only">
                                Buscar pasajero
                            </label>
                            <input
                                id="buscar-pasajero"
                                type="search"
                                value={busqueda}
                                onChange={(e) => setBusqueda(e.target.value)}
                                placeholder="Nombre, pasaporte, reserva, titular o email"
                                className="w-full max-w-sm rounded-control border border-borde bg-white px-3 py-2 text-sm outline-none focus:border-marca focus:ring-2 focus:ring-marca/20"
                            />
                            <p className="text-sm text-texto-suave">
                                {busqueda.trim()
                                    ? `${visibles.length} de ${data.pasajeros.length} pasajeros`
                                    : `${data.pasajeros.length} pasajeros`}
                            </p>
                        </div>

                        <div className="overflow-x-auto rounded-tarjeta border border-borde">
                            <table className="w-full text-left text-sm">
                                <thead className="bg-fondo text-xs font-semibold text-texto-suave">
                                    <tr>
                                        <th className="px-3 py-2">Pasajero</th>
                                        <th className="px-3 py-2">Pasaporte</th>
                                        <th className="px-3 py-2">Reserva y contacto</th>
                                        <th className="px-3 py-2">Permiso</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-borde">
                                    {visibles.map((p) => (
                                        <tr key={`${p.nroReserva}-${p.idpasajero}`}>
                                            <td className="px-3 py-2.5">
                                                <p className="font-semibold text-texto">{p.nombreCompleto}</p>
                                                <p className="text-xs text-texto-suave">{p.nacionalidad}</p>
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <p className="text-texto">{p.nroPasaporte}</p>
                                                <p className={`text-xs ${p.pasaporteVenceAntes ? "font-semibold text-peligro" : "text-texto-suave"}`}>
                                                    {p.pasaporteVenceAntes ? "Vence antes: " : "Vence "}
                                                    {formatearFechaUtcCorta(p.vencimientoPasaporte)}
                                                </p>
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <p className="text-texto">{p.nroReserva}</p>
                                                <p className="text-xs text-texto-suave">{p.titular}</p>
                                                <a href={`mailto:${p.emailTitular}`} className="text-xs text-marca hover:underline">
                                                    {p.emailTitular}
                                                </a>
                                            </td>
                                            <td className="px-3 py-2.5 text-texto-suave">
                                                {p.nroPermiso ?? (data.salida.requierePermiso === false ? "No requiere" : "Sin emitir")}
                                            </td>
                                        </tr>
                                    ))}
                                    {visibles.length === 0 ? (
                                        <tr>
                                            <td colSpan={4} className="px-3 py-6 text-center text-texto-suave">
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
                    <div className="space-y-2">
                        <h3 className="text-sm font-semibold text-texto">Reservas canceladas</h3>
                        <ul className="divide-y divide-borde rounded-tarjeta border border-borde text-sm">
                            {data.canceladas.map((r) => (
                                <li key={r.nroReserva} className="flex items-center justify-between gap-3 px-3 py-2.5">
                                    <span className="min-w-0">
                                        <span className="font-semibold text-texto">{r.titular}</span>
                                        <span className="block text-xs text-texto-suave">
                                            {r.nroReserva} · {r.cantidadPasajeros === 1 ? "1 pasajero" : `${r.cantidadPasajeros} pasajeros`} ·{" "}
                                            <a href={`mailto:${r.emailTitular}`} className="text-marca hover:underline">
                                                {r.emailTitular}
                                            </a>
                                        </span>
                                    </span>
                                    <span className="shrink-0 text-texto-suave">
                                        {r.reembolsado > 0 ? `Reintegro ${formatearMontoUsd(r.reembolsado)}` : "Sin reintegro"}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </div>
                ) : null}
            </section>
        </Modal>
    );
}

export default ModalPasajerosSalida;
