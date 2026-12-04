/**
 * QA del perfil cliente: casos límite, absurdos, combinaciones y contradicciones contra la API real.
 * Correr solo: INTEGRAL_SOLO=qaCliente INTEGRAL_DB=incatour_qaapi_cliente INTEGRAL_PUERTO=<puerto> npx tsx scripts/prueba-integral.ts
 */
import { Ctx } from "./contexto";

export async function qaCliente(ctx: Ctx) {
  ctx.seccion("QA cliente");
}
