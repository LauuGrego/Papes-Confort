@echo off
cd /d "%~dp0"

echo ============================================
echo  Papes Confort - Columnas de Stock_Costos
echo ============================================
echo.

where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js no esta instalado.
    pause
    exit /b 1
)

node -e "require.resolve('dotenv'); require.resolve('mysql2');" >nul 2>&1
if errorlevel 1 (
    echo [INFO] Instalando dependencias...
    call npm install
)

node -e "const fs=require('fs'),path=require('path'),dotenv=require('dotenv'),mysql=require('mysql2/promise');const ep=fs.existsSync('.env')?'.env':'..\\.env';dotenv.config({path:ep,override:true});(async()=>{const p=mysql.createPool({host:process.env.GESCOM_DB_HOST||'localhost',port:parseInt(process.env.GESCOM_DB_PORT||'3306',10),user:process.env.GESCOM_DB_USER||'root',password:process.env.GESCOM_DB_PASS||'',database:process.env.GESCOM_DB_NAME||'agc_sql_datosges',charset:'latin1'});try{const [cols]=await p.query('SELECT ORDINAL_POSITION, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_KEY FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND LOWER(TABLE_NAME)=\'stock_costos\' ORDER BY ORDINAL_POSITION');let out='# Columnas de Stock_Costos\n\n';if(!cols.length){const [tbls]=await p.query('SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA=DATABASE() AND LOWER(TABLE_NAME) LIKE \'%costo%\' ORDER BY TABLE_NAME');out+='No se encontro Stock_Costos. Tablas similares:\n'+tbls.map(t=>'- '+t.TABLE_NAME).join('\n')+'\n';}else{out+='| Pos | Columna | Tipo | Nulo | Key |\n| --- | --- | --- | --- | --- |\n'+cols.map(c=>'| '+c.ORDINAL_POSITION+' | '+c.COLUMN_NAME+' | '+c.COLUMN_TYPE+' | '+c.IS_NULLABLE+' | '+c.COLUMN_KEY+' |').join('\n')+'\n\n';const names=cols.map(c=>c.COLUMN_NAME);const [rows]=await p.query('SELECT '+names.map(n=>'`'+n+'`').join(',')+' FROM Stock_Costos LIMIT 10');out+='## Muestra (10 filas)\n\n| '+names.join(' | ')+' |\n| '+names.map(()=>'---').join(' | ')+' |\n'+rows.map(r=>'| '+names.map(n=>r[n]===null||r[n]===undefined?'NULL':String(r[n]).replace(/[\r\n|]/g,' ').trim()).join(' | ')+' |').join('\n')+'\n';}fs.writeFileSync(path.join(process.cwd(),'exploracion_stock_costos.md'),out,'utf8');console.log(out);console.log('[OK] Archivo generado: exploracion_stock_costos.md');}catch(e){console.error('[ERROR]',e.message);}finally{await p.end();}})();"

echo.
pause
