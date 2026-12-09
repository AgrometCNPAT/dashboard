/* =========================================================
   App.jsx
   Componente raiz: carrega os dados automaticamente (sem
   upload público — a importação de planilhas é restrita ao
   painel administrativo), controla navegação e renderiza a
   seção ativa.
   ========================================================= */

var { useEffect, useMemo, useState } = React;
var CC = window.CajuCarbo;
var { Sidebar, Topbar, IntroOverlay, NAV_ITEMS } = CC;

const EMPTY_DATA = {
  hasData: false,
  normalized: [],
  metadata: { fileName: null, rowCount: 0, columnCount: 0, periodStart: null, periodEnd: null },
  statistics: {},
  variables: { matched: {}, unmatched: [], byGroup: {} },
};

const DEFAULT_DATASET_ID = CC.CC_DATASETS.find(d => d.status === "available")?.id || CC.CC_DATASETS[0].id;
const OVERVIEW_REQUIRED_FIELDS = {
  t2m_c_max: "Temperatura máxima", t2m_c_min: "Temperatura mínima", t2m_c_mean: "Temperatura média",
  d2m_c: "Ponto de orvalho", rh_max: "Umidade relativa máxima", rh_mean: "Umidade relativa média",
  rh_min: "Umidade relativa mínima", ssrd_mjm2_dia: "Radiação global", tp_mm_dia: "Precipitação",
  wind_speed_mean: "Velocidade média do vento", sp_hpa_mean: "Pressão atmosférica média",
  swvl1: "Umidade do solo — camada 1", swvl2: "Umidade do solo — camada 2",
  swvl3: "Umidade do solo — camada 3", swvl4: "Umidade do solo — camada 4",
};

