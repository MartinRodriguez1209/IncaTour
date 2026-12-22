import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate } from "react-router-dom";
import {
    ArrowRight,
    CalendarCheck2,
    CheckCircle2,
    Eye,
    EyeOff,
    Headphones,
    ShieldCheck,
} from "lucide-react";
import { useIniciarSesion } from "../../services/autenticacionService";
import {
    esquemaRegistroCliente,
    useRegistrarCliente,
    type ClienteRegistrado,
    type DatosRegistroClienteForm,
} from "../../services/clientePortalService";

function RegistroClientePage() {
    const navegar = useNavigate();
    const registrarMutacion = useRegistrarCliente();
    const iniciarSesionMutacion = useIniciarSesion();

    const [verClave, setVerClave] = useState(false);
    const [verConfirmarClave, setVerConfirmarClave] = useState(false);
    const [registroExitoso, setRegistroExitoso] = useState<{
        mensaje: string;
        datos: ClienteRegistrado;
        contraseniaTemporal: string;
    } | null>(null);

    const {
        register,
        handleSubmit,
        reset,
        formState: { errors },
    } = useForm<DatosRegistroClienteForm>({
        resolver: zodResolver(esquemaRegistroCliente),
        defaultValues: {
            nombre: "",
            apellido: "",
            email: "",
            contrasenia: "",
            confirmarContrasenia: "",
        },
    });

    useEffect(() => {
        document.title = "Registrarse como cliente · IncaTour";
    }, []);

    function enviarRegistro(valores: DatosRegistroClienteForm) {
        registrarMutacion.mutate(
            {
                nombre: valores.nombre,
                apellido: valores.apellido,
                email: valores.email,
                contrasenia: valores.contrasenia,
            },
            {
                onSuccess: (respuesta) => {
                    setRegistroExitoso({
                        mensaje: respuesta.mensaje,
                        datos: respuesta.data,
                        contraseniaTemporal: valores.contrasenia,
                    });
                    reset();
                },
            },
        );
    }

    function ingresarConCuentaCreada() {
        if (!registroExitoso) return;
        iniciarSesionMutacion.mutate(
            {
                email: registroExitoso.datos.email,
                contrasenia: registroExitoso.contraseniaTemporal,
            },
            {
                onSuccess: () => {
                    navegar("/catalogo", { replace: true });
                },
                onError: () => {
                    navegar("/login", { replace: true });
                },
            },
        );
    }

    const claseInput = (hayError: boolean) =>
        `h-12 w-full rounded-xl border bg-white px-4 text-base text-indigo transition outline-none placeholder:text-indigo-2/55 focus:border-indigo focus:ring-2 focus:ring-indigo/15 ${
            hayError ? "border-2 border-critico" : "border-linea"
        }`;

    return (
        <section
            aria-labelledby="registro-cliente-titulo"
            className="mx-auto max-w-[740px] py-2 md:py-6"
        >
            {/* ENCABEZADO EDITORIAL */}
            <header className="mb-8 text-center">
                <p className="mb-2.5 text-xs font-bold tracking-[0.07em] text-cochinilla uppercase">
                    Nueva cuenta de viajero
                </p>
                <h1
                    id="registro-cliente-titulo"
                    className="font-headline text-3xl font-extrabold text-indigo md:text-[36px]"
                >
                    Creá tu cuenta en IncaTour
                </h1>
                <p className="mx-auto mt-3 max-w-[580px] text-base leading-relaxed text-indigo-2">
                    Con tu cuenta podés reservar lugares en nuestras salidas,
                    seguir el estado de tus permisos y descargar tus
                    comprobantes.
                </p>
            </header>

            {registroExitoso ? (
                <div className="space-y-6 rounded-3xl border border-linea bg-white p-7 shadow-xs md:p-10">
                    <div
                        role="status"
                        className="flex items-start gap-3.5 rounded-2xl border border-chilca/25 bg-chilca-tint p-5 text-chilca"
                    >
                        <CheckCircle2
                            className="mt-0.5 size-6 shrink-0"
                            aria-hidden="true"
                        />
                        <div>
                            <p className="font-headline text-xl font-bold">
                                {registroExitoso.mensaje}
                            </p>
                            <p className="mt-1 text-sm text-indigo">
                                Tu cuenta de acceso y perfil de viajero fueron
                                creados correctamente. Ya podés ingresar con tu
                                correo electrónico.
                            </p>
                        </div>
                    </div>

                    <div className="grid gap-4 rounded-2xl border border-linea bg-algodon p-5 sm:grid-cols-3">
                        <div>
                            <p className="text-xs font-bold tracking-wider text-indigo-2 uppercase">
                                N° de Cliente
                            </p>
                            <p className="cifra mt-1 font-mono text-base font-extrabold text-indigo">
                                {registroExitoso.datos.nroCliente}
                            </p>
                        </div>
                        <div>
                            <p className="text-xs font-bold tracking-wider text-indigo-2 uppercase">
                                Titular
                            </p>
                            <p className="mt-1 text-base font-bold text-indigo">
                                {registroExitoso.datos.nombre}{" "}
                                {registroExitoso.datos.apellido}
                            </p>
                        </div>
                        <div>
                            <p className="text-xs font-bold tracking-wider text-indigo-2 uppercase">
                                Correo registrado
                            </p>
                            <p className="mt-1 break-all text-sm font-bold text-indigo">
                                {registroExitoso.datos.email}
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-3 border-t border-linea pt-5">
                        <button
                            type="button"
                            onClick={() => navegar("/login")}
                            className="inline-flex h-12 cursor-pointer items-center justify-center rounded-full border-2 border-indigo bg-white px-6 text-sm font-bold text-indigo transition hover:bg-indigo-claro"
                        >
                            Ir a Iniciar sesión
                        </button>
                        <button
                            type="button"
                            onClick={ingresarConCuentaCreada}
                            disabled={iniciarSesionMutacion.isPending}
                            className="inline-flex h-12 cursor-pointer items-center justify-center gap-2 rounded-full bg-cochinilla px-7 text-sm font-bold text-white transition hover:bg-cochinilla-hover disabled:opacity-65"
                        >
                            <span>
                                {iniciarSesionMutacion.isPending
                                    ? "Ingresando..."
                                    : "Ingresar ahora al portal →"}
                            </span>
                        </button>
                    </div>
                </div>
            ) : (
                <article className="rounded-3xl border border-linea bg-white p-7 shadow-xs md:p-10">
                    {registrarMutacion.isError ? (
                        <div
                            role="alert"
                            className="mb-6 rounded-2xl border-l-4 border-critico bg-critico-tint p-4 text-sm text-critico-ink"
                        >
                            <p className="font-bold">
                                No se pudo completar el registro
                            </p>
                            <p className="mt-1">
                                {registrarMutacion.error.message}
                            </p>
                        </div>
                    ) : null}

                    <form
                        onSubmit={handleSubmit(enviarRegistro)}
                        noValidate
                        className="space-y-5"
                    >
                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                            <div>
                                <label
                                    htmlFor="registro-nombre"
                                    className="mb-2 block text-sm font-bold text-indigo"
                                >
                                    Nombre{" "}
                                    <span className="text-cochinilla">*</span>
                                </label>
                                <input
                                    id="registro-nombre"
                                    type="text"
                                    autoComplete="given-name"
                                    placeholder="Ej.: Juan Ignacio"
                                    {...register("nombre")}
                                    className={claseInput(
                                        Boolean(errors.nombre),
                                    )}
                                />
                                {errors.nombre ? (
                                    <p
                                        role="alert"
                                        className="mt-1.5 text-xs font-bold text-critico"
                                    >
                                        {errors.nombre.message}
                                    </p>
                                ) : null}
                            </div>

                            <div>
                                <label
                                    htmlFor="registro-apellido"
                                    className="mb-2 block text-sm font-bold text-indigo"
                                >
                                    Apellido{" "}
                                    <span className="text-cochinilla">*</span>
                                </label>
                                <input
                                    id="registro-apellido"
                                    type="text"
                                    autoComplete="family-name"
                                    placeholder="Ej.: Pérez"
                                    {...register("apellido")}
                                    className={claseInput(
                                        Boolean(errors.apellido),
                                    )}
                                />
                                {errors.apellido ? (
                                    <p
                                        role="alert"
                                        className="mt-1.5 text-xs font-bold text-critico"
                                    >
                                        {errors.apellido.message}
                                    </p>
                                ) : null}
                            </div>
                        </div>

                        <div>
                            <label
                                htmlFor="registro-email"
                                className="mb-2 block text-sm font-bold text-indigo"
                            >
                                Correo electrónico{" "}
                                <span className="text-cochinilla">*</span>
                            </label>
                            <input
                                id="registro-email"
                                type="email"
                                autoComplete="email"
                                placeholder="tu.correo@ejemplo.com"
                                {...register("email")}
                                className={claseInput(Boolean(errors.email))}
                            />
                            {errors.email ? (
                                <p
                                    role="alert"
                                    className="mt-1.5 text-xs font-bold text-critico"
                                >
                                    {errors.email.message}
                                </p>
                            ) : (
                                <p className="mt-1.5 text-xs text-indigo-2">
                                    Acá te enviamos la confirmación y los
                                    comprobantes de tu viaje.
                                </p>
                            )}
                        </div>

                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                            <div>
                                <label
                                    htmlFor="registro-contrasenia"
                                    className="mb-2 block text-sm font-bold text-indigo"
                                >
                                    Contraseña{" "}
                                    <span className="text-cochinilla">*</span>
                                </label>
                                <div className="relative">
                                    <input
                                        id="registro-contrasenia"
                                        type={verClave ? "text" : "password"}
                                        autoComplete="new-password"
                                        placeholder="Mínimo 8 caracteres"
                                        {...register("contrasenia")}
                                        className={`${claseInput(
                                            Boolean(errors.contrasenia),
                                        )} pr-12`}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setVerClave((v) => !v)}
                                        aria-label={
                                            verClave
                                                ? "Ocultar contraseña"
                                                : "Mostrar contraseña"
                                        }
                                        className="absolute top-1/2 right-2.5 flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-indigo-2 transition hover:bg-indigo-claro hover:text-indigo"
                                    >
                                        {verClave ? (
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

                            <div>
                                <label
                                    htmlFor="registro-confirmar-contrasenia"
                                    className="mb-2 block text-sm font-bold text-indigo"
                                >
                                    Confirmar contraseña{" "}
                                    <span className="text-cochinilla">*</span>
                                </label>
                                <div className="relative">
                                    <input
                                        id="registro-confirmar-contrasenia"
                                        type={
                                            verConfirmarClave
                                                ? "text"
                                                : "password"
                                        }
                                        autoComplete="new-password"
                                        placeholder="Repetí tu contraseña"
                                        {...register("confirmarContrasenia")}
                                        className={`${claseInput(
                                            Boolean(
                                                errors.confirmarContrasenia,
                                            ),
                                        )} pr-12`}
                                    />
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setVerConfirmarClave((v) => !v)
                                        }
                                        aria-label={
                                            verConfirmarClave
                                                ? "Ocultar confirmación de contraseña"
                                                : "Mostrar confirmación de contraseña"
                                        }
                                        className="absolute top-1/2 right-2.5 flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-indigo-2 transition hover:bg-indigo-claro hover:text-indigo"
                                    >
                                        {verConfirmarClave ? (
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
                                    </button>
                                </div>
                                {errors.confirmarContrasenia ? (
                                    <p
                                        role="alert"
                                        className="mt-1.5 text-xs font-bold text-critico"
                                    >
                                        {errors.confirmarContrasenia.message}
                                    </p>
                                ) : null}
                            </div>
                        </div>

                        <div className="space-y-3 pt-2">
                            <button
                                type="submit"
                                aria-busy={registrarMutacion.isPending}
                                disabled={registrarMutacion.isPending}
                                className="inline-flex h-[52px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-cochinilla px-6 text-base font-bold text-white transition hover:bg-cochinilla-hover disabled:cursor-not-allowed disabled:opacity-65"
                            >
                                <span>
                                    {registrarMutacion.isPending
                                        ? "Creando tu cuenta..."
                                        : "Crear cuenta de cliente"}
                                </span>
                                {!registrarMutacion.isPending ? (
                                    <ArrowRight
                                        className="size-4"
                                        aria-hidden="true"
                                    />
                                ) : null}
                            </button>

                            <button
                                type="button"
                                onClick={() => navegar("/catalogo")}
                                disabled={registrarMutacion.isPending}
                                className="inline-flex h-11 w-full cursor-pointer items-center justify-center rounded-full border border-linea bg-white px-5 text-sm font-bold text-indigo transition hover:bg-indigo-claro"
                            >
                                Volver al catálogo sin registrarme
                            </button>
                        </div>

                        <div className="border-t border-linea pt-4 text-center text-sm text-indigo-2">
                            ¿Ya tenés una cuenta registrada?{" "}
                            <Link
                                to="/login"
                                className="font-bold text-indigo underline underline-offset-4 hover:text-cochinilla"
                            >
                                Iniciar sesión
                            </Link>
                        </div>
                    </form>
                </article>
            )}

            {/* TIRA DE CONFIANZA */}
            <div className="mt-7 flex flex-wrap items-center justify-center gap-6 text-xs font-medium text-indigo-2 sm:text-sm">
                <span className="inline-flex items-center gap-2">
                    <ShieldCheck
                        className="size-4 text-chilca"
                        aria-hidden="true"
                    />
                    Reserva inmediata en USD
                </span>
                <span className="inline-flex items-center gap-2">
                    <CalendarCheck2
                        className="size-4 text-chilca"
                        aria-hidden="true"
                    />
                    Condiciones claras de reintegro
                </span>
                <span className="inline-flex items-center gap-2">
                    <Headphones
                        className="size-4 text-indigo"
                        aria-hidden="true"
                    />
                    Soporte directo en Cusco
                </span>
            </div>
        </section>
    );
}

export default RegistroClientePage;
