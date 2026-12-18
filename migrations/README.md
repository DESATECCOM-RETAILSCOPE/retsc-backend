# Migraciones

Las aplica el equipo con `node scripts/correr-migracion.js migrations/NNN_x.sql --aplicar --base=<SQL_DATABASE>`
(una transacción, rollback si falla) o desde SSMS. Cada una es idempotente y tiene su reversa `_down.sql`
cuando se indica. La base no tiene tabla de control de migraciones: este README es el registro.
Confirmar la base por `SELECT DB_NAME()`, no por el nombre del servidor (QA vive en `sql-rscope-prod`).

## Encargo "Visita, precios y actividades promocionales" v4

| N.º | Archivo | Fecha | Qué hace | Estado |
|---|---|---|---|---|
| 022 | `022_flujo_visita.sql` (+ `_down`) | 2026-12-17 | `RETSC_EX_SHELFPHOTO.tipo_captura` (default `GONDOLA_AUDITOR` + CHECK); crea `RETSC_OP_MUEBLESPROM` con 7 muebles | pendiente en QA |
| 023 | `023_precios.sql` (+ `_down`) | 2026-12-17 | Crea `RETSC_OP_CATEGORY_PRICE_RANGE` y `RETSC_QA_OCR_REVIEW`; agrega columnas a `RETSC_EX_PRICE_OBSERVATION`; índice único en `RETSC_EX_SHELF_SIGNAL`; defaults y 14 palabras en `RETSC_OP_PROMO_KEYWORDS`; config `PRECIO_DESVIO_MAX`, `BORDE_MARGEN` | pendiente en QA |
| 024 | `024_exhibiciones.sql` (+ `_down`) | 2026-12-17 | `mueble_codigo` en `RETSC_EX_SPECIAL_DISPLAY` (FK) y `RETSC_OP_DISPLAY_PLAN`; `display_type_id` pasa a NULL en ambas; `RETSC_EX_SHELFPHOTO.display_photo_order` | pendiente en QA |

Migraciones 003–021: ver historial en `CLAUDE.md`; no se registraron aquí.
