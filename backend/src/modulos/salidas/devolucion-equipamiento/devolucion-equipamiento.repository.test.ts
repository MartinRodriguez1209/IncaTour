import { describe, it, expect, vi, beforeEach } from "vitest";
import { DevolucionEquipamientoRepository } from "./devolucion-equipamiento.repository";

const { db, bloquearServicio } = vi.hoisted(() => ({
  db: {
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    registroAuditoria: { findFirst: vi.fn(), create: vi.fn() },
    servicioEquipamiento: { findUnique: vi.fn(), update: vi.fn() },
  },
  bloquearServicio: vi.fn(),
}));

vi.mock("../../../config/postgresDatabase", () => ({ db }));
vi.mock("../../../shared/ocupacion.repository", () => ({
  bloquearServicio,
  disponibles: vi.fn(),
}));

describe("DevolucionEquipamientoRepository.registrarDevolucion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.$transaction.mockImplementation(async (cb: (tx: typeof db) => Promise<unknown>) => cb(db));
    db.$queryRaw.mockResolvedValue([]);
    db.registroAuditoria.findFirst.mockResolvedValue(null);
    db.registroAuditoria.create.mockResolvedValue({ idcambio: 9 });
    bloquearServicio.mockResolvedValue(undefined);
  });

  it("acota cantidadTotal a 0 si la cantidad dañada supera el total vigente del equipamiento", async () => {
    db.servicioEquipamiento.findUnique.mockResolvedValue({ cantidadTotal: 2 });
    db.servicioEquipamiento.update.mockResolvedValue({ cantidadTotal: 0 });

    const r = await new DevolucionEquipamientoRepository().registrarDevolucion({
      idsalida: 10,
      usuarioAuditoria: "admin@incatour.com",
      items: [{ idservicio: 5, cantidadBuenEstado: 1, cantidadDaniada: 4 }],
      observacionesGenerales: null,
    });

    expect(bloquearServicio).toHaveBeenCalledWith(db, 5);
    expect(db.servicioEquipamiento.update).toHaveBeenCalledWith({
      where: { idservicio: 5 },
      data: { cantidadTotal: 0 },
    });
    expect(r.totalesActualizados).toEqual([{ idservicio: 5, nuevoTotal: 0 }]);
  });
});
