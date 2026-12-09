/* =========================================================
   sections.jsx
   Seções ambientais consolidadas, análises e Produção Nacional.
   — Gráficos limpos, fluidos e altamente informativos para
     análise agronômica e tomada de decisão no campo.
   ========================================================= */

var { useEffect, useMemo, useState: useStateS } = React;
var CC = window.CajuCarbo;
var { fmt, PlotlyChart, EmptyState } = CC;
var NUMERIC_FIELD_LABELS = CC.NUMERIC_FIELD_LABELS;
var DAILY_RELATION_FIELDS = Object.keys(NUMERIC_FIELD_LABELS).filter(CC.isDailySummaryField);
var HOURLY_RELATION_FIELDS = Object.keys(NUMERIC_FIELD_LABELS).filter(field => !CC.isDailySummaryField(field));

function getField(normalized, field){
  return normalized.map(r => r[field]);
}
function onlyNumbers(arr){ return window.CajuCarbo.onlyNumbers(arr); }

function formatScatterMetric(value, decimals=3){
  return value === null || value === undefined || !Number.isFinite(Number(value))
    ? "—"
    : Number(value).toLocaleString("pt-BR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function relationInterpretation(metrics){
  if(metrics.count < 5) return `Há ${metrics.count} pares diários válidos; são necessários ao menos 5 para estimar a associação.`;
  if(metrics.r === null) return "A variação de pelo menos uma variável é insuficiente para calcular uma correlação confiável.";
  const direction = metrics.r < 0 ? "inversa" : "direta";
  const magnitude = Math.abs(metrics.r) >= 0.7 ? "forte" : Math.abs(metrics.r) >= 0.4 ? "moderada" : "fraca";
  return `Associação linear ${magnitude} e ${direction} (r = ${formatScatterMetric(metrics.r)}). Correlação não implica causalidade; sazonalidade e autocorrelação podem influenciar o resultado.`;
}

function relationAxisLabel(field){
  const label = NUMERIC_FIELD_LABELS[field] || field;
  if(CC.isDailySummaryField(field)){
    return /di[aá]ri/i.test(label) ? label : `${label} · valor diário`;
  }
  const aggregation = CC.isSummedHourlyField(field) ? "Total diário" : "Média diária";
  return `${aggregation} · ${label}`;
}

function relationFieldUnit(field){
  return NUMERIC_FIELD_LABELS[field]?.match(/\(([^()]*)\)$/)?.[1] || "";
}

function distributionValues(normalized, field){
  if(!CC.isDailySummaryField(field)) return onlyNumbers(getField(normalized, field));
  const byDate = CC.aggregateDailyRelationFields(normalized, [field])[field];
  return Array.from(byDate?.values() || []);
}

function timestamps(normalized){ return normalized.map(r => r.timestamp); }

/** Componente auxiliar para caixas de contexto agronômico */
function AgroGuide({ title, badge, badgeType="blue", items = [], children }){
  const modifier = badgeType === "green" ? "chart-agro-guide--green" : badgeType === "amber" ? "chart-agro-guide--amber" : "";
  const tagClass = `badge-tag badge-tag--${badgeType}`;
  return (
    <div className={`chart-agro-guide ${modifier}`}>
      <div className="chart-agro-guide__header">
        {badge && <span className={tagClass}>{badge}</span>}
        <span>{title}</span>
      </div>
      {children}
      {items.map((it, idx) => (
        <p key={idx}><strong>{it.label}:</strong> {it.text}</p>
      ))}
    </div>
  );
}

/* =========================== 01 — VISÃO GERAL =========================== */
function overviewDateLabel(value){
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : String(value || "Não identificado");
}

function periodSelectionLabel(selection, metadata){
  if(!selection || selection.mode === "all"){
    if(!metadata.periodStart || !metadata.periodEnd) return "Período não identificado";
    return `${overviewDateLabel(metadata.periodStart)} — ${overviewDateLabel(metadata.periodEnd)}`;
  }
  if(selection.mode === "year") return `Ano ${selection.year}`;
  if(selection.mode === "month"){
    const month = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" })
      .format(new Date(Date.UTC(selection.year, selection.month - 1, 1)));
    return `${month} de ${selection.year}`;
  }
  if(selection.mode === "week") return `Semana ${selection.week} · ${selection.year}`;
  if(selection.mode === "range") return `${overviewDateLabel(selection.startDate || "Início")} — ${overviewDateLabel(selection.endDate || "Fim")}`;
  return periodSelectionLabel({ mode: "all" }, metadata);
}

function WeatherMetric({ label, value, unit, period, marker, decimals=1, gaugeMax, gaugeTone }){
  const hasValue = typeof value === "number" && Number.isFinite(value);
  const displayValue = hasValue && gaugeMax ? Math.max(0, Math.min(gaugeMax, value)) : value;
  const gaugeValue = hasValue && gaugeMax ? displayValue / gaugeMax * 100 : 0;
  const gaugeToneClass = gaugeTone ? ` weather-metric--gauge-${gaugeTone}` : "";
  return (
    <article className={"weather-metric" + (gaugeMax ? " weather-metric--gauge" : "") + gaugeToneClass}>
      <div className="weather-metric__top">
        <span className="weather-metric__marker" aria-hidden="true">{marker}</span>
        <h3>{label}</h3>
      </div>
      {gaugeMax && hasValue ? (
        <div className="weather-gauge" role="meter" aria-label={label} aria-valuemin="0" aria-valuemax={gaugeMax} aria-valuenow={displayValue}
          style={{"--gauge-value": `${gaugeValue}%`}}>
          <div className="weather-gauge__inner">
            <strong>{fmt(displayValue, decimals)}</strong><span>{unit}</span>
          </div>
        </div>
      ) : (
        <div className={"weather-metric__value" + (!hasValue ? " is-missing" : "")}>
          {hasValue ? <><strong>{fmt(value, decimals)}</strong><span>{unit}</span></> : <span>Sem dados disponíveis</span>}
        </div>
      )}
      <div className="weather-metric__period">{period}</div>
    </article>
  );
}

function OverviewSection({ data }){
  const { hasData, metadata, statistics, periodTotals, selectedPeriod, missingOverviewFields = [] } = data;
  if(!hasData) return (
    <>
      <div className="view-header">
        <div className="eyebrow">CAJUCARBO — MONITORAMENTO METEOROLÓGICO</div>
        <h1>Visão Geral</h1>
      </div>
      <EmptyState title="Carregando dados meteorológicos..." desc="Os indicadores aparecerão após a leitura da base selecionada." />
    </>
  );

  const period = periodSelectionLabel(selectedPeriod, metadata);
  if(!data.normalized.length) return (
    <>
      <div className="view-header weather-overview__header">
        <div><div className="eyebrow">CAJUCARBO — MONITORAMENTO METEOROLÓGICO</div><h1>Visão Geral</h1></div>
        <div className="weather-overview__location"><span>Localidade ativa</span><strong>{metadata.datasetLabel || metadata.fileName}</strong></div>
      </div>
      <div className="weather-overview__summary"><div><span>Período selecionado</span><strong>{period}</strong></div><div><span>Observações válidas</span><strong>0</strong></div></div>
      <EmptyState title="Nenhum registro neste período" desc="Escolha outro período ou selecione Geral para restaurar os registros desta localidade." />
    </>
  );

  const value = (field, statistic) => statistics?.[field]?.[statistic] ?? null;
  const solarTotal = periodTotals?.ssrd_mjm2_dia ?? null;
  const precipitationTotal = periodTotals?.tp_mm_dia ?? periodTotals?.tp_mm ?? null;
  const sourceLabel = metadata.datasetLabel || metadata.fileName || "Localidade selecionada";

  return (
    <>
      <div className="view-header weather-overview__header">
        <div>
          <div className="eyebrow">CAJUCARBO — MONITORAMENTO METEOROLÓGICO</div>
          <h1>Visão Geral</h1>
          <p>Indicadores calculados sobre os registros válidos da localidade e do período selecionados.</p>
        </div>
        <div className="weather-overview__location">
          <span>Localidade ativa</span>
          <strong>{sourceLabel}</strong>
        </div>
      </div>

      <div className="weather-overview__summary" aria-live="polite">
        <div><span>Período selecionado</span><strong>{period}</strong></div>
        <div><span>Observações válidas</span><strong>{metadata.rowCount.toLocaleString("pt-BR")}</strong></div>
        <div><span>Coordenadas</span><strong>{metadata.latitude !== null && metadata.longitude !== null
          ? `${fmt(metadata.latitude, 3)}, ${fmt(metadata.longitude, 3)}` : "Não disponíveis"}</strong></div>
        {metadata.duplicateRowsRemoved > 0 && <div><span>Duplicatas removidas</span><strong>{metadata.duplicateRowsRemoved.toLocaleString("pt-BR")}</strong></div>}
      </div>

      {missingOverviewFields.length > 0 && (
        <div className="weather-data-warning" role="alert">
          <strong>Indicadores sem dados disponíveis nesta base</strong>
          <span>{missingOverviewFields.join(" · ")}</span>
        </div>
      )}

      <div className="weather-overview">
        <section className="weather-category" aria-labelledby="weather-temperature-title">
          <div className="weather-category__heading"><h2 id="weather-temperature-title">Temperatura</h2><span>Valores em °C</span></div>
          <div className="weather-metric-grid">
            <WeatherMetric label="Temperatura máxima" marker="↑" value={value("t2m_c_max", "max")} unit="°C" period={period} />
            <WeatherMetric label="Temperatura mínima" marker="↓" value={value("t2m_c_min", "min")} unit="°C" period={period} />
            <WeatherMetric label="Temperatura média" marker="T" value={value("t2m_c_mean", "mean")} unit="°C" period={period} />
            <WeatherMetric label="Ponto de orvalho" marker="°" value={value("d2m_c", "mean")} unit="°C" period={period} />
          </div>
        </section>

        <section className="weather-category" aria-labelledby="weather-humidity-title">
          <div className="weather-category__heading"><h2 id="weather-humidity-title">Umidade relativa do ar</h2><span>Escala de 0 a 100%</span></div>
          <div className="weather-metric-grid weather-metric-grid--three">
            <WeatherMetric label="Umidade máxima" marker="↑" value={value("rh_max", "max")} unit="%" period={period} gaugeMax={100} gaugeTone="blue" />
            <WeatherMetric label="Umidade média" marker="UR" value={value("rh_mean", "mean")} unit="%" period={period} gaugeMax={100} gaugeTone="green" />
            <WeatherMetric label="Umidade mínima" marker="↓" value={value("rh_min", "min")} unit="%" period={period} gaugeMax={100} gaugeTone="red" />
          </div>
        </section>

        <section className="weather-category" aria-labelledby="weather-radiation-title">
          <div className="weather-category__heading"><h2 id="weather-radiation-title">Radiação e precipitação</h2><span>Totais do período</span></div>
          <div className="weather-metric-grid weather-metric-grid--two">
            <WeatherMetric label="Radiação global" marker="RG" value={solarTotal} unit="MJ/m²" period={period} decimals={2} />
            <WeatherMetric label="Chuva / precipitação" marker="CH" value={precipitationTotal} unit="mm" period={period} decimals={2} />
          </div>
        </section>

        <section className="weather-category" aria-labelledby="weather-wind-title">
          <div className="weather-category__heading"><h2 id="weather-wind-title">Vento e pressão atmosférica</h2><span>Médias do período</span></div>
          <div className="weather-metric-grid weather-metric-grid--two">
            <WeatherMetric label="Velocidade média do vento" marker="V" value={value("wind_speed_mean", "mean")} unit="m/s" period={period} decimals={2} />
            <WeatherMetric label="Pressão atmosférica média" marker="P" value={value("sp_hpa", "mean") ?? value("sp_hpa_mean", "mean")} unit="hPa" period={period} decimals={1} />
          </div>
        </section>

        <section className="weather-category" aria-labelledby="weather-soil-title">
          <div className="weather-category__heading"><h2 id="weather-soil-title">Umidade do solo por camada</h2><span>Médias independentes · unidade volumétrica</span></div>
          <div className="weather-metric-grid">
            <WeatherMetric label="Camada 1 · 0–7 cm" marker="L1" value={value("swvl1", "mean")} unit="m³/m³" period={period} decimals={3} />
            <WeatherMetric label="Camada 2 · 7–28 cm" marker="L2" value={value("swvl2", "mean")} unit="m³/m³" period={period} decimals={3} />
            <WeatherMetric label="Camada 3 · 28–100 cm" marker="L3" value={value("swvl3", "mean")} unit="m³/m³" period={period} decimals={3} />
            <WeatherMetric label="Camada 4 · 100–289 cm" marker="L4" value={value("swvl4", "mean")} unit="m³/m³" period={period} decimals={3} />
          </div>
        </section>
      </div>
    </>
  );
}

const METEOROLOGY_SERIES = [
  { field: "t2m_c", name: "Temperatura do ar", unit: "°C", color: "#C05643", operation: "mean" },
  { field: "t2m_c_max", name: "Temperatura máxima", unit: "°C", color: "#C05643", operation: "max", dailySummary: true },
  { field: "t2m_c_min", name: "Temperatura mínima", unit: "°C", color: "#2E86AB", operation: "min", dailySummary: true },
  { field: "t2m_c_mean", name: "Temperatura média", unit: "°C", color: "#2A9D8F", operation: "mean", dailySummary: true },
  { field: "d2m_c", name: "Ponto de orvalho", unit: "°C", color: "#A23B72", operation: "mean" },
  { field: "rh", name: "Umidade relativa do ar", unit: "%", color: "#2A9D8F", operation: "mean" },
  { field: "rh_max", name: "Umidade relativa máxima", unit: "%", color: "#2E86AB", operation: "max", dailySummary: true },
  { field: "rh_mean", name: "Umidade relativa média", unit: "%", color: "#2A9D8F", operation: "mean", dailySummary: true },
  { field: "rh_min", name: "Umidade relativa mínima", unit: "%", color: "#F18F01", operation: "min", dailySummary: true },
  { field: "ssrd_mjm2_dia", name: "Radiação global diária", unit: "MJ/m²/dia", color: "#F18F01", operation: "sum", dailySummary: true },
  { field: "ssrd_wm2", name: "Radiação solar global", unit: "W/m²", color: "#D97706", operation: "mean" },
  { field: "strd_wm2", name: "Radiação térmica atmosférica", unit: "W/m²", color: "#1E88E5", operation: "mean" },
  { field: "strd_mjm2_dia", name: "Radiação térmica descendente diária", unit: "MJ/m²/dia", color: "#1E88E5", operation: "mean", dailySummary: true },
  { field: "tp_mm", name: "Precipitação", unit: "mm", color: "#2E86AB", operation: "sum", nonNegative: true, precisionTolerance: 0.0001 },
  { field: "tp_mm_dia", name: "Precipitação diária", unit: "mm/dia", color: "#2E86AB", operation: "sum", dailySummary: true, nonNegative: true, precisionTolerance: 0.0001 },
  { field: "wind_speed", name: "Velocidade do vento", unit: "m/s", color: "#2A9D8F", operation: "mean" },
  { field: "wind_speed_mean", name: "Velocidade média do vento", unit: "m/s", color: "#2A9D8F", operation: "mean", dailySummary: true },
  { field: "u10", name: "Vento — componente U", unit: "m/s", color: "#5AA9D6", operation: "mean" },
  { field: "v10", name: "Vento — componente V", unit: "m/s", color: "#7CB342", operation: "mean" },
  { field: "sp_hpa", name: "Pressão atmosférica", unit: "hPa", color: "#415A77", operation: "mean" },
  { field: "sp_hpa_mean", name: "Pressão atmosférica média", unit: "hPa", color: "#415A77", operation: "mean", dailySummary: true },
  { field: "swvl1", name: "Camada 1 · 0–7 cm", unit: "m³/m³", color: "#93C5FD", operation: "mean" },
  { field: "swvl2", name: "Camada 2 · 7–28 cm", unit: "m³/m³", color: "#3B82F6", operation: "mean" },
  { field: "swvl3", name: "Camada 3 · 28–100 cm", unit: "m³/m³", color: "#1D4ED8", operation: "mean" },
  { field: "swvl4", name: "Camada 4 · 100–289 cm", unit: "m³/m³", color: "#172554", operation: "mean" },
  { field: "vpd", name: "Déficit de pressão de vapor (VPD)", unit: "kPa", color: "#A23B72", operation: "mean" },
  { field: "amplitude_termica", name: "Amplitude térmica diária", unit: "°C", color: "#C05643", operation: "mean", dailySummary: true }
];

const METEOROLOGY_CHART_CATEGORIES = [
  {
    charts: [
      { id: "pressure", title: "Pressão atmosférica", unit: "hPa", yTitle: "Pressão atmosférica (hPa)", fieldChoices: [["sp_hpa"], ["sp_hpa_mean"]] }
    ]
  },
  {
    charts: [
      { id: "radiation", title: "Radiação solar global", unit: "MJ/m²/dia", yTitle: "Radiação solar global (MJ/m²/dia)", fieldChoices: [["ssrd_mjm2_dia"], ["ssrd_wm2"]] },
      { id: "thermal-radiation", title: "Radiação térmica atmosférica", unit: "W/m²", yTitle: "Radiação térmica atmosférica (W/m²)", fieldChoices: [["strd_wm2"], ["strd_mjm2_dia"]] }
    ]
  },
  {
    charts: [
      { id: "vpd", title: "Déficit de pressão de vapor (VPD)", unit: "kPa", yTitle: "VPD (kPa)", fields: ["vpd"] },
      { id: "thermal-amplitude", title: "Amplitude térmica diária", unit: "°C", yTitle: "Amplitude térmica (°C)", fields: ["amplitude_termica"] }
    ]
  },
  {
    charts: [
      { id: "temperature", title: "Temperatura do ar", unit: "°C", yTitle: "Temperatura do ar (°C)", fieldChoices: [["t2m_c"], ["t2m_c_max", "t2m_c_mean", "t2m_c_min"]], wide: true },
      { id: "dew-point", title: "Ponto de orvalho", unit: "°C", yTitle: "Ponto de orvalho (°C)", fields: ["d2m_c"] },
      { id: "humidity", title: "Umidade relativa", unit: "%", yTitle: "Umidade relativa (%)", yRange: [0, 100], fieldChoices: [["rh"], ["rh_max", "rh_mean", "rh_min"]], wide: true },
      { id: "precipitation", title: "Precipitação", unit: "mm", yTitle: "Precipitação (mm)", fieldChoices: [["tp_mm"], ["tp_mm_dia"]] },
      { id: "wind", title: "Velocidade do vento", unit: "m/s", yTitle: "Velocidade do vento (m/s)", fieldChoices: [["wind_speed"], ["wind_speed_mean"]] }
    ]
  },
  {
    charts: [
      { id: "soil", title: "Umidade do solo por camada", unit: "m³/m³", yTitle: "Umidade volumétrica (m³/m³)", fields: ["swvl1", "swvl2", "swvl3", "swvl4"], wide: true }
    ]
  }
];

function temporalDateLabel(timestamp){
  const match = String(timestamp || "").match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
  if(!match) return "data indisponível";
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function MeteorologySeriesChart({ chart, series }){
  const availableSeries = chart.fields.map(field => series.find(item => item.field === field))
    .filter(item => item && item.statistics.count > 0);
  const summaries = availableSeries.map(item => (
    <div key={item.field} className="meteorology-chart__summary-line">
      <strong>{item.name}</strong>
      <span>Mín {fmt(item.statistics.min, 2)} {item.unit} · {temporalDateLabel(item.statistics.minTimestamp)}</span>
      <span>Média {fmt(item.statistics.mean, 2)} {item.unit}</span>
      <span>Máx {fmt(item.statistics.max, 2)} {item.unit} · {temporalDateLabel(item.statistics.maxTimestamp)}</span>
    </div>
  ));
  const conflicts = availableSeries.reduce((total, item) => total + item.conflictingDailySummaries, 0);
  const precisionAdjusted = availableSeries.reduce((total, item) => total + item.precisionAdjustedValues, 0);
  const invalidValues = availableSeries.reduce((total, item) => total + item.invalidValueCount, 0);

  return (
    <article className={"panel meteorology-chart" + (chart.wide ? " meteorology-chart--wide" : "")}>
      <div className="meteorology-chart__unit"><span className="meta">{chart.unit}</span></div>
      <div className="meteorology-chart__summary">
        {summaries.length ? summaries : <span>Sem dados disponíveis para esta variável nesta seleção.</span>}
      </div>
      {conflicts > 0 && <p className="meteorology-chart__notice">Foram encontradas variações em resumos diários repetidos em {conflicts} datas; os valores conflitantes foram mantidos na agregação.</p>}
      {precisionAdjusted > 0 && <p className="meteorology-chart__notice">{precisionAdjusted} valores negativos de precipitação, menores que 0,0001 mm, foram tratados como zero por precisão numérica; a fonte original não foi alterada.</p>}
      {invalidValues > 0 && <p className="meteorology-chart__notice">{invalidValues} valores negativos de precipitação acima da tolerância foram excluídos da série.</p>}
      <PlotlyChart className="chart-box tall" deps={[chart.id]} draw={node => window.CajuCarbo.renderMeteorologyTimeSeries(node, availableSeries, {
        granularity: "day",
        yTitle: chart.yTitle,
        yRange: chart.yRange,
        tickformat: chart.id === "soil" ? ".3f" : chart.id === "humidity" ? ".0f" : ".2f"
      })} />
    </article>
  );
}

function MeteorologySeriesSection({ data }){
  const { hasData, normalized, metadata, selectedPeriod } = data;
  const hasHourlyData = metadata.hasSubDailyData === true;
  const stationViews = useMemo(() => {
    const rows = normalized || [];
    const stationLabel = row => row.station_name && row.station_id && row.station_name !== row.station_id
      ? `${row.station_name} (${row.station_id})`
      : row.station_name || row.station_id || "";
    const stationLabels = metadata.stationLabels || [];
    const groups = stationLabels.length
      ? stationLabels.map(label => ({ label, rows: rows.filter(row => stationLabel(row) === label) }))
      : [{ label: "", rows }];
    if(stationLabels.length){
      const unidentifiedRows = rows.filter(row => !stationLabel(row));
      if(unidentifiedRows.length) groups.push({ label: "Estação não identificada", rows: unidentifiedRows });
    }

    return groups.map(group => {
      const groupHasHourlyData = new Set(group.rows.map(row => row.timestamp?.slice(0, 13)).filter(Boolean)).size
        > new Set(group.rows.map(row => row.timestamp?.slice(0, 10)).filter(Boolean)).size;
      const hasFieldData = field => group.rows.some(row => typeof row[field] === "number" && Number.isFinite(row[field]));
      const preferDailySummaries = metadata.preferDailySummaries === true && groupHasHourlyData;
      const dailyChoice = (hourlyFields, dailyFields) => (
        preferDailySummaries && dailyFields.every(hasFieldData) ? dailyFields
          : groupHasHourlyData ? hourlyFields : dailyFields
      );
      const fieldChoices = {
        temperature: dailyChoice(["t2m_c"], ["t2m_c_max", "t2m_c_mean", "t2m_c_min"]),
        humidity: dailyChoice(["rh"], ["rh_max", "rh_mean", "rh_min"]),
        precipitation: dailyChoice(["tp_mm"], ["tp_mm_dia"]),
        wind: dailyChoice(["wind_speed"], ["wind_speed_mean"]),
        pressure: dailyChoice(["sp_hpa"], ["sp_hpa_mean"]),
        radiation: ["ssrd_mjm2_dia"],
      };
      const categories = METEOROLOGY_CHART_CATEGORIES.map(category => ({
        ...category,
        charts: category.charts.map(chart => {
          if(!chart.fieldChoices) return chart;
          const preferred = fieldChoices[chart.id] || [];
          const fields = preferred.length && preferred.every(hasFieldData)
            ? preferred
            : chart.fieldChoices.find(choice => choice.every(hasFieldData)) || [];
          if(chart.id === "precipitation" && fields[0] === "tp_mm_dia"){
            return { ...chart, fields, unit: "mm/dia", yTitle: "Precipitação (mm/dia)" };
          }
          if(chart.id === "radiation" && fields[0] === "ssrd_wm2"){
            return { ...chart, fields, unit: "W/m²", yTitle: "Radiação solar global (W/m²)" };
          }
          if(chart.id === "thermal-radiation" && fields[0] === "strd_mjm2_dia"){
            return { ...chart, fields, unit: "MJ/m²/dia", yTitle: "Radiação térmica descendente (MJ/m²/dia)" };
          }
          return { ...chart, fields };
        }).filter(chart => chart.fields.some(hasFieldData))
      })).filter(category => category.charts.length);

      return {
        ...group,
        categories,
        series: window.CajuCarbo.aggregateMeteorologySeries(group.rows, METEOROLOGY_SERIES, "day")
      };
    });
  }, [normalized, metadata.stationLabels]);
  const availableVariableCount = new Set(stationViews.flatMap(view =>
    view.categories.flatMap(category => category.charts.flatMap(chart => chart.fields))
  )).size;

  if(!hasData) return <><Header n="02" t="Meteorologia" d="Evolução temporal das variáveis meteorológicas." /><EmptyState title="Carregando dados meteorológicos..." desc="Aguardando os registros da localidade selecionada." /></>;

  return (
    <>
      <Header n="02" t="Meteorologia" d="Evolução temporal das variáveis meteorológicas." />
      <div className="meteorology-page-summary">
        <div><span>Localidade</span><strong>{metadata.datasetLabel || metadata.fileName}</strong></div>
        {metadata.stationLabels?.length > 0 && <div><span>Estação / torre</span><strong>{metadata.stationLabels.join(" · ")}</strong></div>}
        <div><span>Período analisado</span><strong>{periodSelectionLabel(selectedPeriod, metadata)}</strong></div>
        <div><span>Observações válidas</span><strong>{metadata.rowCount.toLocaleString("pt-BR")}</strong></div>
        <div><span>Variáveis com dados</span><strong>{availableVariableCount}</strong></div>
        <div><span>Resolução de origem</span><strong>{hasHourlyData ? "Horária" : "Diária"}</strong></div>
        {metadata.latitude !== null && metadata.longitude !== null && <div><span>Coordenadas</span><strong>{fmt(metadata.latitude, 3)}, {fmt(metadata.longitude, 3)}</strong></div>}
        {metadata.duplicateRowsRemoved > 0 && <div><span>Duplicatas removidas</span><strong>{metadata.duplicateRowsRemoved.toLocaleString("pt-BR")}</strong></div>}
      </div>
      {metadata.conflictingObservationGroups > 0 && <p className="meteorology-chart__notice">{metadata.conflictingObservationGroups.toLocaleString("pt-BR")} grupos com medições conflitantes foram mantidos para preservar os dados de origem.</p>}
      <p className="meteorology-series-note">Os gráficos apresentam séries diárias agregadas conforme a natureza de cada variável; os filtros de período continuam sendo aplicados antes da agregação.</p>
      <div className="meteorology-series-groups">
        {stationViews.map(view => (
          <React.Fragment key={view.label || "all-stations"}>
            {view.categories.map(category => (
              <section className="weather-category" key={`${view.label}-${category.charts.map(chart => chart.id).join("-")}`}>
                <div className="meteorology-chart-grid">
                  {category.charts.map(chart => (
                    <div className="meteorology-chart-item" key={chart.id}>
                      <div className="weather-category__heading">
                        <h2>{chart.title}</h2>
                        {stationViews.length > 1 && <span>{view.label}</span>}
                      </div>
                      <MeteorologySeriesChart chart={chart} series={view.series} />
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </React.Fragment>
        ))}
      </div>
    </>
  );
}

function ComparativosSection({ data }){
  const { hasData, normalized, metadata, selectedPeriod } = data;
  const [xField, setXField] = useStateS("t2m_c_mean");
  const [yField, setYField] = useStateS("rh_mean");
  const dailyRows = useMemo(() => {
    if(!data.periodIndex) return normalized || [];
    return CC.filterDataByPeriod(data.periodIndex, selectedPeriod, "daily").rows;
  }, [data.periodIndex, normalized, selectedPeriod]);
  const relationSeries = useMemo(
    () => ({
      ...CC.aggregateDailyRelationFields(normalized || [], HOURLY_RELATION_FIELDS),
      ...CC.aggregateDailyRelationFields(dailyRows, DAILY_RELATION_FIELDS)
    }),
    [normalized, dailyRows]
  );
  const availableFields = Object.keys(NUMERIC_FIELD_LABELS)
    .filter(field => relationSeries[field]?.size > 0);
  const defaultX = availableFields.includes("t2m_c_mean") ? "t2m_c_mean" : (availableFields[0] || "");
  const selectedX = availableFields.includes(xField) ? xField : defaultX;
  const defaultY = availableFields.includes("rh_mean") && selectedX !== "rh_mean"
    ? "rh_mean"
    : (availableFields.find(field => field !== selectedX) || "");
  const selectedY = availableFields.includes(yField) && yField !== selectedX ? yField : defaultY;
  const pairs = selectedX && selectedY
    ? CC.alignDailyRelationFields(relationSeries, selectedX, selectedY)
    : [];
  const xValues = pairs.map(pair => pair.x);
  const yValues = pairs.map(pair => pair.y);
  const pairDates = pairs.map(pair => pair.date);
  const metrics = CC.calculateScatterMetrics(xValues, yValues);
  const xLabel = relationAxisLabel(selectedX);
  const yLabel = relationAxisLabel(selectedY);
  const slopeUnit = [relationFieldUnit(selectedY), relationFieldUnit(selectedX)].filter(Boolean).join(" / ");

  if(!hasData) return <><Header n="03" t="Análise de Relações" d="Investigue associações entre variáveis ambientais do local e período selecionados." /><EmptyState title="Carregando dados..." desc="Aguardando o processamento dos dados." /></>;

  return (
    <>
      <Header n="03" t="Análise de Relações" d="Investigue associações entre variáveis ambientais do local e período selecionados. Cada ponto representa um dia com valores válidos nos dois eixos." />

      <div className="filters-bar analysis-variable-filters reveal" aria-label="Variáveis da análise de relações">
        <div className="filter-field">
          <label htmlFor="relation-x-field">Variável do eixo X</label>
          <select id="relation-x-field" value={selectedX} onChange={event => setXField(event.target.value)} disabled={availableFields.length < 2}>
            {availableFields.map(field => <option key={field} value={field} disabled={field === selectedY}>{NUMERIC_FIELD_LABELS[field]}</option>)}
          </select>
        </div>
        <div className="filter-field">
          <label htmlFor="relation-y-field">Variável do eixo Y</label>
          <select id="relation-y-field" value={selectedY} onChange={event => setYField(event.target.value)} disabled={availableFields.length < 2}>
            {availableFields.map(field => <option key={field} value={field} disabled={field === selectedX}>{NUMERIC_FIELD_LABELS[field]}</option>)}
          </select>
        </div>
      </div>

      <div className="panel scatter-analysis-panel reveal">
        <div className="scatter-analysis__header">
          <div>
            <h3>{selectedX && selectedY ? `${NUMERIC_FIELD_LABELS[selectedX]} × ${NUMERIC_FIELD_LABELS[selectedY]}` : "Pares de variáveis disponíveis"}</h3>
            <p>{metadata.datasetLabel || metadata.fileName} · {periodSelectionLabel(selectedPeriod, metadata)} · análise em resolução diária</p>
          </div>
          <div className="scatter-analysis__metrics" aria-label="Indicadores da análise">
            <div><span>Pearson r</span><strong>{formatScatterMetric(metrics.r)}</strong></div>
            <div><span>R²</span><strong>{formatScatterMetric(metrics.r2)}</strong></div>
            <div><span>Observações n</span><strong>{metrics.count.toLocaleString("pt-BR")}</strong></div>
            <div>
              <span>Inclinação</span>
              <strong>{formatScatterMetric(metrics.slope, 4)}</strong>
              {metrics.slope !== null && slopeUnit && <small>{slopeUnit}</small>}
            </div>
          </div>
        </div>
        {pairs.length ? (
          <PlotlyChart
            className="chart-box scatter-analysis__chart"
            deps={[selectedX, selectedY]}
            draw={node => CC.renderScatterCompare(node, xValues, yValues, xLabel, yLabel, pairDates)}
          />
        ) : (
          <EmptyState title="Sem pares válidos para esta seleção" desc="Escolha duas variáveis que tenham observações no mesmo dia e no período selecionado." />
        )}
        <div className="scatter-analysis__footer">
          <div><strong>Interpretação</strong><span>{relationInterpretation(metrics)}</span></div>
          <span className="scatter-analysis__summary">Pares diários completos · n = {metrics.count.toLocaleString("pt-BR")}</span>
        </div>
      </div>
    </>
  );
}

function EstatisticaSection({ data }){
  const { hasData, normalized } = data;
  const dailyRows = useMemo(() => {
    if(!data.periodIndex) return normalized || [];
    return CC.filterDataByPeriod(data.periodIndex, data.selectedPeriod, "daily").rows;
  }, [data.periodIndex, data.selectedPeriod, normalized]);
  const statistics = useMemo(() => {
    if(!data.periodIndex) return data.statistics || {};
    return {
      ...data.statistics,
      ...CC.calculatePeriodMetrics(dailyRows, DAILY_RELATION_FIELDS).statistics
    };
  }, [data.periodIndex, data.statistics, dailyRows]);
  const fields = Object.keys(NUMERIC_FIELD_LABELS).filter(field => statistics[field]?.count > 0);
  const [statVar, setStatVar] = useStateS(fields[0] || "");
  const [correlationFields, setCorrelationFields] = useStateS(fields.slice(0, 8));
  const selectedStatVar = fields.includes(statVar) ? statVar : (fields[0] || "");
  useEffect(() => {
    if(statVar !== selectedStatVar) setStatVar(selectedStatVar);
  }, [statVar, selectedStatVar]);
  useEffect(() => {
    setCorrelationFields(current => {
      const available = fields.filter(field => current.includes(field));
      return available.length ? available : fields.slice(0, 8);
    });
  }, [fields.join("|")]);
  if(!hasData) return <><Header n="04" t="Análise Estatística" d="Estatística descritiva e distribuições das variáveis ambientais." /><EmptyState title="Carregando dados..." desc="Aguardando o processamento dos dados." /></>;
  if(!fields.length) return <><Header n="04" t="Análise Estatística" d="Estatística descritiva, histogramas de distribuição de frequência e boxplots." /><EmptyState title="Sem variáveis numéricas disponíveis" desc="A localidade ou o período selecionado não contém variáveis com valores válidos para análise." /></>;

  const s = statistics;
  const activeCorrelationFields = correlationFields.filter(field => fields.includes(field));
  const correlationMatrix = activeCorrelationFields.map(fieldA => activeCorrelationFields.map(fieldB => {
    const r = CC.pearsonCorrelation(getField(normalized, fieldA), getField(normalized, fieldB));
    return r === null ? 0 : r;
  }));
  const correlationPairs = [];
  for(let row = 0; row < activeCorrelationFields.length; row++){
    for(let column = row + 1; column < activeCorrelationFields.length; column++){
      const r = correlationMatrix[row][column];
      if(Number.isFinite(r)) correlationPairs.push({
        xField: activeCorrelationFields[row],
        yField: activeCorrelationFields[column],
        r
      });
    }
  }
  const positivePairs = correlationPairs.filter(pair => pair.r > 0).sort((a, b) => b.r - a.r);
  const negativePairs = correlationPairs.filter(pair => pair.r < 0).sort((a, b) => a.r - b.r);
  const strongestPositive = positivePairs[0] || null;
  const strongestNegative = negativePairs[0] || null;
  const fieldUnits = {
    t2m_c: "°C", t2m_c_mean: "°C", t2m_c_min: "°C", t2m_c_max: "°C", d2m_c: "°C", skt_c: "°C",
    rh: "%", rh_mean: "%", rh_min: "%", rh_max: "%",
    swvl1: "m³/m³", swvl2: "m³/m³", swvl3: "m³/m³", swvl4: "m³/m³", swvl1_mean: "m³/m³",
    sp_hpa: "hPa", sp_hpa_mean: "hPa",
    wind_speed: "m/s", wind_speed_mean: "m/s", u10: "m/s", v10: "m/s",
    tp_mm: "mm", tp_mm_dia: "mm",
    ssrd_wm2: "W/m²", ssrd_jm2: "J/m²", ssrd_mjm2_dia: "MJ/m²", strd_wm2: "W/m²", strd_jm2: "J/m²",
    vpd: "kPa", amplitude_termica: "°C"
  };
  const fieldLabel = field => {
    const label = NUMERIC_FIELD_LABELS[field];
    const unit = fieldUnits[field];
    return unit && !label.endsWith(`(${unit})`) ? `${label} (${unit})` : label;
  };
  const selectedDistribution = distributionValues(
    CC.isDailySummaryField(selectedStatVar) ? dailyRows : normalized,
    selectedStatVar
  );

  return (
    <>
      <Header n="04" t="Análise Estatística" d="Estatística descritiva, histogramas de distribuição de frequência e boxplots das variáveis ambientais." />
      <div className="panel reveal" style={{marginBottom:20, overflowX:"auto"}}>
        <div className="panel__title"><h3>Resumo Estatístico Paramétrico e Não-Paramétrico</h3></div>
        <table className="data-table">
          <thead><tr><th>Variável</th><th>Amostras (N)</th><th>Ausentes</th><th>Média</th><th>Mediana</th><th>Desvio Padrão</th><th>Mínimo</th><th>Máximo</th><th>P25 (Q1)</th><th>P75 (Q3)</th></tr></thead>
          <tbody>
            {fields.map(f => { const d = s[f]; return (
              <tr key={f}>
                <td><strong>{fieldLabel(f)}</strong></td><td>{d.count.toLocaleString("pt-BR")}</td><td>{d.missing}</td>
                <td>{fmt(d.mean,2)}</td><td>{fmt(d.median,2)}</td><td>{fmt(d.stddev,2)}</td>
                <td>{fmt(d.min,2)}</td><td>{fmt(d.max,2)}</td><td>{fmt(d.p25,2)}</td><td>{fmt(d.p75,2)}</td>
              </tr>
            );})}
          </tbody>
        </table>
      </div>

      <div className="filters-bar reveal">
        <div className="filter-field"><label>Selecionar Variável para Histograma e Boxplot</label>
          <select value={selectedStatVar} onChange={e=>setStatVar(e.target.value)}>
            {fields.map(f=><option key={f} value={f}>{fieldLabel(f)}</option>)}
          </select>
        </div>
      </div>

      <div className="grid grid-2 reveal-stagger" style={{marginBottom:20}}>
        <div className="panel">
          <div className="panel__title"><h3>Distribuição de Frequência (Histograma)</h3></div>
          <PlotlyChart deps={[selectedStatVar]} draw={(n)=>window.CajuCarbo.renderHistogram(n, selectedDistribution, fieldLabel(selectedStatVar))} />
          <AgroGuide title="Análise de Distribuição" badge="Frequência" badgeType="blue" items={[
            { label: "Interpretação", text: `Mostra a concentração de leituras em cada intervalo de ${fieldLabel(selectedStatVar)}, permitindo identificar modas e assimetrias na série.` }
          ]} />
        </div>

        <div className="panel">
          <div className="panel__title"><h3>Boxplot da Variável Selecionada (Quartis e Outliers)</h3></div>
          <PlotlyChart deps={[selectedStatVar]} draw={(n)=>window.CajuCarbo.renderBoxplot(n, [
            {name:fieldLabel(selectedStatVar), values:selectedDistribution}
          ], fieldLabel(selectedStatVar))} />
          <AgroGuide title="Dispersão Interquartil" badge="Quartis" badgeType="amber" items={[
            { label: "Elementos do Boxplot", text: "Linha central = Mediana; Caixa = 50% dos dados centrais (Q1 a Q3); Hastes = Limites superior/inferior; Pontos soltos = Outliers estatísticos." }
          ]} />
        </div>
      </div>

      <section className="panel correlation-panel reveal" aria-labelledby="correlation-title">
        <div className="correlation-heading">
          <div>
            <div className="eyebrow">ANÁLISE BIVARIADA</div>
            <h3 id="correlation-title">Matriz de Correlação Linear de Pearson</h3>
            <p>Identifique a intensidade e a direção das relações lineares entre as variáveis meteorológicas selecionadas.</p>
          </div>
          <div className="correlation-context">
            <span>{data.metadata?.datasetLabel || data.metadata?.fileName}</span>
            <strong>{periodSelectionLabel(data.selectedPeriod, data.metadata)}</strong>
          </div>
        </div>

        <div className="correlation-summary" aria-label="Indicadores da matriz">
          <article><span>Variáveis</span><strong>{activeCorrelationFields.length}</strong></article>
          <article><span>Correlação</span><strong>{correlationPairs.length}</strong></article>
          <article><span>Maior positiva</span><strong>{strongestPositive ? strongestPositive.r.toFixed(2) : "—"}</strong>{strongestPositive && <small>{fieldLabel(strongestPositive.xField)} × {fieldLabel(strongestPositive.yField)}</small>}</article>
          <article><span>Maior negativa</span><strong>{strongestNegative ? strongestNegative.r.toFixed(2) : "—"}</strong>{strongestNegative && <small>{fieldLabel(strongestNegative.xField)} × {fieldLabel(strongestNegative.yField)}</small>}</article>
        </div>

        <div className="correlation-controls">
          <div className="correlation-variable-header">
            <div>
              <strong>Variáveis da matriz</strong>
              <span>{activeCorrelationFields.length} selecionadas</span>
            </div>
            <div className="correlation-control-actions">
              <button type="button" onClick={() => setCorrelationFields(fields)}>Selecionar todas</button>
              <button type="button" onClick={() => setCorrelationFields([])}>Limpar</button>
              <button type="button" onClick={() => setCorrelationFields(fields.slice(0, 8))}>Restaurar</button>
            </div>
          </div>
          <div className="correlation-categories">
            {[
              ["Temperatura", ["t2m_c","t2m_c_mean","t2m_c_min","t2m_c_max","d2m_c","skt_c","amplitude_termica"]],
              ["Umidade", ["rh","rh_mean","rh_min","rh_max","swvl1","swvl2","swvl3","swvl4","swvl1_mean","vpd"]],
              ["Atmosfera", ["sp_hpa","sp_hpa_mean","wind_speed","wind_speed_mean","u10","v10"]],
              ["Precipitação e radiação", ["tp_mm","tp_mm_dia","ssrd_wm2","ssrd_jm2","ssrd_mjm2_dia","strd_wm2","strd_jm2"]]
            ].map(([category, categoryFields]) => {
              const categoryAvailable = categoryFields.filter(field => fields.includes(field));
              if(!categoryAvailable.length) return null;
              return (
                <div className="correlation-category" key={category}>
                  <div className="correlation-category__header">
                    <strong>{category}</strong>
                    <button type="button" onClick={() => setCorrelationFields(current => Array.from(new Set([...current, ...categoryAvailable])))}>Adicionar grupo</button>
                  </div>
                  <div className="correlation-options">
                    {categoryAvailable.map(field => (
                      <label key={field} className={activeCorrelationFields.includes(field) ? "is-selected" : ""}>
                        <input
                          type="checkbox"
                          checked={activeCorrelationFields.includes(field)}
                          onChange={event => setCorrelationFields(current => event.target.checked
                            ? Array.from(new Set([...current, field]))
                            : current.filter(item => item !== field))}
                        />
                        <span>{fieldLabel(field)}</span>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {activeCorrelationFields.length >= 2 ? (
          <>
            <div className="correlation-matrix-scroll">
              <div className="correlation-matrix" style={{minWidth: `${Math.max(700, activeCorrelationFields.length * 82 + 180)}px`, height: `${Math.max(520, activeCorrelationFields.length * 68 + 180)}px`}}>
                <PlotlyChart
                  deps={[activeCorrelationFields.join("|"), data.metadata?.datasetLabel, data.selectedPeriod]}
                  draw={node => {
                    window.CajuCarbo.renderCorrelationMatrix(
                      node,
                      activeCorrelationFields.map(field => fieldLabel(field)),
                      correlationMatrix,
                      {
                        height: Math.max(520, activeCorrelationFields.length * 68 + 180),
                        margin: { t: 36, r: 90, b: 118, l: 210 },
                        tickangle: activeCorrelationFields.length > 12 ? -90 : -45,
                        showText: activeCorrelationFields.length <= 16,
                        textFontSize: activeCorrelationFields.length > 12 ? 9 : 11
                      }
                    );
                  }}
                />
              </div>
            </div>
            <div className="corr-scale"><span>-1,00 (Inversa Forte)</span><div className="bar"></div><span>+1,00 (Direta Forte)</span></div>

          </>
        ) : (
          <div className="correlation-empty"><strong>Selecione pelo menos duas variáveis</strong><span>A matriz e os indicadores serão atualizados automaticamente.</span></div>
        )}
      </section>

    </>
  );
}

const PRODUCTION_UF_NAMES = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia",
  CE: "Ceará", DF: "Distrito Federal", ES: "Espírito Santo", GO: "Goiás",
  MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul", MG: "Minas Gerais",
  PA: "Pará", PB: "Paraíba", PR: "Paraná", PE: "Pernambuco", PI: "Piauí",
  RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RS: "Rio Grande do Sul",
  RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina", SP: "São Paulo",
  SE: "Sergipe", TO: "Tocantins"
};

const PRODUCTION_PLOT_ORIGINALS = new WeakMap();

const PRODUCTION_REGION_UFS = {
  Norte: ["AC", "AP", "AM", "PA", "RO", "RR", "TO"],
  Nordeste: ["AL", "BA", "CE", "MA", "PB", "PE", "PI", "RN", "SE"],
  "Centro-Oeste": ["DF", "GO", "MT", "MS"],
  Sudeste: ["ES", "MG", "RJ", "SP"],
  Sul: ["PR", "RS", "SC"]
};

function productionValue(value){
  if(value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function readProductionPlot(iframe){
  const graph = iframe?.contentDocument?.querySelector(".js-plotly-plot");
  if(!graph?._fullData?.length) return null;
  if(!PRODUCTION_PLOT_ORIGINALS.has(graph)){
    PRODUCTION_PLOT_ORIGINALS.set(graph, graph._fullData.map(trace => ({
      name: trace.name,
      x: Array.from(trace.x || []),
      y: Array.from(trace.y || []),
      text: trace.text === undefined ? undefined : Array.from(trace.text || []),
      visible: trace.visible === undefined ? true : trace.visible
    })));
  }
  return { graph, traces: graph._fullData, original: PRODUCTION_PLOT_ORIGINALS.get(graph) };
}

function productionFrameHasState(iframe, uf){
  const plot = readProductionPlot(iframe);
  if(!plot) return false;
  if(iframe.dataset.productionUf) return iframe.dataset.productionUf === uf;
  return plot.original.some(trace => trace.name === uf);
}

function updateProductionFrame(iframe, category, uf){
  const plot = readProductionPlot(iframe);
  if(!plot || !iframe.contentWindow?.Plotly) return false;
  const { graph, original } = plot;
  const indices = original.map((_, index) => index);
  let updates;

  if(category === "national"){
    updates = {
      x: original.map(trace => trace.x),
      y: original.map(trace => trace.y),
      visible: original.map(trace => trace.visible)
    };
    if(original.some(trace => trace.text !== undefined)) updates.text = original.map(trace => trace.text || []);
  } else if(!uf || !productionFrameHasState(iframe, uf)){
    updates = {
      x: original.map(() => []),
      y: original.map(() => []),
      visible: original.map(() => false)
    };
  } else if(iframe.dataset.productionUf === uf){
    updates = {
      x: original.map(trace => trace.x),
      y: original.map(trace => trace.y),
      visible: original.map(() => true)
    };
    if(original.some(trace => trace.text !== undefined)) updates.text = original.map(trace => trace.text || []);
  } else {
    updates = {
      x: original.map(trace => trace.name === uf ? trace.x : []),
      y: original.map(trace => trace.name === uf ? trace.y : []),
      visible: original.map(trace => trace.name === uf)
    };
  }

  iframe.contentWindow.Plotly.restyle(graph, updates, indices);
  iframe.contentWindow.Plotly.relayout(graph, {
    "legend.orientation": "h",
    "legend.x": 0.5,
    "legend.xanchor": "center",
    "legend.y": -0.18,
    "legend.yanchor": "top",
    "legend.font.size": 10,
    "margin.b": 82
  });
  return category === "national" || productionFrameHasState(iframe, uf);
}

function formatProductionNumber(value, decimals=0){
  if(value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
  return Number(value).toLocaleString("pt-BR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

function ProductionHorizontalChart({ title, unit, data, color, emptyMessage }){
  const rows = (data || []).filter(row => row && row.uf).map(row => ({
    ...row,
    value: productionValue(row.value)
  }));
  const sorted = rows.sort((left, right) => {
    if(left.value === null && right.value !== null) return 1;
    if(left.value !== null && right.value === null) return -1;
    if(left.value !== null && right.value !== null && left.value !== right.value) return right.value - left.value;
    return left.label.localeCompare(right.label, "pt-BR");
  });
  const visible = sorted;
  const maxValue = Math.max(...visible.map(row => row.value).filter(value => value !== null), 0);

  return (
    <section className="production-horizontal panel">
      <div className="production-horizontal__header">
        <div>
          <h3>{title}</h3>
          <p>Comparação estadual · 2024 · unidade: {unit}</p>
        </div>
      </div>
      {visible.length ? (
        <div className="production-horizontal__bars" role="list" aria-label={title}>
          {visible.map(row => {
            const width = maxValue > 0 && row.value !== null ? row.value / maxValue * 100 : 0;
            const missingLabel = row.hasRecord ? "Indisponível" : "Sem registro";
            return (
              <div className="production-horizontal__row" role="listitem" key={row.uf}
                title={row.value === null
                  ? `${row.label} (${row.uf}) — ${missingLabel} em 2024`
                  : `${row.label} (${row.uf}) — ${formatProductionNumber(row.value, unit === "kg/ha" ? 1 : 0)} ${unit}`}>
                <div className="production-horizontal__state">
                  <strong>{row.label}</strong>
                  <span>{row.uf}</span>
                </div>
                <div className="production-horizontal__track">
                  {row.value !== null && <div className="production-horizontal__bar" style={{width:`${width}%`, backgroundColor:row.color || color}} />}
                </div>
                {row.value !== null
                  ? <div className="production-horizontal__value"><strong>{formatProductionNumber(row.value, unit === "kg/ha" ? 1 : 0)}</strong><span>{unit}</span></div>
                  : <div className="production-horizontal__value production-horizontal__value--missing">{missingLabel}</div>}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="production-horizontal__empty">
          {emptyMessage || "Não existem registros disponíveis para este indicador no período selecionado."}
        </div>
      )}
      <div className="production-horizontal__footer">Fonte: IBGE/PAM · Valores de 2024</div>
    </section>
  );
}

function ProductionAnnualChart({ title, unit, points, color, decimals=0, selectedYear, visible }){
  const rows = [...(points || [])]
    .filter(point => Number.isFinite(point.year) && Number.isFinite(point.value))
    .sort((left, right) => left.year - right.year);

  const chartYears = [];
  const chartValues = [];
  const chartLabels = [];
  const markerColors = [];
  const markerSizes = [];
  rows.forEach((point, index) => {
    const previous = rows[index - 1];
    if(previous){
      for(let year = previous.year + 1; year < point.year; year += 1){
        chartYears.push(year);
        chartValues.push(null);
        chartLabels.push(null);
        markerColors.push(color);
        markerSizes.push(0);
      }
    }
    chartYears.push(point.year);
    chartValues.push(point.value);
    chartLabels.push(formatProductionNumber(point.value, decimals));
    markerColors.push(point.year === selectedYear ? "#17324D" : color);
    markerSizes.push(point.year === selectedYear ? 8 : 5);
  });

  return (
    <article className="panel production-annual-chart">
      <div className="production-annual-chart__header">
        <h3>{title}</h3>
        <span>{unit}</span>
      </div>
      {rows.length ? (
        <PlotlyChart
          className="chart-box production-annual-chart__plot"
          deps={[points, selectedYear, visible]}
          draw={node => window.Plotly.newPlot(node, [{
            x: chartYears,
            y: chartValues,
            customdata: chartLabels,
            type: "scatter",
            mode: "lines+markers",
            name: title,
            connectgaps: false,
            line: { color, width: 2 },
            marker: { color: markerColors, size: markerSizes },
            hovertemplate: `Ano %{x:.0f}<br>${title}: %{customdata} ${unit}<extra></extra>`
          }], {
            autosize: true,
            height: 245,
            margin: { l: 62, r: 12, t: 10, b: 42 },
            paper_bgcolor: "rgba(0,0,0,0)",
            plot_bgcolor: "rgba(0,0,0,0)",
            font: { family: "Inter, sans-serif", size: 10, color: "#64748B" },
            hoverlabel: { bgcolor: "#FFFFFF", font: { color: "#17324D" } },
            showlegend: false,
            xaxis: {
              title: { text: "Ano", font: { size: 10 } },
              tickformat: "d",
              nticks: 8,
              showgrid: false,
              zeroline: false
            },
            yaxis: {
              title: { text: unit, font: { size: 10 } },
              tickformat: decimals ? ",.1f" : ",.0f",
              rangemode: "tozero",
              gridcolor: "#E8EDF2",
              zeroline: false
            }
          }, {
            responsive: true,
            displayModeBar: false,
            displaylogo: false
          })}
        />
      ) : (
        <div className="production-annual-chart__empty">
          Não há registros anuais disponíveis para {title.toLowerCase()} nesta UF.
        </div>
      )}
    </article>
  );
}

function ProducaoSection(){
  const [category, setCategory] = useStateS("national");
  const [stateQuery, setStateQuery] = useStateS("");
  const [monthlyYear, setMonthlyYear] = useStateS("");
  const [monthlyMonth, setMonthlyMonth] = useStateS("all");
  const productionRecords = window.CajuCarbo.PRODUCTION_DATA?.records;
  if(!productionRecords) throw new Error("A série oficial da Produção Agrícola Municipal não foi carregada.");
  const production2024 = productionRecords.filter(row => row.year === 2024);
  const availableStates = Object.entries(PRODUCTION_UF_NAMES).map(([uf, name]) => ({ uf, name })).sort((left, right) =>
    left.name.localeCompare(right.name, "pt-BR")
  );
  const normalizedStateQuery = stateQuery.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const selectedState = availableStates.find(state => {
    const normalizedName = state.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    return normalizedStateQuery
      && (normalizedStateQuery === normalizedName || normalizedStateQuery === state.uf.toLowerCase());
  }) || null;
  const stateSuggestions = stateQuery && !selectedState
    ? availableStates.filter(state => {
      const normalizedName = state.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      return normalizedName.includes(normalizedStateQuery) || state.uf.toLowerCase().includes(normalizedStateQuery);
    }).slice(0, 6)
    : [];

  useEffect(() => {
    document.querySelectorAll("[data-production-chart]").forEach(frame => {
      updateProductionFrame(frame, category, category === "state" ? selectedState?.uf : null);
    });
  }, [category, selectedState?.uf]);

  const sumAvailable = (rows, field) => {
    const values = rows.map(row => productionValue(row[field])).filter(value => value !== null);
    return values.length ? values.reduce((total, value) => total + value, 0) : null;
  };
  const nationalProduction = sumAvailable(production2024, "production");
  const nationalPlantedArea = sumAvailable(production2024, "plantedArea");
  const nationalArea = sumAvailable(production2024, "area");
  const nationalYield = nationalProduction !== null && nationalArea > 0
    ? nationalProduction * 1000 / nationalArea
    : null;
  const productionStateData = availableStates.map(state => {
    const row = production2024.find(entry => entry.uf === state.uf);
    return {
      uf: state.uf,
      label: state.name,
      value: row?.production ?? null,
      hasRecord: row?.production !== null && row?.production !== undefined
    };
  });
  const plantedAreaStateData = availableStates.map(state => {
    const row = production2024.find(entry => entry.uf === state.uf);
    return { uf: state.uf, label: state.name, value: row?.plantedArea ?? null, hasRecord: row?.plantedArea !== null && row?.plantedArea !== undefined };
  });
  const areaStateData = availableStates.map(state => {
    const row = production2024.find(entry => entry.uf === state.uf);
    return { uf: state.uf, label: state.name, value: row?.area ?? null, hasRecord: row?.area !== null && row?.area !== undefined };
  });
  const yieldStateData = availableStates.map(state => {
    const row = production2024.find(entry => entry.uf === state.uf);
    return { uf: state.uf, label: state.name, value: row?.yield ?? null, hasRecord: row?.yield !== null && row?.yield !== undefined };
  });
  const missingRecordCount = rows => rows.filter(row => !row.hasRecord).length;
  const comparisonAvailability = `Sem registro: PROD. ${missingRecordCount(productionStateData)} · A.P. ${missingRecordCount(plantedAreaStateData)} · A.C. ${missingRecordCount(areaStateData)} · REND. ${missingRecordCount(yieldStateData)}`;
  const regionSummaries = Object.entries(PRODUCTION_REGION_UFS).map(([region, ufCodes]) => {
    const rows = production2024.filter(row => ufCodes.includes(row.uf));
    const production = sumAvailable(rows, "production");
    const plantedArea = sumAvailable(rows, "plantedArea");
    const area = sumAvailable(rows, "area");
    return {
      region,
      ufCodes,
      statesWithRecords: rows.filter(row => productionValue(row.production) !== null).length,
      production,
      plantedArea,
      area,
      yieldValue: production !== null && area > 0 ? production * 1000 / area : null,
      share: nationalProduction > 0 && production !== null ? production / nationalProduction * 100 : null
    };
  });
  const availableYears = Array.from(new Set(productionRecords.map(row => row.year))).sort((left, right) => right - left);
  const stateSeries = ["production", "plantedArea", "area", "yield"].reduce((series, metric) => {
    const valuesByYear = new Map(
      productionRecords
        .filter(row => row.uf === selectedState?.uf && productionValue(row[metric]) !== null)
        .map(row => [row.year, Number(row[metric])])
    );
    series[metric] = Array.from(valuesByYear, ([year, value]) => ({ year, value }))
      .sort((left, right) => left.year - right.year);
    return series;
  }, {});
  const stateHistoricalYears = Array.from(new Set(
    Object.values(stateSeries).flatMap(points => points.map(point => point.year))
  )).sort((left, right) => left - right);
  const annualValue = (metric, year) =>
    stateSeries[metric].find(point => point.year === year)?.value ?? null;
  const requestedYear = monthlyYear ? Number(monthlyYear) : null;
  const requestedAnnualValues = requestedYear === null ? null : {
    production: annualValue("production", requestedYear),
    plantedArea: annualValue("plantedArea", requestedYear),
    area: annualValue("area", requestedYear),
    yield: annualValue("yield", requestedYear)
  };
  const sumSeries = points => points.length
    ? points.reduce((total, point) => total + point.value, 0)
    : null;
  const productionByYear = new Map(stateSeries.production.map(point => [point.year, point.value]));
  const areaByYear = new Map(stateSeries.area.map(point => [point.year, point.value]));
  const comparableYears = stateHistoricalYears.filter(year =>
    productionByYear.has(year) && areaByYear.has(year) && areaByYear.get(year) > 0
  );
  const comparableProduction = comparableYears.reduce((total, year) => total + productionByYear.get(year), 0);
  const comparableArea = comparableYears.reduce((total, year) => total + areaByYear.get(year), 0);
  const periodYield = comparableArea > 0 ? comparableProduction * 1000 / comparableArea : null;
  const annualDisplayValues = requestedYear === null
    ? {
      production: sumSeries(stateSeries.production),
      plantedArea: sumSeries(stateSeries.plantedArea),
      area: sumSeries(stateSeries.area),
      yield: periodYield
    }
    : requestedAnnualValues;
  const annualDisplayPeriod = requestedYear === null
    ? stateHistoricalYears.length
      ? `${stateHistoricalYears[0]}–${stateHistoricalYears[stateHistoricalYears.length - 1]}`
      : "período disponível"
    : String(requestedYear);
  const hasRequestedAnnualRecord = requestedAnnualValues
    ? Object.values(requestedAnnualValues).some(value => value !== null)
    : false;
  const stateHistoryIsIncomplete = stateHistoricalYears.length > 0
    && availableYears.some(year => !stateHistoricalYears.includes(year));
  const selectedProductionZero = requestedAnnualValues?.production === 0;

  const scaleMaximum = value => {
    if(value === null || value <= 0) return 1;
    const power = Math.pow(10, Math.floor(Math.log10(value)));
    const scaled = value / power;
    return (scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10) * power;
  };
  const panoramaMetrics = [
    { abbreviation: "PROD.", label: "Produção total", value: nationalProduction, unit: "t", decimals: 0, color: "#2E86AB" },
    { abbreviation: "A.P.", label: "Área plantada", value: nationalPlantedArea, unit: "ha", decimals: 0, color: "#5B8E7D" },
    { abbreviation: "A.C.", label: "Área colhida", value: nationalArea, unit: "ha", decimals: 0, color: "#A23B72" },
    { abbreviation: "REND.", label: "Rendimento nacional", value: nationalYield, unit: "kg/ha", decimals: 1, color: "#F18F01" }
  ];
  const items = [
    ["2_evolucao_producao.html", "Evolução histórica da produção"],
    ["3_evolucao_area.html", "Evolução histórica da área colhida"],
    ["4_evolucao_rendimento.html", "Evolução histórica do rendimento"],
    ["5_ceara_serie_temporal.html", "Ceará — série temporal e dinâmica produtiva"],
    ["6_ceara_vs_brasil_producao.html", "Participação Ceará vs. Brasil — produção"],
    ["7_ceara_vs_brasil_area.html", "Participação Ceará vs. Brasil — área"],
    ["8_ceara_vs_brasil_rendimento.html", "Comparativo Ceará vs. Brasil — rendimento"]
  ];
  const chooseCategory = nextCategory => {
    setCategory(nextCategory);
  };

  return (
    <>
      <Header n="▤" t="Produção Nacional de Castanha de Caju" d="Indicadores estaduais e nacionais de produção agrícola, com disponibilidade e periodicidade dos dados explicitadas." />
      <div className="filters-bar reveal">
        <div className="filter-field">
          <label>Área de análise</label>
          <div role="group" aria-label="Área de análise da produção" className="production-category-switch">
            {[["national", "Nacional"], ["state", "Estados"]].map(([value, label]) => (
              <button key={value} type="button" aria-pressed={category === value} onClick={() => chooseCategory(value)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        {category === "state" && (
          <div className="filter-field">
            <label htmlFor="monthly-production-state">Estado</label>
            <input id="monthly-production-state" type="search" list="production-state-options"
              value={stateQuery} placeholder="Pesquisar estado ou UF..." autoComplete="off"
              onChange={event => {
                setStateQuery(event.target.value);
              }} />
            <datalist id="production-state-options">
              {availableStates.map(state => <option key={state.uf} value={state.name} label={state.uf} />)}
            </datalist>
            {stateSuggestions.length > 0 && (
              <div className="production-state-suggestions" role="listbox" aria-label="Estados encontrados">
                {stateSuggestions.map(state => (
                  <button key={state.uf} type="button" role="option" onClick={() => {
                    setStateQuery(state.name);
                  }}>
                    {state.name} <span>({state.uf})</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="production-view" hidden={category !== "national"}>
          <section className="national-panorama panel reveal" aria-labelledby="production-panorama-title">
            <div className="national-panorama__header">
              <h2 id="production-panorama-title">Panorama Nacional · 2024</h2>
            </div>
            <div className="national-panorama__chart">
              {panoramaMetrics.map(metric => {
                const available = metric.value !== null && Number.isFinite(metric.value);
                const axisMaximum = scaleMaximum(metric.value);
                return (
                  <div className="national-panorama__row" key={metric.abbreviation}>
                    <div className="national-panorama__label">
                      <strong>{metric.abbreviation}</strong><span>{metric.label}</span>
                    </div>
                    <div className="national-panorama__axis-wrap">
                      <div className="national-panorama__track"
                        aria-label={available ? `Escala própria de zero a ${formatProductionNumber(axisMaximum, metric.decimals)} ${metric.unit}` : "Indicador indisponível"}>
                        {available && (
                          <div className="national-panorama__bar" style={{
                            width: `${Math.min(metric.value / axisMaximum * 100, 100)}%`,
                            backgroundColor: metric.color
                          }} />
                        )}
                      </div>
                      <span className="national-panorama__axis">
                        {available ? `0–${formatProductionNumber(axisMaximum, metric.decimals)} ${metric.unit}` : "Escala indisponível"}
                      </span>
                    </div>
                    <div className="national-panorama__value">
                      <strong>{available ? formatProductionNumber(metric.value, metric.decimals) : "Indisponível"}</strong>
                      {available && <span>{metric.unit}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="national-panorama__source">Fonte: IBGE/PAM · SIDRA, tabela 1613, Castanha de caju; área plantada corresponde à área destinada à colheita nas lavouras permanentes. Somatório dos registros estaduais disponíveis em 2024; rendimento calculado pela razão entre produção e área colhida.</div>
          </section>

          <section className="production-regions reveal" aria-labelledby="production-regions-title">
            <div className="production-section-heading">
              <div><div className="eyebrow">CONTEXTO TERRITORIAL</div><h2 id="production-regions-title">Caracterização regional · 2024</h2></div>
              <span className="production-source-badge">IBGE/PAM</span>
            </div>
            <div className="production-region-text-list">
              {regionSummaries.map(summary => {
                const stateNames = summary.ufCodes.map(uf => PRODUCTION_UF_NAMES[uf]).join(", ");
                const productionText = summary.production === null
                  ? "A fonte não apresenta registros estaduais para esta região em 2024; isso não permite concluir que a produção foi zero."
                  : `Há registros em ${summary.statesWithRecords} de ${summary.ufCodes.length} UFs. A produção registrada soma ${formatProductionNumber(summary.production)} t${summary.share === null ? "" : ` (${formatProductionNumber(summary.share, 2)}% da soma nacional registrada)`}; área colhida: ${summary.area === null ? "indicador indisponível" : `${formatProductionNumber(summary.area)} ha`}; rendimento calculado: ${summary.yieldValue === null ? "indisponível" : `${formatProductionNumber(summary.yieldValue, 1)} kg/ha`}.`;
                const plantedAreaText = summary.plantedArea === null
                  ? "área plantada: indicador indisponível"
                  : `área plantada (área destinada à colheita na PAM): ${formatProductionNumber(summary.plantedArea)} ha`;
                return (
                  <article className="production-region-text" key={summary.region}>
                    <h3>{summary.region}</h3>
                    <p>Estados: {stateNames}.</p>
                    <p>{productionText} {plantedAreaText}.</p>
                  </article>
                );
              })}
            </div>
          </section>

          <section className="production-comparison reveal" aria-labelledby="production-comparison-title">
            <div className="production-section-heading">
              <div><div className="eyebrow">UNIDADES DA FEDERAÇÃO</div><h2 id="production-comparison-title">Comparação estadual · 2024</h2></div>
              <span className="production-source-badge" title="Contagem calculada por indicador a partir dos registros disponíveis em 2024">{comparisonAvailability}</span>
            </div>
            <div className="production-horizontal-grid">
                <ProductionHorizontalChart title="PROD. · Produção" unit="t" data={productionStateData} color="#2E86AB" />
                <ProductionHorizontalChart title="A.P. · Área plantada" unit="ha" data={plantedAreaStateData} color="#5B8E7D" />
                <ProductionHorizontalChart title="A.C. · Área colhida" unit="ha" data={areaStateData} color="#A23B72" />
                <ProductionHorizontalChart title="REND. · Rendimento" unit="kg/ha" data={yieldStateData} color="#F18F01" />
            </div>
          </section>

          <section className="production-legend production-legend--compact reveal" aria-label="Legenda técnica dos gráficos">
            <strong>Legenda técnica</strong>
            <span><b>PROD.</b> — Produção, toneladas (t); total anual informado.</span>
            <span><b>A.P.</b> — Área plantada, hectares (ha); variável oficial da PAM: área destinada à colheita para lavouras permanentes.</span>
            <span><b>A.C.</b> — Área colhida, hectares (ha); total anual informado.</span>
            <span><b>REND.</b> — Rendimento, kg/ha; razão entre produção e área colhida.</span>
          </section>
      </div>

      <div className="production-view" hidden={category !== "state"}>
          <section className="monthly-production panel reveal" aria-labelledby="monthly-production-title">
            <div className="monthly-production__header">
              <div><div className="eyebrow">CONSULTA POR UNIDADE FEDERATIVA</div><h2 id="monthly-production-title">Análise estadual por período</h2></div>
            </div>
            <div className="monthly-production__filters">
              <div className="filter-field">
                <label>Estado selecionado</label>
                <input value={selectedState ? `${selectedState.name} (${selectedState.uf})` : "Nenhum estado selecionado"}
                  readOnly aria-label="Estado selecionado" />
              </div>
              <div className="filter-field">
                <label htmlFor="monthly-production-year">Ano</label>
                <select id="monthly-production-year" value={monthlyYear} onChange={event => setMonthlyYear(event.target.value)} disabled={!selectedState}>
                  <option value="">Todos os anos disponíveis</option>
                  {availableYears.map(year => <option key={year} value={String(year)}>{year}</option>)}
                </select>
              </div>
              <div className="filter-field">
                <label htmlFor="monthly-production-month">Mês</label>
                <select id="monthly-production-month" value={monthlyMonth} onChange={event => setMonthlyMonth(event.target.value)} disabled={!selectedState}>
                  <option value="all">Todos os meses</option>
                  {["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"].map((month, index) =>
                    <option key={month} value={String(index + 1)}>{month}</option>
                  )}
                </select>
              </div>
              <button type="button" className="monthly-production__clear" disabled={!selectedState}
                onClick={() => { setMonthlyYear(""); setMonthlyMonth("all"); }}>
                Limpar período
              </button>
            </div>

            {selectedState ? (
              <>
                {monthlyMonth !== "all" && (
                  <div className="production-monthly-note" role="status">
                    <strong>{["","Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"][Number(monthlyMonth)]}{monthlyYear ? ` de ${monthlyYear}` : ""}</strong>
                    <span>A IBGE/PAM divulga estes indicadores somente por ano. A seleção de mês não altera os valores anuais nem as séries históricas; não há dados mensais para distribuir.</span>
                  </div>
                )}
                <section className="production-state-summary" aria-label="Indicadores anuais do estado">
                  <div className="production-state-summary__header">
                    <h3>Indicadores anuais</h3>
                    <span>{requestedYear === null ? `Período acumulado · ${annualDisplayPeriod}` : `Ano de referência · ${annualDisplayPeriod}`}</span>
                  </div>
                  <div className="production-state-summary__metrics">
                    {[
                      {
                        key: "production",
                        label: requestedYear === null ? "Produção acumulada" : "Produção total",
                        unit: "t",
                        decimals: 0
                      },
                      {
                        key: "plantedArea",
                        label: requestedYear === null ? "Soma da área plantada anual" : "Área plantada",
                        unit: "ha",
                        decimals: 0
                      },
                      {
                        key: "area",
                        label: requestedYear === null ? "Soma da área colhida anual" : "Área colhida",
                        unit: "ha",
                        decimals: 0
                      },
                      {
                        key: "yield",
                        label: requestedYear === null ? "Rendimento ponderado" : "Rendimento",
                        unit: "kg/ha",
                        decimals: 1
                      }
                    ].map(metric => {
                      const value = annualDisplayValues[metric.key];
                      const missing = requestedYear !== null && value === null;
                      return (
                        <div className="production-state-summary__metric" key={metric.key}>
                          <span>{metric.label}</span>
                          <strong>{value === null ? (missing || stateHistoricalYears.length === 0 ? "Sem registro" : "Indisponível") : formatProductionNumber(value, metric.decimals)}</strong>
                          <small>{value === null ? "" : metric.unit}</small>
                        </div>
                      );
                    })}
                  </div>
                  {requestedYear === null && (
                    <p>Produção e áreas anuais são somadas entre os anos com registro; rendimento é ponderado pela área colhida, sem somar nem tirar média simples dos rendimentos anuais.</p>
                  )}
                </section>
                <div className="production-annual-grid" aria-label={`Séries anuais de ${selectedState.name}`}>
                  <ProductionAnnualChart
                    title="Evolução anual da produção"
                    unit="t"
                    points={stateSeries.production}
                    color="#2E86AB"
                    selectedYear={requestedYear}
                    visible={category === "state"}
                    decimals={0}
                  />
                  <ProductionAnnualChart
                    title="Evolução anual da área plantada"
                    unit="ha"
                    points={stateSeries.plantedArea}
                    color="#5B8E7D"
                    selectedYear={requestedYear}
                    visible={category === "state"}
                    decimals={0}
                  />
                  <ProductionAnnualChart
                    title="Evolução anual da área colhida"
                    unit="ha"
                    points={stateSeries.area}
                    color="#A23B72"
                    selectedYear={requestedYear}
                    visible={category === "state"}
                    decimals={0}
                  />
                  <ProductionAnnualChart
                    title="Evolução anual do rendimento"
                    unit="kg/ha"
                    points={stateSeries.yield}
                    color="#F18F01"
                    selectedYear={requestedYear}
                    visible={category === "state"}
                    decimals={1}
                  />
                </div>
                {selectedProductionZero && (
                  <p className="production-data-status production-data-status--zero">
                    Registro anual válido de produção igual a zero para {selectedState.name} em {requestedYear}; esse valor não representa ausência de observação.
                  </p>
                )}
                {requestedYear !== null && !hasRequestedAnnualRecord && stateHistoricalYears.length > 0 && (
                  <p className="production-data-status">
                    Série histórica incompleta: há registros anuais para {selectedState.name}, mas não foi localizado registro para {requestedYear}. A lacuna não foi preenchida com zero.
                  </p>
                )}
                {!hasRequestedAnnualRecord && stateHistoricalYears.length === 0 && (
                  <p className="production-data-status">
                    Ausência de registros anuais nas fontes consultadas para {selectedState.name}; não é possível inferir produção zero.
                  </p>
                )}
                {monthlyMonth === "all" && !monthlyYear && stateHistoricalYears.length > 0 && stateHistoryIsIncomplete && (
                  <p className="production-data-status">
                    Série histórica incompleta: existem registros em {stateHistoricalYears.length} dos {availableYears.length} anos disponíveis na fonte.
                  </p>
                )}
              </>
            ) : (
              <div className="monthly-production__month-result">
                <strong>{stateQuery ? "Selecione um estado da lista" : "Selecione um estado"}</strong>
                <p>Os filtros de ano e mês serão aplicados conjuntamente à unidade federativa selecionada.</p>
              </div>
            )}
          </section>
      </div>

      <details className="production-history reveal">
        <summary>Séries históricas e análises publicadas</summary>
        <p className="production-history__description">Gráficos originais preservados. Os registros anuais permanecem distintos dos indicadores mensais; estados sem observações não são substituídos.</p>
        <div className="grid production-panels reveal-stagger">
          {items.map(([file, title]) => (
            <div className="panel" key={file}>
              <div className="panel__title"><h3>{title}</h3></div>
              {category === "state" && selectedState && !productionFrameHasState(document.querySelector(`[data-production-chart="${file}"]`), selectedState.uf) && (
                <p className="meteorology-chart__notice">Não há série disponível para {selectedState.name} neste painel; a ausência não é interpretada como produção zero.</p>
              )}
              <iframe data-production-chart={file}
                data-production-uf={file.startsWith("5_") ? "CE" : undefined}
                src={`../${file}`} className="embed-frame tall" title={title}
                onLoad={event => {
                  updateProductionFrame(event.currentTarget, category, category === "state" ? selectedState?.uf : null);
                }} />
            </div>
          ))}
        </div>
        <div className="panel production-municipal">
          <div className="panel__title"><h3>Produção Municipal no Ceará — 2024</h3></div>
          {category === "state" && selectedState && selectedState.uf !== "CE" && (
            <p className="meteorology-chart__notice">Este detalhamento contém somente municípios do Ceará; não representa {selectedState.name}.</p>
          )}
          <iframe data-production-chart="municipios-ceara" data-production-uf="CE"
            src="../9_municipios_ceara_2024.html" className="embed-frame tall" title="Municípios do Ceará"
            onLoad={event => updateProductionFrame(event.currentTarget, category, category === "state" ? selectedState?.uf : null)} />
        </div>
      </details>
    </>
  );
}

/* ---- Cabeçalho de seção reutilizável ---- */
function Header({ n, t, d }){
  return (
    <div className="view-header reveal">
      <div className="eyebrow">SEÇÃO {n}</div>
      <h1>{t}</h1>
      <p>{d}</p>
    </div>
  );
}

window.CajuCarbo = window.CajuCarbo || {};
Object.assign(window.CajuCarbo, {
  OverviewSection, MeteorologySeriesSection, ComparativosSection, EstatisticaSection, ProducaoSection
});
