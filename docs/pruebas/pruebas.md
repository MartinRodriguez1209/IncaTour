# Pruebas de caja negra y caja blanca

| Prueba | Qué se prueba | Técnica | Resultado |
|---|---|---|---|
| Caja negra | Pantalla de compra (CU-30) | Partición de equivalencia y valores límite | 29 de 29 casos correctos |
| Caja blanca | Cancelación de reserva (CU-32) | Caminos básicos (McCabe) | 37 de 37 casos correctos, 100% de sentencias y ramas |

Ejecutadas el 05/12/2026 sobre `main`.

---

# 1. Caja negra: pantalla de compra (CU-30)

**Por qué esta pantalla:** es la que más datos pide. Por cada pasajero: nombre, pasaporte, nacionalidad y vencimiento. Por el pago: número, titular, vencimiento y CVV. (El equipaje se pesa y cobra en persona, por lo que no forma parte de la compra online.)

**Técnicas:** partición de equivalencia (PE) y análisis de valores límite (VL). Los casos se diseñaron a partir de las reglas del caso de uso, sin mirar la implementación, y se ejecutan en Chrome sobre la app real, como lo haría un cliente.

## Cómo se ejecuta

1. Crear la base de demo, desde `backend`:

```bash
npm run demo
```

2. Levantar el back contra esa base, desde `backend`, en PowerShell:

```bash
$env:DB_NAME="incatour_demo"; $env:DATABASE_URL="postgresql://postgres:postgrespassword@localhost:5432/incatour_demo"; npx tsx src/app.ts
```

3. Levantar el front, desde `frontend`:

```bash
$env:VITE_USE_MOCKS="false"; npx vite --port 5191 --strictPort
```

4. Correr la prueba, desde `frontend`. Con `-- --headed` se ve el navegador trabajando, y con `$env:LENTO="400"` cada acción se frena para mostrarla en vivo:

```bash
npm run test:caja-negra
```

Si el back corre en otro puerto que el 3000, se indica con `$env:URL_API="http://localhost:<puerto>/api"`. Los casos válidos compran de verdad y consumen lugares de la salida con más cupo. Se necesita Google Chrome instalado.

## Clases de equivalencia

| Campo | Clases válidas | Clases inválidas | Límites |
|---|---|---|---|
| Nombre | Texto | Vacío, solo espacios | |
| Pasaporte | Texto único en la nómina | Vacío, repetido | |
| Nacionalidad | Texto | Vacía | |
| Vencimiento del pasaporte | Posterior al fin de la salida | Vacío, ya vencido, anterior o igual al fin | Fin − 1, fin, fin + 1 |
| Número de tarjeta | 15 o 16 dígitos, con o sin espacios | Vacío, con letras, otra longitud | 11, 14, 15, 16, 17 dígitos |
| Titular | Texto | Vacío | |
| Vencimiento de la tarjeta | MM/AA vigente | Sin barra, mes inexistente, vencida | Mes 13 |
| CVV | 3 o 4 dígitos | Con letras, menos de 3 | 2, 3, 4, 5 dígitos |
| Pago | Aprobado | Sin fondos, tarjeta robada, rechazo por CVV | |

## Casos

La columna "Dato probado" indica lo único que cambia: el resto de los campos lleva datos válidos.

