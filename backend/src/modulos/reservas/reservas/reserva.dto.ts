import { fechaIsoValida, textoRequerido } from "../../../shared/validaciones";

export interface PasajeroInput {
  nombreCompleto: string;
  nroPasaporte: string;
  nacionalidad: string;
  fechaVencimientoPasaporte: string;
}

// Datos de la tarjeta: solo viajan hasta la pasarela. NUNCA se guardan ni se loguean.
export interface TarjetaInput {
  numero: string;
  titular: string;
  vencimiento: string; // MM/YY
  cvv: string;
}

export class CrearReservaDto {
  private constructor(
    public idsalida: number,
    public pasajeros: PasajeroInput[],
    public medioPago: string,
    public tarjeta: TarjetaInput
  ) {}

  public static create(obj: { [key: string]: any }): [string | undefined, CrearReservaDto?] {
    const { idsalida, pasajeros, medioPago, tarjeta } = obj;

    // El cliente NO viene en el body: se toma del token (usuario autenticado).
    // El monto tampoco: lo calcula el servidor a partir de la tarifa vigente.
    // El equipaje se pesa y cobra en persona (B6): si llega en el body, se ignora.
    if (!Number.isInteger(idsalida)) return ["idsalida es requerido y debe ser un número entero."];
    // La compra se paga con tarjeta: es el único medio que acepta la pasarela
    if (medioPago !== "TARJETA") return ["medioPago debe ser TARJETA."];
    if (!pasajeros || !Array.isArray(pasajeros) || pasajeros.length === 0) {
      return ["Debe registrar al menos un pasajero para la reserva."];
    }

    // Todo se valida acá, antes de cobrar: un tipo inválido llegaba a la base después del pago y terminaba en 500
    for (const p of pasajeros) {
      if (!p || typeof p !== "object" || Array.isArray(p)) return ["Cada pasajero tiene que ser un objeto con sus datos."];
      const [errNombre, nombre] = textoRequerido(p.nombreCompleto, "nombreCompleto", 100);
      if (errNombre) return [errNombre];
      const [errPasaporte, pasaporte] = textoRequerido(p.nroPasaporte, "nroPasaporte", 20);
      if (errPasaporte) return [errPasaporte];
      const [errNacionalidad, nacionalidad] = textoRequerido(p.nacionalidad, "nacionalidad", 60);
      if (errNacionalidad) return [errNacionalidad];
      if (!fechaIsoValida(p.fechaVencimientoPasaporte)) {
        return [`fechaVencimientoPasaporte inválida para ${nombre} (usá YYYY-MM-DD).`];
      }
      p.nombreCompleto = nombre!;
      // El pasaporte se compara sin distinguir mayúsculas, igual que el front ("abX" y "ABX" son el mismo)
      p.nroPasaporte = pasaporte!.toUpperCase();
      p.nacionalidad = nacionalidad!;
    }

    if (
      !tarjeta ||
      typeof tarjeta !== "object" ||
      [tarjeta.numero, tarjeta.titular, tarjeta.vencimiento, tarjeta.cvv].some((v) => typeof v !== "string" || !v.trim())
    ) {
      return ["Los datos de la tarjeta (numero, titular, vencimiento, cvv) son requeridos."];
    }

    return [undefined, new CrearReservaDto(idsalida, pasajeros, medioPago, tarjeta)];
  }
}