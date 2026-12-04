/**
 * QA del perfil admin: casos límite, absurdos, combinaciones y contradicciones contra la API real.
 * Correr solo: INTEGRAL_SOLO=qaAdmin INTEGRAL_DB=incatour_qaapi_admin INTEGRAL_PUERTO=<puerto> npx tsx scripts/prueba-integral.ts
 */
import { Ctx } from "./contexto";

export async function qaAdmin(ctx: Ctx) {
  ctx.seccion("QA admin");
}
