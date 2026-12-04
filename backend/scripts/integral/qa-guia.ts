/**
 * QA del perfil guia: casos límite, absurdos, combinaciones y contradicciones contra la API real.
 * Correr solo: INTEGRAL_SOLO=qaGuia INTEGRAL_DB=incatour_qaapi_guia INTEGRAL_PUERTO=<puerto> npx tsx scripts/prueba-integral.ts
 */
import { Ctx } from "./contexto";

export async function qaGuia(ctx: Ctx) {
  ctx.seccion("QA guia");
}
