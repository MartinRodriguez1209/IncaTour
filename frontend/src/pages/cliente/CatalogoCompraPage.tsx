import {
    useEffect,
    useRef,
    useState,
    type ComponentProps,
    type FormEvent,
    type ReactNode,
} from "react";
import {
    ArrowLeft,
    ArrowRight,
    CheckCircle2,
    Download,
    Search,
    ShieldCheck,
    SlidersHorizontal,
    Star,
    X,
} from "lucide-react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import Alerta from "../../components/Alerta";
import EstadoListado from "../../components/EstadoListado";
import Modal from "../../components/Modal";
import PanelResenias from "../../components/PanelResenias";
import {
    paqueteDeSalida,
    useCatalogoPublico,
    useCrearReservaPaquete,
    type EtapaCatalogoPublico,
    type PaqueteCatalogoPublico,
    type PasajeroReservaInput,
    type ResultadoReservaConfirmada,
    type SalidaDisponibleCatalogo,
} from "../../services/catalogoCompraService";
import { ErrorApi } from "../../services/clienteApi";
import { obtenerComprobanteMiReserva } from "../../services/clientePortalService";
import {
    etiquetaEstadoReserva,
    formatearFechaUtcCorta,
    formatearMonto,
} from "../../services/formato";
import {
    formatearDiasLegibles,
    resolverUrlImagenPaquete,
} from "../../services/paqueteService";
import { descargarComprobantePdf } from "../../services/pdf";
import { obtenerToken, obtenerUsuario } from "../../services/sesionService";
import {
    crearEsquemaCompra,
    TARJETA_VACIA,
    type DatosCompra,
    type FormularioCompra,
} from "./esquemaCompra";

// FE-48: compra en curso guardada en la pestaña (sessionStorage) mientras se vuelve a iniciar sesión
const CLAVE_COMPRA_GUARDADA = "incatour.cliente.compra_en_curso";
type CompraGuardada = {
    idusuario: number | undefined;
    paqueteEnCompraId: number | null;
    idSalidaSeleccionada: number | null;
    pasajeros: PasajeroFormulario[];
};

/** "Desde": lo más barato que hoy se puede comprar (salidas a la venta con lugar); sin salidas, la tarifa más baja */
function precioDesde(
    p: PaqueteCatalogoPublico,
): { precio: number; moneda: string } | null {
    const aLaVenta = (p.salidasDisponibles ?? []).filter(
        (s) =>
            s.ventaAbierta !== false &&
            s.stockLocal > 0 &&
            s.precioPersona != null,
    );
    if (aLaVenta.length > 0) {
        const s = aLaVenta.reduce((min, x) =>
            x.precioPersona! < min.precioPersona! ? x : min,
        );
        return {
            precio: s.precioPersona!,
            moneda: s.moneda ?? p.precios[0]?.moneda ?? "USD",
        };
    }
    if (p.precios.length === 0) return null;
    const t = p.precios.reduce((min, x) => (x.precio < min.precio ? x : min));
    return { precio: t.precio, moneda: t.moneda };
}

function leerCompraGuardada(): CompraGuardada | null {
    try {
        const crudo = sessionStorage.getItem(CLAVE_COMPRA_GUARDADA);
        const compra = crudo ? (JSON.parse(crudo) as CompraGuardada) : null;
        if (compra && compra.idusuario !== obtenerUsuario()?.idusuario) {
            sessionStorage.removeItem(CLAVE_COMPRA_GUARDADA);
            return null;
        }
        return compra;
    } catch {
        return null;
    }
}

function guardarCompra(compra: CompraGuardada) {
    try {
        sessionStorage.setItem(CLAVE_COMPRA_GUARDADA, JSON.stringify(compra));
    } catch {
        // sin sessionStorage la compra simplemente no se recupera
    }
}

function borrarCompraGuardada() {
    try {
        sessionStorage.removeItem(CLAVE_COMPRA_GUARDADA);
    } catch {
        // nada que borrar
    }
}

type PasajeroFormulario = PasajeroReservaInput;

const PASAJEROS_PRUEBA: Array<{
    nombreCompleto: string;
    nroPasaporteBase: string;
    nacionalidad: string;
    fechaVencimientoPasaporte: string;
}> = [
    {
        nombreCompleto: "Juan Ignacio Pérez",
        nroPasaporteBase: "ARG-401298",
        nacionalidad: "Argentina",
        fechaVencimientoPasaporte: "2031-08-15",
    },
    {
        nombreCompleto: "María Sol Gómez",
        nroPasaporteBase: "ARG-428910",
        nacionalidad: "Argentina",
        fechaVencimientoPasaporte: "2032-04-20",
    },
    {
        nombreCompleto: "Lucas Martín Rojas",
        nroPasaporteBase: "CHL-991042",
        nacionalidad: "Chilena",
        fechaVencimientoPasaporte: "2030-11-10",
    },
    {
        nombreCompleto: "Camila Andrea Torres",
        nroPasaporteBase: "URU-552319",
        nacionalidad: "Uruguaya",
        fechaVencimientoPasaporte: "2033-02-28",
    },
];

const TARJETAS_PRUEBA = [
    {
        etiqueta: "✓ Tarjeta aprobada",
        descripcion: "Pago exitoso y emisión de reserva",
        tono: "exito" as const,
        numero: "4532 8910 2234 8899",
        titular: "JUAN I PEREZ",
        vencimiento: "11/29",
        cvv: "482",
    },
    {
        etiqueta: "✕ Fondos insuficientes (0000)",
        descripcion: "Rechaza el cobro y revierte los cupos",
        tono: "error" as const,
        numero: "4532 8910 2234 0000",
        titular: "JUAN I PEREZ",
        vencimiento: "11/29",
        cvv: "482",
    },
    {
        etiqueta: "✕ Tarjeta robada (1111)",
        descripcion: "Simula rechazo por alerta del emisor",
        tono: "error" as const,
        numero: "4532 8910 2234 1111",
        titular: "JUAN I PEREZ",
        vencimiento: "11/29",
        cvv: "482",
    },
    {
        etiqueta: "✕ Falla de seguridad (CVV 999)",
        descripcion: "Simula error de validación CVV",
        tono: "error" as const,
        numero: "4532 8910 2234 8899",
        titular: "JUAN I PEREZ",
        vencimiento: "11/29",
        cvv: "999",
    },
];

/** Solo informativo: el equipaje se pesa y cobra en persona, no en la compra. */
function textoEquipaje(e: {
    kgIncluidos: number;
    costoPorKgExcedente: number | null;
}): string {
    const excedente =
        e.costoPorKgExcedente != null
            ? ` El excedente se paga en persona: USD ${e.costoPorKgExcedente} por kg.`
            : " El excedente se paga en persona.";
    return `Equipaje incluido: ${e.kgIncluidos} kg por pasajero.${excedente}`;
}

/** Solo informativo: el porteador carga hasta estos kg por pasajero en el sendero. */
function textoPorteador(e: {
    kgIncluidos: number;
    costoPorKgExcedente: number | null;
}): string {
    const excedente =
        e.costoPorKgExcedente != null
            ? ` Cada kg de más se paga en el lugar: USD ${e.costoPorKgExcedente}.`
            : "";
    return `En el sendero el porteador lleva hasta ${e.kgIncluidos} kg por pasajero.${excedente}`;
}

function sumarDiasIso(iso: string, dias: number): string {
    const fecha = new Date(iso);
    if (Number.isNaN(fecha.getTime())) return iso;
    const copia = new Date(fecha.getTime());
    copia.setUTCDate(copia.getUTCDate() + dias);
    return copia.toISOString();
}

function derivarFechasAlojamiento(
    fechaInicioIso: string,
    fechaFinIso: string,
    nochesPrevias: number,
    nochesPosteriores: number,
): {
    estadiaPrevia: string | null;
    estadiaPosterior: string | null;
} {
    const estadiaPrevia =
        nochesPrevias > 0
            ? `${formatearFechaUtcCorta(sumarDiasIso(fechaInicioIso, -nochesPrevias))} al ${formatearFechaUtcCorta(fechaInicioIso)} (${nochesPrevias} ${nochesPrevias === 1 ? "noche" : "noches"})`
            : null;
    const estadiaPosterior =
        nochesPosteriores > 0
            ? `${formatearFechaUtcCorta(fechaFinIso)} al ${formatearFechaUtcCorta(sumarDiasIso(fechaFinIso, nochesPosteriores))} (${nochesPosteriores} ${nochesPosteriores === 1 ? "noche" : "noches"})`
            : null;
    return { estadiaPrevia, estadiaPosterior };
}

function obtenerImagenesPaqueteCatalogo(
    paquete: PaqueteCatalogoPublico,
): string[] {
    if (paquete.imagenes && paquete.imagenes.length > 0) {
        return paquete.imagenes;
    }
    if (paquete.imagenPrincipal) {
        return [paquete.imagenPrincipal];
    }
    return ["/imagenes/catalogo/machu-picchu.jpg"];
}

function formatearDiaMesUtc(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("es-AR", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
    });
}

/** "★ 4,3 · 47 reseñas"; con menos de 3 reseñas solo la cantidad */
function Calificacion({
    resenias,
}: {
    resenias?: PaqueteCatalogoPublico["resenias"];
}) {
    if (!resenias || resenias.cantidad === 0) return null;
    const texto = `${resenias.cantidad} ${resenias.cantidad === 1 ? "reseña" : "reseñas"}`;
    return (
        <p className="cifra flex items-center gap-1.5 text-xs font-medium text-indigo-2">
            {resenias.promedio !== null ? (
                <>
                    <Star
                        aria-hidden="true"
                        className="size-3.5 fill-qolle text-qolle"
                    />
                    <span className="font-bold text-indigo">
                        {resenias.promedio.toLocaleString("es-AR")}
                    </span>
                    <span>· {texto}</span>
                </>
            ) : (
                <span>{texto}</span>
            )}
        </p>
    );
}

function textoNoches(previas: number, posteriores: number): string {
    const n = (x: number) => `${x} ${x === 1 ? "noche" : "noches"}`;
    if (previas + posteriores === 0) return "Sin hotel incluido";
    if (!posteriores) return `${n(previas)} antes del trekking`;
    if (!previas) return `${n(posteriores)} después del trekking`;
    return `${n(previas)} antes y ${posteriores} después`;
}

const ALTURAS_ANDENES = [44, 100, 82, 58, 36, 68, 48, 34];

/** Gráfico editorial de andenes por día del circuito */
function AndenesCircuito({
    dias,
    dificultad,
    detallado = false,
}: {
    dias: number;
    dificultad: string;
    detallado?: boolean;
}) {
    const totalColumnas = Math.max(2, Math.min(7, dias || 4));
    const indiceCumbre = totalColumnas >= 2 ? 1 : 0;

    return (
        <div>
            <div
                className={`flex items-end gap-1.5 ${detallado ? "h-24" : "h-12"}`}
                aria-hidden="true"
            >
                {Array.from({ length: totalColumnas }).map((_, idx) => {
                    const esCumbre = idx === indiceCumbre;
                    const altura =
                        ALTURAS_ANDENES[idx % ALTURAS_ANDENES.length];
                    return (
                        <div
                            key={idx}
                            style={{ height: `${altura}%` }}
                            className={`flex flex-1 flex-col justify-between rounded-t-sm border-t-[3px] p-1.5 transition-all ${
                                esCumbre
                                    ? "border-qolle bg-indigo text-white"
                                    : "border-piedra-borde bg-piedra text-indigo"
                            }`}
                        >
                            {detallado ? (
                                <span className="cifra text-[11px] font-extrabold">
                                    Día {idx + 1}
                                </span>
                            ) : null}
                        </div>
                    );
                })}
            </div>
            {!detallado ? (
                <div className="cifra mt-1.5 flex items-center justify-between text-xs text-indigo-2">
                    <span>
                        {dias} {dias === 1 ? "día" : "días"} de sendero
                    </span>
                    <span>
                        Dificultad{" "}
                        <strong className="text-indigo lowercase">
                            {dificultad}
                        </strong>
                    </span>
                </div>
            ) : null}
        </div>
    );
}

const TRAZOS_TRAMO = [
    {
        d: "M14 96 C50 88 70 58 104 60 S160 40 186 26",
        x1: 14,
        y1: 96,
        x2: 186,
        y2: 26,
    },
    {
        d: "M14 102 C42 78 72 28 102 18 S150 70 186 84",
        x1: 14,
        y1: 102,
        x2: 186,
        y2: 84,
    },
    {
        d: "M14 68 C42 30 82 40 112 60 S160 98 186 94",
        x1: 14,
        y1: 68,
        x2: 186,
        y2: 94,
    },
    {
        d: "M14 88 C60 78 100 40 140 46 S176 60 186 70",
        x1: 14,
        y1: 88,
        x2: 186,
        y2: 70,
    },
];

function MapaTramoSvg({ etapa }: { etapa: EtapaCatalogoPublico }) {
    const trazo =
        TRAZOS_TRAMO[Math.max(0, etapa.numeroOrden - 1) % TRAZOS_TRAMO.length];
    return (
        <svg
            className="h-24 w-full rounded-2xl bg-mapa-bg sm:col-span-4"
            viewBox="0 0 200 120"
            role="img"
            aria-label={`Tramo de ${etapa.puntoInicio} a ${etapa.puntoFin}`}
        >
            <path
                d={trazo.d}
                fill="none"
                stroke="#232850"
                strokeWidth="3"
                strokeDasharray="6 5"
            />
            <circle cx={trazo.x1} cy={trazo.y1} r="6" fill="#2F6B2C" />
            <circle cx={trazo.x2} cy={trazo.y2} r="6" fill="#A3123A" />
        </svg>
    );
}

function crearPasajeroInicial(): PasajeroFormulario {
    return {
        nombreCompleto: "",
        nroPasaporte: "",
        nacionalidad: "Argentina",
        fechaVencimientoPasaporte: "",
    };
}

type CampoCompraProps = ComponentProps<"input"> & {
    etiqueta: string;
    error?: string;
    ayuda?: ReactNode;
};

