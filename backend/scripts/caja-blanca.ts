/**
 * Caja blanca de la cancelación (CU-32): corre los 37 casos y mide la cobertura solo de las funciones de la
 * cancelación. El reporte de Vitest mide los archivos enteros, que también tienen la consulta de reservas (CU-31) y
 * la baja de un pasajero, así que da un porcentaje más bajo que no corresponde a esta prueba.
 * Uso, desde backend: npm run test:caja-blanca
 */
import { execSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";

const CARPETA = "src/modulos/reservas/gestion-reservas";
// [archivo, funciones] en el orden del Plan de Prueba
const FUNCIONES: [string, string[]][] = [
  ["reintegro.ts", ["calcularReintegro"]],
  ["gestion-reserva.service.ts", ["solicitarCancelacion", "confirmarCancelacion", "cancelar", "evaluarCancelacion", "verificarAcceso"]],
  ["gestion-reserva.repository.ts", ["cancelarReserva"]],
];

const informes = fs.mkdtempSync(path.join(os.tmpdir(), "caja-blanca-"));
const incluir = FUNCIONES.map(([a]) => `--coverage.include=${CARPETA}/${a}`).join(" ");
try {
  execSync(`npx vitest run ${CARPETA}/cancelacion.caja-blanca.test.ts --reporter=verbose --coverage --coverage.reporter=json --coverage.reportsDirectory=${informes} ${incluir}`, {
    stdio: "inherit",
    env: { ...process.env, VITE_CONFIG_NATIVE_IGNORE_WARNING: "true" },
  });
} catch {
  process.exit(1); // Vitest ya mostró qué caso falló
}

type Pos = { line: number; column: number };
type Rango = { start: Pos; end: Pos };
const dentro = (r: Rango, f: Rango) =>
  (r.start.line > f.start.line || (r.start.line === f.start.line && r.start.column >= f.start.column)) &&
  (r.start.line < f.end.line || (r.start.line === f.end.line && r.start.column <= f.end.column));

const cobertura = JSON.parse(fs.readFileSync(path.join(informes, "coverage-final.json"), "utf8"));
const filas: [string, number, number, number, number][] = [];
for (const [archivo, nombres] of FUNCIONES) {
  const datos: any = Object.entries(cobertura).find(([k]) => k.replace(/\\/g, "/").endsWith(`${CARPETA}/${archivo}`))?.[1];
  if (!datos) throw new Error(`Sin datos de cobertura para ${archivo}`);
  for (const nombre of nombres) {
    const fn: any = Object.values(datos.fnMap).find((f: any) => f.name === nombre);
    if (!fn) throw new Error(`No encontré ${nombre} en ${archivo}`);
    const s = Object.entries(datos.statementMap).filter(([, r]) => dentro(r as Rango, fn.loc));
    const b = Object.entries(datos.branchMap).filter(([, r]: any) => dentro(r.loc, fn.loc)).flatMap(([id]) => datos.b[id] as number[]);
    filas.push([nombre, s.filter(([id]) => datos.s[id] > 0).length, s.length, b.filter((n) => n > 0).length, b.length]);
  }
}

const suma = (i: number) => filas.reduce((a, f) => a + (f[i] as number), 0);
const ancho = Math.max(...filas.map((f) => f[0].length), 5);
console.log("\nCobertura de la lógica de cancelación (por función):");
console.log(`  ${"Función".padEnd(ancho)}  Sentencias  Ramas`);
for (const [n, s, st, b, bt] of filas) console.log(`  ${n.padEnd(ancho)}  ${`${s}/${st}`.padStart(10)}  ${`${b}/${bt}`.padStart(5)}`);
const [s, st, b, bt] = [suma(1), suma(2), suma(3), suma(4)];
const pct = (a: number, t: number) => `${Math.round((a / t) * 1000) / 10}%`;
console.log(`  ${"Total".padEnd(ancho)}  ${`${s}/${st}`.padStart(10)}  ${`${b}/${bt}`.padStart(5)}   →  sentencias ${pct(s, st)}, ramas ${pct(b, bt)}`);
fs.rmSync(informes, { recursive: true, force: true });
process.exitCode = s === st && b === bt ? 0 : 1;
