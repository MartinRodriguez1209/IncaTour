export interface AlternativaSalida {
  idsalida: number;
  nombrePaquete: string;
  fechaInicio: Date;
  lugaresDisponibles: number;
}

export interface INotificador {
  // El número de reserva (RES-…) es el que ve el cliente; el id es interno
  enviarEmailConfirmacion(email: string, nroReserva: string, monto: number, moneda: string): Promise<boolean>;
  enviarEmailRechazo(email: string, motivo: string): Promise<boolean>;

  // CU-32: constancia de cancelación de una reserva
  enviarEmailCancelacionReserva(
    email: string,
    nroReserva: string,
    montoAReintegrar: number,
    motivo: string | null
  ): Promise<boolean>;

  // Baja individual de un pasajero manteniendo confirmada la reserva grupal
  enviarEmailBajaPasajero(
    email: string,
    nroReserva: string,
    nombrePasajero: string,
    montoAReintegrar: number,
    motivo: string | null
  ): Promise<boolean>;

  // CU-37: aviso al titular cuando la empresa cancela la salida (motivo, reintegro y salidas alternativas)
  enviarEmailCancelacionSalida(
    email: string,
    nroSalida: string,
    motivo: string,
    montoAReintegrar: number,
    alternativas: AlternativaSalida[]
  ): Promise<boolean>;

  // Al finalizar la salida: invitación a publicar la reseña (CU-47)
  enviarEmailInvitacionResenia(email: string, nroSalida: string, nombrePaquete: string): Promise<boolean>;

  // CU-34 paso 9 / RF-32: aviso al titular del establecimiento asignado a su reserva
  enviarEmailAlojamientoConfirmado(email: string, nroReserva: string, establecimiento: string, localidad: string): Promise<boolean>;

  // CU-50: aviso urgente a la administración ante un incidente crítico en campo
  enviarEmailIncidenteCritico(
    email: string,
    nroSalida: string,
    nombrePaquete: string,
    tipoIncidente: string,
    descripcion: string
  ): Promise<boolean>;
}
