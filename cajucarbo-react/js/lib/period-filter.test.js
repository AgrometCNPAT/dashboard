const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

global.window = { CajuCarbo: {} };
require("./statistics.js");
require("./period-filter.js");
require("./charts.js");
require("./data-normalizer.js");
require("./sample-loader.js");
require("./datasets.js");

const CC = window.CajuCarbo;

function dated(timestamp, values = {}){
  return { timestamp, timestampRaw: timestamp, ...values };
}

test("interpreta ISO, DD/MM/AAAA, mês escrito e rejeita datas impossíveis", () => {
  assert.equal(CC.parsePeriodDate("2024-02-29").dateKey, "2024-02-29");
  assert.equal(CC.parseTimestampToISO("2024-03-01T01:02:03Z"), "2024-03-01T01:02:03Z");
  assert.equal(CC.parsePeriodDate("29/02/2024 23:30").month, 2);
  assert.equal(CC.parsePeriodDate("31/02/2024"), null);
  assert.equal(CC.normalizePeriodMonth("Março"), 3);
  assert.equal(CC.normalizePeriodMonth("11"), 11);
});

test("Geral mantém todas as linhas e filtros anuais e mensais usam datas reais", () => {
  const rows = [
    dated("2020-12-31T23:00:00"), dated("2021-01-01T00:00:00"),
    dated("2021-01-04T00:00:00"), dated("2021-02-02T00:00:00")
  ];
  const index = CC.buildPeriodIndex(rows);
  const periods = CC.getAvailablePeriods(index);

  assert.equal(CC.filterDataByPeriod(index, { mode: "all" }).rows.length, 4);
  assert.deepEqual(CC.filterDataByPeriod(index, { mode: "year", year: 2021 }).rows, rows.slice(1));
  assert.deepEqual(CC.filterDataByPeriod(index, { mode: "month", year: 2021, month: 1 }).rows, rows.slice(1, 3));
  assert.deepEqual(periods.monthsByYear["2021"].map(item => item.value), [1, 2]);
});

test("remove linhas idênticas e mantém conflitos na mesma observação", () => {
  const matched = CC.detectVariables(["valid_time", "latitude", "longitude", "t2m_c"]).matched;
  const row = { valid_time: "2026-01-01 00:00:00", latitude: "-9", longitude: "-40.2", t2m_c: "31.2" };
  const result = CC.deduplicateRows([
    row,
    { ...row },
    { ...row, t2m_c: "30.8" },
    { ...row, latitude: "-8.9" }
  ], matched);

  assert.equal(result.duplicateCount, 1);
  assert.equal(result.rows.length, 3);
  assert.equal(result.conflicts.length, 1);
  assert.deepEqual(result.conflicts[0].differingHeaders, ["t2m_c"]);
});

test("deduplica a mesma observação sem depender de colunas auxiliares ou formato da data", () => {
  const matched = CC.detectVariables([
    "valid_time", "latitude", "longitude", "station_id", "record_id", "t2m_c", "comment"
  ]).matched;
  const result = CC.deduplicateRows([
    {
      valid_time: "2024-01-01T00:00:00",
      latitude: "-9",
      longitude: "-40.2",
      station_id: "T1",
      record_id: "R1",
      t2m_c: "22.5",
      comment: "original"
    },
    {
      valid_time: "01/01/2024 00:00",
      latitude: "-9.0",
      longitude: "-40.200",
      station_id: "T1",
      record_id: "R1",
      t2m_c: "22.5",
      comment: "copied from another sheet"
    }
  ], matched);

  assert.equal(result.duplicateCount, 1);
  assert.equal(result.rows.length, 1);
  assert.equal(result.conflicts.length, 0);
  assert.equal(CC.normalizeData(result.rows, matched)[0].station_id, "T1");
});

test("mescla campos complementares de uma observação repetida sem perder medições", () => {
  const matched = CC.detectVariables([
    "valid_time", "latitude", "longitude", "station_id", "record_id", "t2m_c", "rh", "ssrd_wm2"
  ]).matched;
  const identity = {
    valid_time: "2024-01-01T00:00:00",
    latitude: "-9",
    longitude: "-40.2",
    station_id: "T1",
    record_id: "R1",
    t2m_c: "22.5"
  };
  const result = CC.deduplicateRows([
    { ...identity, rh: "65" },
    { ...identity, ssrd_wm2: "180" }
  ], matched);

  assert.equal(result.duplicateCount, 1);
  assert.equal(result.rows.length, 1);
  assert.equal(result.conflicts.length, 0);
  const [normalized] = CC.normalizeData(result.rows, matched);
  assert.equal(normalized.rh, 65);
  assert.equal(normalized.ssrd_wm2, 180);
});

