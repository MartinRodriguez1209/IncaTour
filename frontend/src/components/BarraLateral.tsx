import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, NavLink, useNavigate } from "react-router-dom";
import DialogoConfirmacion from "./DialogoConfirmacion";
import { IconoSalir } from "../pages/guia/IconosGuia";
import { cerrarSesion } from "../services/autenticacionService";
import { Mountain } from "lucide-react";
import { criticosEnCurso, useIncidentes } from "../services/guiaService";
import { useSalidas } from "../services/salidaService";
import { obtenerUsuario } from "../services/sesionService";
import { listarSolicitudesPendientes } from "../services/solicitudService";

function IconoMenu() {
    return (
        <svg
            width={20}
            height={20}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <line x1="4" x2="20" y1="12" y2="12" />
            <line x1="4" x2="20" y1="6" y2="6" />
            <line x1="4" x2="20" y1="18" y2="18" />
        </svg>
    );
}

function IconoInicio() {
    return (
        <svg
            width={18}
            height={18}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
            <path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        </svg>
    );
}

function IconoCircuitos() {
    return (
        <svg
            width={18}
            height={18}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
            <line x1="9" y1="3" x2="9" y2="18" />
            <line x1="15" y1="6" x2="15" y2="21" />
        </svg>
    );
}

function IconoPaquetes() {
    return (
        <svg
            width={18}
            height={18}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d="M16.5 9.4 7.55 4.24" />
            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
            <polyline points="3.29 7 12 12 20.71 7" />
            <line x1="12" y1="22" x2="12" y2="12" />
        </svg>
    );
}

function IconoProveedores() {
    return (
        <svg
            width={18}
            height={18}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <rect x="4" y="2" width="16" height="20" rx="2" ry="2" />
            <path d="M9 22v-4h6v4" />
            <path d="M8 6h.01" />
            <path d="M16 6h.01" />
            <path d="M12 6h.01" />
            <path d="M8 10h.01" />
            <path d="M16 10h.01" />
            <path d="M12 10h.01" />
            <path d="M8 14h.01" />
            <path d="M16 14h.01" />
            <path d="M12 14h.01" />
        </svg>
    );
}

function IconoSalidas() {
    return (
        <svg
            width={18}
            height={18}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d="M8 2v4" />
            <path d="M16 2v4" />
            <rect width="18" height="18" x="3" y="4" rx="2" />
            <path d="M3 10h18" />
            <path d="M8 14h.01" />
            <path d="M12 14h.01" />
            <path d="M16 14h.01" />
            <path d="M8 18h.01" />
            <path d="M12 18h.01" />
            <path d="M16 18h.01" />
        </svg>
    );
}

function IconoReservas() {
    return (
        <svg
            width={18}
            height={18}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <rect width="18" height="18" x="3" y="4" rx="2" ry="2" />
            <line x1="16" x2="16" y1="2" y2="6" />
            <line x1="8" x2="8" y1="2" y2="6" />
            <line x1="3" x2="21" y1="10" y2="10" />
            <path d="m9 16 2 2 4-4" />
        </svg>
    );
}

function IconoPersonal() {
    return (
        <svg
            width={18}
            height={18}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
            <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
    );
}

function IconoResenias() {
    return (
        <svg
            width={18}
            height={18}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
        </svg>
    );
}

function IconoOjo() {
    return (
        <svg
            width={16}
            height={16}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
            <circle cx="12" cy="12" r="3" />
        </svg>
    );
}

function IconoReportes() {
    return (
        <svg
            width={18}
            height={18}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d="M3 3v18h18" />
            <path d="M8 17v-6" />
            <path d="M13 17V7" />
            <path d="M18 17v-3" />
        </svg>
    );
}

type ElementoNavegacion = {
    etiqueta: string;
    icono: ReactNode;
    ruta: string;
    /** Lo de todos los días arriba; lo de consulta y configuración, debajo de la línea */
    secundario?: boolean;
};

const elementosNavegacion: ElementoNavegacion[] = [
    { etiqueta: "Hoy", icono: <IconoInicio />, ruta: "/" },
    { etiqueta: "Salidas", icono: <IconoSalidas />, ruta: "/gestion/salidas" },
    { etiqueta: "Reservas y pagos", icono: <IconoReservas />, ruta: "/gestion/reservas" },
    { etiqueta: "Solicitudes de alojamiento", icono: <IconoProveedores />, ruta: "/gestion/solicitudes" },
    { etiqueta: "Paquetes turísticos", icono: <IconoPaquetes />, ruta: "/gestion/paquetes" },
    { etiqueta: "Circuitos", icono: <IconoCircuitos />, ruta: "/gestion/circuitos" },
    { etiqueta: "Proveedores", icono: <IconoProveedores />, ruta: "/gestion/proveedores", secundario: true },
    { etiqueta: "Personal", icono: <IconoPersonal />, ruta: "/gestion/personal", secundario: true },
    { etiqueta: "Reportes", icono: <IconoReportes />, ruta: "/gestion/reportes", secundario: true },
    { etiqueta: "Reseñas y evaluaciones", icono: <IconoResenias />, ruta: "/gestion/evaluaciones", secundario: true },
];

