-- Encargo "Visita, precios y actividades promocionales" v4 · Migración 023 — precios.
--
-- Qué agrega (solo agrega: no modifica ni borra datos existentes; NO se borran validado_ok ni
-- validado_por de RETSC_EX_PRICE_OBSERVATION ni validado_ok de RETSC_EX_SHELF_SIGNAL):
--   · Tabla RETSC_OP_CATEGORY_PRICE_RANGE (rango de precio válido por empresa/categoría/país).
--   · RETSC_EX_PRICE_OBSERVATION: category_id, country, estado, motivo_revision.
--   · RETSC_EX_SHELF_SIGNAL: índice único UX_SIGNAL_DETECTION (detection_id no nulo).
--   · RETSC_OP_PROMO_KEYWORDS: defaults country='CR', active=1 + lista de palabras clave.
--   · Tabla RETSC_QA_OCR_REVIEW (revisión humana de lecturas OCR).
--   · RETSC_CONFIG: PRECIO_DESVIO_MAX y BORDE_MARGEN.
--
-- ⚠ RETSC_EX_PRICE_OBSERVATION: category_id y country son NOT NULL sin default, así que el
--   script se DETIENE (THROW) si la tabla tiene filas — el runner hace ROLLBACK de todo.
-- Idempotente. Sin USE. Reversa: 023_precios_down.sql.
-- NOTA: el primer lote es solo lectura (scripts/correr-migracion.js lo corre como dry-run).

-- 1) Estado actual (evidencia "antes")
SELECT DB_NAME() AS base,
       (SELECT COUNT(*) FROM dbo.RETSC_EX_PRICE_OBSERVATION) AS price_obs_filas,
       (SELECT COUNT(*) FROM dbo.RETSC_EX_SHELF_SIGNAL)      AS signal_filas,
       (SELECT COUNT(*) FROM dbo.RETSC_OP_PROMO_KEYWORDS)    AS promo_filas;
SELECT clave, valor, data_type,
       CASE WHEN clave = 'ETIQUETA_RADIO'     AND valor <> '4' THEN 'AVISO: el anexo dice 4 (no se cambia)'
            WHEN clave = 'POSICION_DISTANCIA' AND valor <> '3' THEN 'AVISO: el anexo dice 3 (no se cambia)'
            ELSE 'ok' END AS verificacion_anexo
FROM dbo.RETSC_CONFIG
WHERE clave IN ('PRECIOS_ACTIVO', 'ETIQUETA_RADIO', 'POSICION_DISTANCIA', 'PRECIO_DESVIO_MAX', 'BORDE_MARGEN');
GO

-- 2) RETSC_OP_CATEGORY_PRICE_RANGE (CREATE)
IF OBJECT_ID('dbo.RETSC_OP_CATEGORY_PRICE_RANGE', 'U') IS NULL
  CREATE TABLE dbo.RETSC_OP_CATEGORY_PRICE_RANGE (
    enterprise_id int           NOT NULL,
    category_id   int           NOT NULL,
    country       char(2)       NOT NULL,
    moneda        char(3)       NOT NULL,
    precio_min    decimal(12,2) NOT NULL,
    precio_max    decimal(12,2) NOT NULL,
    updated_by    int           NOT NULL,
    updated_at    datetime      NOT NULL CONSTRAINT DF_CATEGORY_PRICE_RANGE_updated_at DEFAULT GETDATE(),
    CONSTRAINT PK_RETSC_OP_CATEGORY_PRICE_RANGE PRIMARY KEY (enterprise_id, category_id, country),
    CONSTRAINT CK_CATEGORY_PRICE_RANGE_min_max CHECK (precio_min > 0 AND precio_min < precio_max)
  );
GO

-- 3) RETSC_EX_PRICE_OBSERVATION: guarda de tabla vacía
IF (COL_LENGTH('dbo.RETSC_EX_PRICE_OBSERVATION', 'category_id') IS NULL
    OR COL_LENGTH('dbo.RETSC_EX_PRICE_OBSERVATION', 'country') IS NULL)
   AND EXISTS (SELECT 1 FROM dbo.RETSC_EX_PRICE_OBSERVATION)
  THROW 50023, 'RETSC_EX_PRICE_OBSERVATION tiene filas: no se pueden agregar category_id/country NOT NULL sin default. Migracion detenida, no se aplico nada.', 1;
GO

-- 4) RETSC_EX_PRICE_OBSERVATION: columnas nuevas (ALTER ADD, una por una)
IF COL_LENGTH('dbo.RETSC_EX_PRICE_OBSERVATION', 'category_id') IS NULL
  ALTER TABLE dbo.RETSC_EX_PRICE_OBSERVATION ADD category_id int NOT NULL;
