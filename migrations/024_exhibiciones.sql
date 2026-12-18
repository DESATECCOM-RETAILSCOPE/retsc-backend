-- Encargo "Visita, precios y actividades promocionales" v4 · Migración 024 — exhibiciones.
-- Requiere 022 (RETSC_OP_MUEBLESPROM).
--
-- Qué cambia (no se borra ninguna columna, FK ni dato):
--   · RETSC_EX_SPECIAL_DISPLAY: agrega mueble_codigo varchar(20) NOT NULL (FK a
--     RETSC_OP_MUEBLESPROM) y pasa display_type_id de NOT NULL a NULL.
--   · RETSC_OP_DISPLAY_PLAN: agrega mueble_codigo varchar(20) NOT NULL (sin FK, como el anexo)
--     y pasa display_type_id a NULL.
--   ⚠ mueble_codigo es NOT NULL sin default: si SPECIAL_DISPLAY o DISPLAY_PLAN tienen filas, el
--     script se DETIENE (THROW) antes de cada ALTER y el runner hace ROLLBACK.
--   · RETSC_EX_SHELFPHOTO: agrega display_photo_order (1 = mueble completo, 2+ = secciones).
--     Display_id ya existe con su FK: no se toca.
--
-- NOTA: display_type_id se mantiene por compatibilidad (y su FK en SPECIAL_DISPLAY); la versión 4
-- usa mueble_codigo. Pasa a NULL para poder crear una exhibición solo con mueble_codigo.
-- Idempotente. Sin USE. Reversa: 024_exhibiciones_down.sql.
-- NOTA: el primer lote es solo lectura (scripts/correr-migracion.js lo corre como dry-run).

-- 1) Estado actual (evidencia "antes")
SELECT DB_NAME() AS base,
       OBJECT_ID('dbo.RETSC_OP_MUEBLESPROM', 'U') AS muebles_object_id,
       (SELECT COUNT(*) FROM dbo.RETSC_EX_SPECIAL_DISPLAY) AS special_display_filas,
       (SELECT COUNT(*) FROM dbo.RETSC_OP_DISPLAY_PLAN)    AS display_plan_filas,
       (SELECT COUNT(*) FROM dbo.RETSC_EX_SHELFPHOTO)      AS shelfphoto_filas;
GO

-- 2) Prerrequisito: 022 aplicada
IF OBJECT_ID('dbo.RETSC_OP_MUEBLESPROM', 'U') IS NULL
  THROW 50024, 'Falta RETSC_OP_MUEBLESPROM: aplicar 022_flujo_visita.sql antes de 024.', 1;
GO

-- 3a) Guarda: SPECIAL_DISPLAY debe estar vacía para agregar mueble_codigo NOT NULL
IF COL_LENGTH('dbo.RETSC_EX_SPECIAL_DISPLAY', 'mueble_codigo') IS NULL
   AND EXISTS (SELECT 1 FROM dbo.RETSC_EX_SPECIAL_DISPLAY)
  THROW 50026, 'RETSC_EX_SPECIAL_DISPLAY tiene filas: no se puede agregar mueble_codigo NOT NULL sin default. Migracion detenida, no se aplico nada.', 1;
GO

-- 3) RETSC_EX_SPECIAL_DISPLAY.mueble_codigo (ALTER ADD)
IF COL_LENGTH('dbo.RETSC_EX_SPECIAL_DISPLAY', 'mueble_codigo') IS NULL
  ALTER TABLE dbo.RETSC_EX_SPECIAL_DISPLAY ADD mueble_codigo varchar(20) NOT NULL;
GO

-- 4) FK con nombre (lote aparte: la columna debe existir al compilar)
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_SPECIAL_DISPLAY_MUEBLE')
  ALTER TABLE dbo.RETSC_EX_SPECIAL_DISPLAY
    ADD CONSTRAINT FK_SPECIAL_DISPLAY_MUEBLE FOREIGN KEY (mueble_codigo)
        REFERENCES dbo.RETSC_OP_MUEBLESPROM (codigo);
GO

-- 5) RETSC_EX_SPECIAL_DISPLAY.display_type_id → NULL (ALTER a NULL; su FK no se toca)
IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.RETSC_EX_SPECIAL_DISPLAY')
           AND name = 'display_type_id' AND is_nullable = 0)
  ALTER TABLE dbo.RETSC_EX_SPECIAL_DISPLAY ALTER COLUMN display_type_id int NULL;
GO

-- 6a) Guarda: DISPLAY_PLAN debe estar vacía para agregar mueble_codigo NOT NULL
IF COL_LENGTH('dbo.RETSC_OP_DISPLAY_PLAN', 'mueble_codigo') IS NULL
   AND EXISTS (SELECT 1 FROM dbo.RETSC_OP_DISPLAY_PLAN)
  THROW 50027, 'RETSC_OP_DISPLAY_PLAN tiene filas: no se puede agregar mueble_codigo NOT NULL sin default. Migracion detenida, no se aplico nada.', 1;
GO

-- 6) RETSC_OP_DISPLAY_PLAN.mueble_codigo (ALTER ADD; sin FK, como el anexo)
IF COL_LENGTH('dbo.RETSC_OP_DISPLAY_PLAN', 'mueble_codigo') IS NULL
  ALTER TABLE dbo.RETSC_OP_DISPLAY_PLAN ADD mueble_codigo varchar(20) NOT NULL;
GO

-- 7) RETSC_OP_DISPLAY_PLAN.display_type_id → NULL
IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.RETSC_OP_DISPLAY_PLAN')
           AND name = 'display_type_id' AND is_nullable = 0)
  ALTER TABLE dbo.RETSC_OP_DISPLAY_PLAN ALTER COLUMN display_type_id int NULL;
GO

-- 8) RETSC_EX_SHELFPHOTO.display_photo_order (ALTER ADD)
IF COL_LENGTH('dbo.RETSC_EX_SHELFPHOTO', 'display_photo_order') IS NULL
  ALTER TABLE dbo.RETSC_EX_SHELFPHOTO ADD display_photo_order int NULL;
GO

-- 9) Validar (evidencia "después")
SELECT OBJECT_NAME(object_id) AS tabla, name AS columna, is_nullable
FROM sys.columns
WHERE (object_id = OBJECT_ID('dbo.RETSC_EX_SPECIAL_DISPLAY') AND name IN ('mueble_codigo', 'display_type_id'))
   OR (object_id = OBJECT_ID('dbo.RETSC_OP_DISPLAY_PLAN')    AND name IN ('mueble_codigo', 'display_type_id'))
   OR (object_id = OBJECT_ID('dbo.RETSC_EX_SHELFPHOTO')      AND name = 'display_photo_order');
GO