test("não faz deduplicação sem identidade suficiente para distinguir estações", () => {
  const matched = CC.detectVariables(["valid_time", "t2m_c", "source_note"]).matched;
  const result = CC.deduplicateRows([
    { valid_time: "2024-01-01T00:00:00", t2m_c: "22.5", source_note: "A" },
    { valid_time: "2024-01-01T00:00:00", t2m_c: "22.5", source_note: "B" }
  ], matched);

  assert.equal(result.duplicateCount, 0);
  assert.equal(result.rows.length, 2);
});

test("preserva medições conflitantes e observações de estações distintas", () => {
  const matched = CC.detectVariables([
    "valid_time", "latitude", "longitude", "station_id", "record_id", "t2m_c"
  ]).matched;
  const base = {
    valid_time: "2024-01-01T00:00:00",
    latitude: "-9",
    longitude: "-40.2",
    station_id: "T1",
    record_id: "R1",
    t2m_c: "22.5"
  };
  const result = CC.deduplicateRows([
    base,
    { ...base, t2m_c: "23" },
    { ...base, station_id: "T2", record_id: "R2" }
  ], matched);

  assert.equal(result.duplicateCount, 0);
  assert.equal(result.rows.length, 3);
  assert.equal(result.conflicts.length, 1);
  assert.deepEqual(result.conflicts[0].differingHeaders, ["t2m_c"]);
});

test("usa o timestamp original completo e reconhece campos dos extratos processados", () => {
  const headers = [
    "date", "time", "timestamp_original", "locality", "temperature_max_c",
    "temperature_min_c", "temperature_mean_c", "dew_point_c",
    "relative_humidity_max", "relative_humidity_mean", "relative_humidity_min",
    "solar_radiation_total", "precipitation", "wind_speed_mean",
    "atmospheric_pressure_mean", "soil_moisture_layer_1"
  ];
  const detected = CC.detectVariables(headers);
  const [normalized] = CC.normalizeData([{
    date: "2026-02-03",
    time: "06:00",
    timestamp_original: "03/02/2026 06:00",
    locality: "Localidade de teste",
    temperature_max_c: "34",
    temperature_min_c: "20",
    temperature_mean_c: "27",
    dew_point_c: "18",
    relative_humidity_max: "90",
    relative_humidity_mean: "55",
    relative_humidity_min: "35",
    solar_radiation_total: "21.5",
    precipitation: "2.4",
    wind_speed_mean: "4.5",
    atmospheric_pressure_mean: "954.2",
    soil_moisture_layer_1: "0.12"
  }], detected.matched);

  assert.equal(normalized.timestamp, "2026-02-03T06:00:00");
  assert.equal(normalized.station_name, "Localidade de teste");
  assert.equal(normalized.t2m_c_max, 34);
  assert.equal(normalized.t2m_c_min, 20);
  assert.equal(normalized.t2m_c_mean, 27);
  assert.equal(normalized.d2m_c, 18);
  assert.equal(normalized.rh_max, 90);
  assert.equal(normalized.rh_mean, 55);
  assert.equal(normalized.rh_min, 35);
  assert.equal(normalized.ssrd_mjm2_dia, 21.5);
  assert.equal(normalized.tp_mm_dia, 2.4);
  assert.equal(normalized.wind_speed_mean, 4.5);
  assert.equal(normalized.sp_hpa_mean, 954.2);
  assert.equal(normalized.swvl1, 0.12);
});

test("seletor mantém Pacajus e Berberibe e oculta localidades removidas", () => {
  assert.deepEqual(CC.CC_DATASETS.map(dataset => dataset.id), ["pacajus", "berberibe"]);
  assert.equal(CC.isRemovedLocality({
    id: "local-petrolina",
    label: "Petrolina · local",
    localityName: "Petrolina"
  }), true);
  assert.equal(CC.isRemovedLocality({
    id: "local-fazenda-petrolina",
    label: "Fazenda Petrolina · local",
    localityName: "Fazenda Petrolina"
  }), false);
  const berberibe = CC.CC_DATASETS.find(dataset => dataset.id === "berberibe");
  const pacajus = CC.CC_DATASETS.find(dataset => dataset.id === "pacajus");

  CC.CC_DATASETS.forEach(dataset => {
    const sourcePath = path.resolve(__dirname, "..", "..", dataset.path);
    assert.ok(fs.existsSync(sourcePath), `Arquivo de dados não encontrado: ${sourcePath}`);
  });
  const pacajusFallback = path.resolve(__dirname, "..", "..", pacajus.fallbackPaths[0]);
  assert.ok(fs.existsSync(pacajusFallback), `Fallback de Pacajus não encontrado: ${pacajusFallback}`);
  assert.equal(berberibe.label, "Berberibe — CE");
  assert.equal(berberibe.path, "../era5_land_Tijuca_diario.csv");
  assert.equal(berberibe.preferDailySummaries, true);
  assert.equal(berberibe.status, "available");
  assert.equal(CC.CC_DATASETS.some(dataset => dataset.id === "tijuca"), false);
  assert.equal(pacajus.path, "../era5_land_Pacajus_diario.csv");
});