GO
IF COL_LENGTH('dbo.RETSC_EX_PRICE_OBSERVATION', 'country') IS NULL
  ALTER TABLE dbo.RETSC_EX_PRICE_OBSERVATION ADD country char(2) NOT NULL;
GO
IF COL_LENGTH('dbo.RETSC_EX_PRICE_OBSERVATION', 'estado') IS NULL
  ALTER TABLE dbo.RETSC_EX_PRICE_OBSERVATION
    ADD estado varchar(15) NOT NULL CONSTRAINT DF_RETSC_EX_PRICE_OBSERVATION_estado DEFAULT 'OK';
GO
IF COL_LENGTH('dbo.RETSC_EX_PRICE_OBSERVATION', 'motivo_revision') IS NULL
  ALTER TABLE dbo.RETSC_EX_PRICE_OBSERVATION ADD motivo_revision varchar(30) NULL;
GO

-- 5) RETSC_EX_SHELF_SIGNAL: índice único filtrado (CREATE INDEX)
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_SIGNAL_DETECTION'
               AND object_id = OBJECT_ID('dbo.RETSC_EX_SHELF_SIGNAL'))
  CREATE UNIQUE INDEX UX_SIGNAL_DETECTION ON dbo.RETSC_EX_SHELF_SIGNAL (detection_id)
    WHERE detection_id IS NOT NULL;
GO

-- 6) RETSC_OP_PROMO_KEYWORDS: defaults (ALTER ADD CONSTRAINT)
IF NOT EXISTS (SELECT 1 FROM sys.default_constraints WHERE name = 'DF_RETSC_OP_PROMO_KEYWORDS_country')
   AND NOT EXISTS (SELECT 1 FROM sys.default_constraints
                   WHERE parent_object_id = OBJECT_ID('dbo.RETSC_OP_PROMO_KEYWORDS')
                     AND parent_column_id = COLUMNPROPERTY(OBJECT_ID('dbo.RETSC_OP_PROMO_KEYWORDS'), 'country', 'ColumnId'))
  ALTER TABLE dbo.RETSC_OP_PROMO_KEYWORDS
    ADD CONSTRAINT DF_RETSC_OP_PROMO_KEYWORDS_country DEFAULT 'CR' FOR country;
GO
IF NOT EXISTS (SELECT 1 FROM sys.default_constraints WHERE name = 'DF_RETSC_OP_PROMO_KEYWORDS_active')
   AND NOT EXISTS (SELECT 1 FROM sys.default_constraints
                   WHERE parent_object_id = OBJECT_ID('dbo.RETSC_OP_PROMO_KEYWORDS')
                     AND parent_column_id = COLUMNPROPERTY(OBJECT_ID('dbo.RETSC_OP_PROMO_KEYWORDS'), 'active', 'ColumnId'))
  ALTER TABLE dbo.RETSC_OP_PROMO_KEYWORDS
    ADD CONSTRAINT DF_RETSC_OP_PROMO_KEYWORDS_active DEFAULT 1 FOR active;
GO

