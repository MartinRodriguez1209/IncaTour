import { AlternativaSalida, INotificador } from "./notificador.interface";

// Espera y recién después se loguea: nada que pueda tirar queda dentro de un setTimeout
const esperar = () => new Promise((resolve) => setTimeout(resolve, 300));

export class NotificadorMock implements INotificador {
  async enviarEmailConfirmacion(email: string, nroReserva: string, monto: number, moneda: string): Promise<boolean> {
    await esperar();
    console.log(`\n📧 [NOTIFICADOR] Enviando EMAIL de CONFIRMACIÓN a: ${email}`);
    console.log(`   └─ Reserva: ${nroReserva}`);
    console.log(`   └─ Monto pagado: ${moneda} ${monto.toFixed(2)}\n`);
    return true;
  }

  async enviarEmailRechazo(email: string, motivo: string): Promise<boolean> {
    await esperar();
    console.log(`\n📧 [NOTIFICADOR] Enviando EMAIL de RECHAZO a: ${email}`);
    console.log(`   └─ Motivo: ${motivo}\n`);
    return true;
  }

  async enviarEmailCancelacionReserva(
    email: string,
    nroReserva: string,
    montoAReintegrar: number,
    motivo: string | null
  ): Promise<boolean> {
    await esperar();
    console.log(`\n📧 [NOTIFICADOR] Enviando CONSTANCIA DE CANCELACIÓN a: ${email}`);
    console.log(`   └─ Reserva: ${nroReserva}`);
    console.log(`   └─ Importe a reintegrar (se liquida por fuera del sistema): $${montoAReintegrar.toFixed(2)}`);
    console.log(`   └─ Motivo: ${motivo ?? "No informado"}\n`);
    return true;
  }

  async enviarEmailBajaPasajero(
    email: string,
    nroReserva: string,
    nombrePasajero: string,
    montoAReintegrar: number,
    motivo: string | null
  ): Promise<boolean> {
    await esperar();
    console.log(`\n📧 [NOTIFICADOR] Enviando CONSTANCIA DE BAJA DE PASAJERO a: ${email}`);
    console.log(`   └─ Reserva: ${nroReserva} · Pasajero: ${nombrePasajero}`);
    console.log(`   └─ Importe a reintegrar (se liquida por fuera del sistema): $${montoAReintegrar.toFixed(2)}`);
    console.log(`   └─ Motivo: ${motivo ?? "No informado"}\n`);
    return true;
  }

  async enviarEmailCancelacionSalida(
    email: string,
    nroSalida: string,
    motivo: string,
    montoAReintegrar: number,
    alternativas: AlternativaSalida[]
  ): Promise<boolean> {
    await esperar();
    console.log(`\n📧 [NOTIFICADOR] Enviando AVISO DE CANCELACIÓN DE SALIDA a: ${email}`);
    console.log(`   └─ Salida: ${nroSalida}`);
    console.log(`   └─ Motivo: ${motivo}`);
    console.log(`   └─ Importe a reintegrar (100%): $${montoAReintegrar.toFixed(2)}`);
    if (alternativas.length === 0) {
      console.log(`   └─ Salidas alternativas: ninguna disponible por ahora`);
    } else {
      for (const a of alternativas) {
        console.log(
          `   └─ Alternativa: #${a.idsalida} ${a.nombrePaquete} · ${a.fechaInicio.toISOString().slice(0, 10)} · ${a.lugaresDisponibles} lugares`
        );
      }
    }
    console.log("");
    return true;
  }

  async enviarEmailInvitacionResenia(email: string, nroSalida: string, nombrePaquete: string): Promise<boolean> {
    await esperar();
    console.log(`
📧 [NOTIFICADOR] Enviando INVITACIÓN A RESEÑAR a: ${email}`);
    console.log(`   └─ Salida: ${nroSalida} (${nombrePaquete})
`);
    return true;
  }

  async enviarEmailAlojamientoConfirmado(email: string, nroReserva: string, establecimiento: string, localidad: string): Promise<boolean> {
    await esperar();
    console.log(`
📧 [NOTIFICADOR] Enviando ALOJAMIENTO CONFIRMADO a: ${email}`);
    console.log(`   └─ Reserva: ${nroReserva}`);
    console.log(`   └─ Establecimiento: ${establecimiento}${localidad ? ` (${localidad})` : ""}
`);
    return true;
  }

  async enviarEmailIncidenteCritico(
    email: string,
    nroSalida: string,
    nombrePaquete: string,
    tipoIncidente: string,
    descripcion: string
  ): Promise<boolean> {
    await esperar();
    console.log(`\n🚨 [NOTIFICADOR] Enviando ALERTA DE INCIDENTE CRÍTICO a: ${email}`);
    console.log(`   └─ Salida: ${nroSalida} (${nombrePaquete})`);
    console.log(`   └─ Tipo: ${tipoIncidente}`);
    console.log(`   └─ Descripción: ${descripcion}\n`);
    return true;
  }
}
