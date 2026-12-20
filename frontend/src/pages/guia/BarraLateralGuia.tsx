import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, Bell, Compass, Home, LogOut, Route, WifiOff } from "lucide-react";
import type { UsuarioSesion } from "../../services/sesionService";

export type SeccionGuia =
    | "inicio"
    | "salidas"
    | "recorridos"
    | "novedades"
    | "incidentes";

type BarraLateralGuiaProps = {
    seccionActiva: SeccionGuia;
    onCambiarSeccion: (seccion: SeccionGuia) => void;
    onAbrirSalir: () => void;
    usuario: UsuarioSesion | null;
    pendientesDeEnvio?: number;
    avancesPendientesCount?: number;
    incidentesPendientesCount?: number;
};

type ElementoNav = {
    clave: SeccionGuia;
    etiqueta: string;
    corta: string;
    icono: ReactNode;
};

const elementos: ElementoNav[] = [
    { clave: "inicio", etiqueta: "Inicio", corta: "Inicio", icono: <Home className="size-4" aria-hidden /> },
    { clave: "salidas", etiqueta: "Mis salidas", corta: "Salidas", icono: <Compass className="size-4" aria-hidden /> },
    { clave: "recorridos", etiqueta: "Recorridos", corta: "Recorrido", icono: <Route className="size-4" aria-hidden /> },
    { clave: "novedades", etiqueta: "Avances y novedades", corta: "Novedades", icono: <Bell className="size-4" aria-hidden /> },
    { clave: "incidentes", etiqueta: "Incidentes", corta: "Incidentes", icono: <AlertTriangle className="size-4" aria-hidden /> },
];

function obtenerInicialesGuia(usuario: UsuarioSesion | null): string {
    if (!usuario) return "GM";
    const n = usuario.nombre?.trim().charAt(0) ?? "";
    const a = usuario.apellido?.trim().charAt(0) ?? "";
    return `${n}${a}`.toUpperCase() || "GM";
}