-- 7) RETSC_OP_PROMO_KEYWORDS: lista del anexo (cada una solo si no existe; usan los defaults)
IF NOT EXISTS (SELECT 1 FROM dbo.RETSC_OP_PROMO_KEYWORDS WHERE keyword = N'OFERTA')          INSERT INTO dbo.RETSC_OP_PROMO_KEYWORDS (keyword) VALUES (N'OFERTA');
IF NOT EXISTS (SELECT 1 FROM dbo.RETSC_OP_PROMO_KEYWORDS WHERE keyword = N'PROMO')           INSERT INTO dbo.RETSC_OP_PROMO_KEYWORDS (keyword) VALUES (N'PROMO');
IF NOT EXISTS (SELECT 1 FROM dbo.RETSC_OP_PROMO_KEYWORDS WHERE keyword = N'AHORRE')          INSERT INTO dbo.RETSC_OP_PROMO_KEYWORDS (keyword) VALUES (N'AHORRE');
IF NOT EXISTS (SELECT 1 FROM dbo.RETSC_OP_PROMO_KEYWORDS WHERE keyword = N'AHORRO')          INSERT INTO dbo.RETSC_OP_PROMO_KEYWORDS (keyword) VALUES (N'AHORRO');
IF NOT EXISTS (SELECT 1 FROM dbo.RETSC_OP_PROMO_KEYWORDS WHERE keyword = N'ANTES')           INSERT INTO dbo.RETSC_OP_PROMO_KEYWORDS (keyword) VALUES (N'ANTES');
IF NOT EXISTS (SELECT 1 FROM dbo.RETSC_OP_PROMO_KEYWORDS WHERE keyword = N'AHORA')           INSERT INTO dbo.RETSC_OP_PROMO_KEYWORDS (keyword) VALUES (N'AHORA');
IF NOT EXISTS (SELECT 1 FROM dbo.RETSC_OP_PROMO_KEYWORDS WHERE keyword = N'DESCUENTO')       INSERT INTO dbo.RETSC_OP_PROMO_KEYWORDS (keyword) VALUES (N'DESCUENTO');
IF NOT EXISTS (SELECT 1 FROM dbo.RETSC_OP_PROMO_KEYWORDS WHERE keyword = N'REBAJA')          INSERT INTO dbo.RETSC_OP_PROMO_KEYWORDS (keyword) VALUES (N'REBAJA');
IF NOT EXISTS (SELECT 1 FROM dbo.RETSC_OP_PROMO_KEYWORDS WHERE keyword = N'PRECIO ESPECIAL') INSERT INTO dbo.RETSC_OP_PROMO_KEYWORDS (keyword) VALUES (N'PRECIO ESPECIAL');
IF NOT EXISTS (SELECT 1 FROM dbo.RETSC_OP_PROMO_KEYWORDS WHERE keyword = N'LLEVE')           INSERT INTO dbo.RETSC_OP_PROMO_KEYWORDS (keyword) VALUES (N'LLEVE');
IF NOT EXISTS (SELECT 1 FROM dbo.RETSC_OP_PROMO_KEYWORDS WHERE keyword = N'GRATIS')          INSERT INTO dbo.RETSC_OP_PROMO_KEYWORDS (keyword) VALUES (N'GRATIS');
IF NOT EXISTS (SELECT 1 FROM dbo.RETSC_OP_PROMO_KEYWORDS WHERE keyword = N'2X1')             INSERT INTO dbo.RETSC_OP_PROMO_KEYWORDS (keyword) VALUES (N'2X1');
IF NOT EXISTS (SELECT 1 FROM dbo.RETSC_OP_PROMO_KEYWORDS WHERE keyword = N'3X2')             INSERT INTO dbo.RETSC_OP_PROMO_KEYWORDS (keyword) VALUES (N'3X2');
IF NOT EXISTS (SELECT 1 FROM dbo.RETSC_OP_PROMO_KEYWORDS WHERE keyword = N'%')               INSERT INTO dbo.RETSC_OP_PROMO_KEYWORDS (keyword) VALUES (N'%');
GO

-- 8) RETSC_QA_OCR_REVIEW (CREATE)
IF OBJECT_ID('dbo.RETSC_QA_OCR_REVIEW', 'U') IS NULL
  CREATE TABLE dbo.RETSC_QA_OCR_REVIEW (
    review_id       int IDENTITY(1,1) NOT NULL CONSTRAINT PK_RETSC_QA_OCR_REVIEW PRIMARY KEY,
    tipo_objeto     varchar(10)   NOT NULL,  -- PRECIO / SENAL / FOTO
    objeto_id       int           NOT NULL,
    resultado       varchar(10)   NOT NULL,  -- CORRECTO / ERROR
    tipo_error      varchar(30)   NULL,
    valor_leido     nvarchar(200) NULL,
    valor_correcto  nvarchar(200) NULL,
    sku_correcto    int           NULL,
    faltantes       int           NULL,      -- conteo de etiquetas no leídas (NO_LEIDO)
    revisado_por    int           NOT NULL,
    revisado_at     datetime      NOT NULL CONSTRAINT DF_RETSC_QA_OCR_REVIEW_revisado_at DEFAULT GETDATE(),
    nota            nvarchar(255) NULL
  );
GO

-- 9) RETSC_CONFIG (INSERT solo si no existe; updated_at es NOT NULL sin default)
IF NOT EXISTS (SELECT 1 FROM dbo.RETSC_CONFIG WHERE clave = 'PRECIO_DESVIO_MAX')
  INSERT INTO dbo.RETSC_CONFIG (clave, valor, data_type, description, updated_at)
  VALUES ('PRECIO_DESVIO_MAX', '0.50', 'float', N'Desvío contra historial', GETDATE());
IF NOT EXISTS (SELECT 1 FROM dbo.RETSC_CONFIG WHERE clave = 'BORDE_MARGEN')
  INSERT INTO dbo.RETSC_CONFIG (clave, valor, data_type, description, updated_at)
  VALUES ('BORDE_MARGEN', '0.5', 'float', N'Texto pegado al borde', GETDATE());
GO

-- 10) Validar (evidencia "después")
SELECT clave, valor, data_type FROM dbo.RETSC_CONFIG
WHERE clave IN ('PRECIOS_ACTIVO', 'ETIQUETA_RADIO', 'POSICION_DISTANCIA', 'PRECIO_DESVIO_MAX', 'BORDE_MARGEN');
SELECT COUNT(*) AS promo_keywords FROM dbo.RETSC_OP_PROMO_KEYWORDS;
GO
