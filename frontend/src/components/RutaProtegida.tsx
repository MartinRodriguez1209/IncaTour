import { Navigate, Outlet, useLocation } from "react-router-dom";
import { rutaInicioPorRol, useSesion, type Rol } from "../services/sesionService";

type RutaProtegidaProps = {
    roles: Rol[];
    permitirSinSesion?: boolean;
};

function RutaProtegida({ roles, permitirSinSesion = false }: RutaProtegidaProps) {
    const ubicacion = useLocation();
    const { token, usuario } = useSesion();

    if (!token || !usuario) {
        if (permitirSinSesion) {
            return <Outlet />;
        }
        return (
            <Navigate
                to="/login"
                replace
                state={{ desde: `${ubicacion.pathname}${ubicacion.search}` }}
            />
        );
    }

    // Sesión de otro rol: al inicio de su rol (mandarlo a /login rebotaba sin fin con Login)
    if (!roles.includes(usuario.rol)) {
        return <Navigate to={rutaInicioPorRol(usuario.rol)} replace />;
    }

    return <Outlet />;
}

export function RutaSinSesion() {
    const { token, usuario } = useSesion();

    if (token && usuario) {
        return <Navigate to={rutaInicioPorRol(usuario.rol)} replace />;
    }

    return <Outlet />;
}

export default RutaProtegida;
