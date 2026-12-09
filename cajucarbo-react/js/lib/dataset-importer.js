const LOCAL_IMPORT_BATCH_SIZE = 2000;
const LOCAL_STORAGE_RESERVE_BYTES = 8 * 1024 * 1024;
const LOCAL_EXCEL_MAX_BYTES = 64 * 1024 * 1024;

function localImportError(error){
  if(error?.name === "QuotaExceededError"){
    return new Error("O navegador ficou sem espaço durante a importação. O catálogo anterior foi preservado; libere espaço e tente novamente.");
  }
  return error instanceof Error ? error : new Error(String(error || "Falha ao importar o arquivo."));
}

function localImportHeaders(values){
  return (values || []).map((value, index) => {
    const header = String(value ?? "").trim().replace(/^\uFEFF/, "");
    return header || `Coluna ${index + 1}`;
  });
}

function localImportRowsFromMatrix(matrix, headers){
  return (matrix || []).map(values => {
    const row = {};
    headers.forEach((header, index) => {
      row[header] = values[index] === "" || values[index] === undefined ? null : values[index];
    });
    return row;
  });
}

function localImportSheetMatrix(sheet, startOffset, count){
  const ref = sheet?.["!ref"];
  if(!ref) return [];
  const usedRange = window.XLSX.utils.decode_range(ref);
  const startRow = usedRange.s.r + startOffset;
  if(startRow > usedRange.e.r) return [];
  const range = {
    s: { r: startRow, c: usedRange.s.c },
    e: { r: Math.min(usedRange.e.r, startRow + count - 1), c: usedRange.e.c }
  };
  return window.XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    range,
    raw: true,
    defval: null,
    blankrows: false
  });
}

function inspectLocalCSV(file){
  return new Promise((resolve, reject) => {
    window.Papa.parse(file, {
      header: true,
      preview: 61,
      skipEmptyLines: true,
      transformHeader: header => String(header || "").trim().replace(/^\uFEFF/, ""),
      complete: result => {
        if(result.errors?.length){
          reject(new Error(`CSV inválido: ${result.errors[0].message}`));
          return;
        }
        const headers = window.CajuCarbo.normalizeCSVFields(result.meta.fields || []);
        const rows = window.CajuCarbo.sanitizeImportedRows(result.data || []);
        if(!headers.length || !rows.length){
          reject(new Error("O arquivo não contém cabeçalhos e registros para importar."));
          return;
        }
        resolve({ fileName: file.name, headers, rows, sheetNames: [], selectedSheet: "" });
      },
      error: reject
    });
  });
}

async function inspectLocalExcel(file, selectedSheet){
  if(!window.XLSX) throw new Error("A biblioteca de leitura Excel não foi carregada.");
  if(file.size > LOCAL_EXCEL_MAX_BYTES){
    throw new Error("Para reduzir o risco de falta de memória, arquivos Excel acima de 64 MB não são aceitos. Exporte a aba desejada como CSV para processamento em lotes.");
  }
  const workbook = window.XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
  const sheetNames = workbook.SheetNames || [];
  if(!sheetNames.length) throw new Error("A planilha não contém abas.");
  const activeSheet = sheetNames.includes(selectedSheet) ? selectedSheet : sheetNames[0];
  const sheet = workbook.Sheets[activeSheet];
  const matrix = localImportSheetMatrix(sheet, 0, 61);
  const headers = localImportHeaders(matrix[0] || []);
  const rows = window.CajuCarbo.sanitizeImportedRows(localImportRowsFromMatrix(matrix.slice(1), headers));
  if(!headers.length || !rows.length) throw new Error("A aba selecionada não contém cabeçalhos e registros para importar.");
  return { fileName: file.name, headers, rows, sheetNames, selectedSheet: activeSheet };
}

async function inspectLocalDatasetFile(file, selectedSheet){
  if(!file || !file.name) throw new Error("Selecione um arquivo CSV ou Excel.");
  const extension = file.name.split(".").pop().toLowerCase();
  if(file.size > 10 * 1024 * 1024) await verifyLocalImportQuota(file);
  if(extension === "csv") return inspectLocalCSV(file);
  if(extension === "xlsx" || extension === "xls") return inspectLocalExcel(file, selectedSheet);
  throw new Error("Formato não suportado. Selecione .csv, .xlsx ou .xls.");
}