test("normaliza as colunas ERA5-Land de Berberibe mantendo data diária e horário separados", () => {
  const headers = [
    "valid_time", "latitude", "longitude", "sp_pa", "sp_hpa", "tp_m", "tp_mm",
    "t2m", "t2m_c", "ssrd_jm2", "strd_jm2", "data", "t2m_c_mean",
    "ssrd_mjm2_dia", "tp_mm_dia", "swvl1_mean"
  ];
  const detected = CC.detectVariables(headers);
  const [row] = CC.normalizeData([{
    valid_time: "2000-01-01 01:00:00",
    latitude: "-4.1",
    longitude: "-38.3",
    sp_pa: "100360",
    sp_hpa: "1003.6",
    tp_m: "0.001",
    tp_mm: "1",
    t2m: "298.15",
    t2m_c: "25",
    ssrd_jm2: "360000",
    strd_jm2: "1400000",
    data: "2000-01-01",
    t2m_c_mean: "24",
    ssrd_mjm2_dia: "22",
    tp_mm_dia: "3",
    swvl1_mean: "0.36"
  }], detected.matched);

  assert.equal(Object.keys(detected.matched).length, headers.length);
  assert.equal(row.timestamp, "2000-01-01T01:00:00");
  assert.equal(row.dailyDate, "2000-01-01");
  assert.equal(row.latitude, -4.1);
  assert.equal(row.longitude, -38.3);
  assert.equal(row.sp_hpa, 1003.6);
  assert.equal(row.tp_mm, 1);
  assert.equal(row.t2m_c, 25);
  assert.equal(row.ssrd_jm2, 360000);
  assert.equal(row.strd_jm2, 1400000);
  assert.equal(row.t2m_c_mean, 24);
  assert.equal(row.ssrd_mjm2_dia, 22);
  assert.equal(row.tp_mm_dia, 3);
  assert.equal(row.swvl1_mean, 0.36);

  const rawUnits = CC.detectVariables(["valid_time", "sp_pa", "tp_m"]);
  const [converted] = CC.normalizeData([{
    valid_time: "2000-01-01 01:00:00",
    sp_pa: "100360",
    tp_m: "0.001"
  }], rawUnits.matched);
  assert.equal(converted.sp_hpa, 1003.6);
  assert.equal(converted.tp_mm, 1);
});

test("reconhece e processa todas as colunas da nova base oficial de Berberibe", () => {
  const sourcePath = path.resolve(__dirname, "..", "..", "..", "era5_land_Tijuca_diario.csv");
  const lines = fs.readFileSync(sourcePath, "utf8").replace(/^\uFEFF/, "").trimEnd().split(/\r?\n/);
  const headers = lines[0].split(";");
  const rawRows = lines.slice(1).map((line, index) => {
    const values = line.split(";");
    assert.equal(values.length, headers.length, `Quantidade de colunas inválida na linha ${index + 2}`);
    return Object.fromEntries(headers.map((header, column) => [header, values[column]]));
  });
  const detected = CC.detectVariables(headers);
  const normalized = CC.calculateDerivedVariables(CC.normalizeData(rawRows, detected.matched));

  assert.deepEqual(detected.unmatched, []);
  assert.equal(headers.length, 28);
  assert.equal(normalized.length, 9801);
  assert.equal(normalized[0].timestamp, "1999-12-31T00:00:00");
  assert.equal(normalized[0].dailyDate, "1999-12-31");
  assert.equal(normalized[0].latitude, -4.1);
  assert.equal(normalized[0].longitude, -38.3);
  assert.equal(normalized[0].tp_mm_dia, 0);
  assert.equal(normalized[0].ssrd_mjm2_dia, 0);
  assert.equal(normalized[0].strd_mjm2_dia, 4.24);
  assert.equal(normalized[0].t2m_c_mean, 25.5255);
  assert.equal(normalized[0].t2m_c_max, 25.5983);
  assert.equal(normalized[0].t2m_c_min, 25.4729);
  assert.equal(normalized[0].d2m_c, 23.195);
  assert.equal(normalized[0].rh_mean, 86.98);
  assert.equal(normalized[0].rh_max, 87.2073);
  assert.equal(normalized[0].rh_min, 86.5459);
  assert.equal(normalized[0].wind_speed_mean, 3.207);
  assert.equal(normalized[0].wind_speed_2m_mean, 2.3987);
  assert.equal(normalized[0].sp_hpa_mean, 1003.5819);
  assert.deepEqual(
    [normalized[0].swvl1, normalized[0].swvl2, normalized[0].swvl3, normalized[0].swvl4],
    [0.371, 0.2852, 0.3077, 0.3784]
  );
  assert.equal(normalized[0].valid_hours, 3);
  assert.ok(normalized.every(row => Number.isFinite(row.vpd)));
  assert.ok(normalized.every(row => Number.isFinite(row.amplitude_termica)));

  const numericFields = Array.from(new Set(Object.values(detected.matched)))
    .filter(field => !["timestamp", "latitude", "longitude"].includes(field));
  assert.ok(numericFields.every(field => normalized.every(row => Number.isFinite(row[field]))));

  const periodIndex = CC.buildPeriodIndex(normalized);
  assert.equal(periodIndex.undatedCount, 0);
  assert.equal(CC.filterDataByPeriod(periodIndex, { mode: "year", year: 2024 }).rows.length, 366);
  assert.equal(CC.filterDataByPeriod(periodIndex, { mode: "month", year: 2026, month: 10 }).rows.length, 30);
  assert.equal(CC.filterDataByPeriod(periodIndex, { mode: "week", year: 2020, week: 53 }).rows.length, 7);

  const relationSeries = CC.aggregateDailyRelationFields(normalized, ["t2m_c_mean", "rh_mean"]);
  const relationPairs = CC.alignDailyRelationFields(relationSeries, "t2m_c_mean", "rh_mean");
  assert.equal(relationPairs.length, normalized.length);
  assert.ok(Number.isFinite(CC.pearsonCorrelation(
    relationPairs.map(pair => pair.x),
    relationPairs.map(pair => pair.y)
  )));
  assert.equal(CC.calculatePeriodMetrics(normalized, ["t2m_c_mean"]).statistics.t2m_c_mean.count, normalized.length);
});

