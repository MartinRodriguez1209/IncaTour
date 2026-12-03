import { describe, it, expect, vi, beforeEach } from "vitest";
import { CatalogoService, paginarResenias, resumirResenias } from "./catalogo.service";

const { repo } = vi.hoisted(() => ({
  repo: {
    buscarPaquetesActivos: vi.fn(),
    buscarResenias: vi.fn().mockResolvedValue([]),
  },
}));
vi.mock("./catalogo.repository", () => ({ CatalogoRepository: class { constructor() { return repo; } } }));

const paqueteMock = (overrides: Record<string, any> = {}) => ({
  idpaquete: 1,
  nroPaquete: "PKG-0001",
  nombrePaquete: "Inca Clásico",
  tipoGarantia: "POR_CATEGORIA",
  categoriaGarantizada: "3 estrellas",
  localidadGarantizada: "Cusco",
  tipoHabitacionGarantizada: "Doble",
  nochesPrevias: 1,
  nochesPosteriores: 1,
  condiciones: "Condiciones test",
  diasDisponibles: "Todos los días",
  circuito: {
    idcircuito: 1,
    nombreCircuito: "Camino Inca Clásico",
    duracionDias: 4,
    dificultad: "Media",
    etapas: [
      { numeroOrden: 1, puntoInicio: "Km 82", puntoFin: "Wayllabamba", campamentoPrevisto: "Camp 1" },
    ],
  },
  tarifas: [
    {
      monto: 800,
      moneda: "USD",
      temporada: {
        idtemporada: 1,
        nombre: "Alta Enero",
        estado: "ACTIVO",
        fechaInicio: new Date("2030-01-01T00:00:00Z"),
        fechaFin: new Date("2030-01-31T23:59:59Z"),
      },
    },
  ],
  servicios: [],
  garantiasEstablecimiento: [],
  salidas: [
    {
      idsalida: 10,
      nroSalida: "SAL-0010",
      fechaInicio: new Date("2030-01-15T08:00:00Z"),
      fechaFin: new Date("2030-01-19T18:00:00Z"),
      estado: "PUBLICADA",
      stockLocal: 10,
      tamanoMaximo: 16,
      diasCierreVenta: 2,
    },
    {
      idsalida: 11,
      nroSalida: "SAL-0011",
      fechaInicio: new Date("2030-07-15T08:00:00Z"), // Fuera de la temporada de enero
      fechaFin: new Date("2030-07-19T18:00:00Z"),
      estado: "PUBLICADA",
      stockLocal: 12,
      tamanoMaximo: 16,
      diasCierreVenta: 2,
    },
  ],
  ...overrides,
});