// Un campo del formulario de compra: el error va debajo, marcado para lectores de pantalla (PR 4.2)
function CampoCompra({
    etiqueta,
    error,
    ayuda,
    id,
    className = "",
    ...input
}: CampoCompraProps) {
    return (
        <label className="grid min-w-0 grid-cols-1 gap-1.5 text-sm font-bold text-indigo">
            <span>{etiqueta}</span>
            <input
                id={id}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-error` : undefined}
                {...input}
                className={`h-12 w-full min-w-0 rounded-xl border bg-white px-4 text-base font-normal text-indigo transition outline-none placeholder:text-indigo-2/55 focus:border-indigo focus:ring-2 focus:ring-indigo/15 md:text-sm ${
                    error ? "border-2 border-critico" : "border-linea"
                } ${className}`}
            />
            {error ? (
                <span
                    id={`${id}-error`}
                    className="text-xs font-bold text-critico"
                >
                    {error}
                </span>
            ) : null}
            {ayuda}
        </label>
    );
}

const sufijoAleatorio = () => Math.floor(10 + Math.random() * 89);

function pasajeroDePrueba(indice: number): PasajeroFormulario {
    const { nroPasaporteBase, ...plantilla } =
        PASAJEROS_PRUEBA[indice % PASAJEROS_PRUEBA.length];
    return {
        ...plantilla,
        nroPasaporte: `${nroPasaporteBase}${sufijoAleatorio()}`,
    };
}

function CatalogoCompraPage() {
    const navegar = useNavigate();
    const [parametrosUrl] = useSearchParams();
    const esVistaPreviaAdmin = parametrosUrl.get("vista") === "admin";
    const idPaquetePreseleccionado = Number(parametrosUrl.get("paquete") ?? 0);
    const usuarioSesion = obtenerToken() ? obtenerUsuario() : null;
    const esSesionCliente = usuarioSesion?.rol === "CLIENTE";
    const esAdmin = esVistaPreviaAdmin || usuarioSesion?.rol === "ADMIN";

    const {
        data: paquetes = [],
        isPending,
        isError,
        error,
    } = useCatalogoPublico();
    const mutacionReserva = useCrearReservaPaquete();
    const errorBannerRef = useRef<HTMLDivElement>(null);

    // Selector del Hero Showcase y buscador rápido de localizador
    const [indiceHero, setIndiceHero] = useState(0);
    const [localizadorBusqueda, setLocalizadorBusqueda] = useState("");

    // Filtros del escaparate (CU-26 · RF-27)
    const [busqueda, setBusqueda] = useState("");
    const [filtroDificultad, setFiltroDificultad] = useState("TODAS");
    const [filtroDuracion, setFiltroDuracion] = useState("TODAS");
    const [fechaDesde, setFechaDesde] = useState("");
    const [fechaHasta, setFechaHasta] = useState("");
    const [precioMinimo, setPrecioMinimo] = useState("");
    const [precioMaximo, setPrecioMaximo] = useState("");
    const [soloConSalidas, setSoloConSalidas] = useState(false);
    const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);

    // Modal de Ficha del viaje (CU-26)
    const [paqueteDetalle, setPaqueteDetalle] =
        useState<PaqueteCatalogoPublico | null>(null);
    const [verResenias, setVerResenias] = useState(false);
    const [indiceFotoDetalle, setIndiceFotoDetalle] = useState(0);
    const [preseleccionProcesada, setPreseleccionProcesada] = useState<
        number | null
    >(null);

    useEffect(() => {
        document.title = "Circuitos y paquetes · IncaTour";
    }, []);

    if (
        idPaquetePreseleccionado > 0 &&
        paquetes.length > 0 &&
        preseleccionProcesada !== idPaquetePreseleccionado
    ) {
        const encontrado = paquetes.find(
            (p) => p.id === idPaquetePreseleccionado,
        );
        setPreseleccionProcesada(idPaquetePreseleccionado);
        if (encontrado) {
            setPaqueteDetalle(encontrado);
            setIndiceFotoDetalle(0);
        }
    }

    // Flujo de compra (CU-30). FE-48: si la sesión venció al pagar, se retoma la compra guardada (sin la tarjeta)
    const [compraGuardada] = useState(leerCompraGuardada);
    useEffect(() => {
        if (compraGuardada) borrarCompraGuardada();
    }, [compraGuardada]);
    const [paqueteEnCompraId, setPaqueteEnCompraId] = useState<number | null>(
        compraGuardada?.paqueteEnCompraId ?? null,
    );
    const [idSalidaSeleccionada, setIdSalidaSeleccionada] = useState<
        number | null
    >(compraGuardada?.idSalidaSeleccionada ?? null);
    const [errorCompra, setErrorCompra] = useState(() =>
        compraGuardada
            ? "Tu sesión había vencido: recuperamos la salida y los pasajeros. Volvé a cargar la tarjeta para pagar."
            : "",
    );

    useEffect(() => {
        if (errorCompra && errorBannerRef.current) {
            errorBannerRef.current.scrollIntoView({
                behavior: "smooth",
                block: "center",
            });
        }
    }, [errorCompra]);

    // Comprobante de reserva exitosa
    const [errorComprobante, setErrorComprobante] = useState("");
    const [descargandoComprobante, setDescargandoComprobante] = useState(false);
    const [reservaConfirmada, setReservaConfirmada] = useState<{
        resultado: ResultadoReservaConfirmada;
        paquete: PaqueteCatalogoPublico;
        salida: SalidaDisponibleCatalogo;
        pasajeros: PasajeroFormulario[];
    } | null>(null);

    const paqueteEnCompra =
        paquetes.find((p) => p.id === paqueteEnCompraId) ?? null;

    const salidasDelPaquete = paqueteEnCompra?.salidasDisponibles ?? [];
    const salidaActiva =
        salidasDelPaquete.find((s) => s.idsalida === idSalidaSeleccionada) ??
        salidasDelPaquete[0] ??
        null;
    // CAT-30: lo que se compra es la salida elegida (su foto), no el paquete tal como está hoy
    const paqueteVendido =
        paqueteEnCompra && salidaActiva
            ? paqueteDeSalida(paqueteEnCompra, salidaActiva)
            : paqueteEnCompra;
    const nochesEnCompra = paqueteVendido
        ? paqueteVendido.nochesAlojamiento.previas +
          paqueteVendido.nochesAlojamiento.posteriores
        : 0;

    const cupoMaximo = salidaActiva
        ? Math.min(
              salidaActiva.stockLocal,
              salidaActiva.maximoPorReserva ?? salidaActiva.stockLocal,
          )
        : 10;
    const topePorHotel =
        salidaActiva != null && cupoMaximo < salidaActiva.stockLocal;

    const {
        register,
        handleSubmit,
        control,
        reset,
        setValue,
        clearErrors,
        formState: { errors },
    } = useForm<FormularioCompra, unknown, DatosCompra>({
        resolver: (valores, contexto, opciones) =>
            zodResolver(
                crearEsquemaCompra(
                    salidaActiva?.fechaFin ?? "",
                    cupoMaximo,
                    salidaActiva
                        ? formatearFechaUtcCorta(salidaActiva.fechaFin)
                        : "fin del recorrido",
                ),
            )(valores, contexto, opciones),
        defaultValues: {
            pasajeros: compraGuardada?.pasajeros ?? [crearPasajeroInicial()],
            tarjeta: TARJETA_VACIA,
        },
    });
    const {
        fields: camposPasajeros,
        append,
        remove,
    } = useFieldArray({ control, name: "pasajeros" });
    const pasajeros = useWatch({ control, name: "pasajeros" });
    const tarjetaCargada = useWatch({ control, name: "tarjeta" });
    const errorNomina =
        errors.pasajeros?.root?.message ?? errors.pasajeros?.message;

    function abrirDetallePaquete(paquete: PaqueteCatalogoPublico) {
        setPaqueteDetalle(paquete);
        setVerResenias(false);
        setIndiceFotoDetalle(0);
    }

    function vaciarTarjeta() {
        setValue("tarjeta", TARJETA_VACIA);
        clearErrors("tarjeta");
    }

    function iniciarCompraPaquete(
        paquete: PaqueteCatalogoPublico,
        idSalidaInicial?: number,
    ) {
        vaciarTarjeta();
        setPaqueteDetalle(null);
        setReservaConfirmada(null);
        setErrorCompra("");
        setPaqueteEnCompraId(paquete.id);
        const primeraSalida =
            idSalidaInicial ??
            paquete.salidasDisponibles?.find(
                (s) =>
                    s.ventaAbierta !== false &&
                    s.stockLocal > 0 &&
                    s.precioPersona != null,
            )?.idsalida ??
            paquete.salidasDisponibles?.[0]?.idsalida ??
            null;
        setIdSalidaSeleccionada(primeraSalida);
        reset({ pasajeros: [crearPasajeroInicial()], tarjeta: TARJETA_VACIA });
        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    function volverAlEscaparate() {
        vaciarTarjeta();
        borrarCompraGuardada();
        setPaqueteEnCompraId(null);
        setIdSalidaSeleccionada(null);
        setErrorCompra("");
        setReservaConfirmada(null);
    }

    function agregarPasajero(autocompletar = false) {
        setErrorCompra("");
        if (pasajeros.length >= cupoMaximo) return;
        append(
            autocompletar
                ? pasajeroDePrueba(pasajeros.length)
                : crearPasajeroInicial(),
            { shouldFocus: false },
        );
    }

    function autocompletarPasajeroExistente(indice: number) {
        setErrorCompra("");
        setValue(`pasajeros.${indice}`, pasajeroDePrueba(indice));
        clearErrors(`pasajeros.${indice}`);
    }

    function quitarPasajero(indice: number) {
        if (pasajeros.length <= 1) return;
        setErrorCompra("");
        remove(indice);
    }

    function aplicarTarjetaPrueba(tarjeta: (typeof TARJETAS_PRUEBA)[number]) {
        setErrorCompra("");
        const { numero, titular, vencimiento, cvv } = tarjeta;
        setValue("tarjeta", { numero, titular, vencimiento, cvv });
        clearErrors("tarjeta");
    }

    function buscarReservaPorLocalizador(evento: FormEvent) {
        evento.preventDefault();
        const codigo = localizadorBusqueda.trim();
        const rutaDestino = codigo
            ? `/mis-reservas?q=${encodeURIComponent(codigo)}`
            : "/mis-reservas";
        if (esSesionCliente) {
            navegar(rutaDestino);
        } else {
            navegar("/login", { state: { desde: rutaDestino } });
        }
    }

    // Cálculo en tiempo real de la tarifa por cantidad de pasajeros
    const sinTarifa = salidaActiva?.precioPersona == null;
    const precioUnitario = salidaActiva?.precioPersona ?? 0;
    const monedaActiva = salidaActiva?.moneda ?? "USD";
    const subtotalPasajeros = precioUnitario * pasajeros.length;
    const totalPagar = Math.round(subtotalPasajeros * 100) / 100;

    async function confirmarCompra(datos: DatosCompra) {
        if (!obtenerToken() || obtenerUsuario()?.rol !== "CLIENTE") {
            setErrorCompra(
                "Para confirmar la compra debés iniciar sesión con una cuenta de perfil CLIENTE.",
            );
            return;
        }

        if (!paqueteEnCompra || !salidaActiva) {
            setErrorCompra(
                "Seleccioná una salida programada disponible para continuar con la compra.",
            );
            return;
        }

        guardarCompra({
            idusuario: usuarioSesion?.idusuario,
            paqueteEnCompraId,
            idSalidaSeleccionada,
            pasajeros: datos.pasajeros,
        });
        try {
            const respuesta = await mutacionReserva.mutateAsync({
                idsalida: salidaActiva.idsalida,
                medioPago: "TARJETA",
                pasajeros: datos.pasajeros.map((p) => ({
                    nombreCompleto: p.nombreCompleto,
                    nroPasaporte: p.nroPasaporte,
                    nacionalidad: p.nacionalidad,
                    fechaVencimientoPasaporte: p.fechaVencimientoPasaporte,
                })),
                tarjeta: datos.tarjeta,
            });

            vaciarTarjeta();
            borrarCompraGuardada();
            setReservaConfirmada({
                resultado: respuesta.reserva,
                paquete: paqueteDeSalida(paqueteEnCompra, salidaActiva),
                salida: salidaActiva,
                pasajeros: datos.pasajeros,
            });
            window.scrollTo({ top: 0, behavior: "smooth" });
        } catch (err) {
            if (!(err instanceof ErrorApi && err.estado === 401))
                borrarCompraGuardada();
            setErrorCompra(
                err instanceof Error
                    ? err.message
                    : "No se pudo procesar la compra del paquete.",
            );
        }
    }

    async function descargarComprobanteReserva() {
        if (!reservaConfirmada) return;
        try {
            setErrorComprobante("");
            setDescargandoComprobante(true);
            await descargarComprobantePdf(
                await obtenerComprobanteMiReserva(
                    reservaConfirmada.resultado.idreserva,
                ),
            );
        } catch (err) {
            setErrorComprobante(
                err instanceof Error
                    ? err.message
                    : "No se pudo descargar el comprobante de la reserva.",
            );
        } finally {
            setDescargandoComprobante(false);
        }
    }

    // Filtrado del catálogo (RF-27)
    const termino = busqueda.trim().toLowerCase();
    const hayFiltrosActivos =
        termino !== "" ||
        filtroDificultad !== "TODAS" ||
        filtroDuracion !== "TODAS" ||
        fechaDesde !== "" ||
        fechaHasta !== "" ||
        precioMinimo !== "" ||
        precioMaximo !== "" ||
        soloConSalidas;

    const hoyIsoLocal = (() => {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    })();
    const salidaEnRango = (s: { fechaInicio: string }) => {
        const dia = s.fechaInicio.slice(0, 10);
        return (
            (!fechaDesde || dia >= fechaDesde) &&
            (!fechaHasta || dia <= fechaHasta)
        );
    };
    const esVentaAbierta = (s: { ventaAbierta?: boolean }) =>
        s.ventaAbierta !== false;
    const salidaSinReintegro = (s: { fechaLimiteReintegro?: string | null }) =>
        Boolean(
            s.fechaLimiteReintegro && hoyIsoLocal > s.fechaLimiteReintegro,
        );
    const salidaComprable = (s: {
        stockLocal: number;
        precioPersona?: number | null;
        ventaAbierta?: boolean;
    }) => esVentaAbierta(s) && s.stockLocal > 0 && s.precioPersona != null;

    const paquetesFiltrados = paquetes.filter((p) => {
        if (
            filtroDificultad !== "TODAS" &&
            p.circuito.dificultad.toUpperCase() !== filtroDificultad
        ) {
            return false;
        }
        if (filtroDuracion === "HASTA_3" && p.circuito.dias > 3) {
            return false;
        }
        if (
            filtroDuracion === "4_A_5" &&
            (p.circuito.dias < 4 || p.circuito.dias > 5)
        ) {
            return false;
        }
        if (filtroDuracion === "6_O_MAS" && p.circuito.dias < 6) {
            return false;
        }
        if (fechaDesde || fechaHasta) {
            if (!(p.salidasDisponibles ?? []).some(salidaEnRango))
                return false;
        }
        if (precioMinimo || precioMaximo) {
            const desde = precioDesde(p)?.precio;
            if (desde === undefined) return false;
            if (precioMinimo && desde < Number(precioMinimo)) return false;
            if (precioMaximo && desde > Number(precioMaximo)) return false;
        }
        if (
            soloConSalidas &&
            !(p.salidasDisponibles ?? []).some(salidaComprable)
        ) {
            return false;
        }
        if (!termino) return true;
        return (
            p.nombre.toLowerCase().includes(termino) ||
            p.codigo.toLowerCase().includes(termino) ||
            p.circuito.nombre.toLowerCase().includes(termino) ||
            p.circuito.recorrido.toLowerCase().includes(termino) ||
            p.nochesAlojamiento.garantia.toLowerCase().includes(termino)
        );
    });

    // Paquetes destacados para el Hero Showcase (hasta 3)
    const paquetesConSalida = paquetes.filter((p) =>
        (p.salidasDisponibles ?? []).some(salidaComprable),
    );
    const paquetesHero = (
        paquetesConSalida.length > 0 ? paquetesConSalida : paquetes
    ).slice(0, 3);

    const idxHeroSeguro =
        indiceHero < paquetesHero.length ? indiceHero : 0;
    const paqueteHeroActivo = paquetesHero[idxHeroSeguro] ?? null;

    // Próximas salidas abiertas en orden cronológico para "¿Ya tenés fecha?"
    const proximasSalidasGlobal = paquetes
        .flatMap((paquete) =>
            (paquete.salidasDisponibles ?? [])
                .filter(
                    (s) =>
                        esVentaAbierta(s) &&
                        s.stockLocal > 0 &&
                        s.precioPersona != null,
                )
                .map((salida) => ({ paquete, salida })),
        )
        .sort((a, b) =>
            a.salida.fechaInicio.localeCompare(b.salida.fechaInicio),
        )
        .slice(0, 5);

    // Reseñas reales destacadas para el bloque índigo de cierre
    const reseniasDestacadas = paquetes
        .flatMap((p) =>
            (p.resenias?.ultimas ?? [])
                .filter((r) => r.comentario && r.valoracion >= 4)
                .map((r) => ({ ...r, paqueteNombre: p.nombre })),
        )
        .slice(0, 2);

    const estadoCarga = isPending
        ? "cargando"
        : isError
          ? "error"
          : "exito";
    const paquetePreseleccionadoNoActivo =
        idPaquetePreseleccionado > 0 &&
        estadoCarga === "exito" &&
        !paquetes.some((p) => p.id === idPaquetePreseleccionado);

    return (
        <section className="space-y-10">
            {/* Definición del patrón textil andino Pallay */}
            <svg
                width="0"
                height="0"
                className="absolute"
                aria-hidden="true"
            >
                <defs>
                    <pattern
                        id="pallay-hero"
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

            {paquetePreseleccionadoNoActivo ? (
                <Alerta
                    tipo="advertencia"
                    titulo="Paquete no publicado en el escaparate"
                >
                    El paquete que intentaste previsualizar desde Gestión no
                    figura en la tienda pública porque su estado actual es{" "}
                    <strong>BORRADOR</strong> o <strong>INACTIVO</strong>. Solo
                    los paquetes en estado <strong>ACTIVO</strong> son visibles
                    para los clientes.
                </Alerta>
            ) : null}

            {/* CABECERA DE FLUJO CUANDO ESTÁ EN COMPRA O RESERVA CONFIRMADA */}
            {paqueteEnCompra || reservaConfirmada ? (
                <header className="space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                        <ol
                            className="flex flex-wrap items-center gap-3 text-sm"
                            aria-label="Pasos de la compra"
                        >
                            <li className="inline-flex items-center gap-2 font-bold text-chilca">
                                <span className="cifra flex size-7 items-center justify-center rounded-full border-2 border-chilca bg-chilca-tint text-xs">
                                    1
                                </span>
                                <span>Fecha</span>
                            </li>
                            <li
                                className="h-0.5 w-6 bg-linea sm:w-8"
                                aria-hidden="true"
                            />
                            <li
                                className={`inline-flex items-center gap-2 ${
                                    reservaConfirmada
                                        ? "font-bold text-chilca"
                                        : "font-extrabold text-indigo"
                                }`}
                                aria-current={
                                    !reservaConfirmada ? "step" : undefined
                                }
                            >
                                <span
                                    className={`cifra flex size-7 items-center justify-center rounded-full text-xs ${
                                        reservaConfirmada
                                            ? "border-2 border-chilca bg-chilca-tint text-chilca"
                                            : "bg-indigo text-white"
                                    }`}
                                >
                                    2
                                </span>
                                <span>Pasajeros y pago</span>
                            </li>
                            <li
                                className="h-0.5 w-6 bg-linea sm:w-8"
                                aria-hidden="true"
                            />
                            <li
                                className={`inline-flex items-center gap-2 ${
                                    reservaConfirmada
                                        ? "font-extrabold text-chilca"
                                        : "text-indigo-2"
                                }`}
                                aria-current={
                                    reservaConfirmada ? "step" : undefined
                                }
                            >
                                <span
                                    className={`cifra flex size-7 items-center justify-center rounded-full text-xs ${
                                        reservaConfirmada
                                            ? "bg-chilca text-white"
                                            : "border-2 border-linea"
                                    }`}
                                >
                                    3
                                </span>
                                <span>Listo</span>
                            </li>
                        </ol>

                        <button
                            type="button"
                            onClick={volverAlEscaparate}
                            className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full border border-linea bg-white px-5 text-sm font-bold text-indigo transition hover:bg-indigo-claro"
                        >
                            <ArrowLeft
                                className="size-4"
                                aria-hidden="true"
                            />
                            <span>Volver al catálogo</span>
                        </button>
                    </div>

                    <div>
                        {esVistaPreviaAdmin ? (
                            <span className="mb-2 inline-block rounded-full bg-espera-tint px-3 py-1 text-xs font-bold text-espera">
                                Vista previa de lo que ve el cliente
                            </span>
                        ) : null}
                        <h1 className="font-headline text-3xl font-extrabold text-indigo md:text-[36px]">
                            {reservaConfirmada
                                ? "Reserva confirmada"
                                : `Reservar paquete: ${paqueteEnCompra?.nombre ?? ""}`}
                        </h1>
                        <p className="mt-1.5 text-base text-indigo-2">
                            {reservaConfirmada
                                ? "Tu pago fue aprobado y los lugares quedaron reservados a tu nombre."
                                : "Los datos tienen que coincidir con el pasaporte: con ellos gestionamos los permisos y el alojamiento."}
                        </p>
                    </div>
                </header>
            ) : null}

            {/* ================================================================= */}
            {/* VISTA A: COMPROBANTE DE RESERVA CONFIRMADA (CU-30 EXITOSO)         */}
            {/* ================================================================= */}
            {reservaConfirmada ? (
                <div className="space-y-7 rounded-3xl border border-linea bg-white p-6 shadow-xs md:p-9">
                    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-linea pb-6">
                        <div className="flex items-center gap-4">
                            <span className="flex size-13 items-center justify-center rounded-full bg-chilca-tint text-chilca">
                                <CheckCircle2
                                    className="size-7"
                                    aria-hidden="true"
                                />
                            </span>
                            <div>
                                <p className="text-xs font-bold tracking-[0.07em] text-chilca uppercase">
                                    {esAdmin
                                        ? "Comprobante oficial de pago y resumen de reserva"
                                        : "Comprobante oficial de pago y reserva"}
                                </p>
                                <h2 className="cifra font-headline text-2xl font-extrabold text-indigo md:text-3xl">
                                    Reserva #
                                    {reservaConfirmada.resultado.nroReserva}
                                </h2>
                            </div>
                        </div>

                        <div className="flex flex-wrap gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-chilca-tint px-3.5 py-1.5 text-xs font-bold text-chilca">
                                <span className="size-2 rounded-full bg-chilca" />
                                Estado:{" "}
                                {etiquetaEstadoReserva(
                                    reservaConfirmada.resultado.estado,
                                )}
                            </span>
                            {reservaConfirmada.resultado.estadoAlojamiento ? (
                                <span
                                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold ${
                                        reservaConfirmada.resultado
                                            .estadoAlojamiento === "CONFIRMADO"
                                            ? "bg-chilca-tint text-chilca"
                                            : "bg-espera-tint text-espera"
                                    }`}
                                >
                                    <span
                                        className={`size-2 rounded-full ${
                                            reservaConfirmada.resultado
                                                .estadoAlojamiento ===
                                            "CONFIRMADO"
                                                ? "bg-chilca"
                                                : "bg-espera"
                                        }`}
                                    />
                                    Alojamiento:{" "}
                                    {etiquetaEstadoReserva(
                                        reservaConfirmada.resultado
                                            .estadoAlojamiento,
                                    )}
                                </span>
                            ) : null}
                        </div>
                    </div>

                    {(() => {
                        const fechasAlojConfirmadas = derivarFechasAlojamiento(
                            reservaConfirmada.salida.fechaInicio,
                            reservaConfirmada.salida.fechaFin,
                            reservaConfirmada.paquete.nochesAlojamiento.previas,
                            reservaConfirmada.paquete.nochesAlojamiento
                                .posteriores,
                        );
                        return (
                            <div className="grid gap-5 md:grid-cols-3">
                                <div className="rounded-2xl border border-linea bg-algodon p-5">
                                    <p className="text-xs font-bold tracking-wider text-cochinilla uppercase">
                                        Paquete y alojamiento
                                    </p>
                                    <p className="mt-1.5 font-headline text-xl font-bold text-indigo">
                                        {reservaConfirmada.paquete.nombre}
                                    </p>
                                    <p className="mt-1 text-xs text-indigo-2">
                                        {
                                            reservaConfirmada.paquete.circuito
                                                .nombre
                                        }{" "}
                                        ·{" "}
                                        {
                                            reservaConfirmada.paquete.circuito
                                                .dias
                                        }{" "}
                                        días · Dificultad{" "}
                                        {
                                            reservaConfirmada.paquete.circuito
                                                .dificultad
                                        }
                                    </p>
                                    <p className="mt-3 text-xs text-indigo">
                                        <strong>Garantía hotelera:</strong>{" "}
                                        {reservaConfirmada.salida.garantia ??
                                            reservaConfirmada.paquete
                                                .nochesAlojamiento.garantia}
                                    </p>
                                    {reservaConfirmada.resultado.hotel ? (
                                        <p className="mt-1 text-xs text-indigo">
                                            <strong>Hotel asignado:</strong>{" "}
                                            {
                                                reservaConfirmada.resultado
                                                    .hotel.nombreServicio
                                            }
                                        </p>
                                    ) : null}
                                    {fechasAlojConfirmadas.estadiaPrevia ? (
                                        <p className="cifra mt-1 text-xs text-indigo">
                                            <strong>Alojamiento previo:</strong>{" "}
                                            {
                                                fechasAlojConfirmadas.estadiaPrevia
                                            }
                                        </p>
                                    ) : null}
                                    {fechasAlojConfirmadas.estadiaPosterior ? (
                                        <p className="cifra mt-1 text-xs text-indigo">
                                            <strong>
                                                Alojamiento posterior:
                                            </strong>{" "}
                                            {
                                                fechasAlojConfirmadas.estadiaPosterior
                                            }
                                        </p>
                                    ) : null}
                                </div>

                                <div className="rounded-2xl border border-linea bg-algodon p-5">
                                    <p className="text-xs font-bold tracking-wider text-cochinilla uppercase">
                                        Salida programada
                                    </p>
                                    <p className="cifra mt-1.5 font-headline text-xl font-bold text-indigo">
                                        {formatearFechaUtcCorta(
                                            reservaConfirmada.salida
                                                .fechaInicio,
                                        )}{" "}
                                        al{" "}
                                        {formatearFechaUtcCorta(
                                            reservaConfirmada.salida.fechaFin,
                                        )}
                                    </p>
                                    <p className="mt-2 text-xs text-indigo-2">
                                        Temporada aplicada:{" "}
                                        <strong className="text-indigo">
                                            {
                                                reservaConfirmada.salida
                                                    .temporadaNombre
                                            }
                                        </strong>
                                    </p>
                                </div>

                                <div className="rounded-2xl border border-linea bg-algodon p-5">
                                    <p className="text-xs font-bold tracking-wider text-cochinilla uppercase">
                                        Total congelado
                                    </p>
                                    <p className="cifra mt-1.5 font-headline text-3xl font-extrabold text-indigo">
                                        {formatearMonto(
                                            reservaConfirmada.resultado
                                                .precioCongelado,
                                            reservaConfirmada.resultado.moneda,
                                        )}
                                    </p>
                                    <p className="mt-1.5 text-xs text-indigo-2">
                                        Transacción:{" "}
                                        <code className="cifra rounded-md border border-linea bg-white px-2 py-0.5 font-mono text-indigo">
                                            {
                                                reservaConfirmada.resultado
                                                    .transaccionPasarela
                                            }
                                        </code>
                                    </p>
                                    <p className="cifra mt-1 text-xs text-indigo-2">
                                        Pasajeros confirmados:{" "}
                                        <strong className="text-indigo">
                                            {
                                                reservaConfirmada.resultado
                                                    .cantidadPasajeros
                                            }
                                        </strong>
                                    </p>
                                    {reservaConfirmada.paquete.condiciones ? (
                                        <p className="mt-2.5 border-t border-linea pt-2 text-xs text-indigo-2">
                                            <strong className="text-indigo">
                                                Condiciones:
                                            </strong>{" "}
                                            {
                                                reservaConfirmada.paquete
                                                    .condiciones
                                            }
                                        </p>
                                    ) : null}
                                </div>
                            </div>
                        );
                    })()}

                    {reservaConfirmada.resultado.estadoAlojamiento ===
                    "PENDIENTE" ? (
                        <div className="rounded-2xl border border-espera/30 bg-espera-tint p-5 text-sm text-indigo">
                            <p className="font-bold text-espera">
                                {esAdmin
                                    ? "Alojamiento sujeto a confirmación del proveedor"
                                    : "Alojamiento sujeto a confirmación hotelera"}
                            </p>
                            <p className="mt-1 text-indigo-2">
                                {esAdmin ? (
                                    <>
                                        Las noches de alojamiento de tu reserva
                                        quedan sujetas a la confirmación del
                                        proveedor hotelero antes de la salida.
                                        Se generó la solicitud pendiente (
                                        <code>
                                            SOL-
                                            {
                                                reservaConfirmada.resultado
                                                    .nroReserva
                                            }
                                        </code>
                                        ).
                                    </>
                                ) : (
                                    <>
                                        Las noches de alojamiento incluidas en
                                        tu reserva quedan sujetas a la
                                        confirmación del hotel, que nuestro
                                        equipo gestiona antes de la salida.
                                        Podés seguir el estado en Mis reservas.
                                    </>
                                )}
                            </p>
                        </div>
                    ) : null}

                    <div className="space-y-3">
                        <h3 className="font-headline text-xl font-bold text-indigo">
                            Quiénes viajan ({reservaConfirmada.pasajeros.length}
                            )
                        </h3>
                        <div className="grid gap-3 sm:grid-cols-2">
                            {reservaConfirmada.pasajeros.map((p, idx) => (
                                <div
                                    key={`${p.nroPasaporte}-${idx}`}
                                    className="flex items-center gap-3.5 rounded-2xl border border-linea bg-algodon px-4 py-3.5"
                                >
                                    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-indigo-claro text-sm font-extrabold text-indigo">
                                        {idx + 1}
                                    </span>
                                    <div className="min-w-0">
                                        <p className="truncate font-bold text-indigo">
                                            {p.nombreCompleto}
                                        </p>
                                        <p className="cifra text-xs text-indigo-2">
                                            Pasaporte {p.nroPasaporte} ·{" "}
                                            {p.nacionalidad} · Vence{" "}
                                            {formatearFechaUtcCorta(
                                                p.fechaVencimientoPasaporte,
                                            )}
                                        </p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    {errorComprobante ? (
                        <Alerta tipo="error">{errorComprobante}</Alerta>
                    ) : null}

                    <div className="flex flex-wrap items-center justify-end gap-3 border-t border-linea pt-5">
                        <button
                            type="button"
                            onClick={descargarComprobanteReserva}
                            disabled={descargandoComprobante}
                            className="inline-flex h-12 cursor-pointer items-center justify-center gap-2 rounded-full bg-cochinilla px-6 text-sm font-bold text-white transition hover:bg-cochinilla-hover disabled:opacity-65"
                        >
                            <Download
                                className="size-4"
                                aria-hidden="true"
                            />
                            <span>
                                {descargandoComprobante
                                    ? "Descargando..."
                                    : "Descargar comprobante (PDF)"}
                            </span>
                        </button>

                        {esSesionCliente ? (
                            <button
                                type="button"
                                onClick={() => navegar("/mis-reservas")}
                                className="inline-flex h-12 cursor-pointer items-center justify-center rounded-full border-2 border-indigo bg-white px-6 text-sm font-bold text-indigo transition hover:bg-indigo-claro"
                            >
                                Ir a Mis reservas
                            </button>
                        ) : null}

                        {esAdmin &&
                        reservaConfirmada.resultado.estadoAlojamiento ===
                            "PENDIENTE" ? (
                            <button
                                type="button"
                                onClick={() => navegar("/gestion/solicitudes")}
                                className="inline-flex h-12 cursor-pointer items-center justify-center rounded-full border-2 border-indigo bg-white px-6 text-sm font-bold text-indigo transition hover:bg-indigo-claro"
                            >
                                Ver solicitud generada en Gestión
                            </button>
                        ) : null}

                        <button
                            type="button"
                            onClick={volverAlEscaparate}
                            className="inline-flex h-12 cursor-pointer items-center justify-center rounded-full border border-linea bg-algodon px-6 text-sm font-bold text-indigo transition hover:bg-indigo-claro"
                        >
                            Explorar más paquetes turísticos
                        </button>
                    </div>
                </div>
            ) : null}

            {/* ================================================================= */}
            {/* VISTA B: CHECKOUT · PASAJEROS Y PAGO (CU-30)                       */}
            {/* ================================================================= */}
            {!reservaConfirmada && paqueteEnCompra ? (
                <form
                    id="formulario-compra-cliente"
                    onSubmit={(evento) => {
                        setErrorCompra("");
                        void handleSubmit(confirmarCompra)(evento);
                    }}
                    onChange={() => setErrorCompra("")}
                    noValidate
                    className="grid items-start gap-8 max-md:pb-24 lg:grid-cols-12"
                >
                    <div className="min-w-0 space-y-6 lg:col-span-7">
                        {/* PASO 1: SELECCIONAR SALIDA PROGRAMADA */}
                        <div className="space-y-5 rounded-3xl border border-linea bg-white p-6 shadow-xs md:p-8">
                            <div className="flex items-center gap-3">
                                <span className="cifra inline-flex size-8 items-center justify-center rounded-full bg-indigo text-sm font-extrabold text-white">
                                    1
                                </span>
                                <h2 className="font-headline text-2xl font-bold text-indigo">
                                    Seleccioná la fecha de salida
                                </h2>
                            </div>

                            {salidasDelPaquete.length === 0 ? (
                                <div className="space-y-3 rounded-2xl border border-linea bg-algodon p-5 text-sm text-indigo-2">
                                    <p className="font-bold text-indigo">
                                        Este paquete todavía no tiene fechas
                                        disponibles.
                                    </p>
                                    <button
                                        type="button"
                                        onClick={volverAlEscaparate}
                                        className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full border border-indigo px-5 text-xs font-bold text-indigo transition hover:bg-indigo-claro"
                                    >
                                        Volver al catálogo
                                    </button>
                                </div>
                            ) : (
                                <div className="grid gap-3.5 sm:grid-cols-2">
                                    {salidasDelPaquete.map((salida) => {
                                        const seleccionada =
                                            salidaActiva?.idsalida ===
                                            salida.idsalida;
                                        const sinTarifaSalida =
                                            salida.precioPersona == null;
                                        const ventaCerrada =
                                            !esVentaAbierta(salida);
                                        const sinCupo =
                                            ventaCerrada ||
                                            salida.stockLocal <= 0 ||
                                            sinTarifaSalida;
                                        return (
                                            <button
                                                key={salida.idsalida}
                                                type="button"
                                                disabled={sinCupo}
                                                onClick={() => {
                                                    setErrorCompra("");
                                                    setIdSalidaSeleccionada(
                                                        salida.idsalida,
                                                    );
                                                }}
                                                className={`flex flex-col justify-between rounded-2xl border-2 p-4 text-left transition ${
                                                    sinCupo
                                                        ? "cursor-not-allowed border-linea bg-algodon opacity-60"
                                                        : seleccionada
                                                          ? "cursor-pointer border-indigo bg-indigo-claro/55 shadow-xs"
                                                          : "cursor-pointer border-linea bg-white hover:border-indigo/50 hover:bg-algodon"
                                                }`}
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <span
                                                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                                                            ventaCerrada
                                                                ? "bg-piedra text-indigo-2"
                                                                : salida.stockLocal >
                                                                    3
                                                                  ? "bg-chilca-tint text-chilca"
                                                                  : salida.stockLocal >
                                                                      0
                                                                    ? "bg-espera-tint text-espera"
                                                                    : "bg-critico-tint text-critico"
                                                        }`}
                                                    >
                                                        {!ventaCerrada &&
                                                        salida.stockLocal >
                                                            0 ? (
                                                            <span
                                                                className={`size-2 rounded-full ${
                                                                    salida.stockLocal >
                                                                    3
                                                                        ? "bg-chilca"
                                                                        : "bg-espera"
                                                                }`}
                                                            />
                                                        ) : null}
                                                        {ventaCerrada
                                                            ? "Venta cerrada"
                                                            : salida.stockLocal >
                                                                0
                                                              ? `${salida.stockLocal} ${salida.stockLocal === 1 ? "lugar libre" : "lugares libres"}`
                                                              : "Agotada"}
                                                    </span>
                                                </div>

                                                <div className="mt-3">
                                                    <p className="cifra text-base font-bold text-indigo">
                                                        Salida:{" "}
                                                        {formatearFechaUtcCorta(
                                                            salida.fechaInicio,
                                                        )}
                                                    </p>
                                                    <p className="cifra text-xs text-indigo-2">
                                                        Regreso:{" "}
                                                        {formatearFechaUtcCorta(
                                                            salida.fechaFin,
                                                        )}
                                                    </p>
                                                    {salidaSinReintegro(
                                                        salida,
                                                    ) ? (
                                                        <p className="mt-1.5 text-xs font-bold text-riesgo">
                                                            Esta fecha ya no
                                                            tiene reintegro si
                                                            cancelás
                                                        </p>
                                                    ) : null}
                                                </div>

                                                <div className="mt-3 flex items-baseline justify-between border-t border-linea pt-2.5">
                                                    <span className="text-xs text-indigo-2">
                                                        Por persona
                                                    </span>
                                                    <span className="cifra font-headline text-lg font-extrabold text-indigo">
                                                        {sinTarifaSalida
                                                            ? "Sin tarifa para esta fecha"
                                                            : formatearMonto(
                                                                  salida.precioPersona,
                                                                  salida.moneda,
                                                              )}
                                                    </span>
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        {salidasDelPaquete.length > 0 ? (
                            <>
                                {/* PASO 2: NÓMINA DE PASAJEROS */}
                                <div className="space-y-5 rounded-3xl border border-linea bg-white p-6 shadow-xs md:p-8">
                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                        <div className="flex items-start gap-3">
                                            <span className="cifra mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-indigo text-sm font-extrabold text-white">
                                                2
                                            </span>
                                            <div className="space-y-1">
                                                <h2 className="cifra font-headline text-2xl font-bold text-indigo">
                                                    Pasajeros ({pasajeros.length}
                                                    )
                                                </h2>
                                                <p className="text-sm text-indigo-2">
                                                    Cada pasaporte debe ser
                                                    único y vencer después del{" "}
                                                    <strong className="cifra text-indigo">
                                                        {salidaActiva
                                                            ? formatearFechaUtcCorta(
                                                                  salidaActiva.fechaFin,
                                                              )
                                                            : "fin del recorrido"}
                                                    </strong>
                                                    .
                                                </p>
                                                {paqueteEnCompra?.equipaje ? (
                                                    <p className="text-xs text-indigo-2">
                                                        {textoEquipaje(
                                                            paqueteEnCompra.equipaje,
                                                        )}
                                                    </p>
                                                ) : null}
                                                {paqueteEnCompra?.equipajePorteador ? (
                                                    <p className="text-xs text-indigo-2">
                                                        {textoPorteador(
                                                            paqueteEnCompra.equipajePorteador,
                                                        )}
                                                    </p>
                                                ) : null}
                                            </div>
                                        </div>

                                        <div className="flex flex-wrap gap-2">
                                            {import.meta.env.DEV ? (
                                                <button
                                                    type="button"
                                                    disabled={
                                                        pasajeros.length >=
                                                        cupoMaximo
                                                    }
                                                    onClick={() =>
                                                        agregarPasajero(true)
                                                    }
                                                    className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full border border-linea bg-algodon px-4 text-xs font-bold text-indigo transition hover:bg-indigo-claro disabled:cursor-not-allowed disabled:opacity-50"
                                                >
                                                    + Agregar pasajero de prueba
                                                </button>
                                            ) : null}
                                            <button
                                                type="button"
                                                disabled={
                                                    pasajeros.length >=
                                                    cupoMaximo
                                                }
                                                onClick={() =>
                                                    agregarPasajero(false)
                                                }
                                                className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full border-2 border-indigo bg-white px-4 text-xs font-bold text-indigo transition hover:bg-indigo-claro disabled:cursor-not-allowed disabled:opacity-50"
                                            >
                                                + Agregar pasajero vacío
                                            </button>
                                        </div>
                                    </div>

                                    {topePorHotel &&
                                    pasajeros.length >= cupoMaximo ? (
                                        <p className="rounded-2xl bg-indigo-claro/70 px-4 py-3 text-xs font-medium text-indigo">
                                            En esta salida entran hasta{" "}
                                            {cupoMaximo} pasajeros por reserva,
                                            porque el grupo se aloja junto en un
                                            mismo hotel. Para más, hacé otra
                                            reserva.
                                        </p>
                                    ) : null}

                                    {errorNomina ? (
                                        <p
                                            role="alert"
                                            className="rounded-2xl border border-critico/25 bg-critico-tint p-3.5 text-xs font-bold text-critico-ink"
                                        >
                                            {errorNomina}
                                        </p>
                                    ) : null}

                                    <div className="space-y-4">
                                        {camposPasajeros.map((campo, idx) => {
                                            const errorPasajero =
                                                errors.pasajeros?.[idx];

                                            return (
                                                <fieldset
                                                    key={campo.id}
                                                    className="space-y-4 rounded-2xl border border-linea bg-algodon/75 p-5"
                                                >
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <span className="font-headline text-xl font-bold text-indigo">
                                                            Pasajero {idx + 1}
                                                        </span>
                                                        <div className="flex items-center gap-3 text-xs">
                                                            {import.meta.env
                                                                .DEV ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        autocompletarPasajeroExistente(
                                                                            idx,
                                                                        )
                                                                    }
                                                                    className="cursor-pointer font-bold text-indigo underline underline-offset-4 hover:text-cochinilla"
                                                                >
                                                                    Autocompletar
                                                                    datos
                                                                </button>
                                                            ) : null}
                                                            {pasajeros.length >
                                                            1 ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        quitarPasajero(
                                                                            idx,
                                                                        )
                                                                    }
                                                                    className="cursor-pointer font-bold text-critico underline underline-offset-4"
                                                                >
                                                                    Quitar
                                                                    pasajero
                                                                </button>
                                                            ) : null}
                                                        </div>
                                                    </div>

                                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                                        <div className="sm:col-span-2">
                                                            <CampoCompra
                                                                etiqueta="Nombre y apellido, como en el pasaporte *"
                                                                id={`pasajero-${idx}-nombre`}
                                                                type="text"
                                                                autoComplete="off"
                                                                placeholder="Ej. Juan Ignacio Pérez"
                                                                error={
                                                                    errorPasajero
                                                                        ?.nombreCompleto
                                                                        ?.message
                                                                }
                                                                {...register(
                                                                    `pasajeros.${idx}.nombreCompleto`,
                                                                )}
                                                            />
                                                        </div>
                                                        <CampoCompra
                                                            etiqueta="Número de pasaporte *"
                                                            id={`pasajero-${idx}-pasaporte`}
                                                            type="text"
                                                            autoComplete="off"
                                                            placeholder="Ej. ARG-40129845"
                                                            className="cifra"
                                                            error={
                                                                errorPasajero
                                                                    ?.nroPasaporte
                                                                    ?.message
                                                            }
                                                            {...register(
                                                                `pasajeros.${idx}.nroPasaporte`,
                                                            )}
                                                        />
                                                        <CampoCompra
                                                            etiqueta="Nacionalidad *"
                                                            id={`pasajero-${idx}-nacionalidad`}
                                                            type="text"
                                                            placeholder="Ej. Argentina"
                                                            error={
                                                                errorPasajero
                                                                    ?.nacionalidad
                                                                    ?.message
                                                            }
                                                            {...register(
                                                                `pasajeros.${idx}.nacionalidad`,
                                                            )}
                                                        />
                                                        <div className="sm:col-span-2">
                                                            <CampoCompra
                                                                etiqueta="Vencimiento del pasaporte *"
                                                                id={`pasajero-${idx}-vencimiento`}
                                                                type="date"
                                                                className="cifra"
                                                                error={
                                                                    errorPasajero
                                                                        ?.fechaVencimientoPasaporte
                                                                        ?.message
                                                                }
                                                                {...register(
                                                                    `pasajeros.${idx}.fechaVencimientoPasaporte`,
                                                                )}
                                                            />
                                                        </div>
                                                    </div>
                                                </fieldset>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* PASO 3: PAGO CON TARJETA */}
                                <div className="space-y-5 rounded-3xl border border-linea bg-white p-6 shadow-xs md:p-8">
                                    <div className="flex items-center gap-3">
                                        <span className="cifra inline-flex size-8 items-center justify-center rounded-full bg-indigo text-sm font-extrabold text-white">
                                            3
                                        </span>
                                        <div>
                                            <h2 className="font-headline text-2xl font-bold text-indigo">
                                                Pago con tarjeta
                                            </h2>
                                            <p className="text-sm text-indigo-2">
                                                Pago seguro en línea · No
                                                almacenamos los datos de tu
                                                tarjeta.
                                            </p>
                                        </div>
                                    </div>

                                    {import.meta.env.DEV ? (
                                        <div className="space-y-2.5 rounded-2xl border border-linea bg-algodon p-4">
                                            <p className="text-xs font-bold tracking-wider text-indigo-2 uppercase">
                                                Tarjetas de prueba (simulador de
                                                pasarela):
                                            </p>
                                            <div className="grid gap-2 sm:grid-cols-2">
                                                {TARJETAS_PRUEBA.map((t) => {
                                                    const activa =
                                                        tarjetaCargada.numero ===
                                                            t.numero &&
                                                        tarjetaCargada.cvv ===
                                                            t.cvv;
                                                    return (
                                                        <button
                                                            key={t.etiqueta}
                                                            type="button"
                                                            onClick={() =>
                                                                aplicarTarjetaPrueba(
                                                                    t,
                                                                )
                                                            }
                                                            className={`cursor-pointer rounded-xl border p-3 text-left text-xs transition ${
                                                                activa
                                                                    ? "border-2 border-indigo bg-white shadow-xs"
                                                                    : "border-linea bg-white/80 hover:border-indigo/40 hover:bg-white"
                                                            }`}
                                                        >
                                                            <p
                                                                className={`font-bold ${
                                                                    t.tono ===
                                                                    "exito"
                                                                        ? "text-chilca"
                                                                        : "text-critico"
                                                                }`}
                                                            >
                                                                {t.etiqueta}
                                                            </p>
                                                            <p className="mt-0.5 text-indigo-2">
                                                                {t.descripcion}
                                                            </p>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    ) : null}

                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                        <div className="sm:col-span-2">
                                            <CampoCompra
                                                etiqueta="Número de tarjeta *"
                                                id="tarjeta-numero"
                                                type="text"
                                                inputMode="numeric"
                                                autoComplete="cc-number"
                                                placeholder="4532 8910 2234 8899"
                                                className="cifra font-mono"
                                                error={
                                                    errors.tarjeta?.numero
                                                        ?.message
                                                }
                                                {...register("tarjeta.numero")}
                                            />
                                        </div>
                                        <div className="sm:col-span-2">
                                            <CampoCompra
                                                etiqueta="Nombre como figura en la tarjeta *"
                                                id="tarjeta-titular"
                                                type="text"
                                                autoComplete="cc-name"
                                                placeholder="JUAN I PEREZ"
                                                className="uppercase"
                                                error={
                                                    errors.tarjeta?.titular
                                                        ?.message
                                                }
                                                {...register("tarjeta.titular")}
                                            />
                                        </div>
                                        <CampoCompra
                                            etiqueta="Vencimiento (MM/AA) *"
                                            id="tarjeta-vencimiento"
                                            type="text"
                                            inputMode="numeric"
                                            autoComplete="cc-exp"
                                            placeholder="11/29"
                                            maxLength={5}
                                            className="cifra font-mono"
                                            error={
                                                errors.tarjeta?.vencimiento
                                                    ?.message
                                            }
                                            {...register("tarjeta.vencimiento")}
                                        />
                                        <CampoCompra
                                            etiqueta="Código de seguridad (CVV) *"
                                            id="tarjeta-cvv"
                                            type="text"
                                            inputMode="numeric"
                                            autoComplete="cc-csc"
                                            placeholder="482"
                                            maxLength={4}
                                            className="cifra font-mono"
                                            error={errors.tarjeta?.cvv?.message}
                                            {...register("tarjeta.cvv")}
                                        />
                                    </div>
                                </div>
                            </>
                        ) : null}
                    </div>

                    {/* COLUMNA LATERAL FIJA: "TU VIAJE" */}
                    <aside
                        aria-labelledby="titulo-resumen-viaje"
                        className="space-y-5 rounded-3xl border border-linea bg-white p-6 shadow-xs md:p-7 lg:sticky lg:top-24 lg:col-span-5"
                    >
                        <div className="overflow-hidden rounded-2xl border border-linea bg-piedra">
                            <img
                                src={resolverUrlImagenPaquete(
                                    obtenerImagenesPaqueteCatalogo(
                                        paqueteEnCompra,
                                    )[0],
                                )}
                                alt={paqueteEnCompra.nombre}
                                className="h-44 w-full object-cover"
                            />
                        </div>

                        <div>
                            <p className="text-xs font-bold tracking-[0.07em] text-cochinilla uppercase">
                                Tu viaje
                            </p>
                            <h3
                                id="titulo-resumen-viaje"
                                className="mt-1 font-headline text-2xl font-bold text-indigo"
                            >
                                {paqueteEnCompra.nombre}
                            </h3>
                            <p className="mt-0.5 text-sm text-indigo-2">
                                {paqueteEnCompra.circuito.nombre} ·{" "}
                                {paqueteEnCompra.circuito.dias} días de trekking
                                {nochesEnCompra > 0
                                    ? ` + ${nochesEnCompra} ${nochesEnCompra === 1 ? "noche" : "noches"} de hotel`
                                    : ""}
                            </p>
                        </div>

                        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 border-t border-linea pt-4 text-sm">
                            <dt className="text-indigo-2">Salida</dt>
                            <dd className="cifra text-right font-bold text-indigo">
                                {salidaActiva
                                    ? `${formatearFechaUtcCorta(salidaActiva.fechaInicio)} al ${formatearFechaUtcCorta(salidaActiva.fechaFin)}`
                                    : "Sin salida"}
                            </dd>

                            <dt className="text-indigo-2">
                                {nochesEnCompra > 0
                                    ? "Alojamiento"
                                    : "Hospedaje"}
                            </dt>
                            <dd className="text-right font-bold text-indigo">
                                {nochesEnCompra > 0
                                    ? (salidaActiva?.garantia ??
                                      (paqueteVendido ?? paqueteEnCompra)
                                          .nochesAlojamiento.garantia)
                                    : "Sin hotel incluido"}
                            </dd>

                            {salidaActiva && nochesEnCompra > 0
                                ? (() => {
                                      const fechas = derivarFechasAlojamiento(
                                          salidaActiva.fechaInicio,
                                          salidaActiva.fechaFin,
                                          (paqueteVendido ?? paqueteEnCompra)
                                              .nochesAlojamiento.previas,
                                          (paqueteVendido ?? paqueteEnCompra)
                                              .nochesAlojamiento.posteriores,
                                      );
                                      return (
                                          <>
                                              {fechas.estadiaPrevia ? (
                                                  <>
                                                      <dt className="text-indigo-2">
                                                          Previo
                                                      </dt>
                                                      <dd className="cifra text-right text-xs font-bold text-indigo">
                                                          {fechas.estadiaPrevia}
                                                      </dd>
                                                  </>
                                              ) : null}
                                              {fechas.estadiaPosterior ? (
                                                  <>
                                                      <dt className="text-indigo-2">
                                                          Posterior
                                                      </dt>
                                                      <dd className="cifra text-right text-xs font-bold text-indigo">
                                                          {
                                                              fechas.estadiaPosterior
                                                          }
                                                      </dd>
                                                  </>
                                              ) : null}
                                          </>
                                      );
                                  })()
                                : null}

                            <dt className="text-indigo-2">Pasajeros</dt>
                            <dd className="cifra text-right font-bold text-indigo">
                                {pasajeros.length} ×{" "}
                                {sinTarifa
                                    ? "sin tarifa"
                                    : formatearMonto(
                                          precioUnitario,
                                          monedaActiva,
                                      )}
                            </dd>
                        </dl>

                        {(paqueteVendido ?? paqueteEnCompra).condiciones ? (
                            <p className="rounded-2xl bg-indigo-claro/70 p-3.5 text-xs text-indigo">
                                <strong>Condiciones:</strong>{" "}
                                {(paqueteVendido ?? paqueteEnCompra).condiciones}
                            </p>
                        ) : null}

                        <div className="flex items-baseline justify-between border-t-2 border-indigo pt-4">
                            <span className="text-base font-bold text-indigo">
                                Total a abonar
                            </span>
                            <strong className="cifra font-headline text-3xl font-extrabold text-indigo">
                                {sinTarifa
                                    ? "—"
                                    : formatearMonto(totalPagar, monedaActiva)}
                            </strong>
                        </div>

                        {!esSesionCliente ? (
                            <div className="space-y-2.5 rounded-2xl border border-espera/35 bg-espera-tint p-4 text-xs text-indigo">
                                <p className="font-bold text-espera">
                                    Sesión de cliente requerida para abonar
                                </p>
                                <p className="text-indigo-2">
                                    Ingresá con tu cuenta de cliente para emitir
                                    la reserva.
                                </p>
                                <button
                                    type="button"
                                    onClick={() =>
                                        navegar("/login", {
                                            state: { desde: "/catalogo" },
                                        })
                                    }
                                    className="inline-flex h-10 w-full cursor-pointer items-center justify-center rounded-full border-2 border-indigo bg-white px-4 text-xs font-bold text-indigo transition hover:bg-indigo-claro"
                                >
                                    Iniciar sesión como cliente →
                                </button>
                            </div>
                        ) : null}

                        {errorCompra ? (
                            <div
                                ref={errorBannerRef}
                                role="alert"
                                className="rounded-2xl border border-critico/25 bg-critico-tint p-4 text-xs text-critico-ink"
                            >
                                <p className="font-bold">
                                    No se pudo completar la compra
                                </p>
                                <p className="mt-1 leading-relaxed font-medium">
                                    {errorCompra}
                                </p>
                            </div>
                        ) : null}

                        {salidaActiva && salidaSinReintegro(salidaActiva) ? (
                            <div className="rounded-2xl border border-riesgo/30 bg-riesgo-tint p-3.5 text-xs font-bold text-riesgo">
                                Sin reintegro por cancelación: esta fecha ya
                                superó el límite de devolución.
                            </div>
                        ) : null}

                        <button
                            type="submit"
                            aria-busy={mutacionReserva.isPending}
                            disabled={
                                mutacionReserva.isPending ||
                                !salidaActiva ||
                                !esVentaAbierta(salidaActiva) ||
                                salidaActiva.stockLocal <= 0 ||
                                sinTarifa
                            }
                            className="cifra inline-flex h-14 w-full cursor-pointer items-center justify-center rounded-full bg-cochinilla px-6 text-base font-bold text-white transition hover:bg-cochinilla-hover disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            {mutacionReserva.isPending
                                ? "Procesando pago y cupos..."
                                : !salidaActiva
                                  ? "Elegí una salida"
                                  : !esVentaAbierta(salidaActiva)
                                    ? "Venta cerrada"
                                    : sinTarifa
                                      ? "Salida sin tarifa vigente"
                                      : `Confirmar y pagar ${formatearMonto(totalPagar, monedaActiva)}`}
                        </button>

                        {salidaActiva && sinTarifa ? (
                            <p className="text-center text-xs font-bold text-critico">
                                Esta salida no tiene una tarifa vigente para su
                                fecha. Elegí otra salida para continuar.
                            </p>
                        ) : null}
                    </aside>

                    {/* Barra fija inferior en celular */}
                    {salidasDelPaquete.length > 0 ? (
                        <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-linea bg-white px-4 pt-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] shadow-[0_-4px_14px_rgba(35,40,80,0.08)] md:hidden">
                            <div className="min-w-0">
                                <p className="text-xs text-indigo-2">Total</p>
                                <p className="cifra truncate font-headline text-xl font-extrabold text-indigo">
                                    {sinTarifa
                                        ? "—"
                                        : formatearMonto(
                                              totalPagar,
                                              monedaActiva,
                                          )}
                                </p>
                            </div>
                            <button
                                type="submit"
                                disabled={
                                    mutacionReserva.isPending ||
                                    !salidaActiva ||
                                    !esVentaAbierta(salidaActiva) ||
                                    salidaActiva.stockLocal <= 0 ||
                                    sinTarifa
                                }
                                className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-cochinilla px-6 text-sm font-bold text-white transition hover:bg-cochinilla-hover disabled:opacity-60"
                            >
                                Pagar
                            </button>
                        </div>
                    ) : null}
                </form>
            ) : null}

            {/* ================================================================= */}
            {/* VISTA C: PORTADA Y ESCAPARATE PÚBLICO (CU-26 · LÍNEA MODERNA)     */}
            {/* ================================================================= */}
            {!reservaConfirmada && !paqueteEnCompra ? (
                <>
                    {/* 1. HERO SHOWCASE EN RECUADRO MODERNO + FAJA PALLAY */}
                    {!hayFiltrosActivos && paqueteHeroActivo ? (
                        <div
                            id="inicio"
                            className="relative flex min-h-[520px] w-full flex-col justify-between overflow-hidden rounded-3xl border border-linea bg-indigo shadow-xs md:min-h-[580px]"
                        >
                            {(() => {
                                const fotoHero = resolverUrlImagenPaquete(
                                    obtenerImagenesPaqueteCatalogo(
                                        paqueteHeroActivo,
                                    )[0],
                                );
                                const tarifaHero =
                                    precioDesde(paqueteHeroActivo);
                                const salidasHero = (
                                    paqueteHeroActivo.salidasDisponibles ?? []
                                ).filter(salidaComprable);
                                const proximaHero = salidasHero[0] ?? null;
                                const diasHero =
                                    paqueteHeroActivo.circuito.dias +
                                    paqueteHeroActivo.nochesAlojamiento
                                        .previas +
                                    paqueteHeroActivo.nochesAlojamiento
                                        .posteriores;

                                return (
                                    <>
                                        {/* Fondo fotográfico + nombre gigante editorial */}
                                        <div className="absolute inset-0 z-0">
                                            <img
                                                src={fotoHero}
                                                alt={paqueteHeroActivo.nombre}
                                                className="size-full object-cover object-center"
                                            />
                                            <div className="pointer-events-none absolute inset-x-0 top-18 flex justify-center px-6 select-none max-sm:hidden">
                                                <span className="truncate font-headline text-6xl leading-none font-extrabold tracking-tight text-white/30 uppercase md:text-[88px]">
                                                    {
                                                        paqueteHeroActivo
                                                            .circuito.nombre
                                                    }
                                                </span>
                                            </div>
                                        </div>

                                        <div className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-t from-indigo/95 via-indigo/55 to-indigo/25" />

                                        {/* Selector superior de rutas + estado de próxima salida */}
                                        <div className="relative z-20 flex flex-wrap items-center justify-between gap-3 px-5 pt-6 md:px-10 md:pt-8">
                                            {paquetesHero.length > 1 ? (
                                                <div
                                                    role="tablist"
                                                    aria-label="Rutas destacadas"
                                                    className="inline-flex flex-wrap items-center gap-1.5 rounded-full border border-white/20 bg-indigo/60 p-1.5 backdrop-blur-md"
                                                >
                                                    {paquetesHero.map(
                                                        (pHero, idx) => {
                                                            const activo =
                                                                idx ===
                                                                idxHeroSeguro;
                                                            return (
                                                                <button
                                                                    key={
                                                                        pHero.id
                                                                    }
                                                                    type="button"
                                                                    role="tab"
                                                                    aria-selected={
                                                                        activo
                                                                    }
                                                                    onClick={() =>
                                                                        setIndiceHero(
                                                                            idx,
                                                                        )
                                                                    }
                                                                    className={`h-9 cursor-pointer rounded-full px-4 text-xs font-bold transition sm:h-10 sm:px-5 sm:text-sm ${
                                                                        activo
                                                                            ? "bg-white text-indigo"
                                                                            : "text-white/85 hover:text-white"
                                                                    }`}
                                                                >
                                                                    {idx + 1}.{" "}
                                                                    {
                                                                        pHero
                                                                            .circuito
                                                                            .nombre
                                                                    }
                                                                </button>
                                                            );
                                                        },
                                                    )}
                                                </div>
                                            ) : (
                                                <span />
                                            )}

                                            {proximaHero ? (
                                                <span className="cifra inline-flex items-center gap-2 rounded-full bg-white/95 px-4 py-1.5 text-xs font-bold text-chilca shadow-xs sm:text-sm">
                                                    <span className="size-2.5 rounded-full bg-chilca" />
                                                    Próxima salida:{" "}
                                                    {formatearFechaUtcCorta(
                                                        proximaHero.fechaInicio,
                                                    )}
                                                </span>
                                            ) : null}
                                        </div>

                                        {/* Contenido principal inferior */}
                                        <div className="relative z-20 flex flex-col justify-between gap-8 px-5 pt-20 pb-8 md:px-10 lg:flex-row lg:items-end">
                                            <div className="max-w-2xl space-y-5">
                                                {esVistaPreviaAdmin ? (
                                                    <span className="inline-block rounded-full bg-qolle px-3 py-1 text-xs font-extrabold text-indigo">
                                                        Vista previa de lo que
                                                        ve el cliente
                                                    </span>
                                                ) : null}
                                                <h1 className="font-headline text-3xl leading-[1.08] font-extrabold text-balance text-white sm:text-4xl md:text-5xl">
                                                    {paqueteHeroActivo.nombre}
                                                </h1>
                                                <p className="max-w-xl text-sm text-white/85 sm:text-base">
                                                    {paqueteHeroActivo.circuito
                                                        .recorrido ||
                                                        "Expedición guiada por los senderos históricos de los Andes hacia Machu Picchu."}
                                                </p>

                                                <ul className="flex flex-wrap gap-2.5 sm:gap-3">
                                                    <li className="rounded-2xl border border-white/20 bg-white/15 px-4 py-2 text-xs text-white backdrop-blur-md sm:text-sm">
                                                        <strong className="cifra block font-headline text-lg font-bold">
                                                            {diasHero} días
                                                        </strong>
                                                        <span className="text-white/85">
                                                            {
                                                                paqueteHeroActivo
                                                                    .circuito
                                                                    .dias
                                                            }{" "}
                                                            de trekking
                                                        </span>
                                                    </li>
                                                    <li className="rounded-2xl border border-white/20 bg-white/15 px-4 py-2 text-xs text-white backdrop-blur-md sm:text-sm">
                                                        <strong className="block font-headline text-lg font-bold capitalize">
                                                            Dificultad{" "}
                                                            {paqueteHeroActivo.circuito.dificultad.toLowerCase()}
                                                        </strong>
                                                        <span className="text-white/85">
                                                            {paqueteHeroActivo.saleDesde
                                                                ? `Sale desde ${paqueteHeroActivo.saleDesde}`
                                                                : "Guías oficiales"}
                                                        </span>
                                                    </li>
                                                    {paqueteHeroActivo.resenias
                                                        ?.promedio != null ? (
                                                        <li className="rounded-2xl border border-white/20 bg-white/15 px-4 py-2 text-xs text-white backdrop-blur-md sm:text-sm">
                                                            <strong className="cifra block font-headline text-lg font-bold">
                                                                {paqueteHeroActivo.resenias.promedio.toLocaleString(
                                                                    "es-AR",
                                                                )}{" "}
                                                                de 5
                                                            </strong>
                                                            <span className="cifra text-white/85">
                                                                en{" "}
                                                                {
                                                                    paqueteHeroActivo
                                                                        .resenias
                                                                        .cantidad
                                                                }{" "}
                                                                reseñas
                                                            </span>
                                                        </li>
                                                    ) : null}
                                                </ul>
                                            </div>

                                            <div className="flex shrink-0 flex-col gap-3 sm:items-end">
                                                {tarifaHero ? (
                                                    <div className="sm:text-right">
                                                        <span className="block text-xs text-white/80">
                                                            Desde
                                                        </span>
                                                        <span className="cifra font-headline text-3xl font-extrabold text-white md:text-4xl">
                                                            {formatearMonto(
                                                                tarifaHero.precio,
                                                                tarifaHero.moneda,
                                                            )}
                                                        </span>
                                                        <span className="block text-xs text-white/80">
                                                            por persona
                                                        </span>
                                                    </div>
                                                ) : null}

                                                <div className="flex flex-wrap items-center gap-3">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            abrirDetallePaquete(
                                                                paqueteHeroActivo,
                                                            )
                                                        }
                                                        className="inline-flex h-12 cursor-pointer items-center justify-center rounded-full bg-cochinilla px-7 text-sm font-bold text-white transition hover:bg-cochinilla-hover sm:text-base"
                                                    >
                                                        Conocé el recorrido
                                                    </button>
                                                    <a
                                                        href="#salidas"
                                                        className="inline-flex h-12 items-center justify-center rounded-full bg-white/95 px-6 text-sm font-bold text-indigo transition hover:bg-white sm:text-base"
                                                    >
                                                        Ver fechas
                                                    </a>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Faja tejida Pallay */}
                                        <svg
                                            className="relative z-20 block h-5 w-full shrink-0"
                                            aria-hidden="true"
                                        >
                                            <rect
                                                width="100%"
                                                height="20"
                                                fill="url(#pallay-hero)"
                                            />
                                        </svg>
                                    </>
                                );
                            })()}
                        </div>
                    ) : null}

                    {/* 2. SECCIÓN DE CIRCUITOS, BÚSQUEDA Y FILTROS ("Elegí tu camino") */}
                    <div id="circuitos" className="space-y-6">
                        <div className="flex flex-wrap items-end justify-between gap-4">
                            <div className="max-w-2xl space-y-1.5">
                                <p className="text-xs font-bold tracking-[0.07em] text-cochinilla uppercase">
                                    Expediciones guiadas
                                </p>
                                <h2 className="font-headline text-3xl font-extrabold text-indigo md:text-[34px]">
                                    Elegí tu camino
                                </h2>
                                <p className="text-base text-indigo-2">
                                    Trekkings guiados por el Camino del Inca,
                                    Salkantay, Lares y rutas andinas con salidas
                                    programadas.
                                </p>
                            </div>
                        </div>

                        {/* BARRA DE BÚSQUEDA Y FILTROS */}
                        <div className="space-y-4 rounded-3xl border border-linea bg-white p-4 shadow-xs sm:p-5">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="relative min-w-0 flex-1 basis-60">
                                    <label
                                        htmlFor="buscar-catalogo"
                                        className="sr-only"
                                    >
                                        Buscar en el catálogo de paquetes
                                    </label>
                                    <Search
                                        className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-indigo-2"
                                        aria-hidden="true"
                                    />
                                    <input
                                        id="buscar-catalogo"
                                        type="search"
                                        value={busqueda}
                                        onChange={(e) =>
                                            setBusqueda(e.target.value)
                                        }
                                        placeholder="Buscar paquete o circuito…"
                                        className="h-11 w-full rounded-full border border-linea bg-algodon pr-4 pl-11 text-sm text-indigo transition outline-none placeholder:text-indigo-2/70 focus:border-indigo focus:bg-white focus:ring-2 focus:ring-indigo/15"
                                    />
                                </div>

                                <button
                                    type="button"
                                    aria-expanded={filtrosAbiertos}
                                    onClick={() =>
                                        setFiltrosAbiertos(!filtrosAbiertos)
                                    }
                                    className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full border border-linea bg-white px-4 text-xs font-bold text-indigo md:hidden"
                                >
                                    <SlidersHorizontal
                                        className="size-4"
                                        aria-hidden="true"
                                    />
                                    <span>
                                        Filtros
                                        {hayFiltrosActivos ? " (activos)" : ""}
                                    </span>
                                </button>

                                <div
                                    className={`flex flex-wrap items-center gap-3 ${filtrosAbiertos ? "w-full md:w-auto" : "max-md:hidden"}`}
                                >
                                    <div className="flex flex-wrap items-center gap-1 rounded-full border border-linea bg-algodon p-1 text-xs">
                                        <span className="px-2.5 font-bold text-indigo-2">
                                            Dificultad:
                                        </span>
                                        {[
                                            "TODAS",
                                            "BAJA",
                                            "MEDIA",
                                            "ALTA",
                                        ].map((dif) => (
                                            <button
                                                key={dif}
                                                type="button"
                                                onClick={() =>
                                                    setFiltroDificultad(dif)
                                                }
                                                className={`cursor-pointer rounded-full px-3 py-1.5 font-bold transition ${
                                                    filtroDificultad === dif
                                                        ? "bg-indigo text-white"
                                                        : "text-indigo-2 hover:bg-white hover:text-indigo"
                                                }`}
                                            >
                                                {dif === "TODAS"
                                                    ? "Todas"
                                                    : dif.charAt(0) +
                                                      dif
                                                          .slice(1)
                                                          .toLowerCase()}
                                            </button>
                                        ))}
                                    </div>

                                    <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-linea bg-algodon px-4 text-xs font-bold text-indigo transition hover:bg-indigo-claro">
                                        <input
                                            type="checkbox"
                                            checked={soloConSalidas}
                                            onChange={(e) =>
                                                setSoloConSalidas(
                                                    e.target.checked,
                                                )
                                            }
                                            className="size-4 accent-indigo"
                                        />
                                        Solo con salidas abiertas
                                    </label>
                                </div>
                            </div>

                            <div
                                className={`flex w-full flex-wrap items-end gap-3 border-t border-linea pt-3.5 text-xs ${filtrosAbiertos ? "" : "max-md:hidden"}`}
                            >
                                <label className="grid min-w-0 flex-1 basis-36 gap-1 font-bold text-indigo sm:flex-initial">
                                    Duración del circuito
                                    <select
                                        value={filtroDuracion}
                                        onChange={(e) =>
                                            setFiltroDuracion(e.target.value)
                                        }
                                        className="h-10 rounded-xl border border-linea bg-white px-3 text-xs font-medium text-indigo outline-none focus:border-indigo focus:ring-2 focus:ring-indigo/15"
                                    >
                                        <option value="TODAS">Todas</option>
                                        <option value="HASTA_3">
                                            Hasta 3 días
                                        </option>
                                        <option value="4_A_5">
                                            4 a 5 días
                                        </option>
                                        <option value="6_O_MAS">
                                            6 días o más
                                        </option>
                                    </select>
                                </label>
                                <label className="grid min-w-0 flex-1 basis-36 gap-1 font-bold text-indigo sm:flex-initial">
                                    Salidas desde
                                    <input
                                        type="date"
                                        value={fechaDesde}
                                        max={fechaHasta || undefined}
                                        onChange={(e) =>
                                            setFechaDesde(e.target.value)
                                        }
                                        className="cifra h-10 rounded-xl border border-linea bg-white px-3 text-xs font-medium text-indigo outline-none focus:border-indigo focus:ring-2 focus:ring-indigo/15"
                                    />
                                </label>
                                <label className="grid min-w-0 flex-1 basis-36 gap-1 font-bold text-indigo sm:flex-initial">
                                    Salidas hasta
                                    <input
                                        type="date"
                                        value={fechaHasta}
                                        min={fechaDesde || undefined}
                                        onChange={(e) =>
                                            setFechaHasta(e.target.value)
                                        }
                                        className="cifra h-10 rounded-xl border border-linea bg-white px-3 text-xs font-medium text-indigo outline-none focus:border-indigo focus:ring-2 focus:ring-indigo/15"
                                    />
                                </label>
                                <label className="grid min-w-0 flex-1 basis-28 gap-1 font-bold text-indigo sm:flex-initial">
                                    Precio desde (USD)
                                    <input
                                        type="number"
                                        inputMode="numeric"
                                        min={0}
                                        value={precioMinimo}
                                        onChange={(e) =>
                                            setPrecioMinimo(
                                                e.target.value.replace("-", ""),
                                            )
                                        }
                                        className="cifra h-10 w-full rounded-xl border border-linea bg-white px-3 text-xs font-medium text-indigo outline-none focus:border-indigo focus:ring-2 focus:ring-indigo/15 sm:w-32"
                                    />
                                </label>
                                <label className="grid min-w-0 flex-1 basis-28 gap-1 font-bold text-indigo sm:flex-initial">
                                    Precio hasta (USD)
                                    <input
                                        type="number"
                                        inputMode="numeric"
                                        min={0}
                                        value={precioMaximo}
                                        onChange={(e) =>
                                            setPrecioMaximo(
                                                e.target.value.replace("-", ""),
                                            )
                                        }
                                        className="cifra h-10 w-full rounded-xl border border-linea bg-white px-3 text-xs font-medium text-indigo outline-none focus:border-indigo focus:ring-2 focus:ring-indigo/15 sm:w-32"
                                    />
                                </label>

                                {fechaDesde &&
                                fechaHasta &&
                                fechaDesde > fechaHasta ? (
                                    <p
                                        role="alert"
                                        className="self-center font-bold text-critico"
                                    >
                                        La fecha desde es posterior a la fecha
                                        hasta.
                                    </p>
                                ) : precioMinimo &&
                                  precioMaximo &&
                                  Number(precioMinimo) >
                                      Number(precioMaximo) ? (
                                    <p
                                        role="alert"
                                        className="self-center font-bold text-critico"
                                    >
                                        El precio desde es mayor que el precio
                                        hasta.
                                    </p>
                                ) : null}

                                {hayFiltrosActivos ? (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setBusqueda("");
                                            setFiltroDificultad("TODAS");
                                            setFiltroDuracion("TODAS");
                                            setFechaDesde("");
                                            setFechaHasta("");
                                            setPrecioMinimo("");
                                            setPrecioMaximo("");
                                            setSoloConSalidas(false);
                                        }}
                                        className="h-10 cursor-pointer rounded-full px-4 font-bold text-cochinilla underline underline-offset-4 hover:text-cochinilla-hover"
                                    >
                                        Limpiar filtros
                                    </button>
                                ) : null}
                            </div>
                        </div>

                        {/* LISTADO DE PAQUETES */}
                        {estadoCarga !== "exito" ? (
                            <EstadoListado
                                estado={estadoCarga}
                                mensaje={
                                    estadoCarga === "error"
                                        ? error?.message
                                        : undefined
                                }
                            />
                        ) : paquetesFiltrados.length === 0 ? (
                            <EstadoListado
                                estado="vacio"
                                mensaje="No se encontraron paquetes turísticos con los filtros seleccionados."
                            />
                        ) : (
                            <div className="grid gap-7 md:grid-cols-2 lg:grid-cols-3">
                                {paquetesFiltrados.map((paquete) => {
                                    const galeria =
                                        obtenerImagenesPaqueteCatalogo(paquete);
                                    const urlPortada = resolverUrlImagenPaquete(
                                        galeria[0],
                                    );
                                    const tarifaMinima = precioDesde(paquete);
                                    const salidasConCupo = (
                                        paquete.salidasDisponibles ?? []
                                    )
                                        .filter(salidaEnRango)
                                        .filter(salidaComprable);
                                    const diasTotales =
                                        paquete.circuito.dias +
                                        paquete.nochesAlojamiento.previas +
                                        paquete.nochesAlojamiento.posteriores;
                                    const esPreseleccionado =
                                        idPaquetePreseleccionado > 0 &&
                                        paquete.id === idPaquetePreseleccionado;

                                    return (
                                        <article
                                            key={paquete.id}
                                            className={`flex flex-col justify-between overflow-hidden rounded-3xl border bg-white transition hover:border-indigo/40 hover:shadow-sm ${
                                                esPreseleccionado
                                                    ? "border-2 border-indigo ring-2 ring-indigo/20"
                                                    : "border-linea"
                                            }`}
                                        >
                                            <div>
                                                <div className="relative aspect-[16/10] w-full overflow-hidden bg-piedra">
                                                    <img
                                                        src={urlPortada}
                                                        alt={paquete.nombre}
                                                        loading="lazy"
                                                        className="size-full object-cover"
                                                    />
                                                    <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                                                        <span className="cifra rounded-full bg-indigo/90 px-3 py-1 text-xs font-bold text-white backdrop-blur-sm">
                                                            {diasTotales} días
                                                        </span>
                                                        {esPreseleccionado ? (
                                                            <span className="rounded-full bg-qolle px-3 py-1 text-xs font-extrabold text-indigo">
                                                                ★
                                                                Previsualizando
                                                            </span>
                                                        ) : null}
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            abrirDetallePaquete(
                                                                paquete,
                                                            )
                                                        }
                                                        className="absolute right-3 bottom-3 cursor-pointer rounded-full bg-white/90 px-3.5 py-1 text-xs font-bold text-indigo backdrop-blur-sm transition hover:bg-white"
                                                    >
                                                        Ver fotos
                                                    </button>
                                                </div>

                                                <div className="space-y-4 p-6">
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        {salidasConCupo.length >
                                                        0 ? (
                                                            <span className="cifra inline-flex items-center gap-1.5 rounded-full bg-chilca-tint px-3 py-1 text-xs font-bold text-chilca">
                                                                <span className="size-2 rounded-full bg-chilca" />
                                                                Próxima:{" "}
                                                                {formatearFechaUtcCorta(
                                                                    salidasConCupo[0]
                                                                        .fechaInicio,
                                                                )}
                                                            </span>
                                                        ) : (
                                                            <span className="inline-flex items-center rounded-full bg-piedra px-3 py-1 text-xs font-bold text-indigo-2">
                                                                Sin salidas
                                                                abiertas
                                                            </span>
                                                        )}

                                                        <Calificacion
                                                            resenias={
                                                                paquete.resenias
                                                            }
                                                        />
                                                    </div>

                                                    <div>
                                                        <h3 className="font-headline text-2xl font-bold text-indigo">
                                                            {paquete.nombre}
                                                        </h3>
                                                        <p className="mt-1 text-xs font-bold text-indigo-2">
                                                            {
                                                                paquete.circuito
                                                                    .nombre
                                                            }
                                                            {paquete.saleDesde
                                                                ? ` · Sale desde ${paquete.saleDesde}`
                                                                : ""}
                                                        </p>
                                                        <p className="mt-1.5 text-sm text-indigo-2">
                                                            {paquete
                                                                .nochesAlojamiento
                                                                .previas +
                                                                paquete
                                                                    .nochesAlojamiento
                                                                    .posteriores >
                                                            0
                                                                ? `${/^hotel/i.test(paquete.nochesAlojamiento.garantia) ? "" : "Hotel "}${paquete.nochesAlojamiento.garantia} · ${textoNoches(paquete.nochesAlojamiento.previas, paquete.nochesAlojamiento.posteriores)}`
                                                                : textoNoches(
                                                                      0,
                                                                      0,
                                                                  )}
                                                        </p>
                                                    </div>

                                                    <AndenesCircuito
                                                        dias={
                                                            paquete.circuito
                                                                .dias
                                                        }
                                                        dificultad={
                                                            paquete.circuito
                                                                .dificultad
                                                        }
                                                    />
                                                </div>
                                            </div>

                                            <div className="space-y-4 border-t border-linea/80 px-6 pt-4 pb-6">
                                                <div className="flex items-baseline justify-between gap-3">
                                                    <div>
                                                        <span className="block text-xs text-indigo-2">
                                                            Desde
                                                        </span>
                                                        <span className="cifra font-headline text-2xl font-extrabold text-indigo">
                                                            {tarifaMinima
                                                                ? formatearMonto(
                                                                      tarifaMinima.precio,
                                                                      tarifaMinima.moneda,
                                                                  )
                                                                : "Consultar"}
                                                        </span>
                                                    </div>
                                                    {salidasConCupo.length >
                                                    1 ? (
                                                        <span className="cifra text-xs font-bold text-indigo-2">
                                                            {
                                                                salidasConCupo.length
                                                            }{" "}
                                                            fechas abiertas
                                                        </span>
                                                    ) : null}
                                                </div>

                                                <div className="flex flex-wrap gap-2.5">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            abrirDetallePaquete(
                                                                paquete,
                                                            )
                                                        }
                                                        className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center rounded-full border-2 border-indigo bg-white px-4 text-sm font-bold text-indigo transition hover:bg-indigo-claro"
                                                    >
                                                        Ver detalle
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={
                                                            salidasConCupo.length ===
                                                            0
                                                        }
                                                        onClick={() =>
                                                            iniciarCompraPaquete(
                                                                paquete,
                                                            )
                                                        }
                                                        className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center rounded-full bg-cochinilla px-4 text-sm font-bold text-white transition hover:bg-cochinilla-hover disabled:cursor-not-allowed disabled:bg-piedra disabled:text-indigo-2"
                                                    >
                                                        {salidasConCupo.length ===
                                                        0
                                                            ? "Sin salidas disponibles"
                                                            : "Comprar"}
                                                    </button>
                                                </div>
                                            </div>
                                        </article>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* 3. PRÓXIMAS SALIDAS ("¿Ya tenés fecha?") */}
                    {!hayFiltrosActivos && proximasSalidasGlobal.length > 0 ? (
                        <div
                            id="salidas"
                            className="space-y-6 rounded-3xl border border-linea bg-indigo-claro/60 p-6 md:p-9"
                        >
                            <div className="max-w-2xl space-y-1">
                                <p className="text-xs font-bold tracking-[0.07em] text-cochinilla uppercase">
                                    Calendario de salidas
                                </p>
                                <h2 className="font-headline text-3xl font-extrabold text-indigo md:text-[34px]">
                                    ¿Ya tenés fecha?
                                </h2>
                                <p className="text-sm text-indigo-2 sm:text-base">
                                    Elegí directamente una salida abierta y
                                    asegurá tus lugares en pocos pasos.
                                </p>
                            </div>

                            <div className="space-y-3">
                                {proximasSalidasGlobal.map(
                                    ({ paquete, salida }) => {
                                        const pocosLugares =
                                            salida.stockLocal <= 3;
                                        return (
                                            <div
                                                key={salida.idsalida}
                                                className="flex flex-col justify-between gap-4 rounded-2xl border border-linea bg-white p-5 md:px-7 lg:flex-row lg:items-center"
                                            >
                                                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-8">
                                                    <div className="cifra min-w-[120px]">
                                                        <span className="block font-headline text-2xl leading-none font-extrabold text-indigo">
                                                            {formatearDiaMesUtc(
                                                                salida.fechaInicio,
                                                            )}
                                                        </span>
                                                        <span className="text-xs text-indigo-2">
                                                            al{" "}
                                                            {formatearFechaUtcCorta(
                                                                salida.fechaFin,
                                                            )}
                                                        </span>
                                                    </div>
                                                    <div>
                                                        <span className="block font-headline text-xl font-bold text-indigo">
                                                            {paquete.nombre}
                                                        </span>
                                                        <span className="text-xs text-indigo-2">
                                                            {
                                                                paquete.circuito
                                                                    .nombre
                                                            }{" "}
                                                            ·{" "}
                                                            {
                                                                paquete.circuito
                                                                    .dias
                                                            }{" "}
                                                            días de trekking
                                                        </span>
                                                    </div>
                                                </div>

                                                <div className="flex flex-wrap items-center justify-between gap-4 sm:gap-6 lg:justify-end">
                                                    <span
                                                        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-bold ${
                                                            pocosLugares
                                                                ? "bg-espera-tint text-espera"
                                                                : "bg-chilca-tint text-chilca"
                                                        }`}
                                                    >
                                                        <span
                                                            className={`size-2 rounded-full ${
                                                                pocosLugares
                                                                    ? "bg-espera"
                                                                    : "bg-chilca"
                                                            }`}
                                                        />
                                                        Quedan{" "}
                                                        {salida.stockLocal}{" "}
                                                        {salida.stockLocal === 1
                                                            ? "lugar"
                                                            : "lugares"}
                                                    </span>

                                                    <span className="cifra min-w-[92px] font-headline text-xl font-extrabold text-indigo lg:text-right">
                                                        {formatearMonto(
                                                            salida.precioPersona,
                                                            salida.moneda,
                                                        )}
                                                    </span>

                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            iniciarCompraPaquete(
                                                                paquete,
                                                                salida.idsalida,
                                                            )
                                                        }
                                                        className="inline-flex h-11 cursor-pointer items-center justify-center rounded-full bg-cochinilla px-6 text-sm font-bold text-white transition hover:bg-cochinilla-hover"
                                                    >
                                                        Elegir esta fecha
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    },
                                )}
                            </div>
                        </div>
                    ) : null}

                    {/* 4. BUSCAR MI RESERVA ("¿Ya reservaste? Entrá a Mi viaje") */}
                    {!hayFiltrosActivos ? (
                        <div
                            id="mi-reserva"
                            className="grid grid-cols-1 items-center gap-8 rounded-3xl border border-linea bg-white p-6 shadow-xs md:p-10 lg:grid-cols-12"
                        >
                            <div className="space-y-2 lg:col-span-6">
                                <p className="text-xs font-bold tracking-[0.07em] text-cochinilla uppercase">
                                    Gestión de reserva
                                </p>
                                <h2 className="font-headline text-2xl font-bold text-indigo md:text-3xl">
                                    ¿Ya reservaste? Entrá a Mi viaje
                                </h2>
                                <p className="text-sm leading-relaxed text-indigo-2 sm:text-base">
                                    Con el localizador de tu reserva ves el
                                    itinerario día por día, quiénes viajan, el
                                    estado de tus permisos y descargás tu
                                    comprobante en PDF.
                                </p>
                            </div>

                            <form
                                onSubmit={buscarReservaPorLocalizador}
                                className="space-y-3 lg:col-span-6"
                            >
                                <label
                                    htmlFor="buscar-localizador-home"
                                    className="block text-sm font-bold text-indigo"
                                >
                                    Localizador de la reserva
                                </label>
                                <input
                                    id="buscar-localizador-home"
                                    type="text"
                                    value={localizadorBusqueda}
                                    onChange={(e) =>
                                        setLocalizadorBusqueda(e.target.value)
                                    }
                                    placeholder="Por ejemplo, RES-4829..."
                                    className="h-12 w-full rounded-full border border-linea bg-algodon px-5 text-sm text-indigo transition outline-none placeholder:text-indigo-2/65 focus:border-indigo focus:bg-white focus:ring-2 focus:ring-indigo/15"
                                />
                                <div className="flex flex-col gap-3 pt-1 sm:flex-row">
                                    <button
                                        type="submit"
                                        className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center rounded-full bg-cochinilla px-6 text-sm font-bold text-white transition hover:bg-cochinilla-hover"
                                    >
                                        Buscar mi reserva
                                    </button>
                                    <Link
                                        to={
                                            esSesionCliente
                                                ? "/mis-reservas"
                                                : "/login"
                                        }
                                        state={
                                            esSesionCliente
                                                ? undefined
                                                : { desde: "/mis-reservas" }
                                        }
                                        className="inline-flex h-11 flex-1 items-center justify-center rounded-full border-2 border-indigo px-6 text-sm font-bold text-indigo transition hover:bg-indigo-claro"
                                    >
                                        Ir a Mis reservas
                                    </Link>
                                </div>
                            </form>
                        </div>
                    ) : null}

                    {/* 5. EXPERIENCIAS REALES Y GARANTÍA (BLOQUE ÍNDIGO PROTAGONISTA) */}
                    {!hayFiltrosActivos ? (
                        <div className="trama-piedra rounded-3xl bg-indigo p-7 text-white md:p-11">
                            <div className="mb-7 space-y-1">
                                <p className="text-xs font-bold tracking-[0.07em] text-qolle uppercase">
                                    Experiencias reales
                                </p>
                                <h2 className="font-headline text-3xl font-extrabold text-white md:text-[34px]">
                                    Lo que cuentan quienes ya caminaron
                                </h2>
                            </div>

                            <div className="grid grid-cols-1 items-stretch gap-6 md:grid-cols-3">
                                {reseniasDestacadas.length > 0 ? (
                                    reseniasDestacadas.map((r, idx) => (
                                        <blockquote
                                            key={idx}
                                            className="flex flex-col justify-between gap-4 rounded-2xl border border-white/15 bg-white/5 p-6"
                                        >
                                            <div className="space-y-3">
                                                <div className="flex items-center gap-1 text-qolle">
                                                    {Array.from({
                                                        length: r.valoracion,
                                                    }).map((_, sIdx) => (
                                                        <Star
                                                            key={sIdx}
                                                            aria-hidden="true"
                                                            className="size-4 fill-qolle text-qolle"
                                                        />
                                                    ))}
                                                </div>
                                                <p className="font-headline text-lg leading-snug text-white">
                                                    “{r.comentario}”
                                                </p>
                                            </div>
                                            <footer className="border-t border-white/15 pt-3 text-xs text-indigo-claro">
                                                {r.autor} · {r.paqueteNombre}
                                            </footer>
                                        </blockquote>
                                    ))
                                ) : (
                                    <>
                                        <blockquote className="flex flex-col justify-between gap-4 rounded-2xl border border-white/15 bg-white/5 p-6">
                                            <div className="space-y-3">
                                                <div className="flex items-center gap-1 text-qolle">
                                                    {[1, 2, 3, 4, 5].map(
                                                        (sIdx) => (
                                                            <Star
                                                                key={sIdx}
                                                                aria-hidden="true"
                                                                className="size-4 fill-qolle text-qolle"
                                                            />
                                                        ),
                                                    )}
                                                </div>
                                                <p className="font-headline text-lg leading-snug text-white">
                                                    “Llegar a la Puerta del Sol
                                                    con toda la logística y los
                                                    campamentos resueltos hace
                                                    toda la diferencia.”
                                                </p>
                                            </div>
                                            <footer className="border-t border-white/15 pt-3 text-xs text-indigo-claro">
                                                Viajeros verificados · IncaTour
                                            </footer>
                                        </blockquote>
                                        <blockquote className="flex flex-col justify-between gap-4 rounded-2xl border border-white/15 bg-white/5 p-6">
                                            <div className="space-y-3">
                                                <div className="flex items-center gap-1 text-qolle">
                                                    {[1, 2, 3, 4, 5].map(
                                                        (sIdx) => (
                                                            <Star
                                                                key={sIdx}
                                                                aria-hidden="true"
                                                                className="size-4 fill-qolle text-qolle"
                                                            />
                                                        ),
                                                    )}
                                                </div>
                                                <p className="font-headline text-lg leading-snug text-white">
                                                    “Sabés desde el primer día
                                                    el estado de tu hotel, tus
                                                    permisos y tu comprobante.”
                                                </p>
                                            </div>
                                            <footer className="border-t border-white/15 pt-3 text-xs text-indigo-claro">
                                                Seguimiento transparente · Cusco
                                            </footer>
                                        </blockquote>
                                    </>
                                )}

                                <div className="flex flex-col justify-center gap-2.5 rounded-2xl bg-qolle p-7 text-indigo">
                                    <ShieldCheck
                                        className="size-7 text-indigo"
                                        aria-hidden="true"
                                    />
                                    <h3 className="font-headline text-2xl font-extrabold text-indigo">
                                        Reintegro claro antes de emitir permisos
                                    </h3>
                                    <p className="text-sm leading-relaxed text-indigo/90">
                                        Consultá la fecha límite de cada salida:
                                        mientras estés en plazo y los permisos
                                        no se hayan emitido,{" "}
                                        <strong className="font-bold">
                                            recuperás el 100% de lo abonado
                                        </strong>
                                        .
                                    </p>
                                </div>
                            </div>
                        </div>
                    ) : null}
                </>
            ) : null}

            {/* ================================================================= */}
            {/* MODAL: FICHA DEL VIAJE COMPLETA (CU-26 · EL RECORRIDO DÍA A DÍA)  */}
            {/* ================================================================= */}
            {paqueteDetalle ? (
                <Modal
                    onCerrar={() => setPaqueteDetalle(null)}
                    etiqueta={paqueteDetalle.nombre}
                    tamano="xl"
                    className="!max-w-5xl bg-algodon p-0 md:!rounded-3xl"
                >
                    {verResenias ? (
                        <PanelResenias
                            idpaquete={paqueteDetalle.id}
                            onVolver={() => setVerResenias(false)}
                        />
                    ) : (
                        (() => {
                            const galeria =
                                obtenerImagenesPaqueteCatalogo(paqueteDetalle);
                            const idxSeguro =
                                indiceFotoDetalle < galeria.length
                                    ? indiceFotoDetalle
                                    : 0;
                            const etapas = paqueteDetalle.circuito.etapas ?? [];
                            const salidas =
                                paqueteDetalle.salidasDisponibles ?? [];
                            const comprables = salidas.filter(salidaComprable);
                            const diasTotalesDetalle =
                                paqueteDetalle.circuito.dias +
                                paqueteDetalle.nochesAlojamiento.previas +
                                paqueteDetalle.nochesAlojamiento.posteriores;
                            const tarifaMinimaDetalle =
                                precioDesde(paqueteDetalle);
                            const nochesHotelDetalle =
                                paqueteDetalle.nochesAlojamiento.previas +
                                paqueteDetalle.nochesAlojamiento.posteriores;
                            const serviciosLista =
                                paqueteDetalle.serviciosAdicionales?.length > 0
                                    ? paqueteDetalle.serviciosAdicionales
                                    : (paqueteDetalle.serviciosIncluidos ?? []);

                            return (
                                <div className="portal-moderna">
                                    {/* PORTADA CORTA DE LA FICHA */}
                                    <div className="relative flex min-h-[280px] items-end overflow-hidden bg-indigo md:min-h-[330px]">
                                        <img
                                            src={resolverUrlImagenPaquete(
                                                galeria[idxSeguro],
                                            )}
                                            alt={paqueteDetalle.nombre}
                                            className="absolute inset-0 size-full object-cover"
                                        />
                                        <div className="absolute inset-0 bg-gradient-to-t from-indigo/95 via-indigo/50 to-indigo/20" />

                                        <button
                                            type="button"
                                            onClick={() =>
                                                setPaqueteDetalle(null)
                                            }
                                            className="absolute top-4 right-4 z-20 inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-white/90 px-4 text-xs font-bold text-indigo backdrop-blur-md transition hover:bg-white"
                                        >
                                            <X
                                                className="size-4"
                                                aria-hidden="true"
                                            />
                                            <span>Cerrar</span>
                                        </button>

                                        <div className="relative z-10 w-full space-y-3 p-6 md:p-8">
                                            <p className="text-xs font-bold tracking-wider text-indigo-claro uppercase">
                                                Circuitos /{" "}
                                                <span className="text-qolle">
                                                    {
                                                        paqueteDetalle.circuito
                                                            .nombre
                                                    }
                                                </span>
                                            </p>
                                            <h2 className="font-headline text-3xl leading-tight font-extrabold text-white md:text-4xl">
                                                {paqueteDetalle.nombre}
                                            </h2>
                                            <ul className="flex flex-wrap gap-2 text-xs text-white">
                                                <li className="cifra rounded-full border border-white/20 bg-white/15 px-3.5 py-1.5 backdrop-blur-md">
                                                    <strong>
                                                        {diasTotalesDetalle}{" "}
                                                        días
                                                    </strong>{" "}
                                                    (
                                                    {
                                                        paqueteDetalle.circuito
                                                            .dias
                                                    }{" "}
                                                    trekking
                                                    {nochesHotelDetalle > 0
                                                        ? ` + ${nochesHotelDetalle} hotel`
                                                        : ""}
                                                    )
                                                </li>
                                                <li className="rounded-full border border-white/20 bg-white/15 px-3.5 py-1.5 backdrop-blur-md">
                                                    Dificultad{" "}
                                                    <strong className="lowercase">
                                                        {
                                                            paqueteDetalle
                                                                .circuito
                                                                .dificultad
                                                        }
                                                    </strong>
                                                </li>
                                                {paqueteDetalle.saleDesde ? (
                                                    <li className="rounded-full border border-white/20 bg-white/15 px-3.5 py-1.5 backdrop-blur-md">
                                                        Sale desde{" "}
                                                        <strong>
                                                            {
                                                                paqueteDetalle.saleDesde
                                                            }
                                                        </strong>
                                                    </li>
                                                ) : null}
                                                {paqueteDetalle.resenias &&
                                                paqueteDetalle.resenias
                                                    .cantidad > 0 ? (
                                                    <li className="cifra rounded-full border border-white/20 bg-white/15 px-3.5 py-1.5 backdrop-blur-md">
                                                        {paqueteDetalle.resenias
                                                            .promedio !=
                                                        null ? (
                                                            <>
                                                                <strong>
                                                                    {paqueteDetalle.resenias.promedio.toLocaleString(
                                                                        "es-AR",
                                                                    )}{" "}
                                                                    de 5
                                                                </strong>{" "}
                                                                en{" "}
                                                            </>
                                                        ) : null}
                                                        {
                                                            paqueteDetalle
                                                                .resenias
                                                                .cantidad
                                                        }{" "}
                                                        {paqueteDetalle.resenias
                                                            .cantidad === 1
                                                            ? "reseña"
                                                            : "reseñas"}
                                                    </li>
                                                ) : null}
                                            </ul>
                                        </div>
                                    </div>

                                    {/* MINIATURAS DE GALERÍA SI HAY MÁS DE UNA FOTO */}
                                    {galeria.length > 1 ? (
                                        <div className="flex items-center gap-2.5 overflow-x-auto border-b border-linea bg-white px-6 py-3">
                                            {galeria.map((url, idx) => (
                                                <button
                                                    key={`${url}-${idx}`}
                                                    type="button"
                                                    onClick={() =>
                                                        setIndiceFotoDetalle(
                                                            idx,
                                                        )
                                                    }
                                                    className={`shrink-0 cursor-pointer overflow-hidden rounded-xl border-2 transition ${
                                                        idx === idxSeguro
                                                            ? "border-indigo ring-2 ring-indigo/25"
                                                            : "border-linea opacity-70 hover:opacity-100"
                                                    }`}
                                                >
                                                    <img
                                                        src={resolverUrlImagenPaquete(
                                                            url,
                                                        )}
                                                        alt={`Miniatura ${idx + 1}`}
                                                        className="h-14 w-22 object-cover"
                                                    />
                                                </button>
                                            ))}
                                        </div>
                                    ) : null}

                                    {/* CUERPO EN DOS COLUMNAS */}
                                    <div className="grid grid-cols-1 items-start gap-8 p-6 md:p-8 lg:grid-cols-12">
                                        {/* COLUMNA IZQUIERDA: EXPERIENCIA, RECORRIDO DÍA A DÍA, QUÉ INCLUYE Y RESEÑAS */}
                                        <div className="space-y-9 lg:col-span-7">
                                            {/* Qué vas a vivir */}
                                            <section className="space-y-2.5">
                                                <p className="text-xs font-bold tracking-[0.07em] text-cochinilla uppercase">
                                                    La experiencia
                                                </p>
                                                <h3 className="font-headline text-2xl font-extrabold text-indigo">
                                                    Qué vas a vivir
                                                </h3>
                                                <p className="text-base leading-relaxed text-indigo-2">
                                                    {paqueteDetalle.circuito
                                                        .recorrido ||
                                                        "Cusco -> Camino del Inca -> Machu Picchu"}
                                                </p>
                                                {paqueteDetalle.diasDisponibles ? (
                                                    <p className="text-xs font-bold text-indigo-2">
                                                        Salidas habituales:{" "}
                                                        <span className="text-indigo">
                                                            {formatearDiasLegibles(
                                                                paqueteDetalle.diasDisponibles,
                                                            )}
                                                        </span>
                                                    </p>
                                                ) : null}
                                            </section>

                                            {/* El recorrido, día por día */}
                                            <section className="space-y-5 border-t border-linea pt-7">
                                                <h3 className="font-headline text-2xl font-extrabold text-indigo">
                                                    El recorrido, día por día
                                                </h3>

                                                <div className="rounded-2xl border border-linea bg-white p-5">
                                                    <AndenesCircuito
                                                        dias={
                                                            etapas.length > 0
                                                                ? etapas.length
                                                                : paqueteDetalle
                                                                      .circuito
                                                                      .dias
                                                        }
                                                        dificultad={
                                                            paqueteDetalle
                                                                .circuito
                                                                .dificultad
                                                        }
                                                        detallado
                                                    />
                                                </div>

                                                {etapas.length > 0 ? (
                                                    <ol className="space-y-3.5">
                                                        {etapas.map((etapa) => (
                                                            <li
                                                                key={
                                                                    etapa.numeroOrden
                                                                }
                                                                className="grid grid-cols-1 items-center gap-4 rounded-2xl border border-linea bg-white p-4 sm:grid-cols-12"
                                                            >
                                                                <MapaTramoSvg
                                                                    etapa={
                                                                        etapa
                                                                    }
                                                                />
                                                                <div className="space-y-1 sm:col-span-8">
                                                                    <p className="cifra text-xs font-extrabold tracking-wider text-cochinilla uppercase">
                                                                        Día{" "}
                                                                        {
                                                                            etapa.numeroOrden
                                                                        }
                                                                    </p>
                                                                    <h4 className="font-headline text-xl font-bold text-indigo">
                                                                        De{" "}
                                                                        {
                                                                            etapa.puntoInicio
                                                                        }{" "}
                                                                        a{" "}
                                                                        {
                                                                            etapa.puntoFin
                                                                        }
                                                                    </h4>
                                                                    <p className="text-sm text-indigo-2">
                                                                        {etapa.campamentoPrevisto &&
                                                                        etapa.campamentoPrevisto !==
                                                                            "Sin campamento"
                                                                            ? `Campamento previsto: ${etapa.campamentoPrevisto}`
                                                                            : "Fin de etapa del circuito"}
                                                                    </p>
                                                                </div>
                                                            </li>
                                                        ))}
                                                    </ol>
                                                ) : null}
                                            </section>

                                            {/* Qué incluye el paquete */}
                                            <section className="space-y-4 border-t border-linea pt-7">
                                                <h3 className="font-headline text-2xl font-extrabold text-indigo">
                                                    Qué incluye el paquete
                                                </h3>

                                                <ul className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                                                    <li className="flex items-start gap-2.5 rounded-2xl border border-linea bg-white p-3.5">
                                                        <CheckCircle2
                                                            className="mt-0.5 size-4 shrink-0 text-chilca"
                                                            aria-hidden="true"
                                                        />
                                                        <span className="font-medium text-indigo">
                                                            Trekking guiado de{" "}
                                                            {
                                                                paqueteDetalle
                                                                    .circuito
                                                                    .dias
                                                            }{" "}
                                                            días (
                                                            {
                                                                paqueteDetalle
                                                                    .circuito
                                                                    .nombre
                                                            }
                                                            )
                                                        </span>
                                                    </li>

                                                    <li className="flex items-start gap-2.5 rounded-2xl border border-linea bg-white p-3.5">
                                                        <CheckCircle2
                                                            className="mt-0.5 size-4 shrink-0 text-chilca"
                                                            aria-hidden="true"
                                                        />
                                                        <span className="font-medium text-indigo">
                                                            {nochesHotelDetalle >
                                                            0
                                                                ? `${paqueteDetalle.nochesAlojamiento.garantia} (${textoNoches(paqueteDetalle.nochesAlojamiento.previas, paqueteDetalle.nochesAlojamiento.posteriores)})`
                                                                : "Modalidad sin hotel incluido"}
                                                        </span>
                                                    </li>

                                                    {serviciosLista.map(
                                                        (serv) => (
                                                            <li
                                                                key={serv}
                                                                className="flex items-start gap-2.5 rounded-2xl border border-linea bg-white p-3.5"
                                                            >
                                                                <CheckCircle2
                                                                    className="mt-0.5 size-4 shrink-0 text-chilca"
                                                                    aria-hidden="true"
                                                                />
                                                                <span className="font-medium text-indigo">
                                                                    {serv}
                                                                </span>
                                                            </li>
                                                        ),
                                                    )}

                                                    {paqueteDetalle.equipaje ? (
                                                        <li className="flex items-start gap-2.5 rounded-2xl border border-linea bg-white p-3.5 sm:col-span-2">
                                                            <CheckCircle2
                                                                className="mt-0.5 size-4 shrink-0 text-chilca"
                                                                aria-hidden="true"
                                                            />
                                                            <span className="text-indigo">
                                                                {textoEquipaje(
                                                                    paqueteDetalle.equipaje,
                                                                )}
                                                            </span>
                                                        </li>
                                                    ) : null}

                                                    {paqueteDetalle.equipajePorteador ? (
                                                        <li className="flex items-start gap-2.5 rounded-2xl border border-linea bg-white p-3.5 sm:col-span-2">
                                                            <CheckCircle2
                                                                className="mt-0.5 size-4 shrink-0 text-chilca"
                                                                aria-hidden="true"
                                                            />
                                                            <span className="text-indigo">
                                                                {textoPorteador(
                                                                    paqueteDetalle.equipajePorteador,
                                                                )}
                                                            </span>
                                                        </li>
                                                    ) : null}
                                                </ul>

                                                {paqueteDetalle.condiciones ? (
                                                    <p className="rounded-2xl bg-indigo-claro/80 px-4 py-3.5 text-xs leading-relaxed text-indigo">
                                                        <strong>
                                                            Políticas y
                                                            condiciones:
                                                        </strong>{" "}
                                                        {
                                                            paqueteDetalle.condiciones
                                                        }
                                                    </p>
                                                ) : null}
                                            </section>

                                            {/* Reseñas de viajeros */}
                                            <section className="space-y-4 border-t border-linea pt-7">
                                                <div className="flex flex-wrap items-baseline justify-between gap-3">
                                                    <h3 className="font-headline text-2xl font-extrabold text-indigo">
                                                        Lo que cuentan quienes
                                                        ya caminaron
                                                    </h3>
                                                    {paqueteDetalle.resenias &&
                                                    paqueteDetalle.resenias
                                                        .cantidad > 0 ? (
                                                        <Calificacion
                                                            resenias={
                                                                paqueteDetalle.resenias
                                                            }
                                                        />
                                                    ) : null}
                                                </div>

                                                {!paqueteDetalle.resenias ||
                                                paqueteDetalle.resenias
                                                    .cantidad === 0 ? (
                                                    <p className="text-sm text-indigo-2">
                                                        Todavía no tiene reseñas
                                                        publicadas.
                                                    </p>
                                                ) : (
                                                    <>
                                                        <div className="grid gap-3 sm:grid-cols-2">
                                                            {paqueteDetalle.resenias.ultimas.map(
                                                                (r, i) => (
                                                                    <blockquote
                                                                        key={i}
                                                                        className="flex flex-col justify-between gap-3 rounded-2xl border border-linea bg-white p-4"
                                                                    >
                                                                        <div className="space-y-2">
                                                                            <div className="flex items-center gap-0.5 text-qolle">
                                                                                {[
                                                                                    1,
                                                                                    2,
                                                                                    3,
                                                                                    4,
                                                                                    5,
                                                                                ].map(
                                                                                    (
                                                                                        n,
                                                                                    ) => (
                                                                                        <Star
                                                                                            key={
                                                                                                n
                                                                                            }
                                                                                            aria-hidden="true"
                                                                                            className={`size-3.5 ${
                                                                                                n <=
                                                                                                Math.round(
                                                                                                    r.valoracion,
                                                                                                )
                                                                                                    ? "fill-qolle text-qolle"
                                                                                                    : "text-linea"
                                                                                            }`}
                                                                                        />
                                                                                    ),
                                                                                )}
                                                                            </div>
                                                                            <p className="font-headline text-base leading-snug text-indigo">
                                                                                “
                                                                                {
                                                                                    r.comentario
                                                                                }
                                                                                ”
                                                                            </p>
                                                                        </div>
                                                                        <footer className="cifra text-xs text-indigo-2">
                                                                            {
                                                                                r.autor
                                                                            }{" "}
                                                                            ·{" "}
                                                                            {formatearFechaUtcCorta(
                                                                                r.fecha,
                                                                            )}
                                                                        </footer>
                                                                    </blockquote>
                                                                ),
                                                            )}
                                                        </div>

                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setVerResenias(
                                                                    true,
                                                                )
                                                            }
                                                            className="inline-flex h-11 cursor-pointer items-center justify-center rounded-full border-2 border-indigo bg-white px-6 text-sm font-bold text-indigo transition hover:bg-indigo-claro"
                                                        >
                                                            Ver todas las
                                                            reseñas (
                                                            {
                                                                paqueteDetalle
                                                                    .resenias
                                                                    .cantidad
                                                            }
                                                            )
                                                        </button>
                                                    </>
                                                )}
                                            </section>
                                        </div>

                                        {/* COLUMNA DERECHA FIJA: "ELEGÍ LA FECHA" */}
                                        <aside className="max-lg:order-first lg:sticky lg:top-6 lg:col-span-5">
                                            <div className="space-y-5 rounded-3xl border border-linea bg-white p-6 shadow-xs">
                                                <div className="flex items-baseline justify-between gap-2">
                                                    <div>
                                                        <p className="text-xs font-bold tracking-[0.07em] text-cochinilla uppercase">
                                                            Fechas abiertas
                                                        </p>
                                                        <h3 className="mt-1 font-headline text-2xl font-bold text-indigo">
                                                            Elegí la fecha
                                                        </h3>
                                                    </div>
                                                    {tarifaMinimaDetalle ? (
                                                        <div className="text-right">
                                                            <span className="block text-xs text-indigo-2">
                                                                Desde
                                                            </span>
                                                            <strong className="cifra font-headline text-xl font-extrabold text-indigo">
                                                                {formatearMonto(
                                                                    tarifaMinimaDetalle.precio,
                                                                    tarifaMinimaDetalle.moneda,
                                                                )}
                                                            </strong>
                                                        </div>
                                                    ) : null}
                                                </div>

                                                {salidas.length === 0 ? (
                                                    <p className="rounded-2xl bg-algodon p-4 text-sm text-indigo-2">
                                                        Actualmente no hay
                                                        salidas abiertas para
                                                        este paquete.
                                                    </p>
                                                ) : (
                                                    <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
                                                        {salidas.map((s) => {
                                                            const disponible =
                                                                esVentaAbierta(
                                                                    s,
                                                                ) &&
                                                                s.stockLocal >
                                                                    0 &&
                                                                s.precioPersona !=
                                                                    null;
                                                            return (
                                                                <div
                                                                    key={
                                                                        s.idsalida
                                                                    }
                                                                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-linea bg-algodon/75 p-4 text-xs"
                                                                >
                                                                    <div className="space-y-0.5">
                                                                        <p className="cifra text-sm font-bold text-indigo">
                                                                            {formatearFechaUtcCorta(
                                                                                s.fechaInicio,
                                                                            )}{" "}
                                                                            al{" "}
                                                                            {formatearFechaUtcCorta(
                                                                                s.fechaFin,
                                                                            )}
                                                                        </p>
                                                                        <p className="cifra text-indigo-2">
                                                                            {!esVentaAbierta(
                                                                                s,
                                                                            ) ? (
                                                                                <span className="font-bold text-indigo-2">
                                                                                    Venta
                                                                                    cerrada
                                                                                </span>
                                                                            ) : s.stockLocal <=
                                                                              0 ? (
                                                                                <span className="font-bold text-critico">
                                                                                    Agotada
                                                                                </span>
                                                                            ) : (
                                                                                <span className="font-bold text-chilca">
                                                                                    {
                                                                                        s.stockLocal
                                                                                    }{" "}
                                                                                    cupos
                                                                                    disponibles
                                                                                </span>
                                                                            )}{" "}
                                                                            ·{" "}
                                                                            {s.precioPersona ==
                                                                            null
                                                                                ? "Sin tarifa"
                                                                                : formatearMonto(
                                                                                      s.precioPersona,
                                                                                      s.moneda,
                                                                                  )}
                                                                        </p>
                                                                        {salidaSinReintegro(
                                                                            s,
                                                                        ) ? (
                                                                            <p className="font-bold text-riesgo">
                                                                                Sin
                                                                                reintegro
                                                                                si
                                                                                cancelás
                                                                            </p>
                                                                        ) : null}
                                                                        {s.garantia &&
                                                                        s.garantia !==
                                                                            paqueteDetalle
                                                                                .nochesAlojamiento
                                                                                .garantia ? (
                                                                            <p className="font-bold text-espera">
                                                                                Alojamiento
                                                                                de
                                                                                esta
                                                                                salida:{" "}
                                                                                {
                                                                                    s.garantia
                                                                                }
                                                                            </p>
                                                                        ) : null}
                                                                        {s.nochesPrevias !==
                                                                            undefined &&
                                                                        s.nochesPosteriores !==
                                                                            undefined &&
                                                                        (s.nochesPrevias !==
                                                                            paqueteDetalle
                                                                                .nochesAlojamiento
                                                                                .previas ||
                                                                            s.nochesPosteriores !==
                                                                                paqueteDetalle
                                                                                    .nochesAlojamiento
                                                                                    .posteriores) ? (
                                                                            <p className="font-bold text-espera">
                                                                                Noches
                                                                                de
                                                                                hotel:{" "}
                                                                                {
                                                                                    s.nochesPrevias
                                                                                }{" "}
                                                                                previas
                                                                                ·{" "}
                                                                                {
                                                                                    s.nochesPosteriores
                                                                                }{" "}
                                                                                posteriores
                                                                            </p>
                                                                        ) : null}
                                                                    </div>

                                                                    <button
                                                                        type="button"
                                                                        disabled={
                                                                            !disponible
                                                                        }
                                                                        onClick={() =>
                                                                            iniciarCompraPaquete(
                                                                                paqueteDetalle,
                                                                                s.idsalida,
                                                                            )
                                                                        }
                                                                        className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full bg-indigo px-4 text-xs font-bold text-white transition hover:bg-indigo-hover disabled:cursor-not-allowed disabled:bg-piedra disabled:text-indigo-2"
                                                                    >
                                                                        {!esVentaAbierta(
                                                                            s,
                                                                        )
                                                                            ? "Cerrada"
                                                                            : s.stockLocal <=
                                                                                0
                                                                              ? "Agotada"
                                                                              : "Elegir"}
                                                                    </button>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                )}

                                                <button
                                                    type="button"
                                                    disabled={
                                                        comprables.length === 0
                                                    }
                                                    onClick={() =>
                                                        iniciarCompraPaquete(
                                                            paqueteDetalle,
                                                        )
                                                    }
                                                    className="inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-cochinilla px-6 text-sm font-bold text-white transition hover:bg-cochinilla-hover disabled:cursor-not-allowed disabled:bg-piedra disabled:text-indigo-2"
                                                >
                                                    <span>
                                                        {comprables.length === 0
                                                            ? "Sin fechas disponibles"
                                                            : "Continuar a la compra"}
                                                    </span>
                                                    {comprables.length > 0 ? (
                                                        <ArrowRight
                                                            className="size-4"
                                                            aria-hidden="true"
                                                        />
                                                    ) : null}
                                                </button>
                                            </div>
                                        </aside>
                                    </div>
                                </div>
                            );
                        })()
                    )}
                </Modal>
            ) : null}

            {/* LOADER DURANTE EL PAGO */}
            {mutacionReserva.isPending ? (
                <Modal
                    onCerrar={() => {}}
                    bloqueado
                    etiqueta="Procesando compra y reserva"
                    tamano="sm"
                    className="portal-moderna flex flex-col items-center gap-4 !rounded-3xl p-8 text-center"
                >
                    <div className="size-12 animate-spin rounded-full border-4 border-cochinilla border-t-transparent" />
                    <div>
                        <h3 className="font-headline text-xl font-bold text-indigo">
                            Procesando compra y reserva
                        </h3>
                        <p className="mt-1.5 text-sm text-indigo-2">
                            Estamos registrando tu pago y reservando tus lugares
                            oficiales. Por favor no cierres esta ventana.
                        </p>
                    </div>
                </Modal>
            ) : null}
        </section>
    );
}

export default CatalogoCompraPage;
