-- Reversa de 022_flujo_visita.sql — deshace SOLO lo que agregó esa migración.
-- Idempotente. ⚠ Borra RETSC_OP_MUEBLESPROM: si 024 ya se aplicó (FK desde
-- RETSC_EX_SPECIAL_DISPLAY/RETSC_OP_DISPLAY_PLAN), correr primero 024_exhibiciones_down.sql.

-- 1) Estado actual
SELECT DB_NAME() AS base, COL_LENGTH('dbo.RETSC_EX_SHELFPHOTO', 'tipo_captura') AS tipo_captura_existe,
       OBJECT_ID('dbo.RETSC_OP_MUEBLESPROM', 'U') AS muebles_object_id;
GO

-- 2) Quitar CHECK, default y columna
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_RETSC_EX_SHELFPHOTO_tipo_captura')
  ALTER TABLE dbo.RETSC_EX_SHELFPHOTO DROP CONSTRAINT CK_RETSC_EX_SHELFPHOTO_tipo_captura;
GO
IF EXISTS (SELECT 1 FROM sys.default_constraints WHERE name = 'DF_RETSC_EX_SHELFPHOTO_tipo_captura')
  ALTER TABLE dbo.RETSC_EX_SHELFPHOTO DROP CONSTRAINT DF_RETSC_EX_SHELFPHOTO_tipo_captura;
GO
IF COL_LENGTH('dbo.RETSC_EX_SHELFPHOTO', 'tipo_captura') IS NOT NULL
  ALTER TABLE dbo.RETSC_EX_SHELFPHOTO DROP COLUMN tipo_captura;
GO

-- 3) Quitar el catálogo (falla con claro error de FK si 024 sigue aplicada)
IF OBJECT_ID('dbo.RETSC_OP_MUEBLESPROM', 'U') IS NOT NULL
  DROP TABLE dbo.RETSC_OP_MUEBLESPROM;
GO
