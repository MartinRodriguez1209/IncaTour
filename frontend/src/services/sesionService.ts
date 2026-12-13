import { useSyncExternalStore } from "react";

export type Rol = "ADMIN" | "CLIENTE" | "GUIA";

export type UsuarioSesion = {
    idusuario: number;
    email: string;
    nombre: string;
    apellido: string;
    rol: Rol;
};

const CLAVE_TOKEN = "incatour.token";
const CLAVE_USUARIO = "incatour.usuario";
const CLAVE_IDCLIENTE = "incatour.idcliente";
const EVENTO_SESION = "incatour:sesion";

export const RUTA_INICIO_POR_ROL: Record<Rol, string> = {
    ADMIN: "/",
    CLIENTE: "/catalogo",
    GUIA: "/guia",
};

const RUTAS_CLIENTE = new Set([
    "/catalogo",
    "/mis-reservas",
    "/cliente/reservas",
    "/mis-resenias",
    "/cliente/resenias",
    "/mi-cuenta",
    "/cliente/cuenta",
]);

export function esRolValido(rol: unknown): rol is Rol {
    return rol === "ADMIN" || rol === "CLIENTE" || rol === "GUIA";
}

export function rutaInicioPorRol(rol: Rol | undefined): string {
    return esRolValido(rol) ? RUTA_INICIO_POR_ROL[rol] : "/login";
}

function extraerPathname(destino: string): string {
    return destino.split(/[?#]/, 1)[0] || "/";
}

export function esRutaPermitidaParaRol(rol: Rol, destino: string): boolean {
    const ruta = extraerPathname(destino);
    switch (rol) {
        case "ADMIN":
            return ruta === "/" || ruta.startsWith("/gestion/");
        case "GUIA":
            return ruta === "/guia" || ruta.startsWith("/guia/");
        case "CLIENTE":
            return RUTAS_CLIENTE.has(ruta);
    }
}

export function resolverDestinoPorRol(rol: Rol, destino?: string | null): string {
    if (
        destino &&
        destino.startsWith("/") &&
        !destino.startsWith("//") &&
        esRutaPermitidaParaRol(rol, destino)
    ) {
        return destino;
    }
    return RUTA_INICIO_POR_ROL[rol];
}

function notificarCambioSesion(): void {
    if (typeof window !== "undefined") {
        window.dispatchEvent(new Event(EVENTO_SESION));
    }
}

function suscribirSesion(callback: () => void): () => void {
    if (typeof window === "undefined") return () => {};
    const manejarStorage = (e: StorageEvent) => {
        if (e.key === null || e.key === CLAVE_TOKEN || e.key === CLAVE_USUARIO) {
            callback();
        }
    };
    window.addEventListener("storage", manejarStorage);
    window.addEventListener(EVENTO_SESION, callback);
    return () => {
        window.removeEventListener("storage", manejarStorage);
        window.removeEventListener(EVENTO_SESION, callback);
    };
}

function leerSnapshotSesion(): string {
    if (typeof window === "undefined") return "";
    const token = localStorage.getItem(CLAVE_TOKEN) ?? "";
    const usuario = localStorage.getItem(CLAVE_USUARIO) ?? "";
    return `${token}\0${usuario}`;
}

export function obtenerToken(): string | null {
    return localStorage.getItem(CLAVE_TOKEN);
}

export function obtenerUsuario(): UsuarioSesion | null {
    const crudo = localStorage.getItem(CLAVE_USUARIO);
    if (!crudo) return null;
    try {
        const usuario = JSON.parse(crudo) as Partial<UsuarioSesion>;
        return esRolValido(usuario?.rol) ? (usuario as UsuarioSesion) : null;
    } catch {
        return null;
    }
}

export function useSesion(): { token: string | null; usuario: UsuarioSesion | null } {
    useSyncExternalStore(suscribirSesion, leerSnapshotSesion, () => "");
    const token = obtenerToken();
    const usuario = token ? obtenerUsuario() : null;
    return { token, usuario };
}

export function guardarSesion(token: string, usuario: UsuarioSesion): void {
    const usuarioPrevio = obtenerUsuario();
    if (usuarioPrevio && usuarioPrevio.idusuario !== usuario.idusuario) {
        localStorage.removeItem(CLAVE_IDCLIENTE);
    }
    localStorage.setItem(CLAVE_TOKEN, token);
    localStorage.setItem(CLAVE_USUARIO, JSON.stringify(usuario));
    notificarCambioSesion();
}

export function limpiarSesion(): void {
    localStorage.removeItem(CLAVE_TOKEN);
    localStorage.removeItem(CLAVE_USUARIO);
    localStorage.removeItem(CLAVE_IDCLIENTE);
    notificarCambioSesion();
}