function localImportTimestampHeader(matched){
  const priorities = ["valid_time", "timestamp_original", "data_hora", "datetime", "timestamp", "date", "data"];
  return Object.keys(matched)
    .filter(header => matched[header] === "timestamp")
    .sort((left, right) => {
      const leftIndex = priorities.indexOf(window.CajuCarbo.slugHeader(left));
      const rightIndex = priorities.indexOf(window.CajuCarbo.slugHeader(right));
      return (leftIndex < 0 ? priorities.length : leftIndex) - (rightIndex < 0 ? priorities.length : rightIndex);
    })[0];
}

function newLocalStorageKey(){
  return window.crypto?.randomUUID
    ? `stage-${window.crypto.randomUUID()}`
    : `stage-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function verifyLocalImportQuota(file){
  const estimate = await window.CajuCarbo.estimateLocalStorage();
  if(!estimate){
    if(file.size > 10 * 1024 * 1024){
      throw new Error("Não foi possível verificar a quota de armazenamento deste navegador. A importação de arquivos acima de 10 MB foi bloqueada para evitar perda de dados.");
    }
    return { available: null, required: file.size };
  }
  const available = Math.max(0, Number(estimate.quota || 0) - Number(estimate.usage || 0));
  const required = Math.ceil(file.size * 4 + LOCAL_STORAGE_RESERVE_BYTES);
  if(available < required){
    throw new Error(`Espaço insuficiente no navegador: disponíveis ${Math.round(available / 1048576)} MB; estimativa necessária ${Math.round(required / 1048576)} MB. Remova dados locais ou escolha um arquivo menor.`);
  }
  return { available, required };
}

async function processLocalRows(rows, matched, state, onProgress){
  const cleanedRows = window.CajuCarbo.sanitizeImportedRows(rows);
  if(!cleanedRows.length) return;
  state.sourceRowCount += cleanedRows.length;

  const deduplicated = window.CajuCarbo.deduplicateRows(cleanedRows, matched);
  state.duplicateRowsRemoved += deduplicated.duplicateCount;
  state.conflictingObservationGroups += deduplicated.conflicts.length;
  const normalizedBase = window.CajuCarbo.normalizeData(deduplicated.rows, matched);
  state.invalidMeasurementRows += Math.max(0, deduplicated.rows.length - normalizedBase.length);
  const normalized = window.CajuCarbo.calculateDerivedVariables(normalizedBase, { fillDailySummaries: true });

  normalized.forEach(row => {
    if(!row.timestamp) state.invalidDateRows++;
    else {
      if(state.periodStart === null || row.timestamp < state.periodStart) state.periodStart = row.timestamp;
      if(state.periodEnd === null || row.timestamp > state.periodEnd) state.periodEnd = row.timestamp;
      if(state.previousTimestamp && row.timestamp < state.previousTimestamp) state.outOfOrderRows++;
      state.previousTimestamp = row.timestamp;
    }
    if(row.latitude !== null && state.latitude === null) state.latitude = row.latitude;
    if(row.longitude !== null && state.longitude === null) state.longitude = row.longitude;
    const station = row.station_name && row.station_id && row.station_name !== row.station_id
      ? `${row.station_name} (${row.station_id})`
      : (row.station_name || row.station_id);
    if(station && !state.stationLabels.has(station)) state.stationLabels.add(station);
  });

  for(let offset = 0; offset < normalized.length; offset += LOCAL_IMPORT_BATCH_SIZE){
    const batch = normalized.slice(offset, offset + LOCAL_IMPORT_BATCH_SIZE);
    await window.CajuCarbo.writeLocalDatasetChunk(state.storageKey, state.chunkIndex++, batch);
    state.rowCount += batch.length;
    if(state.sampleRows.length < 12) state.sampleRows.push(...batch.slice(0, 12 - state.sampleRows.length));
  }
  onProgress?.({ processedRows: state.sourceRowCount, savedRows: state.rowCount });
}

function timestampGroupKey(row, timestampHeader, rowNumber){
  const dailyDate = window.CajuCarbo.parseTimestampToISO(row?.data)?.slice(0, 10);
  if(dailyDate) return dailyDate;
  const timestamp = window.CajuCarbo.parseTimestampToISO(row?.[timestampHeader]);
  return timestamp?.slice(0, 10) || `invalid-${rowNumber}`;
}

async function processLocalRowsByDay(rows, matched, timestampHeader, state, onProgress){
  let batch = [];
  let currentDate = null;
  const flush = async () => {
    if(!batch.length) return;
    await processLocalRows(batch, matched, state, onProgress);
    batch = [];
  };
  for(let index = 0; index < rows.length; index++){
    const dateKey = timestampGroupKey(rows[index], timestampHeader, state.sourceRowCount + index);
    if(currentDate !== null && dateKey !== currentDate && batch.length >= LOCAL_IMPORT_BATCH_SIZE){
      await flush();
    }
    batch.push(rows[index]);
    currentDate = dateKey;
  }
  await flush();
}

async function processLocalCSV(file, matched, state, onProgress){
  const timestampHeader = localImportTimestampHeader(matched);
  let headers = null;
  let pendingRows = [];
  let rowNumber = 0;
  let parserFailure = null;

  const consume = async rows => {
    const combined = pendingRows.concat(rows);
    if(!combined.length) return;
    const lastKey = timestampGroupKey(combined[combined.length - 1], timestampHeader, rowNumber);
    let splitAt = combined.length - 1;
    while(splitAt > 0 && timestampGroupKey(combined[splitAt - 1], timestampHeader, rowNumber - (combined.length - splitAt)) === lastKey){
      splitAt--;
    }
    pendingRows = combined.slice(splitAt);
    await processLocalRowsByDay(combined.slice(0, splitAt), matched, timestampHeader, state, onProgress);
  };

  await new Promise((resolve, reject) => {
    window.Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      dynamicTyping: false,
      chunkSize: 1024 * 1024,
      transformHeader: header => String(header || "").trim().replace(/^\uFEFF/, ""),
      chunk(results, parser){
        parser.pause();
        if(!headers) headers = window.CajuCarbo.normalizeCSVFields(results.meta.fields || []);
        rowNumber += (results.data || []).length;
        if(results.errors?.length){
          parserFailure = new Error(`CSV inválido: ${results.errors[0].message}`);
          parser.abort();
          reject(parserFailure);
          return;
        }
        consume(results.data || [])
          .then(() => parser.resume())
          .catch(error => {
            parserFailure = localImportError(error);
            parser.abort();
            reject(parserFailure);
          });
      },
      complete(){
        if(parserFailure) return;
        if(!headers?.length){
          reject(new Error("O CSV não contém cabeçalhos válidos."));
          return;
        }
        consume([])
          .then(async () => {
            if(pendingRows.length){
              await processLocalRowsByDay(pendingRows, matched, timestampHeader, state, onProgress);
              pendingRows = [];
            }
            resolve();
          })
          .catch(error => reject(localImportError(error)));
      },
      error: error => reject(localImportError(error))
    });
  });
}

async function processLocalExcel(file, matched, selectedSheet, state, onProgress){
  if(file.size > LOCAL_EXCEL_MAX_BYTES){
    throw new Error("Para reduzir o risco de falta de memória, arquivos Excel acima de 64 MB não são aceitos. Exporte a aba desejada como CSV para processamento em lotes.");
  }
  if(!window.XLSX) throw new Error("A biblioteca de leitura Excel não foi carregada.");
  const workbook = window.XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
  const sheetName = selectedSheet || workbook.SheetNames?.[0];
  if(!sheetName || !workbook.Sheets[sheetName]) throw new Error("A aba selecionada não existe mais no arquivo.");
  const sheet = workbook.Sheets[sheetName];
  const range = sheet["!ref"] ? window.XLSX.utils.decode_range(sheet["!ref"]) : null;
  if(!range) throw new Error("A aba selecionada está vazia.");
  const headerMatrix = localImportSheetMatrix(sheet, 0, 1);
  const headers = localImportHeaders(headerMatrix[0] || []);
  if(!headers.length) throw new Error("Não foi possível ler o cabeçalho da aba selecionada.");

  const rowCount = range.e.r - range.s.r;
  let pendingRows = [];
  let processed = 0;
  for(let offset = 1; offset <= rowCount; offset += LOCAL_IMPORT_BATCH_SIZE){
    const matrix = localImportSheetMatrix(sheet, offset, LOCAL_IMPORT_BATCH_SIZE);
    const rows = localImportRowsFromMatrix(matrix, headers);
    processed += rows.length;
    const combined = pendingRows.concat(rows);
    if(!combined.length) continue;
    const timestampHeader = localImportTimestampHeader(matched);
    const lastKey = timestampGroupKey(combined[combined.length - 1], timestampHeader, processed);
    let splitAt = combined.length - 1;
    while(splitAt > 0 && timestampGroupKey(combined[splitAt - 1], timestampHeader, processed - (combined.length - splitAt)) === lastKey) splitAt--;
    pendingRows = combined.slice(splitAt);
    await processLocalRowsByDay(combined.slice(0, splitAt), matched, timestampHeader, state, onProgress);
  }
  if(pendingRows.length){
    await processLocalRowsByDay(pendingRows, matched, localImportTimestampHeader(matched), state, onProgress);
  }
}

async function processLocalDatasetFile(file, matched, selectedSheet, onProgress){
  if(!Object.values(matched || {}).includes("timestamp")){
    throw new Error("Associe uma coluna de data/hora antes de processar o arquivo.");
  }
  const measurementFields = Object.values(matched).filter(field =>
    field && !["timestamp", "period_year", "period_month", "period_week", "latitude", "longitude", "station_id", "station_name", "record_id"].includes(field)
  );
  if(!measurementFields.length) throw new Error("Associe ao menos uma variável meteorológica reconhecida.");

  const quota = await verifyLocalImportQuota(file);
  const state = {
    storageKey: newLocalStorageKey(),
    chunkIndex: 0,
    rowCount: 0,
    sourceRowCount: 0,
    duplicateRowsRemoved: 0,
    conflictingObservationGroups: 0,
    invalidMeasurementRows: 0,
    invalidDateRows: 0,
    outOfOrderRows: 0,
    previousTimestamp: null,
    periodStart: null,
    periodEnd: null,
    latitude: null,
    longitude: null,
    stationLabels: new Set(),
    sampleRows: []
  };

  try{
    const extension = file.name.split(".").pop().toLowerCase();
    if(extension === "csv") await processLocalCSV(file, matched, state, onProgress);
    else if(extension === "xlsx" || extension === "xls") await processLocalExcel(file, matched, selectedSheet, state, onProgress);
    else throw new Error("Formato não suportado. Selecione .csv, .xlsx ou .xls.");
    if(!state.rowCount) throw new Error("Nenhum registro com variável meteorológica numérica válida foi encontrado.");
    if(state.outOfOrderRows){
      throw new Error(`${state.outOfOrderRows.toLocaleString("pt-BR")} registros estão fora da ordem cronológica. Reordene a planilha pela coluna de data/hora e tente novamente para evitar resumos diários incorretos.`);
    }
    return {
      ...state,
      variables: { matched: { ...matched }, fields: Array.from(new Set(measurementFields)) },
      quota
    };
  } catch(error){
    try{
      await window.CajuCarbo.deleteLocalStorageKey(state.storageKey);
    } catch(cleanupError){
      throw new Error(`${localImportError(error).message} A limpeza dos dados temporários também falhou: ${cleanupError.message}`);
    }
    throw localImportError(error);
  }
}

window.CajuCarbo = window.CajuCarbo || {};
Object.assign(window.CajuCarbo, {
  inspectLocalDatasetFile,
  processLocalDatasetFile
});