// Lo que pide atención, con las mismas consultas del Inicio: react-query las comparte y no se piden dos veces
function useAvisosGestion(): Record<string, number> {
    const salidas = useSalidas().data ?? [];
    const solicitudes =
        useQuery({
            queryKey: ["solicitudes"],
            queryFn: listarSolicitudesPendientes,
            refetchInterval: 30_000,
            refetchOnWindowFocus: true,
        }).data ?? [];
    const incidentes = useIncidentes().data ?? [];
    return {
        "/": criticosEnCurso(incidentes, salidas).length,
        "/gestion/salidas": salidas.filter((s) => s.alertas?.length > 0).length,
        "/gestion/solicitudes": solicitudes.length,
    };
}

type BarraLateralProps = {
    seccionActiva: string;
};

function BarraLateral({ seccionActiva }: BarraLateralProps) {
    const [colapsada, setColapsada] = useState<boolean>(() => {
        try {
            const guardado = localStorage.getItem("incatour_admin_sidebar_colapsada");
            return guardado !== null ? JSON.parse(guardado) : false;
        } catch {
            return false;
        }
    });

    const usuario = obtenerUsuario();
    const avisos = useAvisosGestion();
    const navegar = useNavigate();
    const [modalSalirAbierto, setModalSalirAbierto] = useState(false);
    const iniciales = usuario
        ? `${usuario.nombre.charAt(0)}${usuario.apellido.charAt(0)}`.toUpperCase()
        : "AD";

    function toggleColapsada() {
        setColapsada((prev) => {
            const nuevo = !prev;
            try {
                localStorage.setItem(
                    "incatour_admin_sidebar_colapsada",
                    JSON.stringify(nuevo),
                );
            } catch {
                // Ignore storage error
            }
            return nuevo;
        });
    }

    const claseElemento = (estaActivo: boolean, secundario?: boolean) =>
        `flex w-full items-center ${
            colapsada ? "justify-center px-2 py-2.5" : "gap-3 px-3.5 py-2.5"
        } rounded-xl transition-colors max-md:px-2.5 max-md:py-2 ${secundario ? "text-body-sm" : "text-body-md"} ${
            estaActivo
                ? "bg-white/15 font-bold text-white md:shadow-[inset_3px_0_0_var(--color-qolle)]"
                : `${secundario ? "text-indigo-claro/85" : "text-indigo-claro"} hover:bg-white/10 hover:text-white`
        }`;

    return (
        <aside
            aria-label="Navegación administrativa"
            className={`flex shrink-0 flex-col bg-indigo text-white transition-all duration-300 md:sticky md:top-0 md:h-screen md:overflow-y-auto max-md:w-full max-md:flex-row max-md:items-center max-md:justify-between max-md:p-3 ${
                colapsada ? "md:w-20 md:px-3.5 md:py-5" : "md:w-62 md:px-5 md:py-5"
            }`}
        >
            {/* CABECERA CON LOGO Y TOGGLE COLAPSAR ESTILO GMAIL */}
            <div
                className={`flex shrink-0 items-center pb-3 max-md:pb-0 ${
                    colapsada ? "flex-col justify-center gap-1.5" : "justify-between"
                }`}
            >
                <Link
                    to="/"
                    className="flex items-center gap-3"
                    title="IncaTour - Inicio de gestión"
                >
                    <div className="grid size-9 shrink-0 place-items-center rounded-full bg-white/15 text-qolle">
                        <Mountain size={20} aria-hidden="true" />
                    </div>
                    {!colapsada && (
                        <span className="font-display text-headline-md font-extrabold tracking-tight text-white max-md:hidden">
                            IncaTour
                        </span>
                    )}
                </Link>

                <button
                    type="button"
                    onClick={toggleColapsada}
                    className="hidden cursor-pointer rounded-lg p-2 text-indigo-claro transition-colors hover:bg-white/10 hover:text-white md:inline-flex"
                    title={colapsada ? "Expandir menú lateral" : "Colapsar menú lateral"}
                    aria-label={colapsada ? "Expandir menú lateral" : "Colapsar menú lateral"}
                >
                    <IconoMenu />
                </button>
            </div>

            {/* LISTA DE NAVEGACIÓN */}
            <nav
                aria-label="Navegación administrativa"
                className="mt-4 flex-1 md:min-h-0 md:overflow-y-auto max-md:mt-0 max-md:ml-3 max-md:flex max-md:min-w-0 max-md:overflow-x-auto"
            >
                <ul className="flex flex-col gap-1 max-md:flex-row max-md:gap-1">
                    {elementosNavegacion.map((elemento, i) => {
                        const primeroSecundario = elemento.secundario && !elementosNavegacion[i - 1]?.secundario;
                        const aviso = avisos[elemento.ruta] ?? 0;
                        const etiqueta = aviso > 0 ? `${elemento.etiqueta} (${aviso} ${aviso === 1 ? "pendiente" : "pendientes"})` : elemento.etiqueta;
                        return (
                        <li key={elemento.etiqueta} className={primeroSecundario ? "md:mt-4 md:border-t md:border-white/15 md:pt-4" : undefined}>
                            <NavLink
                                to={elemento.ruta}
                                end={elemento.ruta === "/"}
                                title={etiqueta}
                                aria-label={etiqueta}
                                className={({ isActive }) => {
                                    const estaActivo =
                                        isActive || elemento.etiqueta === seccionActiva;
                                    return `relative ${claseElemento(estaActivo, elemento.secundario)}`;
                                }}
                            >
                                {/* Expandida va solo el texto, como en el diseño; colapsada y en el celular, el ícono */}
                                <span className={`shrink-0 ${colapsada ? "" : "md:hidden"}`}>{elemento.icono}</span>
                                {!colapsada && (
                                    // min-w-0 + flex-1: las etiquetas largas pasan a dos líneas en vez de empujar el contador afuera
                                    <span className="max-md:hidden min-w-0 flex-1 leading-tight">
                                        {elemento.etiqueta}
                                    </span>
                                )}
                                {/* Número a la derecha; con la barra colapsada o en el celular, solo un punto sobre el ícono */}
                                {aviso > 0 ? (
                                    <span
                                        aria-hidden="true"
                                        className={`cifra shrink-0 rounded-full bg-qolle font-extrabold text-indigo ${
                                            colapsada
                                                ? "absolute right-1.5 top-1.5 size-2.5"
                                                : "ml-auto min-w-6 px-2 text-center text-body-sm leading-6 max-md:absolute max-md:right-0.5 max-md:top-0.5 max-md:size-2.5 max-md:min-w-0 max-md:p-0 max-md:text-[0px]"
                                        }`}
                                    >
                                        {colapsada ? null : aviso}
                                    </span>
                                ) : null}
                            </NavLink>
                        </li>
                        );
                    })}
                </ul>
            </nav>

            {/* ACCESO A TIENDA COMO CLIENTE */}
            <div className="mt-auto shrink-0 border-t border-white/15 pt-3 max-md:hidden">
                <NavLink
                    to="/catalogo?vista=admin"
                    className={`flex items-center ${
                        colapsada ? "justify-center p-2" : "justify-between px-3 py-2"
                    } rounded-xl text-body-sm text-indigo-claro transition-colors hover:bg-white/10 hover:text-white`}
                    title="Ver tienda como cliente (Vista previa)"
                >
                    <span className="flex items-center gap-2">
                        <IconoOjo />
                        {!colapsada && <span>Ver como cliente</span>}
                    </span>
                    {!colapsada && <span aria-hidden="true">↗</span>}
                </NavLink>
            </div>

            {/* USUARIO LOGUEADO */}
            <div className="mt-3 shrink-0 border-t border-white/15 pt-3 text-body-sm max-md:border-none max-md:pt-0">
                {!colapsada ? (
                    <div className="max-md:hidden">
                        
                        <p className="font-bold text-white truncate">
                            {usuario
                                ? `${usuario.nombre} ${usuario.apellido}`
                                : "Administrador/a"}
                        </p>
                        <p className="truncate text-indigo-claro/80">
                            {usuario?.email ?? "Perfil Administrador"}
                        </p>
                    </div>
                ) : (
                    <div
                        className="flex justify-center"
                        title={`Administrador: ${usuario ? `${usuario.nombre} ${usuario.apellido}` : "Admin"}`}
                    >
                        <div className="grid size-8 place-items-center rounded-full bg-white/15 text-body-sm font-bold text-white">
                            {iniciales}
                        </div>
                    </div>
                )}
                {/* Mismo lugar y misma confirmación que en los portales del cliente y del guía */}
                <button
                    type="button"
                    onClick={() => setModalSalirAbierto(true)}
                    className={`mt-3 flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-white/30 text-body-sm font-bold text-white transition-colors hover:bg-white/10 max-md:mt-0 max-md:w-auto max-md:px-3 max-md:py-2 ${
                        colapsada ? "py-2.5" : "px-3 py-2"
                    }`}
                    title="Cerrar sesión"
                    aria-label="Cerrar sesión"
                >
                    <IconoSalir tamano={16} />
                    {!colapsada && <span className="max-md:hidden">Cerrar sesión</span>}
                </button>
            </div>

            <DialogoConfirmacion
                abierto={modalSalirAbierto}
                titulo="¿Deseás cerrar tu sesión?"
                descripcion="Al confirmar, cerrarás tu sesión en el panel de gestión de IncaTour."
                textoConfirmar="Sí, salir"
                textoCancelar="Cancelar"
                onConfirmar={() => {
                    cerrarSesion();
                    navegar("/login", { replace: true });
                }}
                onCancelar={() => setModalSalirAbierto(false)}
            />
        </aside>
    );
}

export default BarraLateral;
