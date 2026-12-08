import { db } from "../../../config/postgresDatabase";
import { ESTADO_RESERVA, SALIDAS_ACTIVAS } from "../../../shared/constantes";
import { CrearClienteDto, ModificarClienteDto } from "./cliente.dto";

export class ClienteRepository {
  async findAll() {
    return db.cliente.findMany({ 
      where: { estado: "ACTIVO" },
      include: {
        usuario: { select: { nombre: true, apellido: true, email: true } }
      }
    });
  }

  async findById(idcliente: number) {
    return db.cliente.findUnique({ 
      where: { idcliente },
      include: {
        usuario: { select: { nombre: true, apellido: true, email: true } }
      }
    });
  }

  async findByUsuario(idusuario: number) {
    return db.cliente.findUnique({
      where: { idusuario },
      include: {
        usuario: { select: { nombre: true, apellido: true, email: true } }
      }
    });
  }

  async checkEmailExists(email: string) {
    return db.usuario.findUnique({ where: { email } });
  }

  async createWithUser(data: CrearClienteDto, contraseniaHasheada: string, nroCliente: string) {
    // Escritura anidada atómica en una sola sentencia: evita transacciones interactivas innecesarias
    const usuario = await db.usuario.create({
      data: {
        nombre: data.nombre,
        apellido: data.apellido,
        email: data.email,
        contrasenia: contraseniaHasheada,
        rol: "CLIENTE",
        estado: "ACTIVO",
        cliente: {
          create: {
            nroCliente,
            estado: "ACTIVO",
          },
        },
      },
      include: { cliente: true },
    });

    const cliente = usuario.cliente!;
    return {
      idcliente: cliente.idcliente,
      idusuario: usuario.idusuario,
      nroCliente: cliente.nroCliente,
      nombre: usuario.nombre,
      apellido: usuario.apellido,
      email: usuario.email,
      estado: cliente.estado,
    };
  }

  // Busca al cliente usando el email de su tabla Usuario
  async buscarPorEmail(email: string) {
    return db.cliente.findFirst({
      where: { usuario: { email: email } },
      include: { usuario: true }
    });
  }

  async update(idcliente: number, idusuario: number, data: ModificarClienteDto) {
    return db.$transaction(async (tx) => {
      const updateData: { nombre?: string; apellido?: string; email?: string } = {};
      if (data.nombre) updateData.nombre = data.nombre;
      if (data.apellido) updateData.apellido = data.apellido;
      if (data.email) updateData.email = data.email;

      if (Object.keys(updateData).length > 0) {
        await tx.usuario.update({
          where: { idusuario },
          data: updateData
        });
      }

      // Devolver el cliente actualizado incluyendo los datos del usuario
      return tx.cliente.findUnique({
        where: { idcliente },
        include: { usuario: { select: { nombre: true, apellido: true, email: true } } }
      });
    });
  }

  // Devuelve null si tiene reservas activas (CTA-01)
  async softDelete(idcliente: number, idusuario: number) {
    return db.$transaction(async (tx) => {
      // CTA-09: el lock espera a una compra en curso (su reserva toma la fila del cliente) y recién ahí cuenta
      await tx.$queryRaw`SELECT 1 FROM public."Cliente" WHERE idcliente = ${idcliente} FOR UPDATE`;
      const activas = await tx.reserva.count({
        where: { idcliente, estado: ESTADO_RESERVA.CONFIRMADA, salida: { estado: { in: SALIDAS_ACTIVAS } } },
      });
      if (activas > 0) return null;

      // SEG-02: Marcar tanto Cliente como Usuario en INACTIVO
      const cliente = await tx.cliente.update({
        where: { idcliente },
        data: { estado: "INACTIVO" },
      });

      await tx.usuario.update({
        where: { idusuario },
        data: { estado: "INACTIVO" },
      });

      return cliente;
    });
  }
}