test("estatísticas diárias e totais não contam 24 repetições como dias distintos", () => {
  const rows = [dated("2020-12-31T23:00:00", {
    dailyDate: "2020-12-31", t2m_c_mean: 20, tp_mm_dia: 5, ssrd_mjm2_dia: 8
  }), ...Array.from({ length: 24 }, (_, hour) => dated(
    `2021-01-01T${String(hour).padStart(2, "0")}:00:00`,
    { dailyDate: "2021-01-01", t2m_c_mean: 30, tp_mm_dia: 7, ssrd_mjm2_dia: 10 }
  ))];
  const metrics = CC.calculatePeriodMetrics(rows, ["t2m_c_mean", "tp_mm_dia", "ssrd_mjm2_dia"]);

  assert.equal(metrics.statistics.t2m_c_mean.count, 2);
  assert.equal(metrics.statistics.t2m_c_mean.mean, 25);
  assert.equal(metrics.statistics.tp_mm_dia.count, 2);
  assert.equal(metrics.totals.tp_mm_dia, 12);
  assert.equal(metrics.totals.ssrd_mjm2_dia, 9);

  const index = CC.buildPeriodIndex(rows);
  assert.equal(CC.filterDataByPeriod(index, { mode: "year", year: 2021 }).rows.length, 24);
  assert.equal(CC.filterDataByPeriod(index, { mode: "week", year: 2020, week: 53 }).rows.length, 25);
});

test("semana ISO combina ano e número corretamente na virada do ano", () => {
  const rows = [dated("2020-12-31"), dated("2021-01-01"), dated("2021-01-04")];
  const index = CC.buildPeriodIndex(rows);
  const result = CC.filterDataByPeriod(index, { mode: "week", year: 2020, week: 53 });

  assert.deepEqual(result.rows, rows.slice(0, 2));
  assert.deepEqual(CC.getAvailablePeriods(index).weeksByYear["2020"].map(item => item.value), [53]);
});

test("filtro diário usa data em vez do timestamp horário na virada do ano", () => {
  const rows = [
    dated("2023-12-31T23:00:00", { dailyDate: "2024-01-01", t2m_c_mean: 20 }),
    dated("2024-01-01T00:00:00", { dailyDate: "2024-01-01", t2m_c_mean: 20 }),
    dated("2024-01-02T00:00:00", { dailyDate: "2024-01-02", t2m_c_mean: 21 })
  ];
  const index = CC.buildPeriodIndex(rows);

  assert.deepEqual(CC.filterDataByPeriod(index, { mode: "year", year: 2024 }).rows, rows.slice(1));
  const dailyRows = CC.filterDataByPeriod(index, { mode: "year", year: 2024 }, "daily").rows;
  assert.deepEqual(dailyRows, rows);
  assert.deepEqual(CC.getAvailablePeriods(index, "daily").years, [2024]);
  const dailyStatistics = CC.calculatePeriodMetrics(dailyRows, ["t2m_c_mean"]).statistics;
  assert.equal(dailyStatistics.t2m_c_mean.count, 2);
  assert.equal(dailyStatistics.t2m_c_mean.mean, 20.5);
});

test("trocar ano corrige mês inválido para um mês disponível", () => {
  const index = CC.buildPeriodIndex([dated("2020-12-01"), dated("2021-03-01")]);
  const periods = CC.getAvailablePeriods(index);
  const selection = CC.normalizePeriodSelection(periods, { mode: "month", year: 2020, month: 3 });

  assert.equal(selection.year, 2020);
  assert.equal(selection.month, 12);
});

