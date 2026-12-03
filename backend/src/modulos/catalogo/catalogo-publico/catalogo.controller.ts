import { Request, Response, NextFunction } from "express";
import { CatalogoService } from "./catalogo.service";
import { FiltrosCatalogo } from "./catalogo.repository";
import { FiltrosCatalogoDto } from "./catalogo.dto";
import { CustomError } from "../../../error/CustomError";

const catalogoService = new CatalogoService();

export class CatalogoController {
  
  // GET /api/catalogo (CU-26)
  consultarCatalogoPublico = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const [error, dto] = FiltrosCatalogoDto.create(req.query);
      if (error) throw CustomError.badRequest(error);
      const filtros: FiltrosCatalogo = {
        dificultad: dto!.dificultad as string | undefined,
        duracionDias: dto!.duracionDias,
        fechaDesde: dto!.fechaDesde,
        fechaHasta: dto!.fechaHasta,
      };

      const resultados = await catalogoService.consultarCatalogo(filtros);
      
      return res.json({
        mensaje: "Catálogo público consultado exitosamente",
        cantidad: resultados.length,
        data: resultados
      });
    } catch (error) {
      next(error);
    }
  };

  // GET /api/catalogo/:idpaquete/resenias?estrellas=1..5&pagina=n
  reseniasDePaquete = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const idpaquete = Number(req.params.idpaquete);
      const estrellas = req.query.estrellas === undefined ? undefined : Number(req.query.estrellas);
      const pagina = req.query.pagina === undefined ? 1 : Number(req.query.pagina);
      if (!Number.isInteger(idpaquete) || idpaquete < 1) throw CustomError.badRequest("idpaquete inválido.");
      if (estrellas !== undefined && (!Number.isInteger(estrellas) || estrellas < 1 || estrellas > 5)) {
        throw CustomError.badRequest("estrellas debe ser un entero entre 1 y 5.");
      }
      if (!Number.isInteger(pagina) || pagina < 1) throw CustomError.badRequest("pagina debe ser un entero positivo.");
      return res.json(await catalogoService.reseniasDePaquete(idpaquete, estrellas, pagina));
    } catch (error) {
      next(error);
    }
  };
}
