-- Encargo "Visita, precios y actividades promocionales" v4 · Migración 022 — flujo de visita.
--
-- Qué agrega (solo agrega: no modifica ni borra datos existentes):
--   · RETSC_EX_SHELFPHOTO.tipo_captura varchar(20) NOT NULL DEFAULT 'GONDOLA_AUDITOR', con
--     CHECK (GONDOLA_AUDITOR | GONDOLA_LIBRE | PRECIOS | ACTIVIDAD). Las fotos existentes
--     quedan como GONDOLA_AUDITOR por el default.
--   · Tabla RETSC_OP_MUEBLESPROM (catálogo de muebles promocionales) con 7 filas.
--
-- Idempotente: se puede correr más de una vez. Sin USE: corre sobre la base a la que apunte la
-- conexión (scripts/correr-migracion.js muestra la base antes de aplicar; o seleccionarla en
-- SSMS). Reversa: 022_flujo_visita_down.sql.
-- NOTA: el primer lote es solo lectura a propósito — scripts/correr-migracion.js lo ejecuta
-- como "paso 0" en el dry-run.

-- 1) Estado actual (evidencia "antes")
SELECT DB_NAME() AS base,
       (SELECT COUNT(*) FROM dbo.RETSC_EX_SHELFPHOTO) AS shelfphoto_filas,
       COL_LENGTH('dbo.RETSC_EX_SHELFPHOTO', 'tipo_captura') AS tipo_captura_existe,
       OBJECT_ID('dbo.RETSC_OP_MUEBLESPROM', 'U') AS muebles_object_id;
GO

-- 2) RETSC_EX_SHELFPHOTO.tipo_captura (ALTER ADD con default nombrado)
IF COL_LENGTH('dbo.RETSC_EX_SHELFPHOTO', 'tipo_captura') IS NULL
  ALTER TABLE dbo.RETSC_EX_SHELFPHOTO
    ADD tipo_captura varchar(20) NOT NULL
        CONSTRAINT DF_RETSC_EX_SHELFPHOTO_tipo_captura DEFAULT 'GONDOLA_AUDITOR';
GO

-- 3) CHECK de tipo_captura (lote aparte: la columna debe existir al compilar)
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_RETSC_EX_SHELFPHOTO_tipo_captura')
  ALTER TABLE dbo.RETSC_EX_SHELFPHOTO
    ADD CONSTRAINT CK_RETSC_EX_SHELFPHOTO_tipo_captura
        CHECK (tipo_captura IN ('GONDOLA_AUDITOR', 'GONDOLA_LIBRE', 'PRECIOS', 'ACTIVIDAD'));
GO

-- 4) RETSC_OP_MUEBLESPROM (CREATE)
IF OBJECT_ID('dbo.RETSC_OP_MUEBLESPROM', 'U') IS NULL
  CREATE TABLE dbo.RETSC_OP_MUEBLESPROM (
    codigo      varchar(20)  NOT NULL CONSTRAINT PK_RETSC_OP_MUEBLESPROM PRIMARY KEY,
    descripcion nvarchar(100) NOT NULL
  );
GO

-- 5) Filas del catálogo (cada una solo si no existe)
IF NOT EXISTS (SELECT 1 FROM dbo.RETSC_OP_MUEBLESPROM WHERE codigo = 'ISLA')
  INSERT INTO dbo.RETSC_OP_MUEBLESPROM (codigo, descripcion) VALUES ('ISLA', N'Isla');
IF NOT EXISTS (SELECT 1 FROM dbo.RETSC_OP_MUEBLESPROM WHERE codigo = 'CABECERA')
  INSERT INTO dbo.RETSC_OP_MUEBLESPROM (codigo, descripcion) VALUES ('CABECERA', N'Cabecera');
IF NOT EXISTS (SELECT 1 FROM dbo.RETSC_OP_MUEBLESPROM WHERE codigo = 'BOTADERO')
  INSERT INTO dbo.RETSC_OP_MUEBLESPROM (codigo, descripcion) VALUES ('BOTADERO', N'Botadero');
IF NOT EXISTS (SELECT 1 FROM dbo.RETSC_OP_MUEBLESPROM WHERE codigo = 'PARED')
  INSERT INTO dbo.RETSC_OP_MUEBLESPROM (codigo, descripcion) VALUES ('PARED', N'Pared de marca');
IF NOT EXISTS (SELECT 1 FROM dbo.RETSC_OP_MUEBLESPROM WHERE codigo = 'EXHIBIDOR_PISO')
  INSERT INTO dbo.RETSC_OP_MUEBLESPROM (codigo, descripcion) VALUES ('EXHIBIDOR_PISO', N'Exhibidor de piso');
IF NOT EXISTS (SELECT 1 FROM dbo.RETSC_OP_MUEBLESPROM WHERE codigo = 'CAJAS')
  INSERT INTO dbo.RETSC_OP_MUEBLESPROM (codigo, descripcion) VALUES ('CAJAS', N'Exhibidor en cajas');
IF NOT EXISTS (SELECT 1 FROM dbo.RETSC_OP_MUEBLESPROM WHERE codigo = 'OTRO')
  INSERT INTO dbo.RETSC_OP_MUEBLESPROM (codigo, descripcion) VALUES ('OTRO', N'Otro');
GO

-- 6) Validar (evidencia "después")
SELECT tipo_captura, COUNT(*) AS fotos FROM dbo.RETSC_EX_SHELFPHOTO GROUP BY tipo_captura;
SELECT codigo, descripcion FROM dbo.RETSC_OP_MUEBLESPROM ORDER BY codigo;
GO
