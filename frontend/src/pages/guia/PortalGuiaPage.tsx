import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ChevronDown, WifiOff } from "lucide-react";
import DialogoConfirmacion from "../../components/DialogoConfirmacion";
import {
    limpiarSesion,
    obtenerUsuario,
} from "../../services/sesionService";
import {
    fechaLocalHoy,
    formatearEstadoSalidaGuia,
    formatearFechaSalida,
    useDetalleSalidaGuia,
    useSalidasGuia,
    ordenarSalidasGuia,
} from "../../services/guiaService";
import { BarraLateralGuia, type SeccionGuia } from "./BarraLateralGuia";
import { VistaAvances } from "./VistaAvances";
import { VistaIncidentes } from "./VistaIncidentes";
import { VistaInicio } from "./VistaInicio";
import { VistaRecorridos } from "./VistaRecorridos";
import { VistaSalidas } from "./VistaSalidas";
import { useSincronizacionAvances } from "./useSincronizacionAvances";
import { useSincronizacionIncidentes } from "./useSincronizacionIncidentes";
import Alerta from "../../components/Alerta";
import LimiteDeError from "../../components/LimiteDeError";

// Salida elegida a mano, una clave por guía para que sobreviva a la recarga
const CLAVE_SALIDA_SELECCIONADA = "incatour.guia.salida_seleccionada";

function leerSalidaSeleccionada(clave: string): number | null {
    try {
        const n = Number(localStorage.getItem(clave));
        return Number.isInteger(n) && n > 0 ? n : null;
    } catch {
        return null;
    }
}

function estilosPastillaEstadoSalidaGuia(estado?: string | null): string {
    switch (estado?.trim().toUpperCase()) {
        case "EN_CURSO":
            return "border border-chilca/25 bg-chilca-tint text-chilca";
        case "CERRADA":
        case "PROGRAMADA":
            return "border border-espera/25 bg-espera-tint text-espera";
        case "PUBLICADA":
            return "border border-linea bg-indigo-claro text-indigo";
        case "CANCELADA":
            return "border border-critico/25 bg-critico-tint text-critico-ink";
        default:
            return "border border-linea bg-piedra text-indigo-2";
    }
}

