import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, ShieldCheck, UserCheck } from "lucide-react";
import Alerta from "../../components/Alerta";
import DialogoConfirmacion from "../../components/DialogoConfirmacion";
import EstadoListado from "../../components/EstadoListado";
import {
    esquemaModificarCliente,
    useDarDeBajaCuentaCliente,
    useMisReservas,
    useModificarCuentaCliente,
    usePerfilClienteActual,
    type DatosModificarClienteForm,
} from "../../services/clientePortalService";

function MiCuentaClientePage() {
    const navegar = useNavigate();

    const {
        data: perfil,
        isLoading: cargandoPerfil,
        isError: errorPerfil,
        error: objErrorPerfil,
    } = usePerfilClienteActual();

    // Misma regla que el back: un viaje que ya terminó no impide la baja
    const { data: confirmadas = [] } = useMisReservas("CONFIRMADA");
    const reservasConfirmadas = confirmadas.filter((r) =>
        ["PUBLICADA", "CERRADA", "EN_CURSO"].includes(r.salida.estado),
    );

    const modificarMutacion = useModificarCuentaCliente();
    const darDeBajaMutacion = useDarDeBajaCuentaCliente();

    const [avisoExito, setAvisoExito] = useState<string | null>(null);
    const [avisoDescartado, setAvisoDescartado] = useState<string | null>(null);
    const [dialogoBajaAbierto, setDialogoBajaAbierto] = useState(false);

    const {
        register,
        handleSubmit,
        reset,
        formState: { errors, isDirty },
    } = useForm<DatosModificarClienteForm>({
        resolver: zodResolver(esquemaModificarCliente),
        defaultValues: {
            nombre: "",
            apellido: "",
            email: "",
        },
    });

    useEffect(() => {
        document.title = "Mi cuenta · IncaTour";
    }, []);

    useEffect(() => {
        if (perfil) {
            reset({
                nombre: perfil.usuario.nombre,
                apellido: perfil.usuario.apellido,
                email: perfil.usuario.email,
            });
        }
    }, [perfil, reset]);

    function guardarCambios(valores: DatosModificarClienteForm) {
        if (!perfil) return;
        setAvisoExito(null);
        setAvisoDescartado(null);
        darDeBajaMutacion.reset();

        modificarMutacion.mutate(
            {
                idcliente: perfil.idcliente,
                nombre: valores.nombre,
                apellido: valores.apellido,
                email: valores.email,
            },
            {
                onSuccess: (respuesta) => {
                    setAvisoExito(
                        `${respuesta.mensaje}: tus datos personales fueron actualizados correctamente.`,
                    );
                },
            },
        );
    }

    function cancelarCambios() {
        if (!perfil) return;
        modificarMutacion.reset();
        setAvisoExito(null);
        reset({
            nombre: perfil.usuario.nombre,
            apellido: perfil.usuario.apellido,
            email: perfil.usuario.email,
        });
        setAvisoDescartado("Se restauraron los datos guardados de tu cuenta.");
    }

    function confirmarBajaCuenta() {
        if (!perfil) return;
        setAvisoExito(null);
        setAvisoDescartado(null);

        darDeBajaMutacion.mutate(perfil.idcliente, {
            onSuccess: () => {
                setDialogoBajaAbierto(false);
                navegar("/login", { replace: true });
            },
            onError: () => {
                setDialogoBajaAbierto(false);
            },
        });
    }

    return (
        <section
            aria-labelledby="account-title"
            className="mx-auto max-w-[780px] space-y-6"
        >
            <header className="space-y-1.5">
                <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-cochinilla">
                    Perfil del viajero
                </p>
                <h1
                    id="account-title"
                    className="font-headline text-3xl font-bold tracking-tight text-indigo md:text-4xl"
                >
                    Mi cuenta
                </h1>
                <p className="text-sm text-indigo-2">
                    Mantené al día tus datos de contacto para recibir comprobantes y avisos de tus salidas.
                </p>
            </header>

            {cargandoPerfil ? (
                <EstadoListado estado="cargando" />
            ) : errorPerfil || !perfil ? (
                <EstadoListado
                    estado="error"
                    mensaje={
                        objErrorPerfil instanceof Error
                            ? objErrorPerfil.message
                            : "No se pudo cargar la información de tu cuenta."
                    }
                />
            ) : (
                <>
                    {/* BANNER RESUMEN DE PERFIL */}
                    <article className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-linea bg-white p-5 shadow-[0_10px_28px_rgba(35,40,80,0.05)] sm:p-6">
                        <div className="flex min-w-0 items-center gap-4">
                            <div className="grid size-14 shrink-0 place-items-center rounded-full bg-indigo font-headline text-xl font-bold text-white ring-4 ring-qolle/25">
                                {`${perfil.usuario.nombre.charAt(0)}${perfil.usuario.apellido.charAt(0)}`.toUpperCase()}
                            </div>
                            <div className="min-w-0">
                                <h2 className="truncate font-headline text-xl font-bold text-indigo">
                                    {perfil.usuario.nombre} {perfil.usuario.apellido}
                                </h2>
                                <p className="truncate text-sm text-indigo-2">
                                    {perfil.usuario.email}
                                </p>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            {perfil.nroCliente ? (
                                <span className="cifra inline-flex items-center gap-1.5 rounded-full border border-linea bg-algodon px-3.5 py-1 text-xs font-bold text-indigo">
                                    <UserCheck className="size-3.5 text-cochinilla" aria-hidden />
                                    <span>{perfil.nroCliente}</span>
                                </span>
                            ) : null}
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-chilca/25 bg-chilca-tint px-3 py-1 text-xs font-bold text-chilca">
                                <ShieldCheck className="size-3.5 shrink-0" aria-hidden />
                                <span>Cuenta activa</span>
                            </span>
                        </div>
                    </article>

                    {/* ALERTAS DE FEEDBACK */}
                    {avisoExito ? (
                        <Alerta tipo="exito" titulo="Cuenta actualizada">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <span>{avisoExito}</span>
                                <button
                                    type="button"
                                    onClick={() => setAvisoExito(null)}
                                    className="cursor-pointer text-xs font-bold underline"
                                >
                                    Cerrar aviso
                                </button>
                            </div>
                        </Alerta>
                    ) : null}

                    {avisoDescartado ? (
                        <Alerta tipo="informacion">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <span>{avisoDescartado}</span>
                                <button
                                    type="button"
                                    onClick={() => setAvisoDescartado(null)}
                                    className="cursor-pointer text-xs font-bold underline"
                                >
                                    Cerrar
                                </button>
                            </div>
                        </Alerta>
                    ) : null}

                    {modificarMutacion.isError ? (
                        <Alerta
                            tipo="error"
                            titulo="No se pudieron guardar los cambios"
                        >
                            {modificarMutacion.error.message}
                        </Alerta>
                    ) : null}

                    {/* PANEL 1: DATOS PERSONALES (CU-28: MODIFICAR CUENTA DE CLIENTE) */}
                    <article className="rounded-3xl border border-linea bg-white p-6 shadow-[0_10px_28px_rgba(35,40,80,0.05)] sm:p-8">
                        <div className="mb-6 border-b border-linea pb-4">
                            <h2 className="font-headline text-2xl font-bold text-indigo">
                                Tus datos personales
                            </h2>
                            <p className="mt-0.5 text-sm text-indigo-2">
                                Estos datos identifican al titular de las reservas y comprobantes.
                            </p>
                        </div>

                        <form
                            id="account-form"
                            onSubmit={handleSubmit(guardarCambios)}
                            noValidate
                            className="space-y-5"
                        >
                            <div className="grid gap-5 sm:grid-cols-2">
                                <div>
                                    <label
                                        htmlFor="cuenta-nombre"
                                        className="mb-1.5 block text-sm font-bold text-indigo"
                                    >
                                        Nombre *
                                    </label>
                                    <input
                                        id="cuenta-nombre"
                                        type="text"
                                        autoComplete="given-name"
                                        placeholder="Tu nombre"
                                        {...register("nombre")}
                                        className="h-12 w-full rounded-xl border border-piedra-borde/55 bg-algodon px-3.5 text-sm text-indigo outline-none transition focus:border-indigo focus:bg-white focus:ring-2 focus:ring-indigo/15"
                                    />
                                    {errors.nombre ? (
                                        <p
                                            role="alert"
                                            className="mt-1.5 text-xs font-semibold text-critico"
                                        >
                                            {errors.nombre.message}
                                        </p>
                                    ) : null}
                                </div>

                                <div>
                                    <label
                                        htmlFor="cuenta-apellido"
                                        className="mb-1.5 block text-sm font-bold text-indigo"
                                    >
                                        Apellido *
                                    </label>
                                    <input
                                        id="cuenta-apellido"
                                        type="text"
                                        autoComplete="family-name"
                                        placeholder="Tu apellido"
                                        {...register("apellido")}
                                        className="h-12 w-full rounded-xl border border-piedra-borde/55 bg-algodon px-3.5 text-sm text-indigo outline-none transition focus:border-indigo focus:bg-white focus:ring-2 focus:ring-indigo/15"
                                    />
                                    {errors.apellido ? (
                                        <p
                                            role="alert"
                                            className="mt-1.5 text-xs font-semibold text-critico"
                                        >
                                            {errors.apellido.message}
                                        </p>
                                    ) : null}
                                </div>
                            </div>

                            <div>
                                <label
                                    htmlFor="cuenta-email"
                                    className="mb-1.5 block text-sm font-bold text-indigo"
                                >
                                    Correo electrónico *
                                </label>
                                <input
                                    id="cuenta-email"
                                    type="email"
                                    autoComplete="email"
                                    placeholder="tu.correo@ejemplo.com"
                                    {...register("email")}
                                    className="h-12 w-full rounded-xl border border-piedra-borde/55 bg-algodon px-3.5 text-sm text-indigo outline-none transition focus:border-indigo focus:bg-white focus:ring-2 focus:ring-indigo/15"
                                />
                                {errors.email ? (
                                    <p
                                        role="alert"
                                        className="mt-1.5 text-xs font-semibold text-critico"
                                    >
                                        {errors.email.message}
                                    </p>
                                ) : null}
                            </div>

                            <div className="flex flex-wrap justify-end gap-3 border-t border-linea pt-5">
                                <button
                                    type="button"
                                    onClick={cancelarCambios}
                                    disabled={modificarMutacion.isPending || !isDirty}
                                    className="inline-flex min-h-[46px] cursor-pointer items-center justify-center rounded-full border-2 border-indigo bg-white px-5 py-2 text-sm font-bold text-indigo transition hover:bg-indigo-claro disabled:cursor-not-allowed disabled:opacity-45"
                                >
                                    Cancelar cambios
                                </button>
                                <button
                                    type="submit"
                                    disabled={modificarMutacion.isPending}
                                    className="inline-flex min-h-[46px] cursor-pointer items-center justify-center rounded-full bg-cochinilla px-6 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-cochinilla-hover disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                    {modificarMutacion.isPending
                                        ? "Guardando…"
                                        : "Guardar cambios"}
                                </button>
                            </div>
                        </form>
                    </article>

                    {/* PANEL 2: ZONA DE PELIGRO · BAJA DE CUENTA (CU-29) */}
                    <article className="space-y-4 rounded-3xl border border-critico/30 bg-critico-tint/45 p-6 sm:p-7">
                        <div className="flex items-start gap-3">
                            <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-critico-tint text-critico">
                                <AlertTriangle className="size-4" aria-hidden />
                            </span>
                            <div>
                                <h2 className="font-headline text-xl font-bold text-critico-ink">
                                    Dar de baja la cuenta
                                </h2>
                                <p className="mt-1 text-sm leading-relaxed text-indigo-2">
                                    Se cierra tu sesión y ya no vas a poder ingresar con este correo. Para dar de baja la cuenta no podés tener reservas confirmadas vigentes.
                                </p>
                            </div>
                        </div>

                        {reservasConfirmadas.length > 0 ? (
                            <Alerta
                                tipo="advertencia"
                                titulo={`Tenés ${reservasConfirmadas.length} ${
                                    reservasConfirmadas.length === 1
                                        ? "reserva confirmada"
                                        : "reservas confirmadas"
                                }`}
                            >
                                Cancelalas desde{" "}
                                <Link
                                    to="/mis-reservas"
                                    className="font-bold underline"
                                >
                                    Mis reservas
                                </Link>{" "}
                                antes de solicitar la baja.
                            </Alerta>
                        ) : null}

                        {darDeBajaMutacion.isError ? (
                            <Alerta
                                tipo="error"
                                titulo="No se pudo dar de baja la cuenta"
                            >
                                {darDeBajaMutacion.error.message}
                            </Alerta>
                        ) : null}

                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-critico/15 pt-4">
                            <span className="text-xs font-semibold text-critico-ink">
                                {perfil.usuario.email}
                            </span>
                            <button
                                type="button"
                                disabled={darDeBajaMutacion.isPending}
                                onClick={() => {
                                    darDeBajaMutacion.reset();
                                    setDialogoBajaAbierto(true);
                                }}
                                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full border-2 border-critico/45 bg-white px-5 py-2 text-sm font-bold text-critico-ink transition hover:border-critico hover:bg-critico hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                {darDeBajaMutacion.isPending
                                    ? "Procesando…"
                                    : "Dar de baja la cuenta"}
                            </button>
                        </div>
                    </article>
                </>
            )}

            {/* DIÁLOGO DE CONFIRMACIÓN PARA LA BAJA DE CUENTA (CU-29) */}
            <DialogoConfirmacion
                abierto={dialogoBajaAbierto}
                titulo="¿Confirmás la baja de tu cuenta de cliente?"
                descripcion="Al confirmar, tu cuenta quedará dada de baja y se cerrará tu sesión inmediatamente. Esta acción requiere no tener reservas confirmadas vigentes."
                textoConfirmar="Sí, dar de baja mi cuenta"
                textoCancelar="Cancelar"
                cargando={darDeBajaMutacion.isPending}
                onConfirmar={confirmarBajaCuenta}
                onCancelar={() => setDialogoBajaAbierto(false)}
            />
        </section>
    );
}

export default MiCuentaClientePage;
