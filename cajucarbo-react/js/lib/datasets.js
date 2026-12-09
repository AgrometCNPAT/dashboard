/* =========================================================
   datasets.js
   Registro das bases originais publicadas com a plataforma.
   Localidades importadas pelo painel local são carregadas do IndexedDB
   e combinadas com esta lista em tempo de execução.

   IMPORTANTE: cada entrada com status "available" precisa apontar
   para um arquivo real de dados. Nenhuma entrada aqui representa
   dados inventados — datasets ainda não publicados aparecem como
   "coming-soon" e não podem ser selecionados.
   ========================================================= */

const CC_DATASETS = [
  {
    id: "pacajus",
    label: "Pacajus — CE",
    subtitle: "ERA5-Land · Torre de campo",
    path: "../era5_land_Pacajus_diario.csv",
    fallbackPaths: [
      "../era5_land_pacajus_extraido.csv",
      "../era5_land_Pacajus_completo.csv",
    ],
    status: "available",
  },
  {
    id: "berberibe",
    label: "Berberibe — CE",
    subtitle: "ERA5-Land · Torre de campo",
    path: "../era5_land_Tijuca_diario.csv",
    preferDailySummaries: true,
    status: "available",
  },
];

const CC_REMOVED_LOCALITIES = new Set(["petrolina"]);

function isRemovedLocality(dataset = {}){
  const normalize = value => String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const labelName = String(dataset.label || "").split(/[·—]/)[0];
  const idName = String(dataset.id || "").replace(/^local-/, "");
  return [dataset.localityName, labelName, idName]
    .some(name => CC_REMOVED_LOCALITIES.has(normalize(name)));
}

window.CajuCarbo = window.CajuCarbo || {};
Object.assign(window.CajuCarbo, {
  CC_DATASETS,
  CC_REMOVED_LOCALITIES,
  isRemovedLocality
});
