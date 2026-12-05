/**
 * Valores de estado compartidos por los módulos del rol 2.
 * Usar SIEMPRE estas constantes en lugar de strings sueltos: en el repo ya hay
 * vocabularios mezclados ("Confirmada" vs "CONFIRMADA").
 */
export const ESTADO = { ACTIVO: "ACTIVO", INACTIVO: "INACTIVO" } as const;

export const ESTADO_RESERVA = { CONFIRMADA: "CONFIRMADA", CANCELADA: "CANCELADA" } as const;

export const ESTADO_ALOJAMIENTO = { CONFIRMADO: "CONFIRMADO", PENDIENTE: "PENDIENTE" } as const;

export const ESTADO_SOLICITUD = {
  PENDIENTE: "PENDIENTE",
  CONFIRMADA: "CONFIRMADA",
  CANCELADA: "CANCELADA", // dada de baja por cancelación de reserva o de salida (CU-32, CU-37)
} as const;

// Plan 9/10: estadoTramite solo toma Emitido, Perdido, Dado de baja o Rechazado (RF-47, sin nroPermiso).
// "No emitido" NO es un estado: es la ausencia de fila de permiso.
export const ESTADO_PERMISO = { EMITIDO: "Emitido", PERDIDO: "Perdido", DADO_DE_BAJA: "Dado de baja", RECHAZADO: "Rechazado" } as const;

export const ESTADO_SALIDA = {
  PUBLICADA: "PUBLICADA",
  CERRADA: "CERRADA", // confirmada por el admin (CU-40): lista para salir. El fin de la venta es por fecha (ventaAbierta)
  EN_CURSO: "EN_CURSO", // desde que el guía la inicia (CU-49)
  FINALIZADA: "FINALIZADA",
  CANCELADA: "CANCELADA",
} as const;

/** "Activas o En curso" (CU-17, CU-20). */
export const SALIDAS_ACTIVAS = ["PUBLICADA", "CERRADA", "EN_CURSO"];

/** A1: días que el equipo queda en lavado y revisión después del fin de la salida, antes de volver a usarse. */
export const DIAS_REACONDICIONAMIENTO = 2;

/** B4: la venta de una salida termina estos días antes del inicio (por defecto del paquete). */
export const DIAS_CIERRE_VENTA_DEFECTO = 2;
/** B4: con un hotel a solicitud hay que gestionarlo, así que el corte es más largo. */
export const DIAS_CIERRE_SOLICITUD = 5;
/** A2b: al crear la salida, el equipo libre tiene que cubrir al menos esta parte de lo que necesitaría completa. */
export const COBERTURA_MINIMA_STOCK = 0.5;

/** Salidas cuyo recorrido todavía no comenzó (CU-37, CU-39). Además se valida fechaInicio > ahora. */
export const SALIDAS_NO_INICIADAS = ["PUBLICADA", "CERRADA"];

/** Topes de los campos numéricos: evitan valores absurdos y desbordar los Int de la base (máx. 2.147.483.647). */
export const TOPES = {
  capacidadVehiculo: 60, // un bus grande ronda los 60 asientos
  plazasAlojamiento: 5000,
  unidadesEquipamiento: 10000,
  duracionDias: 30,
  minimoGuias: 10,
  noches: 30,
  diasMinimosReintegro: 365,
  montoTarifa: 10_000_000, // igual que costoBase
  // Con 1 porteador cada 2 pasajeros y 1 guía, el transporte más grande (60 asientos) lleva hasta 39: 39 + 20 + 1
  tamanoSalida: 39,
  diasCierreVenta: 30,
  reglaEquipo: 100,
  pesoEquipaje: 50, // kg de equipaje incluidos por pasajero
  costoPorKgExcedente: 1000, // cantidad y cadaPasajeros de cada equipo del paquete
} as const;

export const TIPO_SERVICIO = {
  ALOJAMIENTO: "ALOJAMIENTO",
  TRANSPORTE: "TRANSPORTE",
  TREN: "TREN",
  EQUIPAMIENTO: "EQUIPAMIENTO",
} as const;
export type TipoServicio = (typeof TIPO_SERVICIO)[keyof typeof TIPO_SERVICIO];

/** El rubro del proveedor coincide con el tipo de servicio que puede ofrecer. */
export const TIPOS_PROVEEDOR: string[] = Object.values(TIPO_SERVICIO);

// Tipos de equipamiento: lista cerrada, porque los reemplazos (CU-39) se buscan por tipo igual
export const TIPOS_EQUIPAMIENTO = ["Bastones", "Bolsa de dormir", "Botiquín", "Carpa", "Carpa comedor", "Cocina", "Colchoneta", "Comunicación", "Oxígeno"];

export const MODALIDAD_BLOQUEO_PLAZAS = "BLOQUEO_PLAZAS";

/** ServicioBase no tiene columna "tipo": se deduce de qué subtipo existe (patrón CTI). */
export const tipoDeServicio = (s: {
  alojamiento?: unknown;
  transporte?: unknown;
  tren?: unknown;
  equipamiento?: unknown;
}): TipoServicio | null => {
  if (s.alojamiento) return TIPO_SERVICIO.ALOJAMIENTO;
  if (s.transporte) return TIPO_SERVICIO.TRANSPORTE;
  if (s.tren) return TIPO_SERVICIO.TREN;
  if (s.equipamiento) return TIPO_SERVICIO.EQUIPAMIENTO;
  return null;
};

export const redondear2 = (n: number) => Math.round(n * 100) / 100;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