test("intervalo sem registros retorna vazio e respeita limites inclusivos", () => {
  const index = CC.buildPeriodIndex([dated("2024-03-01"), dated("2024-03-31"), dated("2024-04-01")]);
  assert.equal(CC.filterDataByPeriod(index, { mode: "range", startDate: "2024-05-01", endDate: "2024-05-31" }).rows.length, 0);
  assert.equal(CC.filterDataByPeriod(index, { mode: "range", startDate: "2024-03-01", endDate: "2024-03-31" }).rows.length, 2);
  assert.equal(CC.filterDataByPeriod(index, { mode: "range", startDate: "2024-04-01", endDate: "2024-03-01" }).rows.length, 0);
});

test("datas inválidas e colunas separadas são visíveis sem descartar medições", () => {
  const detected = CC.detectVariables(["Ano", "Mês", "Semana", "Temperatura"]);
  const rows = CC.normalizeData([
    { Ano: "2024", Mês: "Março", Semana: "W09", Temperatura: "22.5" },
    { Ano: "2024", Mês: "13", Semana: "0", Temperatura: "Infinity" }
  ], detected.matched);
  const index = CC.buildPeriodIndex(rows);
  const selection = CC.filterDataByPeriod(index, { mode: "month", year: 2024, month: 3 });

  assert.equal(rows.length, 1);
  assert.equal(rows[0].period_month, 3);
  assert.equal(rows[0].period_week, 9);
  assert.deepEqual(selection.rows, rows);
  assert.equal(CC.getAvailablePeriods(index).undatedCount, 1);

  const crossoverRows = CC.normalizeData([
    { Ano: "2021", Mês: "Janeiro", Semana: "53", Temperatura: "18" }
  ], detected.matched);
  const crossoverIndex = CC.buildPeriodIndex(crossoverRows);
  assert.equal(CC.filterDataByPeriod(crossoverIndex, { mode: "week", year: 2020, week: 53 }).rows.length, 1);
});

test("reindexar dados importados atualiza opções e preserva duplicatas", () => {
  const original = [dated("2024-01-01"), dated("2024-01-01")];
  const updated = [...original, dated("2025-06-01")];
  assert.deepEqual(CC.getAvailablePeriods(CC.buildPeriodIndex(original)).years, [2024]);
  assert.deepEqual(CC.getAvailablePeriods(CC.buildPeriodIndex(updated)).years, [2024, 2025]);
  assert.equal(CC.filterDataByPeriod(CC.buildPeriodIndex(original), { mode: "all" }).rows.length, 2);
});

test("médias ignoram ausentes, totais somam chuva sem duplicar valor diário", () => {
  const rows = [
    dated("2024-01-01T00:00:00", { temperature: 10, tp_mm: 1, tp_mm_dia: 4 }),
    dated("2024-01-01T01:00:00", { temperature: 20, tp_mm: 2, tp_mm_dia: 4 }),
    dated("2024-01-02T00:00:00", { temperature: null, tp_mm: 3, tp_mm_dia: 6 })
  ];
  const metrics = CC.calculatePeriodMetrics(rows, ["temperature", "tp_mm", "tp_mm_dia"]);

  assert.equal(metrics.observationCount, 3);
  assert.equal(metrics.statistics.temperature.mean, 15);
  assert.equal(metrics.statistics.temperature.count, 2);
  assert.equal(metrics.statistics.temperature.missing, 1);
  assert.equal(metrics.totals.tp_mm, 6);
  assert.equal(metrics.totals.tp_mm_dia, 10);
});

test("completa resumos diários administrativos a partir das leituras horárias sem sobrescrever consolidações", () => {
  const hourlyRows = [
    dated("2025-01-01T00:00:00", { t2m_c: 20, rh: 80, wind_speed: 2, sp_hpa: 1000, swvl1: 0.1 }),
    dated("2025-01-01T01:00:00", { t2m_c: 24, rh: 60, wind_speed: 4, sp_hpa: 1002, swvl1: 0.3 }),
    dated("2025-01-02T00:00:00", { t2m_c: 30, t2m_c_mean: 29 })
  ];
  assert.equal(CC.calculateDerivedVariables(hourlyRows)[0].t2m_c_mean, undefined);
  const rows = CC.calculateDerivedVariables(hourlyRows, { fillDailySummaries: true });

  assert.deepEqual(rows.slice(0, 2).map(row => row.t2m_c_mean), [22, 22]);
  assert.deepEqual(rows.slice(0, 2).map(row => row.t2m_c_min), [20, 20]);
  assert.deepEqual(rows.slice(0, 2).map(row => row.t2m_c_max), [24, 24]);
  assert.deepEqual(rows.slice(0, 2).map(row => row.rh_mean), [70, 70]);
  assert.deepEqual(rows.slice(0, 2).map(row => row.wind_speed_mean), [3, 3]);
  assert.deepEqual(rows.slice(0, 2).map(row => row.sp_hpa_mean), [1001, 1001]);
  assert.deepEqual(rows.slice(0, 2).map(row => row.swvl1_mean), [0.2, 0.2]);
  assert.equal(rows[2].t2m_c_mean, 29);
  assert.equal(CC.calculatePeriodMetrics(rows, ["t2m_c_mean"]).statistics.t2m_c_mean.count, 2);
});

