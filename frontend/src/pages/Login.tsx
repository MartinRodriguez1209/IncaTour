import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import Alerta from "../components/Alerta";
import Boton from "../components/Boton";
import {
    esquemaLogin,
    useIniciarSesion,
    type DatosLogin,
} from "../services/autenticacionService";
import {
    resolverDestinoPorRol,
    useSesion,
} from "../services/sesionService";

function Login() {
    const navegar = useNavigate();
    const ubicacion = useLocation();
    // FE-48: el destino también puede venir en ?desde= (recarga por sesión vencida); solo rutas internas
    const desdeQuery = new URLSearchParams(ubicacion.search).get("desde");
    const destino =
        (ubicacion.state as { desde?: string } | null)?.desde ??
        (desdeQuery?.startsWith("/") && !desdeQuery.startsWith("//") ? desdeQuery : "/");
    const iniciarSesion = useIniciarSesion();
    const { token, usuario: usuarioActual } = useSesion();
    const [verContrasenia, setVerContrasenia] = useState(false);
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

    if (token && usuarioActual) {
        return (
            <Navigate
                to={resolverDestinoPorRol(usuarioActual.rol, destino)}
                replace
            />
        );
    }

    function enviar(datos: DatosLogin) {
        iniciarSesion.mutate(datos, {
            onSuccess: (usuario) => {
                navegar(resolverDestinoPorRol(usuario.rol, destino), {
                    replace: true,
                });
            },
        });
    }

    return (
        <main className="grid min-h-screen place-items-center bg-fondo p-6">
            <form
                onSubmit={handleSubmit(enviar)}
                noValidate
                className="w-full max-w-sm space-y-5 rounded-tarjeta border border-borde bg-white p-8 shadow-tarjeta"
            >
                <div>
                    <p className="text-sm font-semibold uppercase tracking-wide text-texto-suave">
                        IncaTour
                    </p>
                    <h1 className="text-2xl font-bold text-navegacion">Ingresar</h1>
                    <p className="mt-1 text-sm text-texto-suave">
                        Portal de acceso IncaTour.
                    </p>
                </div>

                {iniciarSesion.isError ? (
                    <Alerta tipo="error">{iniciarSesion.error.message}</Alerta>
                ) : null}

                <label className="grid gap-2 text-sm font-semibold text-texto">
                    Correo electrónico
                    <input
                        type="email"
                        autoComplete="username"
                        {...register("email")}
                        className="rounded-control border border-borde px-3 py-2 font-normal outline-none focus:border-marca focus:ring-2 focus:ring-marca/20"
                    />
                    {errors.email ? (
                        <span role="alert" className="text-xs font-normal text-peligro">
                            {errors.email.message}
                        </span>
                    ) : null}
                </label>

                <label className="grid gap-2 text-sm font-semibold text-texto">
                    Contraseña
                    <span className="relative">
                        <input
                            type={verContrasenia ? "text" : "password"}
                            autoComplete="current-password"
                            {...register("contrasenia")}
                            className="w-full rounded-control border border-borde py-2 pl-3 pr-20 font-normal outline-none focus:border-marca focus:ring-2 focus:ring-marca/20"
                        />
                        <button
                            type="button"
                            onClick={() => setVerContrasenia((v) => !v)}
                            aria-pressed={verContrasenia}
                            aria-label={verContrasenia ? "Ocultar contraseña" : "Mostrar contraseña"}
                            className="absolute inset-y-0 right-0 px-3 text-xs font-semibold text-marca hover:underline"
                        >
                            {verContrasenia ? "Ocultar" : "Mostrar"}
                        </button>
                    </span>
                    {errors.contrasenia ? (
                        <span role="alert" className="text-xs font-normal text-peligro">
                            {errors.contrasenia.message}
                        </span>
                    ) : null}
                </label>

                <Boton type="submit" className="w-full" cargando={iniciarSesion.isPending}>
                    Ingresar
                </Boton>

                <div className="space-y-2 border-t border-borde pt-4 text-center text-xs text-texto-suave">
                    <p>
                        ¿No tenés una cuenta?{" "}
                        <Link
                            to="/registro"
                            className="font-bold text-marca hover:underline"
                        >
                            Registrate como cliente
                        </Link>
                    </p>
                    <p>
                        <Link
                            to="/catalogo"
                            className="font-semibold text-navegacion hover:underline"
                        >
                            Explorar catálogo público →
                        </Link>
                    </p>
                </div>
            </form>
        </main>
    );
}

export default Login;