export default function PortalGuiaPage() {
    const navegar = useNavigate();
    const params = useParams<{ seccion?: string }>();

    // El parámetro de la URL es la fuente única de verdad para la sección
    const seccionActiva: SeccionGuia =
        params.seccion === "salidas" ||
        params.seccion === "recorridos" ||
        params.seccion === "novedades" ||
        params.seccion === "incidentes"
            ? params.seccion
            : "inicio";

    const [modalSalirAbierto, setModalSalirAbierto] = useState(false);
    const usuario = obtenerUsuario();

    // Consultar salidas asignadas (CU-48)
    const {
        data: salidas = [],
        isLoading: cargandoSalidas,
        isError: errorSalidas,
        error: errorSalidasObj,
    } = useSalidasGuia();

    const claveSalida = `${CLAVE_SALIDA_SELECCIONADA}_${usuario?.idusuario ?? 0}`;
    const [idsalidaSeleccionada, setIdsalidaSeleccionada] = useState<number | null>(
        () => leerSalidaSeleccionada(claveSalida),
    );

    // Elegida en esta sesión (sí puede ser FINALIZADA) vs. recuperada de localStorage
    const [eligioEnSesion, setEligioEnSesion] = useState(false);

    // Hay un incidente a medio cargar: cambiar de salida lo descarta, así que se pide confirmación
    const incidenteEnEdicion = useRef(false);
    const avisarEdicionIncidente = useCallback((enCurso: boolean) => {
        incidenteEnEdicion.current = enCurso;
    }, []);
    const [salidaPorConfirmar, setSalidaPorConfirmar] = useState<number | null>(null);

    function cambiarSalidaGlobal(id: number) {
        if (incidenteEnEdicion.current) setSalidaPorConfirmar(id);
        else seleccionarSalida(id);
    }

    function seleccionarSalida(id: number) {
        setIdsalidaSeleccionada(id);
        setEligioEnSesion(true);
        try {
            localStorage.setItem(claveSalida, String(id));
        } catch (e) {
            console.warn("No se pudo guardar la salida seleccionada", e);
        }
    }

    const { pendientes, historial } = ordenarSalidasGuia(salidas);

    // Salida actual activa
    // La guardada de una sesión anterior se ignora si ya no existe o está FINALIZADA
    const salidaActual =
        salidas.find(
            (s) =>
                s.idsalida === idsalidaSeleccionada &&
                (eligioEnSesion || s.estado !== "FINALIZADA"),
        ) ??
        salidas.find((s) => s.estado === "EN_CURSO") ??
        pendientes[0] ??
        historial[0] ??
        null;

    const proximaSalida =
        pendientes.find(
            (s) =>
                s !== salidaActual &&
                s.estado !== "EN_CURSO" &&
                s.fechaInicio.slice(0, 10) >= fechaLocalHoy(),
        ) ?? null;

    // FE-38: la cola de avances se sincroniza al entrar al portal y al volver la señal, en cualquier vista
    const sincronizacion = useSincronizacionAvances(salidaActual?.idsalida ?? 0);
    const sincronizacionIncidentes = useSincronizacionIncidentes(salidaActual?.idsalida ?? 0);
    const pendientesDeEnvio =
        sincronizacion.pendientes.length + sincronizacionIncidentes.pendientes.length;
    // Novedades ya muestra los avances pendientes y su aviso
    const enNovedades = seccionActiva === "novedades";

    // Consultar detalle completo de la salida actual (CU-48)
    const {
        data: detalleSalida = null,
        isLoading: cargandoDetalle,
    } = useDetalleSalidaGuia(salidaActual?.idsalida ?? 0);

    const mensajeErrorSalidas =
        errorSalidasObj instanceof Error && errorSalidasObj.message
            ? errorSalidasObj.message
            : typeof errorSalidasObj === "object" &&
                errorSalidasObj !== null &&
                "message" in errorSalidasObj
              ? String((errorSalidasObj as { message: unknown }).message)
              : "No se pudieron cargar las salidas asignadas.";

    useEffect(() => {
        document.title = "Portal Guía · IncaTour";
    }, []);

    // Los avisos son de la sección donde aparecieron, se llegue a la siguiente por el menú o por un botón
    const { limpiarMensaje: limpiarAvisoAvances } = sincronizacion;
    const { limpiarMensaje: limpiarAvisoIncidentes } = sincronizacionIncidentes;
    useEffect(() => {
        limpiarAvisoAvances();
        limpiarAvisoIncidentes();
    }, [seccionActiva, limpiarAvisoAvances, limpiarAvisoIncidentes]);

    function manejarCambioSeccion(seccion: SeccionGuia) {
        navegar(`/guia/${seccion}`, { replace: true });
    }

    function confirmarCerrarSesion() {
        limpiarSesion();
        setModalSalirAbierto(false);
        navegar("/login", { replace: true });
    }

    const etapasTotales = detalleSalida?.itinerario?.length ?? 0;
    const etapasCompletadas =
        detalleSalida?.itinerario?.filter((e) => e.estadoTramo === "COMPLETADO").length ?? 0;
    const cantidadPasajeros = detalleSalida?.nomina.length ?? salidaActual?.pasajeros ?? 0;
    const cantidadPersonal = detalleSalida?.personal?.length ?? 0;

    return (
        <div className="portal-moderna flex min-h-screen flex-col bg-algodon text-indigo">
            {/* Cabecera superior + barra inferior móvil */}
            <BarraLateralGuia
                seccionActiva={seccionActiva}
                onCambiarSeccion={manejarCambioSeccion}
                onAbrirSalir={() => setModalSalirAbierto(true)}
                usuario={usuario}
                pendientesDeEnvio={pendientesDeEnvio}
                avancesPendientesCount={sincronizacion.pendientes.length}
                incidentesPendientesCount={sincronizacionIncidentes.pendientes.length}
            />

            {/* Área de contenido móvil-primero */}
            <main className="flex-1 overflow-x-hidden px-3.5 pt-4 pb-[calc(5.75rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-6 lg:pb-10">
                <div className="mx-auto max-w-3xl space-y-4">
                    <LimiteDeError>
                        {/* TARJETA DE CONTEXTO GLOBAL DE SALIDA OPERATIVA */}
                        <section
                            aria-label="Salida operativa seleccionada"
                            className="rounded-3xl border border-linea bg-white p-4 shadow-[0_10px_26px_rgba(35,40,80,0.05)] sm:p-5"
                        >
                            {seccionActiva === "inicio" ? (
                                <h1 className="mb-3 font-headline text-2xl font-bold tracking-tight text-indigo sm:text-3xl">
                                    {usuario?.nombre ? `Hola, ${usuario.nombre}` : "Hola"}
                                </h1>
                            ) : null}

                            {salidas.length > 1 ? (
                                <div className="space-y-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <label
                                            htmlFor="selector-salida-global"
                                            className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-indigo-2"
                                        >
                                            Salida
                                        </label>
                                        {salidaActual ? (
                                            <span
                                                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${estilosPastillaEstadoSalidaGuia(
                                                    salidaActual.estado,
                                                )}`}
                                            >
                                                {salidaActual.estado === "EN_CURSO" ? (
                                                    <span
                                                        className="size-1.5 rounded-full bg-chilca"
                                                        aria-hidden
                                                    />
                                                ) : null}
                                                <span>
                                                    {formatearEstadoSalidaGuia(salidaActual.estado)}
                                                </span>
                                            </span>
                                        ) : null}
                                    </div>

                                    <div className="relative">
                                        <select
                                            id="selector-salida-global"
                                            aria-label="Salida"
                                            value={salidaActual?.idsalida ?? ""}
                                            onChange={(e) =>
                                                cambiarSalidaGlobal(Number(e.target.value))
                                            }
                                            className="cifra min-h-[46px] w-full min-w-0 appearance-none rounded-full border border-piedra-borde/60 bg-algodon py-2 pr-10 pl-4 text-sm font-bold text-indigo outline-none transition focus:border-indigo focus:bg-white focus:ring-2 focus:ring-indigo/15 sm:text-base"
                                        >
                                            {[...pendientes, ...historial].map((s) => (
                                                <option key={s.idsalida} value={s.idsalida}>
                                                    {formatearFechaSalida(s.fechaInicio)} ·{" "}
                                                    {s.circuito} (
                                                    {formatearEstadoSalidaGuia(s.estado)})
                                                </option>
                                            ))}
                                        </select>
                                        <ChevronDown
                                            className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-indigo-2"
                                            aria-hidden
                                        />
                                    </div>

                                    {salidaActual ? (
                                        <p className="cifra flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium text-indigo-2">
                                            <span className="font-bold text-indigo">
                                                {salidaActual.nroSalida}
                                            </span>
                                            <span aria-hidden>·</span>
                                            <span>
                                                {cantidadPasajeros}{" "}
                                                {cantidadPasajeros === 1 ? "pasajero" : "pasajeros"}
                                            </span>
                                            {etapasTotales > 0 ? (
                                                <>
                                                    <span aria-hidden>·</span>
                                                    <span>
                                                        Etapa {Math.min(etapasCompletadas + 1, etapasTotales)} de{" "}
                                                        {etapasTotales}
                                                    </span>
                                                </>
                                            ) : null}
                                            {cantidadPersonal > 0 ? (
                                                <>
                                                    <span aria-hidden>·</span>
                                                    <span>{cantidadPersonal} en equipo</span>
                                                </>
                                            ) : null}
                                        </p>
                                    ) : null}
                                </div>
                            ) : salidaActual ? (
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="min-w-0">
                                        <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-indigo-2">
                                            Salida seleccionada
                                        </p>
                                        <p className="cifra mt-0.5 text-sm font-bold text-indigo">
                                            {formatearFechaSalida(salidaActual.fechaInicio)} ·{" "}
                                            {salidaActual.circuito} ({salidaActual.nroSalida})
                                        </p>
                                    </div>
                                    <span
                                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-xs font-bold ${estilosPastillaEstadoSalidaGuia(
                                            salidaActual.estado,
                                        )}`}
                                    >
                                        {formatearEstadoSalidaGuia(salidaActual.estado)}
                                    </span>
                                </div>
                            ) : (
                                <p className="text-sm font-medium text-indigo-2">
                                    {cargandoSalidas
                                        ? "Cargando salidas asignadas…"
                                        : "Sin salidas asignadas"}
                                </p>
                            )}
                        </section>

                        {errorSalidas ? (
                            <div className="rounded-3xl border border-critico/30 bg-critico-tint p-5 text-sm text-critico-ink">
                                <p className="font-bold">{mensajeErrorSalidas}</p>
                                <p className="mt-1 text-xs opacity-90">
                                    Si sigue pasando, avisale al administrador.
                                </p>
                            </div>
                        ) : null}

                        {pendientesDeEnvio > 0 && !enNovedades ? (
                            <div
                                role="status"
                                className="flex items-start gap-3 rounded-2xl border border-espera/35 bg-espera-tint p-4 text-sm font-semibold text-espera"
                            >
                                <WifiOff className="mt-0.5 size-4.5 shrink-0" aria-hidden />
                                <p>
                                    Tenés {pendientesDeEnvio} registro(s) sin enviar. Se envían solos
                                    cuando vuelva la señal.
                                </p>
                            </div>
                        ) : null}

                        {sincronizacion.mensaje && !enNovedades ? (
                            <div>
                                <Alerta tipo={sincronizacion.mensaje.tipo}>
                                    {sincronizacion.mensaje.texto}
                                </Alerta>
                            </div>
                        ) : null}

                        {sincronizacionIncidentes.mensaje ? (
                            <div>
                                <Alerta tipo={sincronizacionIncidentes.mensaje.tipo}>
                                    {sincronizacionIncidentes.mensaje.texto}
                                </Alerta>
                            </div>
                        ) : null}

                        {seccionActiva === "inicio" && (
                            <VistaInicio
                                salidaActual={salidaActual}
                                proximaSalida={proximaSalida}
                                detalleSalida={detalleSalida}
                                cargando={cargandoSalidas || cargandoDetalle}
                            />
                        )}

                        {seccionActiva === "salidas" && (
                            <VistaSalidas
                                salidaActual={salidaActual}
                                detalleSalida={detalleSalida}
                                salidas={salidas}
                                onSeleccionarSalida={seleccionarSalida}
                                cargando={cargandoSalidas || cargandoDetalle}
                            />
                        )}

                        {seccionActiva === "recorridos" && (
                            <VistaRecorridos
                                detalleSalida={detalleSalida}
                                avancesPendientes={sincronizacion.pendientes}
                            />
                        )}

                        {seccionActiva === "novedades" && (
                            <VistaAvances
                                key={salidaActual?.idsalida ?? "sin_salida"}
                                salidaActual={salidaActual}
                                detalleSalida={detalleSalida}
                                sincronizacion={sincronizacion}
                                cargando={cargandoSalidas || cargandoDetalle}
                            />
                        )}

                        {seccionActiva === "incidentes" && (
                            <VistaIncidentes
                                key={salidaActual?.idsalida ?? "sin_salida"}
                                salidaActual={salidaActual}
                                detalleSalida={detalleSalida}
                                sincronizacion={sincronizacionIncidentes}
                                onCambioEdicion={avisarEdicionIncidente}
                                cargando={cargandoSalidas || cargandoDetalle}
                            />
                        )}
                    </LimiteDeError>
                </div>
            </main>

            <DialogoConfirmacion
                abierto={salidaPorConfirmar !== null}
                titulo="¿Cambiar de salida?"
                descripcion="El incidente que estás cargando todavía no se envió y se va a descartar."
                textoConfirmar="Sí, cambiar"
                textoCancelar="Seguir cargando"
                onConfirmar={() => {
                    if (salidaPorConfirmar !== null) seleccionarSalida(salidaPorConfirmar);
                    setSalidaPorConfirmar(null);
                }}
                onCancelar={() => setSalidaPorConfirmar(null)}
            />

            {/* Modal de confirmación para salir */}
            <DialogoConfirmacion
                abierto={modalSalirAbierto}
                titulo="¿Deseas salir del portal?"
                descripcion={
                    pendientesDeEnvio > 0
                        ? `Tenés ${pendientesDeEnvio === 1 ? "1 registro" : `${pendientesDeEnvio} registros`} sin enviar. Quedan guardados en este dispositivo y se envían cuando vuelvas a entrar con tu cuenta y haya señal.`
                        : "Al confirmar, cerrarás tu sesión operativa de guía en IncaTour."
                }
                textoConfirmar="Sí, salir"
                textoCancelar="Cancelar"
                onConfirmar={confirmarCerrarSesion}
                onCancelar={() => setModalSalirAbierto(false)}
            />
        </div>
    );
}