test("radiação global é a média dos acumulados diários válidos no período filtrado", () => {
  const rows = [
    dated("2024-03-04T00:00:00", { ssrd_mjm2_dia: 5 }),
    dated("2024-03-04T01:00:00", { ssrd_mjm2_dia: 15 }),
    dated("2024-03-05T00:00:00", { ssrd_mjm2_dia: 30 }),
    dated("2024-03-06T00:00:00", { ssrd_mjm2_dia: null }),
    dated("2024-03-11T00:00:00", { ssrd_mjm2_dia: 40 }),
    dated("2025-03-04T00:00:00", { ssrd_mjm2_dia: 50 }),
    dated(null, { ssrd_mjm2_dia: 999 })
  ];
  const index = CC.buildPeriodIndex(rows);
  const metricFor = selection => {
    const filteredRows = CC.filterDataByPeriod(index, selection).rows;
    return CC.calculatePeriodMetrics(filteredRows, ["ssrd_mjm2_dia"]).totals.ssrd_mjm2_dia;
  };

  assert.equal(metricFor({ mode: "all" }), 32.5);
  assert.ok(Math.abs(metricFor({ mode: "year", year: 2024 }) - (80 / 3)) < 1e-12);
  assert.ok(Math.abs(metricFor({ mode: "month", year: 2024, month: 3 }) - (80 / 3)) < 1e-12);
  assert.equal(metricFor({ mode: "week", year: 2024, week: 10 }), 20);
});

test("séries temporais agrupam por mês, semana e dia sem médias de médias", () => {
  const monthly = CC.groupDataForCharts(
    ["2024-01-01", "2024-01-02", "2024-02-01"],
    [{ name: "T", values: [10, 20, 40] }]
  );
  assert.equal(monthly.groupBy, "month");
  assert.deepEqual(monthly.series[0].values, [15, 40]);

  const weekly = CC.groupDataForCharts(
    ["2024-03-01", "2024-03-04", "2024-03-11"],
    [{ name: "T", values: [10, 20, 40] }]
  );
  assert.equal(weekly.groupBy, "week");
  assert.deepEqual(weekly.series[0].values, [10, 20, 40]);

  const daily = CC.groupDataForCharts(
    ["2024-03-01T00:00:00", "2024-03-01T01:00:00"],
    [{ name: "T", values: [10, null] }]
  );
  assert.equal(daily.groupBy, "day");
  assert.deepEqual(daily.series[0].values, [10]);

  const dailyAcrossMonths = CC.groupDataForCharts(
    ["2024-01-01T00:00:00", "2024-01-01T01:00:00", "2024-02-01T00:00:00"],
    [{ name: "T", values: [10, 20, 40] }],
    "day"
  );
  assert.equal(dailyAcrossMonths.groupBy, "day");
  assert.deepEqual(dailyAcrossMonths.series[0].values, [15, 40]);

  const rainfall = CC.groupDataForCharts(
    ["2024-01-01", "2024-01-02", "2024-02-01"],
    [{ name: "Chuva", aggregate: "sum", values: [1, 2, 4] }]
  );
  assert.deepEqual(rainfall.series[0].values, [3, 4]);
});

test("agrega séries diárias repetidas uma vez por dia e respeita semântica semanal", () => {
  const rows = [
    dated("2024-03-04T00:00:00", { daily_max: 30, daily_mean: 25, solar: 10, dew: 10 }),
    dated("2024-03-04T01:00:00", { daily_max: 30, daily_mean: 25, solar: 10, dew: 12 }),
    dated("2024-03-06T00:00:00", { daily_max: 32, daily_mean: 27, solar: 12, dew: 14 })
  ];
  const definitions = [
    { field: "daily_max", operation: "max", dailySummary: true },
    { field: "daily_mean", operation: "mean", dailySummary: true },
    { field: "solar", operation: "sum", dailySummary: true },
    { field: "dew", operation: "mean", dailySummary: false }
  ];
  const daily = CC.aggregateMeteorologySeries(rows, definitions, "day");
  assert.deepEqual(daily[0].values, [30, null, 32]);
  assert.deepEqual(daily[1].values, [25, null, 27]);
  assert.deepEqual(daily[2].values, [10, null, 12]);
  assert.deepEqual(daily[3].values, [11, null, 14]);
  assert.equal(daily[0].statistics.maxTimestamp, "2024-03-06T00:00:00");

  const weekly = CC.aggregateMeteorologySeries(rows, definitions, "week");
  assert.deepEqual(weekly[0].values, [32]);
  assert.deepEqual(weekly[2].values, [22]);
  assert.deepEqual(weekly[3].values, [12]);
});