export function BarraLateralGuia({
    seccionActiva,
    onCambiarSeccion,
    onAbrirSalir,
    usuario,
    pendientesDeEnvio = 0,
    avancesPendientesCount = 0,
    incidentesPendientesCount = 0,
}: BarraLateralGuiaProps) {
    const [enLinea, setEnLinea] = useState<boolean>(() =>
        typeof navigator !== "undefined" ? navigator.onLine : true,
    );

    useEffect(() => {
        const marcarOnline = () => setEnLinea(true);
        const marcarOffline = () => setEnLinea(false);
        window.addEventListener("online", marcarOnline);
        window.addEventListener("offline", marcarOffline);
        return () => {
            window.removeEventListener("online", marcarOnline);
            window.removeEventListener("offline", marcarOffline);
        };
    }, []);

    const iniciales = obtenerInicialesGuia(usuario);
    const nombreCompleto = usuario
        ? `${usuario.nombre} ${usuario.apellido}`.trim()
        : "Guía asignado";

    function tienePuntoPendiente(clave: SeccionGuia): boolean {
        if (clave === "novedades") return avancesPendientesCount > 0;
        if (clave === "incidentes") return incidentesPendientesCount > 0;
        return false;
    }

    return (
        <>
            {/* BARRA SUPERIOR TRANSLÚCIDA (MODERNA) */}
            <header
                aria-label="Cabecera del portal del guía"
                className="sticky top-0 z-30 border-b border-linea bg-white/92 backdrop-blur-md"
            >
                <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3.5 py-2.5 sm:px-6 sm:py-3">
                    {/* Marca + rol Guía */}
                    <button
                        type="button"
                        onClick={() => onCambiarSeccion("inicio")}
                        className="flex min-w-0 cursor-pointer items-center gap-2 text-left"
                    >
                        <span
                            aria-hidden
                            className="grid size-9 shrink-0 place-items-center rounded-full bg-indigo shadow-xs"
                        >
                            <svg
                                viewBox="0 0 24 24"
                                className="size-4.5 text-qolle"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth={2.2}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            >
                                <path d="m8 3 4 8 5-5 5 15H2L8 3z" />
                            </svg>
                        </span>
                        <span className="truncate font-headline text-xl font-extrabold tracking-tight text-indigo">
                            IncaTour
                        </span>
                        <span className="rounded-full bg-indigo-claro px-2.5 py-0.5 text-[11px] font-extrabold text-indigo">
                            Guía
                        </span>
                    </button>

                    {/* Navegación central en píldora (escritorio / tablet horizontal) */}
                    <nav
                        aria-label="Secciones del portal en escritorio"
                        className="hidden items-center gap-1 rounded-full bg-piedra p-1 lg:flex"
                    >
                        {elementos.map((item) => {
                            const estaActivo = seccionActiva === item.clave;
                            const conPunto = tienePuntoPendiente(item.clave);
                            return (
                                <button
                                    key={item.clave}
                                    type="button"
                                    onClick={() => onCambiarSeccion(item.clave)}
                                    aria-current={estaActivo ? "page" : undefined}
                                    className={`relative inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                                        estaActivo
                                            ? "bg-indigo text-white shadow-xs"
                                            : "text-indigo-2 hover:bg-white/70 hover:text-indigo"
                                    }`}
                                >
                                    {item.icono}
                                    <span>{item.corta}</span>
                                    {conPunto ? (
                                        <span
                                            aria-hidden
                                            className="size-2 rounded-full bg-qolle ring-2 ring-white"
                                        />
                                    ) : null}
                                </button>
                            );
                        })}
                    </nav>

                    {/* Estado de señal / cola + perfil + salir */}
                    <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                        {pendientesDeEnvio > 0 ? (
                            <span className="cifra inline-flex items-center gap-1.5 rounded-full border border-espera/30 bg-espera-tint px-2.5 py-1 text-[11px] font-extrabold text-espera sm:px-3 sm:text-xs">
                                <WifiOff className="size-3.5 shrink-0" aria-hidden />
                                <span>{pendientesDeEnvio} sin enviar</span>
                            </span>
                        ) : !enLinea ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-espera/30 bg-espera-tint px-2.5 py-1 text-[11px] font-extrabold text-espera sm:px-3 sm:text-xs">
                                <WifiOff className="size-3.5 shrink-0" aria-hidden />
                                <span>Sin señal</span>
                            </span>
                        ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-chilca/25 bg-chilca-tint px-2.5 py-1 text-[11px] font-extrabold text-chilca sm:px-3 sm:text-xs">
                                <span className="size-2 shrink-0 rounded-full bg-chilca" aria-hidden />
                                <span>En línea</span>
                            </span>
                        )}

                        <span
                            title={nombreCompleto}
                            className="grid size-8.5 shrink-0 place-items-center rounded-full bg-indigo text-xs font-extrabold text-white sm:size-9"
                        >
                            {iniciales}
                        </span>

                        <button
                            type="button"
                            onClick={onAbrirSalir}
                            aria-label="Cerrar sesión"
                            title="Cerrar sesión"
                            className="inline-flex min-h-[38px] min-w-[38px] cursor-pointer items-center justify-center gap-1.5 rounded-full border border-linea bg-white px-2.5 py-1.5 text-xs font-bold text-indigo transition hover:border-indigo/40 hover:bg-indigo-claro sm:px-3.5"
                        >
                            <LogOut className="size-4 shrink-0 text-cochinilla" aria-hidden />
                            <span className="hidden sm:inline">Salir</span>
                        </button>
                    </div>
                </div>
            </header>

            {/* BARRA INFERIOR MÓVIL / TABLET VERTICAL (TIPO APP DE TERRENO) */}
            <nav
                aria-label="Secciones del portal"
                className="fixed inset-x-0 bottom-0 z-30 border-t border-linea bg-white/96 px-1.5 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] shadow-[0_-6px_20px_rgba(35,40,80,0.08)] backdrop-blur-md lg:hidden"
            >
                <ul className="mx-auto grid max-w-lg grid-cols-5 gap-1">
                    {elementos.map((item) => {
                        const estaActivo = seccionActiva === item.clave;
                        const conPunto = tienePuntoPendiente(item.clave);
                        return (
                            <li key={item.clave} className="min-w-0">
                                <button
                                    type="button"
                                    onClick={() => onCambiarSeccion(item.clave)}
                                    aria-label={item.etiqueta}
                                    aria-current={estaActivo ? "page" : undefined}
                                    className={`relative flex min-h-[50px] w-full cursor-pointer flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1.5 text-[11px] font-bold leading-tight transition ${
                                        estaActivo
                                            ? "bg-indigo text-white shadow-sm"
                                            : "text-indigo-2 hover:bg-indigo-claro/70 hover:text-indigo"
                                    }`}
                                >
                                    <span className="relative shrink-0">
                                        {item.icono}
                                        {conPunto ? (
                                            <span
                                                aria-hidden
                                                className="absolute -top-0.5 -right-1.5 size-2 rounded-full bg-qolle ring-2 ring-white"
                                            />
                                        ) : null}
                                    </span>
                                    <span className="max-w-full truncate">{item.corta}</span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            </nav>
        </>
    );
}
