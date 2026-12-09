const fs = require('fs');
const path = require('path');

const tplPath = path.join(__dirname, 'index.template.html');
const commonPath = path.join(__dirname, 'js', 'react', 'common.jsx');
const sectionsPath = path.join(__dirname, 'js', 'react', 'sections.jsx');
const fenologiaPath = path.join(__dirname, 'js', 'react', 'fenologia.jsx');
const adminPath = path.join(__dirname, 'js', 'react', 'admin.jsx');
const appPath = path.join(__dirname, 'js', 'react', 'App.jsx');
const fenologiaDataPath = path.join(__dirname, 'js', 'lib', 'fenologia-data.json');
const outPath = path.join(__dirname, 'index.html');

const tpl = fs.readFileSync(tplPath, 'utf8');
const common = fs.readFileSync(commonPath, 'utf8');
const sections = fs.readFileSync(sectionsPath, 'utf8');
const fenologia = fs.readFileSync(fenologiaPath, 'utf8');
const admin = fs.readFileSync(adminPath, 'utf8');
const app = fs.readFileSync(appPath, 'utf8');
const fenologiaData = JSON.parse(fs.readFileSync(fenologiaDataPath, 'utf8'));

if (!fenologiaData.DADOS['6h18h'] || !fenologiaData.DADOS['10h14h'] || !fenologiaData.STATS['6h18h'] || !fenologiaData.STATS['10h14h']
    || !fenologiaData.INDICES || !fenologiaData.ESTATISTICAS || !fenologiaData.TXT) {
  throw new Error('A fonte de fenologia não contém os cenários e estatísticas esperados.');
}

const result = tpl
  .replace('__FENOLOGIA_DATA__', JSON.stringify(fenologiaData))
  .replace('__COMMON_JSX__', common)
  .replace('__SECTIONS_JSX__', sections)
  .replace('__FENOLOGIA_JSX__', fenologia)
  .replace('__ADMIN_JSX__', admin)
  .replace('__APP_JSX__', app);

fs.writeFileSync(outPath, result, 'utf8');
console.log('Successfully compiled index.html (' + result.length + ' bytes)');
