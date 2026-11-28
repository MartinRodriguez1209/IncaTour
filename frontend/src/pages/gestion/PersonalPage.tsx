import { useState } from "react";
import { Link } from "react-router-dom";
import Alerta from "../../components/Alerta";
import Boton from "../../components/Boton";
import DialogoConfirmacion from "../../components/DialogoConfirmacion";
import EstadoListado from "../../components/EstadoListado";
import FormularioPersonal from "../../components/FormularioPersonal";
import Modal from "../../components/Modal";
import Paginacion from "../../components/Paginacion";
import Tabla from "../../components/Tabla";
import {
    esFechaFuturaOVigente,
    rolesPersonal,
    useCrearPersonal,
    useDarDeBajaPersonal,
    useModificarPersonal,
    usePersonal,
    type DatosCrearPersonal,
    type DatosModificarPersonal,
    type EstadoPersonal,
    type FiltrosPersonal,
    type Personal,
    type PersonalModificar,
    type ResultadoCrearPersonal,
    type RolPersonal,
} from "../../services/personalService";
import { ErrorApi } from "../../services/clienteApi";
import {
    etiquetaEstadoRegistro,
    etiquetaHabilitacion,
    formatearFechaSalida,
    formatearRangoFechasUtc,
} from "../../services/formato";

type SalidaBloqueantePersonal = {
    idsalida: number;
    nroSalida: string;
    fechaInicio: string;
    fechaFin: string;
    estado: string;
};

function extraerSalidasBloqueantes(error: unknown): SalidaBloqueantePersonal[] {
    if (!(error instanceof ErrorApi) || !error.detalle || typeof error.detalle !== "object") {
        return [];
    }
    const det = error.detalle as { salidas?: unknown };
    return Array.isArray(det.salidas) ? (det.salidas as SalidaBloqueantePersonal[]) : [];
}

const ELEMENTOS_POR_PAGINA = 5;