function App(){
  const [introHidden, setIntroHidden] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("overview");
  const [datasetId, setDatasetId] = useState(DEFAULT_DATASET_ID);
  const [datasets, setDatasets] = useState(CC.CC_DATASETS);
  const [adminMode, setAdminMode] = useState(() => window.location.hash === "#admin");
  const [status, setStatus] = useState("loading"); // loading | ready | error
  const [data, setData] = useState(EMPTY_DATA);
  const [periodSelection, setPeriodSelection] = useState({ mode: "all" });
  const [uploadedSource, setUploadedSource] = useState(null);
  const [importError, setImportError] = useState("");
  const [catalogError, setCatalogError] = useState("");

  async function refreshDatasetCatalog(){
    try{
      const localDatasets = await CC.listLocalDatasets();
      const merged = [...CC.CC_DATASETS, ...localDatasets];
      setDatasets(merged);
      setCatalogError("");
      return merged;
    } catch(error){
      setCatalogError(error.message || "Não foi possível carregar as localidades deste navegador.");
      throw error;
    }
  }

  // ---- Intro: dispensa automaticamente após uma breve abertura ----
  useEffect(() => {
    const t = setTimeout(() => setIntroHidden(true), 2200);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const onHashChange = () => setAdminMode(window.location.hash === "#admin");
    window.addEventListener("hashchange", onHashChange);
    if(!adminMode){
      refreshDatasetCatalog().catch(error => {
        console.error("Falha ao carregar localidades locais:", error);
      });
    }
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [adminMode]);

  // ---- Carregamento do dataset selecionado no alternador ----
  useEffect(() => {
    let cancelled = false;
    if(adminMode) return () => { cancelled = true; };
    const dataset = datasets.find(d => d.id === datasetId);
    if(datasetId === "uploaded" && !uploadedSource) return;
    if(datasetId !== "uploaded" && (!dataset || dataset.status !== "available")) return;

    setStatus("loading");
    async function boot(){
      try{
        const stored = dataset?.source === "indexeddb" ? await CC.loadLocalDataset(dataset.id) : null;
        const parsed = stored
          ? { rows: [], headers: Object.keys(stored.metadata.variableMapping || {}), fileName: stored.metadata.fileName }
          : (datasetId === "uploaded" ? uploadedSource : await CC.loadSampleCSV(dataset));
        if(!stored && !parsed.rows.length) throw new Error("Dataset vazio.");

        const detected = stored
          ? { matched: stored.metadata.variableMapping || {}, unmatched: [], byGroup: {} }
          : CC.detectVariables(parsed.headers);
        const detectedFields = new Set(Object.values(detected.matched));
        const deduplicated = stored
          ? { rows: [], duplicateCount: stored.metadata.duplicateRowsRemoved || 0, conflicts: [] }
          : CC.deduplicateRows(parsed.rows, detected.matched);
        if(deduplicated.duplicateCount) console.info(`Registros duplicados removidos de ${parsed.fileName}: ${deduplicated.duplicateCount}`);
        if(deduplicated.conflicts.length) console.warn(`Observações conflitantes mantidas em ${parsed.fileName}:`, deduplicated.conflicts);
        const normBase = stored ? [] : CC.normalizeData(deduplicated.rows, detected.matched);
        const normalized = stored ? stored.rows : CC.calculateDerivedVariables(normBase);
        if(!normalized.length) throw new Error("Nenhum registro com variáveis numéricas reconhecidas. Confira os cabeçalhos e os valores do arquivo.");
        normalized.forEach(row => {
          Object.keys(CC.NUMERIC_FIELD_LABELS).forEach(field => {
            if(row[field] !== null && row[field] !== undefined && Number.isFinite(Number(row[field]))){
              detectedFields.add(field);
            }
          });
        });
        const missingOverviewFields = Object.entries(OVERVIEW_REQUIRED_FIELDS)
          .filter(([field]) => field === "tp_mm_dia"
            ? !detectedFields.has("tp_mm_dia") && !detectedFields.has("tp_mm")
            : !detectedFields.has(field))
          .map(([, label]) => label);
        if(missingOverviewFields.length) console.info(`Variáveis sem dados disponíveis em ${parsed.fileName}:`, missingOverviewFields);
        const periodIndex = CC.buildPeriodIndex(normalized);
        const periods = CC.getAvailablePeriods(periodIndex);

        const metadata = {
          fileName: parsed.fileName,
          rowCount: normalized.length,
          sourceRowCount: stored ? stored.metadata.sourceRowCount : parsed.rows.length,
          duplicateRowsRemoved: deduplicated.duplicateCount,
          conflictingObservationGroups: stored ? stored.metadata.conflictingObservationGroups : deduplicated.conflicts.length,
          columnCount: stored ? stored.metadata.columnCount : parsed.headers.length,
          periodStart: normalized.find(row => row.timestamp)?.timestamp ?? null,
          periodEnd: normalized.slice().reverse().find(row => row.timestamp)?.timestamp ?? null,
          hasSubDailyData: new Set(normalized.map(row => row.timestamp?.slice(0, 13)).filter(Boolean)).size
            > new Set(normalized.map(row => row.timestamp?.slice(0, 10)).filter(Boolean)).size,
          stationLabels: stored?.metadata.stationLabels || Array.from(new Set(normalized.map(row => {
            if(row.station_name && row.station_id && row.station_name !== row.station_id) return `${row.station_name} (${row.station_id})`;
            return row.station_name || row.station_id;
          }).filter(Boolean))),
          latitude: stored?.metadata.latitude ?? normalized.find(row => row.latitude !== null)?.latitude ?? null,
          longitude: stored?.metadata.longitude ?? normalized.find(row => row.longitude !== null)?.longitude ?? null,
          datasetLabel: datasetId === "uploaded" ? parsed.fileName : dataset.label,
          preferDailySummaries: dataset?.preferDailySummaries === true,
        };

        const allFields = Object.keys(CC.NUMERIC_FIELD_LABELS);
        const { statistics } = CC.calculatePeriodMetrics(normalized, allFields);

        if(cancelled) return;
        setData({ hasData: true, normalized, periodIndex, periods, metadata, statistics, variables: detected, missingOverviewFields });
        setStatus("ready");
        setImportError("");
      } catch(err){
        console.error("Falha ao carregar dataset:", err);
        if(!cancelled){
          setStatus("error");
          setImportError(err.message || "Não foi possível processar o arquivo.");
        }
      }
    }
    boot();
    return () => { cancelled = true; };
  }, [datasetId, uploadedSource, adminMode, datasets]);

  useEffect(() => {
    if(!data.periods) return;
    setPeriodSelection(current => CC.normalizePeriodSelection(data.periods, current));
  }, [data.periods]);

  // ---- Reveal-on-scroll a cada troca de seção ----
  useEffect(() => {
    const t = setTimeout(() => CC.initScrollReveal(), 30);
    window.scrollTo({ top: 0 });
    return () => clearTimeout(t);
  }, [activeSection, status]);

  const activeItem = NAV_ITEMS.find(i => i.id === activeSection) || NAV_ITEMS[0];

  const filteredData = useMemo(() => {
    if(!data.hasData || !data.periodIndex) return data;
    const filtered = CC.filterDataByPeriod(data.periodIndex, periodSelection);
    const normalized = filtered.rows;
    const metrics = CC.calculatePeriodMetrics(normalized, Object.keys(CC.NUMERIC_FIELD_LABELS));
    const datedRows = normalized
      .map(row => ({ row, key: CC.getPeriodParts(row)?.dateKey }))
      .filter(entry => entry.key)
      .sort((a,b)=>a.key.localeCompare(b.key));
    return {
      ...data,
      normalized,
      statistics: metrics.statistics,
      periodTotals: metrics.totals,
      selectedPeriod: filtered.selection,
      metadata: {
        ...data.metadata,
        rowCount: normalized.length,
        periodStart: datedRows[0]?.row.timestamp ?? null,
        periodEnd: datedRows[datedRows.length - 1]?.row.timestamp ?? null
      },
    };
  }, [data, periodSelection]);

  async function handleImportFile(file){
    setImportError("");
    setStatus("loading");
    setData(EMPTY_DATA);
    try{
      const parsed = await CC.parseUploadedDataset(file);
      setUploadedSource(parsed);
      setDatasetId("uploaded");
      setPeriodSelection({ mode: "all" });
    } catch(error){
      setStatus("error");
      setImportError(error.message || "Não foi possível importar o arquivo.");
    }
  }

  function handleDatasetChange(nextDatasetId){
    if(nextDatasetId === datasetId) return;
    setStatus("loading");
    setData(EMPTY_DATA);
    setPeriodSelection(current => current.mode === "range" ? { mode: "all" } : current);
    setDatasetId(nextDatasetId);
  }

  function renderSection(){
    switch(activeSection){
      case "overview": return <CC.OverviewSection data={filteredData} />;
      case "cultivo": return <CC.MeteorologySeriesSection data={filteredData} />;
      case "meteorologia": return <CC.ComparativosSection data={filteredData} />;
      case "stats": return <CC.EstatisticaSection data={filteredData} />;
      case "fenologia": return <CC.FenologiaSection />;
      case "producao": return <CC.ProducaoSection />;
      default: return null;
    }
  }

  const periodRevision = JSON.stringify([datasetId, periodSelection]);
  const noRowsForPeriod = status === "ready" && activeSection !== "producao"
    && activeSection !== "overview" && activeSection !== "fenologia"
    && filteredData.hasData && filteredData.normalized.length === 0;

  async function leaveAdmin(nextDatasetId){
    if(nextDatasetId) setActiveSection("overview");
    setAdminMode(false);
    if(window.location.hash === "#admin") window.location.hash = "";
    try{
      await refreshDatasetCatalog();
      if(nextDatasetId) setDatasetId(nextDatasetId);
    } catch(error){
      setStatus("error");
      setImportError(error.message || "Não foi possível atualizar o catálogo local de localidades.");
    }
  }

  if(adminMode) return <CC.AdminPanel onExit={leaveAdmin} />;

  return (
    <>
      <IntroOverlay hidden={introHidden} />
      <div className="app-shell">
        {navOpen && <div className="nav-backdrop" onClick={() => setNavOpen(false)}></div>}
        <Sidebar
          active={activeSection}
          navOpen={navOpen}
          onSelect={(item) => { setActiveSection(item.id); setNavOpen(false); }}
        />
        <Topbar
          activeItem={activeItem}
          status={status}
          onToggleNav={() => setNavOpen(o => !o)}
          onOpenAdmin={() => { window.location.hash = "admin"; }}
        />
        <main className="content">
        {catalogError && (
          <div role="alert" style={{
            margin: "16px 40px 0", padding: "12px 16px", background: "var(--vermelho-100)",
            color: "var(--vermelho-500)", border: "1px solid rgba(179,55,44,.25)",
            borderRadius: "6px", fontSize: 13
          }}>
            {catalogError}
          </div>
        )}
          {status === "error" && (
            <div style={{
              margin: "16px 40px 0", padding: "12px 16px", background: "var(--vermelho-100)",
              color: "var(--vermelho-500)", border: "1px solid rgba(179,55,44,.25)",
              borderRadius: "6px", fontSize: 13
            }}>
              {importError || <>Não foi possível carregar automaticamente os dados. Se você abriu este arquivo
                diretamente do disco, sirva a pasta por um servidor local (por exemplo <code>npx serve</code> ou{" "}
                <code>python -m http.server</code>) e recarregue a página — navegadores bloqueiam essa leitura via
                <code>file://</code>.</>}
            </div>
          )}
          {status === "ready" && activeSection !== "producao" && activeSection !== "fenologia" && data.periods && (
            <CC.PeriodFilter
              periods={data.periods}
              selection={periodSelection}
              onChange={setPeriodSelection}
              recordCount={filteredData.normalized.length}
              datasetId={datasetId}
              datasets={datasets}
              onDatasetChange={handleDatasetChange}
              uploadedLabel={uploadedSource?.fileName}
            />
          )}
          <section className="view is-active view-appear" key={activeSection + "|" + datasetId}>
            <CC.DataRevisionContext.Provider value={periodRevision}>
              {noRowsForPeriod
                ? <CC.EmptyState title="Nenhum registro neste período" desc="Escolha outro período ou selecione Geral para restaurar todos os registros disponíveis." />
                : renderSection()}
            </CC.DataRevisionContext.Provider>
          </section>
        </main>
      </div>
    </>
  );
}

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(<App />);
