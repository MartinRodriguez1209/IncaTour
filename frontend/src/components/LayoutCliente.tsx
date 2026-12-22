import { Suspense, useState, type ReactNode } from "react";
import {
    Link,
    useLocation,
    useNavigate,
    useSearchParams,
} from "react-router-dom";
import { LogOut, Menu, Mountain, X } from "lucide-react";
import DialogoConfirmacion from "./DialogoConfirmacion";
import EstadoListado from "./EstadoListado";
import LimiteDeError from "./LimiteDeError";
import {
    limpiarSesion,
    obtenerToken,
    obtenerUsuario,
} from "../services/sesionService";

type LayoutClienteProps = {
    children: ReactNode;
};

function LayoutCliente({ children }: LayoutClienteProps) {
    const navegar = useNavigate();
    const { pathname } = useLocation();
    const [searchParams] = useSearchParams();
    const [modalSalirAbierto, setModalSalirAbierto] = useState(false);
    const [menuMovilAbierto, setMenuMovilAbierto] = useState(false);

    const esVistaPreviaAdmin = searchParams.get("vista") === "admin";
    const tieneToken = Boolean(obtenerToken());
    const usuario = tieneToken ? obtenerUsuario() : null;
    const esCliente = usuario?.rol === "CLIENTE";

    const rutaCatalogo = esVistaPreviaAdmin
        ? "/catalogo?vista=admin"
        : "/catalogo";

    const inicialesUsuario = usuario
        ? `${usuario.nombre?.charAt(0) ?? ""}${usuario.apellido?.charAt(0) ?? ""}`.toUpperCase() ||
          "IT"
        : "";

    function confirmarCerrarSesion() {
        limpiarSesion();
        setModalSalirAbierto(false);
        setMenuMovilAbierto(false);
        navegar("/login", { replace: true });
    }

    const enCatalogo = pathname === "/catalogo";
    const enReservas =
        pathname.startsWith("/mis-reservas") ||
        pathname.startsWith("/cliente/reservas");
    const enResenias =
        pathname.startsWith("/mis-resenias") ||
        pathname.startsWith("/cliente/resenias");
    const enCuenta =
        pathname.startsWith("/mi-cuenta") ||
        pathname.startsWith("/cliente/cuenta");
    const enRegistro =
        pathname.startsWith("/registro") ||
        pathname.startsWith("/cliente/registro");

    const clasePildoraNav = (activo: boolean) =>
        `inline-flex items-center justify-center rounded-full px-4 py-2 text-sm font-bold transition-colors ${
            activo
                ? "bg-indigo text-white shadow-xs"
                : "text-indigo-2 hover:bg-white/70 hover:text-indigo"
        }`;

    return (
        <div className="portal-moderna flex min-h-screen flex-col bg-algodon text-indigo antialiased selection:bg-indigo-claro selection:text-indigo">
            {/* BANNER DE VISTA PREVIA CUANDO EL ADMIN ENTRA A VER CÓMO LO VE EL CLIENTE */}
            {esVistaPreviaAdmin || usuario?.rol === "ADMIN" ? (
                <div className="border-b border-white/15 bg-indigo px-4 py-2.5 text-xs text-white sm:px-6">
                    <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full bg-qolle px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-indigo">
                                Vista previa de Administrador
                            </span>
                            <span className="text-indigo-claro">
                                Estás visualizando el portal del cliente. Para
                                reservar, cancelar o reseñar, ingresá con una
                                cuenta de perfil CLIENTE.
                            </span>
                        </div>

                        <Link
                            to="/gestion/paquetes"
                            className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1 font-bold text-white transition hover:bg-white/25"
                        >
                            ← Volver al Panel de Gestión
                        </Link>
                    </div>
                </div>
            ) : null}

            {/* BARRA SUPERIOR MODERNA */}
            <header className="sticky top-0 z-40 w-full border-b border-linea bg-white/90 backdrop-blur-xl">
                <div className="mx-auto flex h-18 max-w-[1240px] items-center justify-between gap-3 px-4 sm:h-20 sm:px-6">
                    {/* Marca IncaTour */}
                    <Link
                        to={rutaCatalogo}
                        onClick={() => setMenuMovilAbierto(false)}
                        className="group flex shrink-0 items-center gap-2.5"
                        title="IncaTour · Inicio"
                    >
                        <span className="flex size-10 items-center justify-center rounded-full bg-indigo text-qolle shadow-xs transition-transform duration-200 group-hover:scale-105">
                            <Mountain className="size-5" aria-hidden="true" />
                        </span>
                        <span className="font-headline text-2xl font-extrabold tracking-tight text-indigo">
                            IncaTour
                        </span>
                    </Link>

                    {/* Píldora central de navegación (Escritorio) */}
                    <nav
                        aria-label="Secciones del portal del cliente"
                        className="hidden items-center gap-1 rounded-full border border-linea bg-piedra/75 p-1.5 md:flex"
                    >
                        <Link
                            to={rutaCatalogo}
                            aria-current={enCatalogo ? "page" : undefined}
                            className={clasePildoraNav(enCatalogo)}
                        >
                            Circuitos
                        </Link>

                        {!usuario && enCatalogo ? (
                            <a
                                href="#salidas"
                                className={clasePildoraNav(false)}
                            >
                                Próximas salidas
                            </a>
                        ) : null}

                        {usuario && esCliente ? (
                            <>
                                <Link
                                    to="/mis-reservas"
                                    aria-current={
                                        enReservas ? "page" : undefined
                                    }
                                    className={clasePildoraNav(enReservas)}
                                >
                                    Mis reservas
                                </Link>
                                <Link
                                    to="/mis-resenias"
                                    aria-current={
                                        enResenias ? "page" : undefined
                                    }
                                    className={clasePildoraNav(enResenias)}
                                >
                                    Publicar reseña
                                </Link>
                                <Link
                                    to="/mi-cuenta"
                                    aria-current={enCuenta ? "page" : undefined}
                                    className={clasePildoraNav(enCuenta)}
                                >
                                    Mi cuenta
                                </Link>
                            </>
                        ) : null}
                    </nav>

                    {/* Acciones de sesión a la derecha */}
                    <div className="flex items-center gap-2 sm:gap-3">
                        {usuario ? (
                            <>
                                {esCliente ? (
                                    <Link
                                        to="/mi-cuenta"
                                        className="hidden items-center gap-2.5 rounded-full border border-linea bg-white py-1.5 pr-3.5 pl-1.5 text-sm font-bold text-indigo transition hover:bg-indigo-claro sm:inline-flex"
                                        title="Ir a Mi cuenta"
                                    >
                                        <span className="flex size-7 items-center justify-center rounded-full bg-indigo text-xs font-extrabold text-white">
                                            {inicialesUsuario}
                                        </span>
                                        <span className="max-w-36 truncate">
                                            {usuario.nombre} {usuario.apellido}
                                        </span>
                                    </Link>
                                ) : (
                                    <span className="hidden items-center gap-2 rounded-full border border-linea bg-algodon py-1.5 pr-3.5 pl-1.5 text-xs font-bold text-indigo sm:inline-flex">
                                        <span className="flex size-7 items-center justify-center rounded-full bg-indigo text-xs font-extrabold text-white">
                                            {inicialesUsuario}
                                        </span>
                                        <span>{usuario.nombre}</span>
                                    </span>
                                )}

                                <button
                                    type="button"
                                    onClick={() => setModalSalirAbierto(true)}
                                    className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-linea bg-white px-3.5 text-xs font-bold text-indigo transition hover:bg-indigo-claro sm:h-11 sm:px-4 sm:text-sm"
                                    title={`Cerrar sesión (${usuario.nombre})`}
                                >
                                    <LogOut
                                        className="size-4 text-cochinilla"
                                        aria-hidden="true"
                                    />
                                    <span className="max-sm:hidden">
                                        Cerrar sesión
                                    </span>
                                </button>
                            </>
                        ) : (
                            <>
                                <Link
                                    to="/registro"
                                    aria-current={
                                        enRegistro ? "page" : undefined
                                    }
                                    className={`hidden h-11 items-center justify-center rounded-full px-5 text-sm font-bold transition sm:inline-flex ${
                                        enRegistro
                                            ? "bg-indigo text-white"
                                            : "border border-linea bg-white text-indigo hover:bg-indigo-claro"
                                    }`}
                                >
                                    Crear cuenta
                                </Link>
                                <Link
                                    to="/login"
                                    state={{ desde: "/catalogo" }}
                                    className="inline-flex h-10 items-center justify-center rounded-full bg-cochinilla px-4 text-sm font-bold text-white transition hover:bg-cochinilla-hover sm:h-11 sm:px-6"
                                >
                                    Iniciar sesión
                                </Link>
                            </>
                        )}

                        {/* Botón de menú móvil */}
                        <button
                            type="button"
                            onClick={() => setMenuMovilAbierto((v) => !v)}
                            aria-expanded={menuMovilAbierto}
                            aria-label={
                                menuMovilAbierto
                                    ? "Cerrar menú de navegación"
                                    : "Abrir menú de navegación"
                            }
                            className="inline-flex size-10 items-center justify-center rounded-full border border-linea bg-white text-indigo transition hover:bg-indigo-claro md:hidden"
                        >
                            {menuMovilAbierto ? (
                                <X className="size-5" aria-hidden="true" />
                            ) : (
                                <Menu className="size-5" aria-hidden="true" />
                            )}
                        </button>
                    </div>
                </div>

                {/* Panel desplegable móvil sin scroll horizontal */}
                {menuMovilAbierto ? (
                    <nav
                        aria-label="Navegación móvil del cliente"
                        className="border-t border-linea bg-white px-4 py-3 md:hidden"
                    >
                        <div className="flex flex-col gap-1.5">
                            <Link
                                to={rutaCatalogo}
                                onClick={() => setMenuMovilAbierto(false)}
                                className={`rounded-2xl px-4 py-2.5 text-sm font-bold ${
                                    enCatalogo
                                        ? "bg-indigo text-white"
                                        : "text-indigo hover:bg-indigo-claro"
                                }`}
                            >
                                Circuitos y paquetes
                            </Link>

                            {usuario && esCliente ? (
                                <>
                                    <Link
                                        to="/mis-reservas"
                                        onClick={() =>
                                            setMenuMovilAbierto(false)
                                        }
                                        className={`rounded-2xl px-4 py-2.5 text-sm font-bold ${
                                            enReservas
                                                ? "bg-indigo text-white"
                                                : "text-indigo hover:bg-indigo-claro"
                                        }`}
                                    >
                                        Mis reservas
                                    </Link>
                                    <Link
                                        to="/mis-resenias"
                                        onClick={() =>
                                            setMenuMovilAbierto(false)
                                        }
                                        className={`rounded-2xl px-4 py-2.5 text-sm font-bold ${
                                            enResenias
                                                ? "bg-indigo text-white"
                                                : "text-indigo hover:bg-indigo-claro"
                                        }`}
                                    >
                                        Publicar reseña
                                    </Link>
                                    <Link
                                        to="/mi-cuenta"
                                        onClick={() =>
                                            setMenuMovilAbierto(false)
                                        }
                                        className={`rounded-2xl px-4 py-2.5 text-sm font-bold ${
                                            enCuenta
                                                ? "bg-indigo text-white"
                                                : "text-indigo hover:bg-indigo-claro"
                                        }`}
                                    >
                                        Mi cuenta ({usuario.nombre})
                                    </Link>
                                </>
                            ) : null}

                            {!usuario ? (
                                <Link
                                    to="/registro"
                                    onClick={() => setMenuMovilAbierto(false)}
                                    className={`rounded-2xl px-4 py-2.5 text-sm font-bold ${
                                        enRegistro
                                            ? "bg-indigo text-white"
                                            : "text-indigo hover:bg-indigo-claro"
                                    }`}
                                >
                                    Crear cuenta
                                </Link>
                            ) : null}
                        </div>
                    </nav>
                ) : null}
            </header>

            {/* CONTENIDO PRINCIPAL */}
            <main className="mx-auto w-full max-w-[1240px] min-w-0 flex-1 overflow-x-hidden px-4 py-6 sm:px-6 md:py-10">
                <LimiteDeError>
                    <Suspense fallback={<EstadoListado estado="cargando" />}>
                        {children}
                    </Suspense>
                </LimiteDeError>
            </main>

            {/* PIE DE PÁGINA EDITORIAL ANDINO */}
            <footer className="mt-auto border-t border-white/10 bg-indigo-hover text-indigo-claro">
                <div className="mx-auto flex max-w-[1240px] flex-col items-center justify-between gap-4 px-4 py-7 text-sm sm:px-6 md:flex-row">
                    <div className="flex items-center gap-3">
                        <span className="font-headline text-xl font-extrabold text-white">
                            IncaTour
                        </span>
                        <span className="text-indigo-claro/80">
                            Expediciones Andinas · Cusco, Perú
                        </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-5 text-xs font-bold sm:text-sm">
                        <Link
                            to={rutaCatalogo}
                            className="transition hover:text-white"
                        >
                            Circuitos
                        </Link>
                        {usuario && esCliente ? (
                            <>
                                <Link
                                    to="/mis-reservas"
                                    className="transition hover:text-white"
                                >
                                    Mis reservas
                                </Link>
                                <Link
                                    to="/mis-resenias"
                                    className="transition hover:text-white"
                                >
                                    Reseñas
                                </Link>
                                <Link
                                    to="/mi-cuenta"
                                    className="transition hover:text-white"
                                >
                                    Mi cuenta
                                </Link>
                            </>
                        ) : (
                            <>
                                <Link
                                    to="/registro"
                                    className="transition hover:text-white"
                                >
                                    Crear cuenta
                                </Link>
                                <Link
                                    to="/login"
                                    className="transition hover:text-white"
                                >
                                    Ingresar
                                </Link>
                            </>
                        )}
                    </div>

                    <p className="text-xs text-indigo-claro/85 sm:text-sm">
                        Soporte en ruta:{" "}
                        <span className="cifra font-bold text-white">
                            +51 84 000 000
                        </span>
                    </p>
                </div>
            </footer>

            <DialogoConfirmacion
                abierto={modalSalirAbierto}
                titulo="¿Deseás cerrar tu sesión?"
                descripcion="Al confirmar, cerrarás tu sesión actual en el portal de clientes de IncaTour."
                textoConfirmar="Sí, salir"
                textoCancelar="Cancelar"
                onConfirmar={confirmarCerrarSesion}
                onCancelar={() => setModalSalirAbierto(false)}
            />
        </div>
    );
}

export default LayoutCliente;