| Caso | Técnica | Dato probado | Resultado esperado | Obtenido |
|---|---|---|---|---|
| CN-01 | PE | Nombre vacío | Completá el nombre y apellido | OK |
| CN-02 | VL | Nombre de solo espacios | Completá el nombre y apellido | OK |
| CN-03 | PE | Pasaporte vacío | Completá el número de pasaporte | OK |
| CN-04 | PE | Nacionalidad vacía | Completá la nacionalidad | OK |
| CN-05 | PE | Vencimiento vacío | Indicá el vencimiento | OK |
| CN-06 | PE | Pasaporte vencido (2020) | Tiene que vencer después del fin | OK |
| CN-07 | VL | Vence el día anterior al fin | Tiene que vencer después del fin | OK |
| CN-08 | VL | Vence el último día | Tiene que vencer después del fin | OK |
| CN-12 | PE | Tarjeta vacía | Número de tarjeta válido | OK |
| CN-13 | VL | Tarjeta de 11 dígitos | Número de tarjeta válido | OK |
| CN-14 | VL | Tarjeta de 14 dígitos | Pago rechazado: número inválido | OK |
| CN-15 | VL | Tarjeta de 17 dígitos | Pago rechazado: número inválido | OK |
| CN-16 | PE | Tarjeta con letras | Pago rechazado: número inválido | OK |
| CN-17 | PE | Titular vacío | Ingresá el nombre del titular | OK |
| CN-18 | PE | Vencimiento `1230` | Usá el formato MM/AA | OK |
| CN-19 | VL | Vencimiento `13/30` | Pago rechazado: vencimiento inválido | OK |
| CN-20 | PE | Vencimiento `01/20` | Pago rechazado: tarjeta vencida | OK |
| CN-21 | VL | CVV de 2 dígitos | Ingresá el código de seguridad | OK |
| CN-22 | VL | CVV de 5 dígitos | El campo no admite el quinto | OK |
| CN-23 | PE | CVV con letras | Pago rechazado: CVV inválido | OK |
| CN-24 | PE | Tarjeta terminada en 0000 | Pago rechazado: fondos insuficientes | OK |
| CN-25 | PE | Tarjeta terminada en 1111 | Pago rechazado | OK |
| CN-26 | PE | CVV 999 | Pago rechazado | OK |
| CN-27 | PE | Todos los datos válidos | Reserva confirmada | OK |
| CN-28 | VL | Vence el día siguiente al fin | Reserva confirmada | OK |
| CN-31 | VL | Tarjeta de 15 dígitos | Reserva confirmada | OK |
| CN-32 | VL | CVV de 4 dígitos | Reserva confirmada | OK |
| CN-33 | PE | Tarjeta con espacios | Reserva confirmada | OK |
| CN-34 | PE | Pasaporte repetido (otras mayúsculas) | Este pasaporte está repetido | OK |

## Resultado

**29 de 29 casos correctos** (se retiraron CN-09, CN-10, CN-11, CN-29 y CN-30 al eliminarse el cobro de equipaje online).

## Observaciones

- **Validación tardía:** con 12 a 14 o 17 dígitos, con letras, o con mes 13, la pantalla deja avanzar y el error recién llega desde la pasarela. Los datos no entran, pero el cliente espera el procesamiento para enterarse. Se podría validar antes en el formulario.
- **Pasaporte que vence el último día (CN-08):** se rechaza. La pantalla y el back aplican la misma regla: el pasaporte tiene que cubrir todo el viaje, incluido el último día.
- **CN-22:** en el primer diseño se esperaba un mensaje de error. El campo limita la entrada a 4 caracteres, así que se corrigió lo esperado.

---

# 2. Caja blanca: cancelación de reserva (CU-32)

**Por qué este código:** es el flujo con más decisiones encadenadas del sistema. El reintegro depende del rol, los permisos, el plazo y las bajas previas, y la cancelación mueve stock, plazas de hotel, permisos y solicitudes dentro de una transacción.

**Cómo se ejecuta**, desde `backend`:

```bash
npm run test:caja-blanca
```

Los casos están en `backend/src/modulos/reservas/gestion-reservas/cancelacion.caja-blanca.test.ts`. No necesitan base de datos: la transacción se simula.

## Técnica

Prueba de caminos básicos (McCabe). La complejidad ciclomática se calcula como `V(G) = condiciones simples + 1`, y se diseña al menos un caso por camino independiente. Además se prueban los límites de cada comparación.

| Función | Archivo | Condiciones | V(G) |
|---|---|---|---|
| `calcularReintegro` | `reintegro.ts` | 4 | **5** |
| `verificarAcceso` | `gestion-reserva.service.ts` | 3 | **4** |
| `evaluarCancelacion` | `gestion-reserva.service.ts` | 8 | **9** |
| `confirmarCancelacion` | `gestion-reserva.service.ts` | 3 | **4** |
| `cancelarReserva` | `gestion-reserva.repository.ts` | 15 | **16** |

## Grafo de `calcularReintegro`

```mermaid
flowchart TD
    A([Inicio]) --> B{rol ADMIN?}
    B -- sí --> R1[100%]
    B -- no --> C{permisos emitidos?}
    C -- sí --> R2[$0]
    C -- no --> D{paquete con plazo?}
    D -- no --> R3[100%]
    D -- sí --> E{faltan menos días que el plazo?}
    E -- sí --> R4[$0]
    E -- no --> R5[100%]
```

| Caso | Camino | Entrada | Resultado esperado |
|---|---|---|---|
| R1 | B sí | Administrador con permisos emitidos | 100% |
| R2 | B no, C sí | Cliente con permisos emitidos | $0 |
| R3 | B no, C no, D no | Paquete sin plazo, salida mañana | 100% |
| R4 | D sí, E sí | Faltan 14 días, plazo 15 (límite) | $0 |
| R5 | D sí, E no | Faltan 15 días, plazo 15 (límite) | 100% |

