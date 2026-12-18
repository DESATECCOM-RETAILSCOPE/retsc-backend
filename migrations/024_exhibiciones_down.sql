-- Reversa de 024_exhibiciones.sql — deshace SOLO lo que agregó esa migración. Idempotente.
-- ⚠ Devolver display_type_id a NOT NULL solo es posible si ninguna fila tiene NULL ahí; si las
--   hay (exhibiciones creadas solo con mueble_codigo), el script se detiene con un error claro.
--   Quitar mueble_codigo (NOT NULL en el anexo) descarta ese dato en las filas que existan.

-- 1) Estado actual
SELECT DB_NAME() AS base,
       (SELECT COUNT(*) FROM dbo.RETSC_EX_SPECIAL_DISPLAY WHERE display_type_id IS NULL) AS special_display_sin_tipo,
       (SELECT COUNT(*) FROM dbo.RETSC_OP_DISPLAY_PLAN    WHERE display_type_id IS NULL) AS display_plan_sin_tipo;
GO

-- 2) Guarda
IF EXISTS (SELECT 1 FROM dbo.RETSC_EX_SPECIAL_DISPLAY WHERE display_type_id IS NULL)
   OR EXISTS (SELECT 1 FROM dbo.RETSC_OP_DISPLAY_PLAN WHERE display_type_id IS NULL)
  THROW 50025, 'Hay filas con display_type_id NULL: no se puede restaurar NOT NULL. Reversa detenida.', 1;
GO

-- 3) SHELFPHOTO
IF COL_LENGTH('dbo.RETSC_EX_SHELFPHOTO', 'display_photo_order') IS NOT NULL
  ALTER TABLE dbo.RETSC_EX_SHELFPHOTO DROP COLUMN display_photo_order;
GO

-- 4) DISPLAY_PLAN
IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.RETSC_OP_DISPLAY_PLAN') AND name = 'display_type_id' AND is_nullable = 1)
  ALTER TABLE dbo.RETSC_OP_DISPLAY_PLAN ALTER COLUMN display_type_id int NOT NULL;
GO
IF COL_LENGTH('dbo.RETSC_OP_DISPLAY_PLAN', 'mueble_codigo') IS NOT NULL
  ALTER TABLE dbo.RETSC_OP_DISPLAY_PLAN DROP COLUMN mueble_codigo;
GO

-- 5) SPECIAL_DISPLAY
IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.RETSC_EX_SPECIAL_DISPLAY') AND name = 'display_type_id' AND is_nullable = 1)
  ALTER TABLE dbo.RETSC_EX_SPECIAL_DISPLAY ALTER COLUMN display_type_id int NOT NULL;
GO
IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_SPECIAL_DISPLAY_MUEBLE')
  ALTER TABLE dbo.RETSC_EX_SPECIAL_DISPLAY DROP CONSTRAINT FK_SPECIAL_DISPLAY_MUEBLE;
GO
IF COL_LENGTH('dbo.RETSC_EX_SPECIAL_DISPLAY', 'mueble_codigo') IS NOT NULL
  ALTER TABLE dbo.RETSC_EX_SPECIAL_DISPLAY DROP COLUMN mueble_codigo;
GO