describe("CatalogoService (CU-26)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("no ofrece tarifas de temporadas vencidas, aunque sigan activas", async () => {
    const vencida = { monto: 500, moneda: "USD", temporada: { idtemporada: 2, nombre: "Baja 2020", estado: "ACTIVO", fechaInicio: new Date("2020-01-01"), fechaFin: new Date("2020-03-31") } };
    repo.buscarPaquetesActivos.mockResolvedValue([paqueteMock({ tarifas: [...paqueteMock().tarifas, vencida] })]);

    const [paquete] = await new CatalogoService().consultarCatalogo();

    expect(paquete!.precios.map((t) => t.temporada)).toEqual(["Alta Enero"]);
  });

  it("CAT-07: marca precioPersona como null si ninguna temporada activa cubre la fecha de la salida", async () => {
    repo.buscarPaquetesActivos.mockResolvedValue([paqueteMock()]);

    const resultado = await new CatalogoService().consultarCatalogo();
    expect(resultado).toHaveLength(1);

    const salidas = resultado[0]!.salidasDisponibles!;
    expect(salidas).toHaveLength(2);

    // Salida en enero: tiene tarifa de Alta Enero
    const salidaEnero = salidas.find((s) => s.idsalida === 10);
    expect(salidaEnero).toMatchObject({
      precioPersona: 800,
      moneda: "USD",
      temporadaNombre: "Alta Enero",
    });

    // Salida en julio: no tiene temporada que cubra julio -> precioPersona null, no 800 ni 0
    const salidaJulio = salidas.find((s) => s.idsalida === 11);
    expect(salidaJulio).toMatchObject({
      precioPersona: null,
      moneda: null,
      temporadaNombre: null,
    });
  });

  it("B2 y B9: Sale desde, el incluye por tipo con el horario del tren, y venta y reintegro de cada salida", async () => {
    const servicio = (nombreServicio: string, sub: Record<string, unknown>) => ({ servicio: { nombreServicio, estado: "ACTIVO", ...sub } });
    repo.buscarPaquetesActivos.mockResolvedValue([
      paqueteMock({
        diasMinimosReintegro: 15,
        servicios: [
          servicio("Carpas", { equipamiento: {} }),
          servicio("Expedition", { tren: { horarioSalida: "06:10", horarioLlegada: "07:45" } }),
          servicio("Hotel viejo", { alojamiento: {} }), // los paquetes viejos podían tener el hotel como servicio
          servicio("Bus", { transporte: { capacidadVehiculo: 20, pesoEquipajeIncluido: 15, costoPorKgExcedente: 2.5 } }),
        ],
      }),
    ]);

    const [paquete] = await new CatalogoService().consultarCatalogo();

    expect(paquete).toMatchObject({ saleDesde: "Cusco", serviciosIncluidos: ["Bus", "Expedition (sale 06:10, llega 07:45)", "Carpas"], equipaje: { kgIncluidos: 15, costoPorKgExcedente: 2.5 } });
    expect(paquete!.salidasDisponibles[0]).toMatchObject({ ventaAbierta: true, ultimoDiaVenta: "2030-01-12", fechaLimiteReintegro: "2029-12-31" });
  });

  it("CAT-13: pasa los filtros recibidos al repositorio", async () => {
    repo.buscarPaquetesActivos.mockResolvedValue([]);

    const filtros = { dificultad: "Alta", duracionDias: 4, fechaDesde: "2030-01-01" };
    await new CatalogoService().consultarCatalogo(filtros);

    expect(repo.buscarPaquetesActivos).toHaveBeenCalledWith(filtros);
  });
});

describe("resumirResenias (catálogo)", () => {
  const r = (valoracion: number, comentario: string | null, dia: number) => ({
    valoracion, comentario, fechaEnvio: new Date(Date.UTC(2026, 10, dia)), cliente: { usuario: { nombre: "Ana", apellido: "Pérez" } },
  });

  it("con menos de 3 reseñas no hay promedio, pero sí la cantidad y los comentarios", () => {
    expect(resumirResenias([r(5, "Muy bueno", 2), r(4, null, 1)])).toEqual({
      promedio: null, cantidad: 2, ultimas: [{ valoracion: 5, comentario: "Muy bueno", fecha: "2026-11-02T00:00:00.000Z", autor: "Ana P." }],
    });
  });

  it("promedio con un decimal y solo las 3 últimas con comentario", () => {
    const res = resumirResenias([r(5, "a", 5), r(4, " ", 4), r(4, "b", 3), r(3, "c", 2), r(5, "d", 1)]);
    expect(res.promedio).toBe(4.2);
    expect(res.ultimas.map((u) => u.comentario)).toEqual(["a", "b", "c"]);
  });
});

describe("paginarResenias", () => {
  const r = (valoracion: number, dia: number) => ({
    valoracion, comentario: null, fechaEnvio: new Date(Date.UTC(2026, 10, dia)), cliente: { usuario: { nombre: "Ana", apellido: "Pérez" } },
  });
  const filas = [r(5, 9), r(5, 8), r(4, 7), r(1, 6)];

  it("cuenta por estrella sobre todas y filtra la lista", () => {
    const res = paginarResenias(filas, 5, 1);
    expect(res.resumen.porEstrella).toEqual({ 5: 2, 4: 1, 3: 0, 2: 0, 1: 1 });
    expect(res.resumen.promedio).toBe(3.8);
    expect(res.total).toBe(2);
    expect(res.data.map((d) => d.valoracion)).toEqual([5, 5]);
  });

  it("sin filtro pagina de a 10", () => {
    const muchas = Array.from({ length: 12 }, (_, i) => r(4, i + 1));
    expect(paginarResenias(muchas, undefined, 2).data).toHaveLength(2);
  });
});
