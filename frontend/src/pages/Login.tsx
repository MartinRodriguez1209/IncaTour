import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Eye, EyeOff, Mountain } from "lucide-react";
import {
    esquemaLogin,
    useIniciarSesion,
    type DatosLogin,
} from "../services/autenticacionService";
import { resolverUrlImagenPaquete } from "../services/paqueteService";
import { obtenerToken, obtenerUsuario } from "../services/sesionService";

function Login() {
    const navegar = useNavigate();
    const ubicacion = useLocation();
    // FE-48: el destino también puede venir en ?desde= (recarga por sesión vencida); solo rutas internas
    const desdeQuery = new URLSearchParams(ubicacion.search).get("desde");
    const destino =
        (ubicacion.state as { desde?: string } | null)?.desde ??
        (desdeQuery?.startsWith("/") && !desdeQuery.startsWith("//")
            ? desdeQuery
            : "/");
    const iniciarSesion = useIniciarSesion();
    const [verContrasenia, setVerContrasenia] = useState(false);
    const [imagenOculta, setImagenOculta] = useState(false);

    const {
        register,
        handleSubmit,
        formState: { errors },
    } = useForm<DatosLogin>({
        resolver: zodResolver(esquemaLogin),
        defaultValues: { email: "", contrasenia: "" },
    });

    useEffect(() => {
        document.title = "Ingresar · IncaTour";
    }, []);

    const usuarioActual = obtenerUsuario();
    if (obtenerToken() && usuarioActual) {
        const rutaPorRol =
            usuarioActual.rol === "CLIENTE"
                ? "/catalogo"
                : usuarioActual.rol === "GUIA"
                  ? "/guia"
                  : "/";
        return (
            <Navigate to={destino !== "/" ? destino : rutaPorRol} replace />
        );
    }

    function enviar(datos: DatosLogin) {
        iniciarSesion.mutate(datos, {
            onSuccess: (usuario) => {
                const rutaPorRol =
                    usuario.rol === "CLIENTE"
                        ? "/catalogo"
                        : usuario.rol === "GUIA"
                          ? "/guia"
                          : "/";
                navegar(destino !== "/" ? destino : rutaPorRol, {
                    replace: true,
                });
            },
        });
    }

    return (
        <div className="portal-moderna flex min-h-screen flex-col bg-algodon text-indigo antialiased selection:bg-indigo-claro selection:text-indigo">
            {/* Patrón textil andino Pallay */}
            <svg
                width="0"
                height="0"
                className="absolute"
                aria-hidden="true"
            >
                <defs>
                    <pattern
                        id="pallay-login"
                        width="22"
                        height="22"
                        patternUnits="userSpaceOnUse"
                    >
                        <rect width="22" height="22" fill="#232850" />
                        <rect width="22" height="2.5" fill="#2F6B2C" />
                        <rect y="19.5" width="22" height="2.5" fill="#2F6B2C" />
                        <polygon
                            points="11,4 18,11 11,18 4,11"
                            fill="#A3123A"
                        />
                        <polygon
                            points="11,8 14,11 11,14 8,11"
                            fill="#E8A817"
                        />
                        <polygon points="0,7 4,11 0,15" fill="#FFFFFF" />
                        <polygon points="22,7 18,11 22,15" fill="#FFFFFF" />
                    </pattern>
                </defs>
            </svg>

            {/* CABECERA SIMPLE */}
            <header className="mx-auto flex w-full max-w-[1120px] items-center justify-between gap-4 px-4 pt-6 pb-4 sm:px-8">
                <Link
                    to="/catalogo"
                    className="group flex items-center gap-2.5"
                >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-indigo text-qolle transition-transform duration-200 group-hover:scale-105">
                        <Mountain className="size-5" aria-hidden="true" />
                    </span>
                    <span className="font-headline text-2xl font-extrabold tracking-tight text-indigo">
                        IncaTour
                    </span>
                </Link>

                <Link
                    to="/catalogo"
                    className="inline-flex h-10 items-center justify-center rounded-full border border-linea bg-white px-5 text-sm font-bold text-indigo transition hover:bg-indigo-claro"
                >
                    ← Explorar catálogo
                </Link>
            </header>

            {/* CUERPO EN DOS COLUMNAS */}
            <main className="mx-auto flex w-full max-w-[1120px] flex-1 items-center px-4 py-6 sm:px-8 sm:py-10">
                <div className="grid w-full grid-cols-1 items-stretch gap-8 lg:grid-cols-2">
                    {/* Postal Andina */}
                    <section className="relative flex min-h-[300px] flex-col justify-between overflow-hidden rounded-3xl border border-linea bg-indigo lg:min-h-[560px]">
                        {!imagenOculta ? (
                            <img
                                src={resolverUrlImagenPaquete(
                                    "/imagenes/catalogo/camino_inca_tradicional.jpg",
                                )}
                                alt="Sendero andino hacia Machu Picchu"
                                onError={() => setImagenOculta(true)}
                                className="absolute inset-0 size-full object-cover"
                            />
                        ) : null}
                        <div className="absolute inset-0 bg-gradient-to-t from-indigo via-indigo/70 to-indigo/20" />

                        <div className="relative z-10 p-6 sm:p-10">
                            <span className="inline-flex items-center rounded-full border border-white/25 bg-white/15 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-white backdrop-blur-md">
                                Expediciones Andinas
                            </span>
                        </div>

                        <div className="relative z-10 space-y-6">
                            <div className="px-6 sm:px-10">
                                <h2 className="font-headline text-3xl leading-tight font-extrabold text-white sm:text-[34px]">
                                    Tu próxima travesía por los Andes empieza
                                    acá.
                                </h2>
                                <p className="mt-3 max-w-md text-base leading-relaxed text-white/90">
                                    Consultá tu itinerario, descargá tus
                                    comprobantes o gestioná salidas y
                                    recorridos.
                                </p>
                            </div>

                            <svg
                                className="block h-5 w-full"
                                aria-hidden="true"
                            >
                                <rect
                                    width="100%"
                                    height="20"
                                    fill="url(#pallay-login)"
                                />
                            </svg>
                        </div>
                    </section>

                    {/* Formulario de Ingreso */}
                    <section className="flex flex-col justify-center rounded-3xl border border-linea bg-white p-7 shadow-xs sm:p-10">
                        <div className="mb-7">
                            <p className="mb-2 text-xs font-bold tracking-[0.07em] text-cochinilla uppercase">
                                Acceso a IncaTour
                            </p>
                            <h1 className="font-headline text-3xl font-extrabold text-indigo sm:text-[34px]">
                                Ingresar a tu cuenta
                            </h1>
                            <p className="mt-2 text-sm text-indigo-2 sm:text-base">
                                Usá el correo con el que reservaste o tu cuenta
                                operativa.
                            </p>
                        </div>

                        {iniciarSesion.isError ? (
                            <div
                                role="alert"
                                className="mb-5 rounded-2xl border-l-4 border-critico bg-critico-tint p-4 text-sm font-medium text-critico-ink"
                            >
                                {iniciarSesion.error.message}
                            </div>
                        ) : null}

                        <form
                            onSubmit={handleSubmit(enviar)}
                            noValidate
                            className="space-y-5"
                        >
                            <div>
                                <label
                                    htmlFor="login-email"
                                    className="mb-2 block text-sm font-bold text-indigo"
                                >
                                    Correo electrónico
                                </label>
                                <input
                                    id="login-email"
                                    type="email"
                                    autoComplete="username"
                                    placeholder="juan@ejemplo.com"
                                    {...register("email")}
                                    className={`h-12 w-full rounded-xl border bg-white px-4 text-base text-indigo transition outline-none placeholder:text-indigo-2/55 focus:border-indigo focus:ring-2 focus:ring-indigo/15 ${
                                        errors.email
                                            ? "border-2 border-critico"
                                            : "border-linea"
                                    }`}
                                />
                                {errors.email ? (
                                    <p
                                        role="alert"
                                        className="mt-1.5 text-xs font-bold text-critico"
                                    >
                                        {errors.email.message}
                                    </p>
                                ) : null}
                            </div>

                            <div>
                                <label
                                    htmlFor="login-contrasenia"
                                    className="mb-2 block text-sm font-bold text-indigo"
                                >
                                    Contraseña
                                </label>
                                <div className="relative flex items-center">
                                    <input
                                        id="login-contrasenia"
                                        type={
                                            verContrasenia ? "text" : "password"
                                        }
                                        autoComplete="current-password"
                                        placeholder="••••••••"
                                        {...register("contrasenia")}
                                        className={`h-12 w-full rounded-xl border bg-white pr-28 pl-4 text-base text-indigo transition outline-none placeholder:text-indigo-2/55 focus:border-indigo focus:ring-2 focus:ring-indigo/15 ${
                                            errors.contrasenia
                                                ? "border-2 border-critico"
                                                : "border-linea"
                                        }`}
                                    />
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setVerContrasenia((v) => !v)
                                        }
                                        aria-pressed={verContrasenia}
                                        aria-label={
                                            verContrasenia
                                                ? "Ocultar contraseña"
                                                : "Mostrar contraseña"
                                        }
                                        className="absolute right-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-indigo-2 transition hover:bg-indigo-claro hover:text-indigo"
                                    >
                                        {verContrasenia ? (
                                            <EyeOff
                                                className="size-4"
                                                aria-hidden="true"
                                            />
                                        ) : (
                                            <Eye
                                                className="size-4"
                                                aria-hidden="true"
                                            />
                                        )}
                                        <span>
                                            {verContrasenia
                                                ? "Ocultar"
                                                : "Mostrar"}
                                        </span>
                                    </button>
                                </div>
                                {errors.contrasenia ? (
                                    <p
                                        role="alert"
                                        className="mt-1.5 text-xs font-bold text-critico"
                                    >
                                        {errors.contrasenia.message}
                                    </p>
                                ) : null}
                            </div>

                            <div className="pt-2">
                                <button
                                    type="submit"
                                    aria-busy={iniciarSesion.isPending}
                                    disabled={iniciarSesion.isPending}
                                    className="inline-flex h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-cochinilla px-6 text-base font-bold text-white transition hover:bg-cochinilla-hover disabled:cursor-not-allowed disabled:opacity-65"
                                >
                                    <span>
                                        {iniciarSesion.isPending
                                            ? "Ingresando..."
                                            : "Ingresar"}
                                    </span>
                                    {!iniciarSesion.isPending ? (
                                        <ArrowRight
                                            className="size-4"
                                            aria-hidden="true"
                                        />
                                    ) : null}
                                </button>
                            </div>
                        </form>

                        <div className="my-7 border-t border-linea" />

                        <div className="space-y-3 rounded-2xl border border-linea bg-algodon p-5 text-center">
                            <p className="text-sm text-indigo-2">
                                ¿Todavía no tenés cuenta de viajero?
                            </p>
                            <Link
                                to="/registro"
                                className="inline-flex h-11 w-full items-center justify-center rounded-full border border-linea bg-white px-5 text-sm font-bold text-indigo transition hover:bg-indigo-claro"
                            >
                                Crear cuenta gratis
                            </Link>
                        </div>
                    </section>
                </div>
            </main>

            <footer className="mt-auto border-t border-linea bg-algodon">
                <div className="mx-auto flex max-w-[1120px] flex-col items-center justify-between gap-3 px-4 py-5 text-xs text-indigo-2 sm:flex-row sm:px-8">
                    <p>© 2026 IncaTour · Expediciones Andinas · Cusco, Perú</p>
                    <div className="flex flex-wrap items-center gap-5 font-bold">
                        <Link
                            to="/catalogo"
                            className="transition hover:text-cochinilla"
                        >
                            Catálogo público
                        </Link>
                        <Link
                            to="/registro"
                            className="transition hover:text-cochinilla"
                        >
                            Registrarse
                        </Link>
                    </div>
                </div>
            </footer>
        </div>
    );
}

export default Login;