test("resumos diários usam a coluna data e séries horárias permanecem em valid_time", () => {
  const rows = [
    dated("2023-12-31T23:00:00", { dailyDate: "2024-01-01", daily_mean: 20, hourly: 2 }),
    dated("2024-01-01T00:00:00", { dailyDate: "2024-01-01", daily_mean: 20, hourly: 4 })
  ];
  const index = CC.buildPeriodIndex(rows);
  assert.deepEqual(CC.filterDataByPeriod(index, { mode: "year", year: 2023 }).rows, rows.slice(0, 1));
  const result = CC.aggregateMeteorologySeries(rows, [
    { field: "daily_mean", operation: "mean", dailySummary: true },
    { field: "hourly", operation: "mean" }
  ], "day");

  assert.deepEqual(result[0].timestamps, ["2024-01-01T00:00:00"]);
  assert.deepEqual(result[0].values, [20]);
  assert.deepEqual(result[1].timestamps, ["2023-12-31T23:00:00", "2024-01-01T00:00:00"]);
  assert.deepEqual(result[1].values, [2, 4]);
});

test("resolução horária preserva registros e mantém resumos diários em pontos diários", () => {
  const rows = [
    dated("2024-03-04T00:00:00", { daily_mean: 25, dew: 10 }),
    dated("2024-03-04T01:00:00", { daily_mean: 25, dew: 12 }),
    dated("2024-03-05T00:00:00", { daily_mean: 26, dew: 11 })
  ];
  const result = CC.aggregateMeteorologySeries(rows, [
    { field: "daily_mean", operation: "mean", dailySummary: true },
    { field: "dew", operation: "mean", dailySummary: false }
  ], "hour");

  assert.deepEqual(result[0].values, [25, 26]);
  assert.deepEqual(result[0].timestamps, ["2024-03-04T00:00:00", "2024-03-05T00:00:00"]);
  assert.equal(result[1].values.length, 25);
  assert.deepEqual(result[1].values.slice(0, 3), [10, 12, null]);
});

test("corrige ruído negativo pequeno de chuva e exclui valor negativo fora da tolerância", () => {
  const rows = [
    dated("2024-03-01T00:00:00", { rain: -0.00001 }),
    dated("2024-03-02T00:00:00", { rain: -0.01 }),
    dated("2024-03-03T00:00:00", { rain: 2 })
  ];
  const [rain] = CC.aggregateMeteorologySeries(rows, [
    { field: "rain", operation: "sum", dailySummary: true, nonNegative: true, precisionTolerance: 0.0001 }
  ], "day");

  assert.deepEqual(rain.values, [0, null, 2]);
  assert.equal(rain.precisionAdjustedValues, 1);
  assert.equal(rain.invalidValueCount, 1);
  assert.equal(rain.statistics.min, 0);
});

test("agrega totais diários por mês e ano sem preencher períodos ausentes", () => {
  const rows = [
    dated("2024-01-31T00:00:00", { solar: 1, dew: 10 }),
    dated("2024-02-01T00:00:00", { solar: 2, dew: 20 }),
    dated("2025-01-01T00:00:00", { solar: 4, dew: 40 })
  ];
  const definitions = [
    { field: "solar", operation: "sum", dailySummary: true },
    { field: "dew", operation: "mean", dailySummary: false }
  ];
  const monthly = CC.aggregateMeteorologySeries(rows, definitions, "month");
  assert.equal(monthly[0].values.length, 13);
  assert.deepEqual(monthly[0].values.slice(0, 3), [1, 2, null]);
  assert.equal(monthly[0].values[12], 4);

  const yearly = CC.aggregateMeteorologySeries(rows, definitions, "year");
  assert.deepEqual(yearly[0].values, [3, 4]);
  assert.deepEqual(yearly[1].values, [15, 40]);
});

