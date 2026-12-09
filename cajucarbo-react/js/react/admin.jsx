var { useEffect, useMemo, useState } = React;

const CAJUCARBO_ADMIN_PASSWORD = "Caju2026!Adm";
const CAJUCARBO_ADMIN_SESSION = "cajucarbo.admin.session";

function adminBytesToBase64(bytes){
  let binary = "";
  bytes.forEach(byte => { binary += String.fromCharCode(byte); });
  return btoa(binary);
}

function adminBase64ToBytes(value){
  return Uint8Array.from(atob(value), character => character.charCodeAt(0));
}

async function deriveAdminPassword(password, salt, iterations = 310000){
  if(!window.crypto?.subtle) throw new Error("Este navegador não oferece Web Crypto para configurar a senha experimental.");
  const key = await window.crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await window.crypto.subtle.deriveBits({
    name: "PBKDF2",
    salt,
    iterations,
    hash: "SHA-256"
  }, key, 256);
  return new Uint8Array(bits);
}

function equalAdminHashes(left, right){
  if(left.length !== right.length) return false;
  let difference = 0;
  for(let index = 0; index < left.length; index++) difference |= left[index] ^ right[index];
  return difference === 0;
}

function adminSlug(value){
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function formatAdminDate(value){
  if(!value) return "Não informado";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString("pt-BR");
}

function AdminPanel({ onExit }){
  const [authState, setAuthState] = useState("login");
  const [authorized, setAuthorized] = useState(() => sessionStorage.getItem(CAJUCARBO_ADMIN_SESSION) === "active");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [localDatasets, setLocalDatasets] = useState([]);
  const [storageSummary, setStorageSummary] = useState(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [matched, setMatched] = useState({});
  const [selectedSheet, setSelectedSheet] = useState("");
  const [localityName, setLocalityName] = useState("");
  const [importAction, setImportAction] = useState("new");
  const [replaceId, setReplaceId] = useState("");
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState({ processedRows: 0, savedRows: 0 });
  const [staged, setStaged] = useState(null);
  const [publishedId, setPublishedId] = useState("");

  useEffect(() => {
    if(authorized) setAuthState("authorized");
  }, []);

  useEffect(() => {
    if(!authorized) return;
    let active = true;
    Promise.all([
      window.CajuCarbo.listLocalDatasets(),
      window.CajuCarbo.estimateLocalStorage()
    ]).then(([datasets, storage]) => {
      if(!active) return;
      setLocalDatasets(datasets);
      setStorageSummary(storage);
    }).catch(loadError => {
      if(active) setError(loadError.message || "Não foi possível carregar as localidades locais.");
    });
    return () => { active = false; };
  }, [authorized, publishedId]);

  const originalNames = useMemo(() => new Set(window.CajuCarbo.CC_DATASETS.map(dataset =>
    adminSlug(dataset.label.split("—")[0])
  ).concat(Array.from(window.CajuCarbo.CC_REMOVED_LOCALITIES))), []);
  const variableOptions = Object.entries(window.CajuCarbo.variableMapping)
    .map(([field, config]) => ({ field, label: config.label, group: config.group }));

  async function handleAuthentication(event){
    event.preventDefault();
    setError("");
    try{
      if(password !== CAJUCARBO_ADMIN_PASSWORD) throw new Error("Senha incorreta.");
      sessionStorage.setItem(CAJUCARBO_ADMIN_SESSION, "active");
      setAuthorized(true);
      setAuthState("authorized");
      setPassword("");
    } catch(authError){
      setError(authError.message || "Não foi possível validar a senha.");
    }
  }

  async function inspectFile(nextFile, nextSheet){
    setError("");
    setPreview(null);
    setMatched({});
    setFile(nextFile);
    if(!nextFile) return;
    try{
      const inspected = await window.CajuCarbo.inspectLocalDatasetFile(nextFile, nextSheet);
      setPreview(inspected);
      setSelectedSheet(inspected.selectedSheet);
      setMatched(window.CajuCarbo.detectVariables(inspected.headers).matched);
      if(!localityName){
        setLocalityName(nextFile.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim());
      }
    } catch(inspectError){
      setError(inspectError.message || "Não foi possível ler o arquivo selecionado.");
    }
  }

  async function processFile(){
    if(!file || !preview) return;
    setProcessing(true);
    setProgress({ processedRows: 0, savedRows: 0 });
    setError("");
    try{
      const result = await window.CajuCarbo.processLocalDatasetFile(
        file,
        matched,
        selectedSheet,
        nextProgress => setProgress(nextProgress)
      );
      setStaged(result);
    } catch(processError){
      setError(processError.message || "Não foi possível processar a planilha.");
    } finally {
      setProcessing(false);
    }
  }

  async function cancelStagedImport(){
    if(!staged) return;
    try{
      await window.CajuCarbo.deleteLocalStorageKey(staged.storageKey);
      setStaged(null);
      setProgress({ processedRows: 0, savedRows: 0 });
    } catch(cleanupError){
      setError(cleanupError.message || "Não foi possível remover os dados temporários.");
    }
  }

  async function publishImport(){
    setError("");
    const name = localityName.trim();
    if(!name) return setError("Informe o nome da localidade.");
    if(window.CajuCarbo.isRemovedLocality({ localityName: name })){
      return setError("Esta localidade foi removida e não pode ser cadastrada.");
    }
    if(originalNames.has(adminSlug(name))){
      return setError("Esse nome pertence a uma localidade original. As bases originais não podem ser substituídas pelo painel local.");
    }
    const existing = localDatasets.find(dataset => dataset.id === replaceId);
    const duplicateName = localDatasets.find(dataset =>
      adminSlug(dataset.localityName) === adminSlug(name) && dataset.id !== existing?.id
    );
    if(importAction === "new" && duplicateName){
      return setError("Já existe uma localidade importada com esse nome. Escolha a opção de substituir os dados dela.");
    }
    if(importAction === "replace" && !existing){
      return setError("Selecione a localidade importada que deseja substituir.");
    }
    if(!staged) return setError("Processe a planilha antes de publicá-la.");

    const id = existing?.id || `local-${adminSlug(name) || Date.now()}`;
    const datasetMetadata = {
      id,
      source: "indexeddb",
      status: "available",
      localityName: name,
      label: `${name} · local`,
      subtitle: "Importação local · IndexedDB",
      preferDailySummaries: staged.variables.fields.some(field =>
        ["t2m_c_mean", "t2m_c_min", "t2m_c_max", "rh_mean", "rh_min", "rh_max", "tp_mm_dia", "ssrd_mjm2_dia", "wind_speed_mean", "sp_hpa_mean"].includes(field)
      ),
      storageKey: staged.storageKey,
      fileName: file.name,
      importedAt: new Date().toISOString(),
      rowCount: staged.rowCount,
      sourceRowCount: staged.sourceRowCount,
      columnCount: preview.headers.length,
      periodStart: staged.periodStart,
      periodEnd: staged.periodEnd,
      latitude: staged.latitude,
      longitude: staged.longitude,
      stationLabels: Array.from(staged.stationLabels),
      variables: staged.variables.fields,
      variableMapping: staged.variables.matched,
      duplicateRowsRemoved: staged.duplicateRowsRemoved,
      conflictingObservationGroups: staged.conflictingObservationGroups,
      invalidMeasurementRows: staged.invalidMeasurementRows,
      invalidDateRows: staged.invalidDateRows,
      outOfOrderRows: staged.outOfOrderRows
    };

    try{
      const result = await window.CajuCarbo.publishLocalDataset(datasetMetadata, file);
      setStaged(null);
      setFile(null);
      setPreview(null);
      setMatched({});
      setLocalityName("");
      setReplaceId("");
      setImportAction("new");
      setPublishedId(id);
      setError(result.cleanupWarning || (result.sourceFileIncluded
        ? ""
        : "Dados publicados. O arquivo original não pôde ser armazenado; os dados processados foram preservados."));
    } catch(publishError){
      setError(publishError.message || "Não foi possível publicar os dados no armazenamento deste navegador.");
    }
  }

  async function removeLocalDataset(dataset){
    if(!window.confirm(`Excluir “${dataset.localityName}” e seus ${dataset.rowCount.toLocaleString("pt-BR")} registros deste navegador?`)) return;
    setError("");
    try{
      await window.CajuCarbo.deleteLocalDataset(dataset.id);
      setLocalDatasets(current => current.filter(item => item.id !== dataset.id));
      if(replaceId === dataset.id) setReplaceId("");
    } catch(deleteError){
      setError(deleteError.message || "Não foi possível excluir a localidade.");
    }
  }

  async function leaveAdmin(datasetId){
    if(staged){
      try{
        await window.CajuCarbo.deleteLocalStorageKey(staged.storageKey);
      } catch(cleanupError){
        setError(`Não foi possível limpar a importação não publicada: ${cleanupError.message}`);
        return;
      }
    }
    onExit(datasetId);
  }

  if(authState === "error"){
    return (
      <main className="admin-shell">
        <section className="admin-card admin-auth">
          <h1>Painel administrativo</h1>
          <p className="admin-error" role="alert">{error}</p>
          <button type="button" className="admin-button admin-button--secondary" onClick={() => onExit()}>Voltar ao dashboard</button>
        </section>
      </main>
    );
  }

  if(!authorized){
    return (
      <main className="admin-shell">
        <section className="admin-card admin-auth">
          <div className="admin-eyebrow">CAJUCARBO · ACESSO ADMINISTRATIVO</div>
          <h1>Entrar no painel administrativo</h1>
          <p>Informe a senha definida pelo desenvolvedor para acessar os recursos locais.</p>
          <div className="admin-security-note" role="note">
            Proteção experimental no navegador. Esta tela não constitui autenticação segura contra inspeção do código, manipulação do navegador ou remoção dos dados locais.
          </div>
          <form onSubmit={handleAuthentication}>
            <label htmlFor="admin-password">Senha administrativa</label>
            <input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={event => setPassword(event.target.value)}
              required
            />
            {error && <p className="admin-error" role="alert">{error}</p>}
            <div className="admin-actions">
              <button type="button" className="admin-button admin-button--secondary" onClick={() => onExit()}>Voltar ao dashboard</button>
              <button type="submit" className="admin-button">Entrar</button>
            </div>
          </form>
        </section>
      </main>
    );
  }

  return (
    <main className="admin-shell">
      <header className="admin-header">
        <div>
          <div className="admin-eyebrow">CAJUCARBO · ADMINISTRAÇÃO LOCAL</div>
          <h1>Gerenciar localidades</h1>
          <p>As planilhas e os dados processados ficam neste navegador, sem envio a um servidor.</p>
        </div>
        <div className="admin-actions">
          <button type="button" className="admin-button admin-button--secondary" onClick={() => leaveAdmin()}>Voltar ao dashboard</button>
          <button type="button" className="admin-button admin-button--secondary" onClick={() => { sessionStorage.removeItem(CAJUCARBO_ADMIN_SESSION); setAuthorized(false); setAuthState("login"); setError(""); }}>Encerrar sessão</button>
        </div>
      </header>

      <div className="admin-security-note" role="note">
        A senha e a sessão são verificadas exclusivamente no frontend. A proteção é experimental e pode ser contornada por quem inspeccione o código ou manipule o navegador. Os dados são locais e não sincronizam entre dispositivos.
      </div>

      {error && <p className="admin-error admin-error--global" role="alert">{error}</p>}

      <section className="admin-card">
        <div className="admin-section-heading">
          <div>
            <h2>Localidades importadas</h2>
            <p>As bases originais do Cajucarbo não podem ser alteradas por este painel.</p>
          </div>
          {storageSummary && <div className="admin-storage" aria-live="polite">
            <strong>Armazenamento deste navegador</strong>
            <span>{Math.round(Number(storageSummary.usage || 0) / 1048576)} MB usados de {Math.round(Number(storageSummary.quota || 0) / 1048576)} MB estimados</span>
          </div>}
        </div>
        {localDatasets.length ? (
          <div className="admin-dataset-list">
            {localDatasets.map(dataset => (
              <article className="admin-dataset" key={dataset.id}>
                <div>
                  <h3>{dataset.localityName}</h3>
                  <p>{dataset.rowCount.toLocaleString("pt-BR")} registros · {dataset.variables?.length || 0} variáveis · importado {formatAdminDate(dataset.importedAt)}</p>
                  <p>{dataset.periodStart || "Sem início"} — {dataset.periodEnd || "Sem fim"} · {dataset.fileName}</p>
                  {dataset.latitude !== null && dataset.longitude !== null && <p>Coordenadas: {dataset.latitude}, {dataset.longitude}</p>}
                  <span className="admin-status">Processamento concluído</span>
                </div>
                <div className="admin-dataset__actions">
                  <button type="button" className="admin-button admin-button--secondary" onClick={() => leaveAdmin(dataset.id)}>Ver no dashboard</button>
                  <button type="button" className="admin-button admin-button--danger" onClick={() => removeLocalDataset(dataset)}>Excluir</button>
                </div>
              </article>
            ))}
          </div>
        ) : <p className="admin-empty">Nenhuma localidade importada neste navegador.</p>}
      </section>

      <section className="admin-card">
        <div className="admin-section-heading">
          <div>
            <h2>Importar ou substituir dados</h2>
            <p>Escolha uma planilha, confira o mapeamento e confirme antes de atualizar o catálogo.</p>
          </div>
        </div>

        <div className="admin-form-grid">
          <div className="admin-field admin-field--wide">
            <label htmlFor="admin-file">Planilha CSV ou Excel</label>
            <input
              id="admin-file"
              type="file"
              accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
              disabled={processing || Boolean(staged)}
              onChange={event => inspectFile(event.target.files?.[0] || null)}
            />
            {file && <small>{file.name} · {(file.size / 1048576).toFixed(2)} MB</small>}
          </div>
          {preview?.sheetNames?.length > 0 && (
            <div className="admin-field">
              <label htmlFor="admin-sheet">Aba do Excel</label>
              <select
                id="admin-sheet"
                value={selectedSheet}
                disabled={processing || Boolean(staged)}
                onChange={event => inspectFile(file, event.target.value)}
              >
                {preview.sheetNames.map(sheet => <option key={sheet} value={sheet}>{sheet}</option>)}
              </select>
            </div>
          )}
          <div className="admin-field">
            <label htmlFor="admin-locality">Nome da localidade</label>
            <input id="admin-locality" type="text" value={localityName} onChange={event => setLocalityName(event.target.value)} maxLength={80} />
          </div>
          <div className="admin-field">
            <label htmlFor="admin-action">Ação</label>
            <select id="admin-action" value={importAction} onChange={event => setImportAction(event.target.value)}>
              <option value="new">Cadastrar nova localidade</option>
              <option value="replace">Substituir localidade importada</option>
            </select>
          </div>
          {importAction === "replace" && <div className="admin-field">
            <label htmlFor="admin-replace">Localidade a substituir</label>
            <select id="admin-replace" value={replaceId} onChange={event => {
              const nextId = event.target.value;
              setReplaceId(nextId);
              const target = localDatasets.find(dataset => dataset.id === nextId);
              if(target) setLocalityName(target.localityName);
            }}>
              <option value="">Selecione</option>
              {localDatasets.map(dataset => <option key={dataset.id} value={dataset.id}>{dataset.localityName}</option>)}
            </select>
          </div>}
        </div>

        {preview && <>
          <div className="admin-preview-heading">
            <h3>Conferência das colunas</h3>
            <span>{preview.headers.length} colunas · prévia de até {preview.rows.length} registros</span>
          </div>
          <div className="admin-mapping">
            {preview.headers.map(header => (
              <div className="admin-mapping-row" key={header}>
                <span title={header}>{header}</span>
                <select
                  aria-label={`Mapeamento da coluna ${header}`}
                  value={matched[header] || ""}
                  disabled={processing || Boolean(staged)}
                  onChange={event => setMatched(current => ({ ...current, [header]: event.target.value || undefined }))}
                >
                  <option value="">Ignorar coluna</option>
                  {variableOptions.map(option => <option key={option.field} value={option.field}>{option.label} · {option.group}</option>)}
                </select>
              </div>
            ))}
          </div>
          <div className="admin-preview-table-wrap">
            <table className="admin-preview-table">
              <thead><tr>{preview.headers.slice(0, 6).map(header => <th key={header}>{header}</th>)}</tr></thead>
              <tbody>{preview.rows.slice(0, 5).map((row, index) => (
                <tr key={index}>{preview.headers.slice(0, 6).map(header => <td key={header}>{row[header] === null ? "—" : String(row[header] ?? "")}</td>)}</tr>
              ))}</tbody>
            </table>
          </div>
          {!Object.values(matched).includes("timestamp") && <p className="admin-warning">Associe uma coluna de data/hora para habilitar o processamento.</p>}
        </>}

        {processing && <div className="admin-progress" role="status" aria-live="polite">
          <strong>Processando em lotes...</strong>
          <span>{progress.processedRows.toLocaleString("pt-BR")} linhas lidas · {progress.savedRows.toLocaleString("pt-BR")} registros normalizados</span>
        </div>}

        {staged && <div className="admin-staged">
          <h3>Prévia processada — confirme para publicar</h3>
          <p>{staged.rowCount.toLocaleString("pt-BR")} registros normalizados, de {staged.sourceRowCount.toLocaleString("pt-BR")} linhas válidas da planilha.</p>
          <p>{staged.periodStart || "Sem data"} — {staged.periodEnd || "Sem data"} · {staged.variables.fields.length} variáveis reconhecidas</p>
          <div className="admin-quality">
            <span>{staged.duplicateRowsRemoved.toLocaleString("pt-BR")} duplicatas removidas</span>
            <span>{staged.invalidMeasurementRows.toLocaleString("pt-BR")} linhas sem medição numérica</span>
            <span>{staged.invalidDateRows.toLocaleString("pt-BR")} registros sem data válida</span>
            <span>{staged.conflictingObservationGroups.toLocaleString("pt-BR")} grupos com medições conflitantes</span>
            {staged.outOfOrderRows > 0 && <span>{staged.outOfOrderRows.toLocaleString("pt-BR")} registros fora da ordem cronológica</span>}
          </div>
          <div className="admin-actions">
            <button type="button" className="admin-button admin-button--secondary" onClick={cancelStagedImport}>Cancelar importação</button>
            <button type="button" className="admin-button" onClick={publishImport}>
              {importAction === "replace" ? "Confirmar substituição" : "Confirmar e cadastrar"}
            </button>
          </div>
        </div>}

        {!staged && <div className="admin-actions admin-import-actions">
          <button
            type="button"
            className="admin-button"
            onClick={processFile}
            disabled={!file || !preview || processing || !Object.values(matched).includes("timestamp")}
          >
            {processing ? "Processando..." : "Validar e processar"}
          </button>
        </div>}
      </section>

      {publishedId && <div className="admin-published" role="status">
        Localidade salva neste navegador e adicionada ao seletor do dashboard.
        <button type="button" className="admin-button" onClick={() => leaveAdmin(publishedId)}>Abrir no dashboard</button>
      </div>}

      <footer className="admin-footer">
        <button type="button" className="admin-link-button" onClick={() => { sessionStorage.removeItem(CAJUCARBO_ADMIN_SESSION); setAuthorized(false); setAuthState("login"); setError(""); }}>Encerrar sessão administrativa</button>
      </footer>
    </main>
  );
}

window.CajuCarbo = window.CajuCarbo || {};
Object.assign(window.CajuCarbo, { AdminPanel });
