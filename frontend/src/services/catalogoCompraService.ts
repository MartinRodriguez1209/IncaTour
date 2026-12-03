import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { solicitarApi } from "./clienteApi";
import { clavesPaquetes } from "./paqueteService";

export type TarifaCatalogoPublico = {
    idtemporada: number;
    temporada: string;
    fechaInicio: string;
    fechaFin: string;
    precio: number;
    moneda: string;
};

export type EtapaCatalogoPublico = {
    numeroOrden: number;
    puntoInicio: string;
    puntoFin: string;
    campamentoPrevisto?: string | null;
};

export type SalidaDisponibleCatalogo = {
    idsalida: number;
    nroSalida: string;
    fechaInicio: string;
    fechaFin: string;
    stockLocal: number;
    /** 12.2: el grupo va entero a un hotel; es lo más que entra en una reserva */
    maximoPorReserva?: number;
    tamanoMaximo: number;
    // null cuando ninguna temporada activa cubre la fecha de la salida
    precioPersona: number | null;
    moneda: string | null;
    temporadaNombre: string | null;
    // B4 / 12.7 (§7)
    ventaAbierta?: boolean;
    ultimoDiaVenta?: string;
    fechaLimiteReintegro?: string | null;
    // CAT-29 / CAT-30: lo que se vende en esta salida (la foto congelada al crearla, CAT-05)
    garantia?: string;
    nochesPrevias?: number;
    nochesPosteriores?: number;
    condiciones?: string | null;
};

export type PaqueteCatalogoPublico = {
    id: number;
    codigo: string;
    nombre: string;
    saleDesde?: string;
    imagenPrincipal?: string;
    imagenes?: string[];
    tieneImagenesPropias?: boolean;
    circuito: {
        nombre: string;
        dias: number;
        dificultad: string;
        recorrido: string;
        etapas?: EtapaCatalogoPublico[];
    };
    nochesAlojamiento: {
        previas: number;
        posteriores: number;
        garantia: string;
        tipoGarantia?: string;
    };
    serviciosAdicionales: string[];
    serviciosIncluidos?: string[];
    /** Solo informativo: el equipaje se pesa y cobra en persona */
    equipaje?: { kgIncluidos: number; costoPorKgExcedente: number | null } | null;
    /** Solo informativo: lo que carga el porteador por pasajero en el sendero */
    equipajePorteador?: { kgIncluidos: number; costoPorKgExcedente: number | null } | null;
    condiciones?: string | null;
    diasDisponibles?: string | null;
    precios: TarifaCatalogoPublico[];
    salidasDisponibles?: SalidaDisponibleCatalogo[];
    /** Promedio solo con 3 o más reseñas; las últimas son las que tienen comentario */
    resenias?: {
        promedio: number | null;
        cantidad: number;
        ultimas: { valoracion: number; comentario: string; fecha: string; autor: string }[];
    };
};

export type PasajeroReservaInput = {
    nombreCompleto: string;
    nroPasaporte: string;
    nacionalidad: string;
    fechaVencimientoPasaporte: string;
};

export type TarjetaReservaInput = {
    numero: string;
    titular: string;
    vencimiento: string;
    cvv: string;
};

export type CrearReservaPayload = {
    idsalida: number;
    medioPago: string;
    pasajeros: PasajeroReservaInput[];
    tarjeta: TarjetaReservaInput;
};

export type ResultadoReservaConfirmada = {
    idreserva: number;
    nroReserva: string;
    estado: string;
    estadoAlojamiento: "CONFIRMADO" | "PENDIENTE" | string | null; // null: el paquete no tiene noches de hotel
    hotel?: { idservicio: number; nombreServicio: string } | null;
    cantidadPasajeros: number;
    precioCongelado: number;
    moneda: string;
    transaccionPasarela: string;
};

type RespuestaCatalogo = {
    mensaje?: string;
    cantidad?: number;
    data: PaqueteCatalogoPublico[];
};

type RespuestaCrearReserva = {
    mensaje: string;
    data: ResultadoReservaConfirmada;
};

// CU-26: Consultar catálogo público de paquetes turísticos
export async function listarCatalogoPublico(): Promise<
    PaqueteCatalogoPublico[]
> {
    const res = await solicitarApi<RespuestaCatalogo>("/catalogo");
    return res.data ?? [];
}

export type ReseniaPublica = { valoracion: number; comentario: string | null; fecha: string; autor: string };
export type ReseniasPaquete = {
    paquete: { idpaquete: number; nombre: string };
    resumen: { promedio: number | null; cantidad: number; porEstrella: Record<number, number> };
    data: ReseniaPublica[];
    total: number;
    pagina: number;
    porPagina: number;
};

// Todas las reseñas de un paquete, con filtro por estrellas (público)
export async function obtenerReseniasPaquete(idpaquete: number, estrellas: number | null, pagina: number) {
    const params = new URLSearchParams({ pagina: String(pagina) });
    if (estrellas) params.set("estrellas", String(estrellas));
    return solicitarApi<ReseniasPaquete>(`/catalogo/${idpaquete}/resenias?${params}`);
}

// CU-30: Comprar un paquete turístico (usa el token de sesionService a través de solicitarApi)
export async function crearReservaPaquete(
    payload: CrearReservaPayload,
): Promise<{ mensaje: string; reserva: ResultadoReservaConfirmada }> {
    const res = await solicitarApi<RespuestaCrearReserva>("/reservas", {
        method: "POST",
        body: JSON.stringify(payload),
    });
    return { mensaje: res.mensaje, reserva: res.data };
}

export const clavesCatalogoCompra = {
    catalogo: ["catalogo-publico"] as const,
};

export function useCatalogoPublico() {
    return useQuery({
        queryKey: clavesCatalogoCompra.catalogo,
        queryFn: listarCatalogoPublico,
    });
}

export function useCrearReservaPaquete() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: crearReservaPaquete,
        onSuccess: () => {
            queryClient.invalidateQueries({
                queryKey: clavesCatalogoCompra.catalogo,
            });
            queryClient.invalidateQueries({
                queryKey: clavesPaquetes.todos,
            });
            queryClient.invalidateQueries({
                queryKey: ["solicitudes"],
            });
            queryClient.invalidateQueries({
                queryKey: ["cliente-mis-reservas"],
            });
            queryClient.invalidateQueries({
                queryKey: ["cliente-historial-resenias"],
            });
        },
    });
}

/**
 * CAT-30: el paquete tal como se vende en una salida. El catálogo describe el paquete de hoy (rige para salidas nuevas);
 * una salida ya publicada conserva su foto: garantía, noches y condiciones.
 */
export function paqueteDeSalida(paquete: PaqueteCatalogoPublico, salida: SalidaDisponibleCatalogo): PaqueteCatalogoPublico {
    return {
        ...paquete,
        nochesAlojamiento: {
            ...paquete.nochesAlojamiento,
            previas: salida.nochesPrevias ?? paquete.nochesAlojamiento.previas,
            posteriores: salida.nochesPosteriores ?? paquete.nochesAlojamiento.posteriores,
            garantia: salida.garantia ?? paquete.nochesAlojamiento.garantia,
        },
        condiciones: salida.condiciones !== undefined ? salida.condiciones : paquete.condiciones,
    };
}