test("importa planilhas Excel com múltiplas abas e ignora linhas de metadados", async () => {
  const sheet1 = [
    { Data: "01/01/2024", Temperatura: 20 },
    { Data: "02/01/2024", Temperatura: 22 },
    { Data: "Metadata", Temperatura: "linha de texto" }
  ];
  const sheet2 = [
    { Data: "03/01/2024", Temperatura: 24 },
    { Data: "04/01/2024", Temperatura: 26 },
    { Data: "Resumo", Temperatura: null }
  ];

  const originalXlsx = global.window.XLSX;
  global.window.XLSX = {
    read: () => ({
      SheetNames: ["Primeira guia", "Segunda guia"],
      Sheets: {
        "Primeira guia": { A1: { v: "Data" }, B1: { v: "Temperatura" }, A2: { v: "01/01/2024" }, B2: { v: 20 }, A3: { v: "02/01/2024" }, B3: { v: 22 }, A4: { v: "Metadata" }, B4: { v: "linha de texto" } },
        "Segunda guia": { A1: { v: "Data" }, B1: { v: "Temperatura" }, A2: { v: "03/01/2024" }, B2: { v: 24 }, A3: { v: "04/01/2024" }, B3: { v: 26 }, A4: { v: "Resumo" }, B4: { v: null } }
      }
    }),
    utils: {
      sheet_to_json: (sheet, options) => {
        const values = [];
        const rows = Object.entries(sheet).filter(([key]) => /^[A-Z]+\d+$/.test(key));
        const maxRow = Math.max(...rows.map(([key]) => parseInt(key.replace(/^[A-Z]+/, ''), 10)));
        const maxCol = Math.max(...rows.map(([key]) => key.replace(/\d+$/, '').split('').reduce((sum, ch) => sum * 26 + (ch.charCodeAt(0)-64), 0)));
        for (let rowNum = 2; rowNum <= maxRow; rowNum++) {
          const row = {};
          for (let colNum = 1; colNum <= maxCol; colNum++) {
            const key = String.fromCharCode(64 + colNum) + rowNum;
            if (sheet[key] !== undefined) row[String.fromCharCode(64 + colNum)] = sheet[key].v;
          }
          if (row['A'] && String(row['A']).trim() !== 'Data') values.push({ Data: row['A'], Temperatura: row['B'] });
        }
        return values;
      }
    }
  };

  const file = { name: "dados.xlsx", arrayBuffer: async () => new ArrayBuffer(8) };
  const parsed = await CC.parseUploadedDataset(file);

  assert.equal(parsed.headers.length, 2);
  assert.equal(parsed.rows.length, 4);
  assert.deepEqual(parsed.rows.map(r => r.Data), ["01/01/2024", "02/01/2024", "03/01/2024", "04/01/2024"]);

  global.window.XLSX = originalXlsx;
});

test("alinha relações por data, deduplica resumos e agrega chuva e energia horárias", () => {
  const rows = [
    dated("2024-01-01T00:00:00", { dailyDate: "2024-01-01", t2m_c_mean: 20, tp_mm: 0.1, ssrd_jm2: 100 }),
    dated("2024-01-01T01:00:00", { dailyDate: "2024-01-01", t2m_c_mean: 22, tp_mm: 0.2, ssrd_jm2: 200 }),
    dated("2024-01-02T00:00:00", { dailyDate: "2024-01-02", t2m_c_mean: 24, tp_mm: 0.3, ssrd_jm2: 300 }),
    dated("2024-01-03T00:00:00", { dailyDate: "2024-01-03", t2m_c_mean: 26, tp_mm: null, ssrd_jm2: 400 })
  ];
  const series = CC.aggregateDailyRelationFields(rows, ["t2m_c_mean", "tp_mm", "ssrd_jm2"]);

  assert.deepEqual(Array.from(series.t2m_c_mean.entries()), [
    ["2024-01-01", 20], ["2024-01-02", 24], ["2024-01-03", 26]
  ]);
  assert.deepEqual(Array.from(series.tp_mm.keys()), ["2024-01-01", "2024-01-02"]);
  assert.ok(Math.abs(series.tp_mm.get("2024-01-01") - 0.3) < 1e-12);
  assert.equal(series.tp_mm.get("2024-01-02"), 0.3);
  assert.deepEqual(Array.from(series.ssrd_jm2.entries()), [
    ["2024-01-01", 300], ["2024-01-02", 300], ["2024-01-03", 400]
  ]);
  const pairs = CC.alignDailyRelationFields(series, "t2m_c_mean", "tp_mm");
  assert.deepEqual(pairs.map(pair => pair.date), ["2024-01-01", "2024-01-02"]);
  assert.deepEqual(pairs.map(pair => pair.x), [20, 24]);
  assert.ok(pairs.every(pair => Math.abs(pair.y - 0.3) < 1e-12));
});

test("regressão informa r, R² e inclinação e omite métricas inválidas", () => {
  const exact = CC.calculateScatterMetrics([1, 2, 3, 4, 5], [2, 4, 6, 8, 10]);
  assert.equal(exact.count, 5);
  assert.equal(exact.r, 1);
  assert.equal(exact.r2, 1);
  assert.equal(exact.slope, 2);
  assert.equal(exact.intercept, 0);

  const constant = CC.calculateScatterMetrics([1, 2, 3, 4, 5], [7, 7, 7, 7, 7]);
  assert.equal(constant.count, 5);
  assert.equal(constant.r, null);
  assert.equal(constant.r2, null);
  assert.equal(constant.slope, null);

  const insufficient = CC.calculateScatterMetrics([1, 2, 3, 4], [2, 4, 6, 8]);
  assert.equal(insufficient.count, 4);
  assert.equal(insufficient.r, null);
  assert.equal(insufficient.slope, null);
});