## Caminos de `evaluarCancelacion` y `verificarAcceso`

| Caso | Condición recorrida | Resultado esperado |
|---|---|---|
| E1 | Reserva inexistente | 404 |
| E2 | Cliente que no es titular | 403 |
| E3 | Rol que no es cliente ni administrador | 403 |
| E4 | Reserva que no está Confirmada | 400 |
| E5 | La salida empieza hoy (límite) | 400 |
| E6 | Salida futura en EN_CURSO, FINALIZADA o CANCELADA (3 casos) | 400 |
| E7 | A la venta y sin permisos | Los lugares vuelven a la venta |
| E8 | Permiso emitido | No vuelven, hay advertencia y $0 |
| E9 | Permiso en otro estado | No cuenta como emitido |
| E10 | Salida CERRADA sin permisos | No vuelven a la venta |
| E11 | Reserva con bajas de pasajeros previas | Reintegra el saldo neto, con tope en el precio de los que siguen |

## Caminos de `confirmarCancelacion`

| Caso | Camino | Resultado esperado |
|---|---|---|
| C1 | Sin cambios en el medio | Cancela y avisa al titular |
| C2 | Cambió una vez | Recalcula y cancela |
| C3 | Cambió dos veces | 409 |
| C4 | Otro pedido canceló antes | 409 y sin aviso |
| C5 | Falla el mail | La cancelación queda firme |
| C6 | Cancela el administrador | Reintegro 100% |
| C7 | Solicitud de hotel confirmada | El alojamiento no se trata como stock y se marca la solicitud aceptada |
| C8 | Sin hotel asignado (paquete sin noches) | No hay plazas que devolver |

## Caminos de `cancelarReserva`

| Caso | Situación | Resultado esperado |
|---|---|---|
| P1 | Aparecieron permisos desde el cálculo | `CAMBIO`, no toca nada |
| P2 | La salida dejó de estar a la venta | `CAMBIO` |
| P3 | La reserva ya no está Confirmada | `null`, sin reembolso |
| P4 | A la venta, alojamiento por solicitud pendiente | Repone lugares, no plazas |
| P5 | A la venta, alojamiento por stock | Repone lugares y plazas |
| P6 | Permisos emitidos, alojamiento por stock | Permisos en Perdido, repone solo plazas |
| P7 | Permisos emitidos, alojamiento por solicitud | No repone nada |
| P8 | Salida cerrada, alojamiento por stock | Las plazas vuelven al hotel |
| P9 | Salida cerrada, alojamiento por solicitud | No toca la ocupación del hotel |
| P10 | Solicitud aceptada por un hotel garantizado | El hotel recupera las plazas del grupo |
| P11 | Solicitud aceptada sin hotel en la reserva | No toca la ocupación |

`cancelarReserva` tiene V(G) 16 y se recorre con 11 casos porque V(G) es una cota máxima: varias condiciones dependen de las mismas variables (`reponerLugares` y `reponerPlazas`, por ejemplo), así que no todas las combinaciones son posibles. Lo que se exige es cubrir todas las ramas.

## Resultado

**37 de 37 casos correctos.** Cobertura de la lógica de cancelación: 77 de 77 sentencias y 75 de 75 ramas (100%).

| Función | Sentencias | Ramas |
|---|---|---|
| `calcularReintegro` | 11/11 | 8/8 |
| `solicitarCancelacion` y `confirmarCancelacion` | 14/14 | 8/8 |
| `cancelar` y `evaluarCancelacion` | 23/23 | 19/19 |
| `verificarAcceso` | 5/5 | 6/6 |
| `cancelarReserva` | 24/24 | 34/34 |

El comando informa porcentajes más bajos por archivo porque esos archivos también tienen la consulta de reservas (CU-31) y la baja de un pasajero, que no son parte de esta prueba.

## Qué aportó

La medición detectó tres huecos, y en los tres casos la lógica era correcta:

- Ningún test pasaba una reserva con solicitud confirmada, así que esa condición de `alojamientoPorStock` nunca se evaluaba. Se agregó C7.
- La devolución de plazas al hotel garantizado que acepta una solicitud (CAT-32) no tenía caso. Se agregaron P10 y P11.
- El cálculo del reintegro después de bajas de pasajeros previas no tenía caso. Se agregó E11.

`findParaCancelacion` queda sin cubrir aquí porque solo es una consulta a la base. Se ejercita en `npm run test:integral`.