function PersonalPage() {
    const [filtroRol, setFiltroRol] = useState<RolPersonal | "">("");
    const [filtroEstado, setFiltroEstado] = useState<EstadoPersonal | "">("");
    const [filtroHabilitacion, setFiltroHabilitacion] = useState<"" | "true" | "false">("");
    const [busqueda, setBusqueda] = useState("");
    const [paginaActual, setPaginaActual] = useState(1);

    const filtrosConsulta: FiltrosPersonal = {
        ...(filtroRol ? { rol: filtroRol } : {}),
        ...(filtroEstado ? { estado: filtroEstado } : {}),
        ...(filtroHabilitacion !== ""
            ? { habilitacionVigente: filtroHabilitacion === "true" }
            : {}),
    };

    const { data: listaPersonal = [], isPending, isError, error } = usePersonal(filtrosConsulta);
    const crear = useCrearPersonal();
    const modificar = useModificarPersonal();
    const darDeBaja = useDarDeBajaPersonal();
    const guardando = crear.isPending || modificar.isPending;

    const [formularioAbierto, setFormularioAbierto] = useState(false);
    const [personalEnEdicion, setPersonalEnEdicion] = useState<Personal | null>(null);
    const [personalSeleccionado, setPersonalSeleccionado] = useState<Personal | null>(null);
    const [errorFormulario, setErrorFormulario] = useState("");
    const [salidasBloqueantesEdicion, setSalidasBloqueantesEdicion] = useState<
        SalidaBloqueantePersonal[]
    >([]);
    const [ultimoRegistro, setUltimoRegistro] = useState<ResultadoCrearPersonal | null>(null);

    function abrirFormulario(persona?: Personal) {
        setPersonalEnEdicion(persona ?? null);
        setErrorFormulario("");
        setSalidasBloqueantesEdicion([]);
        setUltimoRegistro(null);
        darDeBaja.reset();
        setFormularioAbierto(true);
    }

    function cerrarFormulario() {
        setFormularioAbierto(false);
        setPersonalEnEdicion(null);
        setErrorFormulario("");
        setSalidasBloqueantesEdicion([]);
    }

    function manejarCrear(datos: DatosCrearPersonal) {
        crear.mutate(datos, {
            onSuccess: (resultado) => {
                setUltimoRegistro(resultado);
                cerrarFormulario();
            },
            onError: (e: Error) => setErrorFormulario(e.message),
        });
    }

    function manejarModificar(datos: DatosModificarPersonal) {
        if (!personalEnEdicion) return;

        const cambios: PersonalModificar = {};
        if (datos.nombreCompleto.trim() !== personalEnEdicion.nombreCompleto) {
            cambios.nombreCompleto = datos.nombreCompleto.trim();
        }
        if (datos.nroPasaporte.trim() !== personalEnEdicion.nroPasaporte) {
            cambios.nroPasaporte = datos.nroPasaporte.trim();
        }
        if (datos.nacionalidad.trim() !== personalEnEdicion.nacionalidad) {
            cambios.nacionalidad = datos.nacionalidad.trim();
        }
        if (datos.fechaVencimientoPasaporte !== personalEnEdicion.fechaVencimientoPasaporte) {
            cambios.fechaVencimientoPasaporte = datos.fechaVencimientoPasaporte;
        }

        if (personalEnEdicion.rol === "Guía") {
            const habActual = personalEnEdicion.guia?.nroHabilitacion ?? "";
            const fechaHabActual = personalEnEdicion.guia?.fechaHabilitacion ?? "";
            const nuevaHab = datos.nroHabilitacion?.trim() ?? "";
            const nuevaFechaHab = datos.fechaHabilitacion ?? "";

            if (nuevaHab && nuevaHab !== habActual) {
                cambios.nroHabilitacion = nuevaHab;
            }
            if (nuevaFechaHab && nuevaFechaHab !== fechaHabActual) {
                cambios.fechaHabilitacion = nuevaFechaHab;
            }
        }

        if (Object.keys(cambios).length === 0) {
            cerrarFormulario();
            return;
        }

        modificar.mutate(
            { id: personalEnEdicion.idpersonal, datos: cambios },
            {
                onSuccess: () => {
                    setUltimoRegistro(null);
                    cerrarFormulario();
                },
                onError: (e: Error) => {
                    setErrorFormulario(e.message);
                    setSalidasBloqueantesEdicion(extraerSalidasBloqueantes(e));
                },
            },
        );
    }

    function confirmarBaja() {
        if (!personalSeleccionado) return;
        setUltimoRegistro(null);
        darDeBaja.mutate(personalSeleccionado.idpersonal, {
            onSuccess: () => {
                setPersonalSeleccionado(null);
                setPaginaActual(1);
            },
            onError: () => {
                setPersonalSeleccionado(null);
            },
        });
    }

    function limpiarFiltros() {
        setFiltroRol("");
        setFiltroEstado("");
        setFiltroHabilitacion("");
        setBusqueda("");
        setPaginaActual(1);
    }

    const terminoLimpio = busqueda.trim().toLowerCase();
    const personalFiltrado = listaPersonal.filter((persona) => {
        if (!terminoLimpio) return true;
        return (
            persona.nombreCompleto.toLowerCase().includes(terminoLimpio) ||
            persona.nroPasaporte.toLowerCase().includes(terminoLimpio) ||
            persona.nacionalidad.toLowerCase().includes(terminoLimpio) ||
            (persona.guia?.nroHabilitacion.toLowerCase().includes(terminoLimpio) ?? false)
        );
    });

    const totalPaginas = Math.max(
        1,
        Math.ceil(personalFiltrado.length / ELEMENTOS_POR_PAGINA),
    );
    const indiceInicio = (paginaActual - 1) * ELEMENTOS_POR_PAGINA;
    const personalPaginado = personalFiltrado.slice(
        indiceInicio,
        indiceInicio + ELEMENTOS_POR_PAGINA,
    );

    const hayFiltrosActivos =
        Boolean(filtroRol) ||
        Boolean(filtroEstado) ||
        Boolean(filtroHabilitacion) ||
        Boolean(terminoLimpio);

    const estado = isPending ? "cargando" : isError ? "error" : "exito";
    const sinResultados = estado === "exito" && personalFiltrado.length === 0;

    return (
        <section className="mx-auto max-w-7xl space-y-6">
            <header className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-navegacion">Personal operativo</h1>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                    <Link
                        to="/gestion/cuentas-guia"
                        className="inline-flex items-center justify-center rounded-control border border-borde bg-white px-4 py-2 text-sm font-semibold text-texto transition-colors hover:bg-fondo focus-visible:outline-2 focus-visible:outline-marca"
                    >
                        Cuentas de guía
                    </Link>
                    <Boton onClick={() => abrirFormulario()}>Nuevo personal</Boton>
                </div>
            </header>

            {formularioAbierto ? (
                <Modal
                    onCerrar={cerrarFormulario}
                    bloqueado={guardando}
                    tamano="lg"
                    etiqueta={
                        personalEnEdicion ? "Editar personal" : "Nuevo personal"
                    }
                >
                    <FormularioPersonal
                        personalEnEdicion={personalEnEdicion}
                        alCrear={manejarCrear}
                        alModificar={manejarModificar}
                        alCancelar={cerrarFormulario}
                        guardando={guardando}
                        errorServidor={errorFormulario}
                    />
                    {salidasBloqueantesEdicion.length > 0 ? (
                        <div className="px-6 pb-6">
                            <Alerta tipo="advertencia" titulo="Salidas que impiden el cambio">
                                <ul className="mt-1 space-y-2 text-xs">
                                    {salidasBloqueantesEdicion.map((s) => (
                                        <li
                                            key={s.idsalida}
                                            className="flex flex-wrap items-center justify-between gap-2"
                                        >
                                            <span>
                                                <strong>{s.nroSalida}</strong> (
                                                {formatearRangoFechasUtc(s.fechaInicio, s.fechaFin)})
                                            </span>
                                            <Link
                                                to={`/gestion/salidas?reemplazarSalida=${s.idsalida}`}
                                                onClick={cerrarFormulario}
                                                className="rounded-control border border-marca bg-white px-2.5 py-1 font-semibold text-marca hover:bg-marca hover:text-white transition-colors"
                                            >
                                                Reemplazar en la salida
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            </Alerta>
                        </div>
                    ) : null}
                </Modal>
            ) : null}

            {ultimoRegistro ? (
                <Alerta tipo="exito" titulo={ultimoRegistro.mensaje}>
                    {ultimoRegistro.credencialesAcceso ? (
                        <>
                            Se creó el legajo de guía de{" "}
                            <span className="font-semibold">
                                {ultimoRegistro.perfilOperativo.nombreCompleto}
                            </span>{" "}
                            junto con su cuenta de acceso{" "}
                            <span className="font-semibold">
                                {ultimoRegistro.credencialesAcceso.email}
                            </span>{" "}
                            (rol {ultimoRegistro.credencialesAcceso.rol}).
                        </>
                    ) : (
                        <>
                            Se creó el legajo operativo de{" "}
                            <span className="font-semibold">
                                {ultimoRegistro.perfilOperativo.nombreCompleto}
                            </span>{" "}
                            ({ultimoRegistro.perfilOperativo.rol}).
                        </>
                    )}
                </Alerta>
            ) : null}

            {darDeBaja.isError ? (
                <Alerta tipo="error" titulo="No se pudo dar de baja al personal">
                    <div className="space-y-2">
                        <p>{darDeBaja.error.message}</p>
                        {(() => {
                            const salidasBloq = extraerSalidasBloqueantes(darDeBaja.error);
                            if (salidasBloq.length === 0) return null;
                            return (
                                <ul className="space-y-1.5 border-t border-rose-200 pt-2 text-xs">
                                    {salidasBloq.map((s) => (
                                        <li
                                            key={s.idsalida}
                                            className="flex flex-wrap items-center justify-between gap-2"
                                        >
                                            <span>
                                                <strong>{s.nroSalida}</strong> ·{" "}
                                                {formatearRangoFechasUtc(s.fechaInicio, s.fechaFin)}
                                            </span>
                                            <Link
                                                to={`/gestion/salidas?reemplazarSalida=${s.idsalida}`}
                                                className="rounded-control border border-rose-300 bg-white px-2.5 py-1 font-semibold text-rose-900 hover:bg-rose-100 transition-colors"
                                            >
                                                Reemplazar en la salida
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            );
                        })()}
                    </div>
                </Alerta>
            ) : null}

            <div className="grid gap-3 rounded-tarjeta border border-borde bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
                <label className="grid gap-1 text-xs font-semibold text-texto-suave">
                    Buscar por nombre, pasaporte o habilitación
                    <input
                        type="search"
                        value={busqueda}
                        onChange={(evento) => {
                            setBusqueda(evento.target.value);
                            setPaginaActual(1);
                        }}
                        placeholder="Ej. Carlos o P123456..."
                        className="rounded-control border border-borde bg-white px-3 py-2 text-sm font-normal text-texto outline-none placeholder:text-texto-suave focus:border-marca focus:ring-2 focus:ring-marca/20"
                    />
                </label>

                <label className="grid gap-1 text-xs font-semibold text-texto-suave">
                    Rol operativo
                    <select
                        value={filtroRol}
                        onChange={(evento) => {
                            setFiltroRol(evento.target.value as RolPersonal | "");
                            setPaginaActual(1);
                        }}
                        className="rounded-control border border-borde bg-white px-3 py-2 text-sm font-normal text-texto outline-none focus:border-marca focus:ring-2 focus:ring-marca/20"
                    >
                        <option value="">Todos los roles</option>
                        {rolesPersonal.map((rol) => (
                            <option key={rol} value={rol}>
                                {rol}
                            </option>
                        ))}
                    </select>
                </label>

                <label className="grid gap-1 text-xs font-semibold text-texto-suave">
                    Estado
                    <select
                        value={filtroEstado}
                        onChange={(evento) => {
                            setFiltroEstado(evento.target.value as EstadoPersonal | "");
                            setPaginaActual(1);
                        }}
                        className="rounded-control border border-borde bg-white px-3 py-2 text-sm font-normal text-texto outline-none focus:border-marca focus:ring-2 focus:ring-marca/20"
                    >
                        <option value="">Todos los estados</option>
                        <option value="ACTIVO">Activos</option>
                        <option value="INACTIVO">Inactivos</option>
                    </select>
                </label>

                <label className="grid gap-1 text-xs font-semibold text-texto-suave">
                    Habilitación
                    <select
                        value={filtroHabilitacion}
                        onChange={(evento) => {
                            setFiltroHabilitacion(evento.target.value as "" | "true" | "false");
                            setPaginaActual(1);
                        }}
                        className="rounded-control border border-borde bg-white px-3 py-2 text-sm font-normal text-texto outline-none focus:border-marca focus:ring-2 focus:ring-marca/20"
                    >
                        <option value="">Todas</option>
                        <option value="true">Vigente</option>
                        <option value="false">Vencida</option>
                    </select>
                </label>

                {hayFiltrosActivos ? (
                    <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
                        <Boton
                            variante="fantasma"
                            className="text-xs text-texto-suave"
                            onClick={limpiarFiltros}
                        >
                            Limpiar filtros
                        </Boton>
                    </div>
                ) : null}
            </div>

            {estado !== "exito" ? (
                <EstadoListado
                    estado={estado}
                    mensaje={estado === "error" ? error?.message : undefined}
                />
            ) : sinResultados ? (
                <EstadoListado
                    estado="vacio"
                    mensaje={
                        hayFiltrosActivos
                            ? "No se encontró personal que coincida con los filtros seleccionados."
                            : "Todavía no hay personal operativo registrado."
                    }
                />
            ) : (
                <div className="overflow-x-auto">
                    <Tabla
                        filas={personalPaginado}
                        columnas={[
                            {
                                clave: "nombreCompleto",
                                titulo: "Nombre completo",
                            },
                            {
                                clave: "rol",
                                titulo: "Rol",
                            },
                            {
                                clave: "nroPasaporte",
                                titulo: "Pasaporte",
                                renderizar: (persona) => (
                                    <div>
                                        <p className="font-medium text-texto">{persona.nroPasaporte}</p>
                                        <p className="text-xs text-texto-suave">
                                            {persona.nacionalidad} · Vence{" "}
                                            {formatearFechaSalida(persona.fechaVencimientoPasaporte)}
                                        </p>
                                    </div>
                                ),
                            },
                            {
                                clave: "guia",
                                titulo: "Habilitación",
                                renderizar: (persona) => {
                                    if (!persona.guia) {
                                        return (
                                            <span className="text-xs text-texto-suave">—</span>
                                        );
                                    }
                                    const vigente = esFechaFuturaOVigente(
                                        persona.guia.fechaHabilitacion,
                                    );
                                    return (
                                        <div>
                                            <p className="font-medium text-texto">
                                                {persona.guia.nroHabilitacion} ·{" "}
                                                <span
                                                    className={`text-xs font-semibold ${
                                                        vigente ? "text-marca" : "text-peligro"
                                                    }`}
                                                >
                                                    {etiquetaHabilitacion(vigente ? "VIGENTE" : "VENCIDA")}
                                                </span>
                                            </p>
                                            <p className="text-xs text-texto-suave">
                                                Vence {formatearFechaSalida(persona.guia.fechaHabilitacion)}
                                            </p>
                                        </div>
                                    );
                                },
                            },
                            {
                                clave: "estado",
                                titulo: "Estado",
                                renderizar: (persona) => (
                                    <div className="flex flex-col items-start gap-1">
                                        <span
                                            className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                                persona.estado === "ACTIVO"
                                                    ? "bg-marca/10 text-marca"
                                                    : "bg-borde text-texto-suave"
                                            }`}
                                        >
                                            {etiquetaEstadoRegistro(persona.estado)}
                                        </span>
                                        {persona.salidaEnCurso ? (
                                            <span className="text-xs font-semibold text-emerald-700">
                                                En salida {persona.salidaEnCurso}
                                            </span>
                                        ) : null}
                                    </div>
                                ),
                            },
                            {
                                clave: "idpersonal",
                                titulo: "Acciones",
                                renderizar: (persona) => (
                                    <div className="flex flex-wrap gap-2">
                                        <Boton
                                            variante="fantasma"
                                            className="px-3 py-1.5 text-xs"
                                            aria-label={`Editar a ${persona.nombreCompleto}`}
                                            onClick={() => abrirFormulario(persona)}
                                            disabled={persona.estado === "INACTIVO"}
                                            title={
                                                persona.estado === "INACTIVO"
                                                    ? "No se puede modificar personal dado de baja"
                                                    : undefined
                                            }
                                        >
                                            Editar
                                        </Boton>
                                        <Boton
                                            variante="peligro"
                                            className="px-3 py-1.5 text-xs"
                                            aria-label={`Dar de baja a ${persona.nombreCompleto}`}
                                            onClick={() => {
                                                darDeBaja.reset();
                                                setPersonalSeleccionado(persona);
                                            }}
                                            disabled={persona.estado === "INACTIVO"}
                                            title={
                                                persona.estado === "INACTIVO"
                                                    ? "El personal ya está dado de baja"
                                                    : undefined
                                            }
                                        >
                                            Dar de baja
                                        </Boton>
                                    </div>
                                ),
                            },
                        ]}
                    />
                </div>
            )}

            {estado === "exito" && personalFiltrado.length > 0 ? (
                <Paginacion
                    paginaActual={paginaActual}
                    totalPaginas={totalPaginas}
                    onCambiarPagina={setPaginaActual}
                />
            ) : null}

            <DialogoConfirmacion
                abierto={personalSeleccionado !== null}
                titulo="Confirmar baja de personal"
                descripcion={
                    personalSeleccionado
                        ? `¿Estás seguro de que querés dar de baja a ${personalSeleccionado.nombreCompleto}?${
                              personalSeleccionado.rol === "Guía"
                                  ? " También se desactivará su cuenta de acceso."
                                  : ""
                          }`
                        : ""
                }
                textoConfirmar={darDeBaja.isPending ? "Procesando..." : "Dar de baja"}
                cargando={darDeBaja.isPending}
                onConfirmar={confirmarBaja}
                onCancelar={() => setPersonalSeleccionado(null)}
            />
        </section>
    );
}

export default PersonalPage;
