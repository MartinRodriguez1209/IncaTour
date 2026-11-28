# IncaTour

Sistema de gestión de una agencia de trekking del Camino del Inca: arma la oferta de paquetes, crea y vende las salidas, las prepara (hotel, transporte, personal, equipo y permisos del parque) y las acompaña en la montaña hasta que terminan.

Proyecto académico de un equipo de 5 integrantes, con una agencia ficticia y pensado como si fuera a producción. Todo corre en local.

---

## Qué hace

**Administrador**
- Circuitos con sus etapas y paquetes con servicios, noches, tarifas por temporada y política de cancelación.
- Alta de salidas en un asistente:
  - reserva hotel, transporte, guías y porteadores libres en esas fechas;
  - pide el cupo a la autoridad del parque (simulada).
- Venta abierta hasta un corte por fecha. Cada compra descuenta el equipo según la regla del paquete, y si algo falta aparece una alerta.
- Confirmar la salida después del corte: libera lo que sobra y emite los permisos de pasajeros y personal.
- Solicitudes a hoteles "a solicitud", proveedores, personal y cuentas de guía.
- Reportes de ventas, ocupación, cancelaciones, solicitudes y calidad, con descarga en PDF.

**Cliente**
- Catálogo con fechas, precio y hasta cuándo está abierta la venta.
- Compra para varios pasajeros, con comprobante en PDF y mail de confirmación.
- Mis reservas, cancelación con reintegro según la política del paquete, y reseñas.

**Guía**
- Portal para iniciar la salida, informar avances por etapa e incidentes.
- Funciona sin señal: lo que se carga se guarda y se envía al volver, sin duplicarse.

---

## Tecnologías

| Capa | Tecnologías |
| :--- | :--- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, React Router, TanStack Query, React Hook Form + Zod, MSW (mocks) |
| Backend | Node.js, Express 5, TypeScript, Prisma 5, JWT, bcrypt, Nodemailer, Swagger |
| Base de datos | PostgreSQL 16 (Docker Compose) |
| Pruebas | Vitest (unitarias), pruebas integrales y de humo contra la API real, Playwright (caja negra) |

El front habla con el back por REST/JSON: Vite redirige `/api` a `localhost:3000` y las rutas protegidas usan un token JWT. El back accede a PostgreSQL con Prisma.

---

## Puesta en marcha

Requisitos: [Node.js](https://nodejs.org/) 20.19 o superior, [Docker Desktop](https://www.docker.com/) y Git.

### 1. Clonar e instalar
```bash
git clone https://github.com/MartinRodriguez1209/IncaTour.git
cd IncaTour

npm install
cd backend && npm install && cd ..
cd frontend && npm install && cd ..
```

### 2. Configurar el entorno
Los `.env` no están en el repo: se crean desde las plantillas.
```bash
cp backend/.env.example backend/.env           # cambiar JWT_SEED por una clave propia
cp frontend/.env.example frontend/.env.local   # VITE_USE_MOCKS=false para usar el back real
```

### 3. Levantar la base y cargar datos
```bash
docker compose up -d          # PostgreSQL en :5432 y Mailpit en :8025

cd backend
npx prisma migrate dev        # crea las tablas
npm run db:seed               # datos mínimos
# o, en vez del seed: npm run demo  -> base de demo completa en incatour_demo
cd ..
```

### 4. Arrancar
```bash
npm run dev    # back y front juntos
```

| Servicio | URL |
| :--- | :--- |
| Aplicación | http://localhost:5173 |
| API | http://localhost:3000/api |
| Documentación de la API (Swagger) | http://localhost:3000/api-docs |
| Mails enviados (Mailpit) | http://localhost:8025 |

**Usuarios de prueba** (solo para el entorno local):
- **Administrador:** `admin@incatour.com` / `AdminIncaTour123`
- **Cliente:** `juan@test.com` / `cliente123`
- **Guía:** `carlos.guia@incatour.com` / `guia12345`

---

## Comandos útiles

| Acción | Comando |
| :--- | :--- |
| Solo backend / solo frontend | `npm run dev:backend` / `npm run dev:frontend` |
| Tests unitarios del back | `cd backend && npm test` |
| Pruebas integrales (base propia) | `cd backend && npm run test:integral` |
| Prueba de humo (base propia) | `cd backend && npm run test:humo` |
| Pruebas de caja negra (Playwright) | `cd frontend && npm run test:caja-negra` |
| Regenerar la base de demo | `cd backend && npm run demo` |
| Apagar la base | `docker compose down` |
| Reiniciar la base borrando datos | `docker compose down -v && docker compose up -d` |

Las pruebas integrales y la de humo crean su propia base, así que no tocan los datos de desarrollo.

---

## Estructura

```text
IncaTour/
├── backend/        # API REST: módulos por dominio, Prisma, scripts de demo y pruebas
├── frontend/       # Aplicación web: gestión, catálogo del cliente y portal del guía
├── docs/           # Diseño (tareas y flujos, identidad, wireframes) y planes de cambios
├── presentacion/   # Guía y scripts para preparar la demo en otra PC
└── docker-compose.yml
```

## Mi participación

Fue un trabajo en equipo de 5 personas. Yo escribí cerca de dos tercios de los commits (sep–nov 2026), repartidos entre back, front, pruebas y documentación:

- **Backend.** La lógica de las salidas, que es la parte central del sistema:
  - alta con asignación de hotel, transporte y personal libres por fecha;
  - stock de equipo por día y cupo de la autoridad del parque;
  - venta abierta hasta un corte, y confirmación con emisión de permisos.
  
  También trabajé en reservas, el portal del guía, catálogo, cuentas, proveedores y reportes, y en las migraciones de Prisma.
- **Frontend.** Buena parte de las pantallas de gestión: asistente de salidas, salidas, ocupación de servicios e inicio. También partes del catálogo y de Mis reservas del cliente, y del portal del guía.
- **Pruebas.** Tests unitarios del back, la suite integral y la prueba de humo contra la API real, una prueba de concurrencia y la de caja negra con Playwright.
- **Diseño y documentación.**
  - wireframes, identidad visual y sistema de diseño;
  - contrato de la API y planes de cambios;
  - la base de demo y la preparación de la presentación.

El resto del equipo armó otras pantallas del front, partes del back y la documentación de la cátedra, y revisamos los cambios entre todos con pull requests. Durante el desarrollo usé IA (Claude Code) como asistente para implementar, probar y revisar.

---

## Documentación
- [Guía del backend](./backend/README.md)
- [Contrato de la API](./backend/docs/CONTRATO_API.md)
- [Guía del frontend](./frontend/README.md)
- [Datos de la demo](./presentacion/datos-demo.md)
