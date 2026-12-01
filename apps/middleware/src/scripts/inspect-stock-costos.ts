import fs from 'fs';
import path from 'path';
import { RowDataPacket } from 'mysql2';
import { gescomPool } from '../db/gescom';
import { config } from '../config';

// Tipos de consulta
interface ColumnRow extends RowDataPacket {
  COLUMN_NAME: string;
  ORDINAL_POSITION: number;
  COLUMN_TYPE: string;
  IS_NULLABLE: string;
  COLUMN_KEY: string;
  COLUMN_DEFAULT: string | null;
}

interface CountRow extends RowDataPacket {
  total: number;
}

// Utilidades de formato
function formatMarkdownTable(columns: string[], rows: Record<string, unknown>[]): string {
  if (rows.length === 0) {
    return '_Sin registros._\n';
  }
  const header = `| ${columns.join(' | ')} |`;
  const separator = `| ${columns.map(() => '---').join(' | ')} |`;
  const body = rows.map((row) => {
    const cells = columns.map((col) => {
      const val = row[col];
      if (val === null || val === undefined) return 'NULL';
      if (val instanceof Date) return val.toISOString().slice(0, 19).replace('T', ' ');
      return String(val).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
    });
    return `| ${cells.join(' | ')} |`;
  });
  return [header, separator, ...body].join('\n') + '\n';
}

// Ejecución principal
async function inspectStockCostos() {
  const lines: string[] = [];
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

  lines.push('# Reconocimiento de Stock_Costos - GesCom');
  lines.push(`Generado el: ${now}`);
  lines.push(`- **Host:** \`${config.gescomDb.host}:${config.gescomDb.port}\``);
  lines.push(`- **Base de Datos:** \`${config.gescomDb.database}\``);
  lines.push('');

  try {
    // Estructura de columnas
    const [columns] = await gescomPool.query<ColumnRow[]>(
      `SELECT
        COLUMN_NAME,
        ORDINAL_POSITION,
        COLUMN_TYPE,
        IS_NULLABLE,
        COLUMN_KEY,
        COLUMN_DEFAULT
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND LOWER(TABLE_NAME) = 'stock_costos'
      ORDER BY ORDINAL_POSITION`
    );

    if (columns.length === 0) {
      throw new Error('No se encontró la tabla Stock_Costos en la base de datos configurada.');
    }

    const colNames = columns.map((c) => c.COLUMN_NAME);

    const [countRows] = await gescomPool.query<CountRow[]>(
      'SELECT COUNT(*) AS total FROM Stock_Costos'
    );
    const totalRows = countRows[0]?.total ?? 0;

    lines.push(`## 1. Estructura de Stock_Costos (${totalRows} filas totales)`);
    lines.push('');
    lines.push(
      formatMarkdownTable(
        ['ORDINAL_POSITION', 'COLUMN_NAME', 'COLUMN_TYPE', 'IS_NULLABLE', 'COLUMN_KEY', 'COLUMN_DEFAULT'],
        columns
      )
    );

    // Muestra de filas reales usando lista explícita de columnas
    const safeCols = colNames.map((c) => `\`${c}\``).join(', ');
    const orderCol = colNames.find((c) => c.toLowerCase() === 'keyid') || colNames[0];

    const [sampleRows] = await gescomPool.query<RowDataPacket[]>(
      `SELECT ${safeCols} FROM Stock_Costos ORDER BY \`${orderCol}\` DESC LIMIT 15`
    );

    lines.push('## 2. Muestra de registros en Stock_Costos (últimos 15)');
    lines.push('');
    lines.push(formatMarkdownTable(colNames, sampleRows));

    // Detectar columna de vínculo con Stock_Articulo.ACod
    const linkCandidates = ['cart', 'cacod', 'acod', 'codart', 'articulo', 'cod'];
    const linkCol = colNames.find((c) => linkCandidates.includes(c.toLowerCase()));
    const cutiCol = colNames.find((c) => c.toLowerCase() === 'cuti1');

    if (linkCol) {
      lines.push(`## 3. Análisis de cardinalidad por artículo (columna \`${linkCol}\`)`);
      lines.push('');

      const [dupRows] = await gescomPool.query<RowDataPacket[]>(
        `SELECT
          TRIM(\`${linkCol}\`) AS articulo,
          COUNT(*) AS cantidad_filas
        FROM Stock_Costos
        GROUP BY TRIM(\`${linkCol}\`)
        HAVING COUNT(*) > 1
        ORDER BY cantidad_filas DESC
        LIMIT 10`
      );

      if (dupRows.length > 0) {
        lines.push('Se detectaron artículos con **más de una fila** en `Stock_Costos`:');
        lines.push('');
        lines.push(formatMarkdownTable(['articulo', 'cantidad_filas'], dupRows));
      } else {
        lines.push('Cada artículo tiene como máximo **1 fila** en `Stock_Costos`.');
        lines.push('');
      }

      // Cruce con artículos del rubro Outlet
      const cutiSelect = cutiCol ? `, sc.\`${cutiCol}\` AS Cuti1` : '';
      const [outletRows] = await gescomPool.query<RowDataPacket[]>(
        `SELECT
          sa.ACod,
          sa.ADes,
          sr.RDes AS Rubro,
          ss.SDes AS Subrubro,
          sa.ACosto,
          sa.ACostoF,
          sa.AVenta${cutiSelect}
        FROM Stock_Articulo sa
        LEFT JOIN Stock_Rubros sr ON sa.ARub = sr.RCod
        LEFT JOIN Stock_SubRubro ss ON sa.ASub = ss.SCod
        LEFT JOIN Stock_Costos sc ON TRIM(sa.ACod) = TRIM(sc.\`${linkCol}\`)
        WHERE LOWER(IFNULL(sr.RDes, '')) LIKE '%outlet%'
           OR LOWER(IFNULL(ss.SDes, '')) LIKE '%outlet%'
        LIMIT 25`
      );

      lines.push('## 4. Cruce con artículos Outlet (LIMIT 25)');
      lines.push('');
      const outletCols = ['ACod', 'ADes', 'Rubro', 'Subrubro', 'ACosto', 'ACostoF', 'AVenta'];
      if (cutiCol) outletCols.push('Cuti1');
      lines.push(formatMarkdownTable(outletCols, outletRows));
    } else {
      lines.push('## 3. Columna de vínculo no detectada automáticamente');
      lines.push('');
      lines.push('Revisar la sección 1 para identificar la columna que vincula `Stock_Costos` con `Stock_Articulo.ACod`.');
      lines.push('');
    }

    const reportContent = lines.join('\n');
    const outputPath = path.resolve(__dirname, '../../../../archivos_info/exploracion_stock_costos.md');
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, reportContent, 'utf-8');

    console.log(reportContent);
    console.log(`\nReporte guardado en: ${outputPath}`);
  } catch (error: any) {
    console.error('Error al inspeccionar Stock_Costos:', error.message);
    process.exitCode = 1;
  } finally {
    await gescomPool.end();
  }
}

inspectStockCostos();
