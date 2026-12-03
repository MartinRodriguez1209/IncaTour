import { Star } from "lucide-react";

/** Cinco estrellas con las primeras `valor` llenas (redondeado) */
function Estrellas({ valor, tamano = "size-3.5" }: { valor: number; tamano?: string }) {
    return (
        <span className="inline-flex" role="img" aria-label={`${valor} de 5 estrellas`}>
            {[1, 2, 3, 4, 5].map((n) => (
                <Star
                    key={n}
                    aria-hidden
                    className={`${tamano} ${n <= Math.round(valor) ? "fill-amber-400 text-amber-400" : "text-borde"}`}
                />
            ))}
        </span>
    );
}

export default Estrellas;
