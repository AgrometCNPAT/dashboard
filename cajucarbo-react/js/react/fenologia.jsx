var { useState } = React;

function loadFenologiaData(){
  const payload = window.CajuCarbo?.FENOLOGIA_DATA;
  if(!payload?.DADOS?.["6h18h"] || !payload?.DADOS?.["10h14h"] || !payload?.STATS
      || !payload?.INDICES || !payload?.ESTATISTICAS || !payload?.TXT){
    return Promise.reject(new Error("Os dados fenológicos não foram incluídos no bundle. Gere novamente o dashboard com node build.js."));
  }
  return Promise.resolve(payload);
}

function fenologiaTraceSeries(data, column, indexes, colors, texts){
  const masked = values => indexes.map(index => values?.[index]);
  const dates = masked(data.datas);
  const cropMean = masked(data.cultura_media[column] || []);
  const cropMin = masked(data.cultura_min[column] || []);
  const cropMax = masked(data.cultura_max[column] || []);
  const interrowMean = masked(data.entrelinha_media[column] || []);
  const interrowMin = masked(data.entrelinha_min[column] || []);
  const interrowMax = masked(data.entrelinha_max[column] || []);

  return [
    {
      x: [...dates, ...dates.slice().reverse()],
      y: [...cropMax, ...cropMin.slice().reverse()],
      fill: "toself",
      fillcolor: "rgba(46,125,50,0.15)",
      line: { color: "transparent" },
      name: `${texts.cultura} (min-max)`,
      showlegend: false,
      hoverinfo: "skip",
    },
    {
      x: [...dates, ...dates.slice().reverse()],
      y: [...interrowMax, ...interrowMin.slice().reverse()],
      fill: "toself",
      fillcolor: "rgba(249,168,37,0.15)",
      line: { color: "transparent" },
      name: `${texts.entrelinha} (min-max)`,
      showlegend: false,
      hoverinfo: "skip",
    },
    {
      x: dates,
      y: cropMean,
      mode: "lines+markers",
      name: texts.cultura,
      line: { color: colors.crop, width: 2.5 },
      marker: { size: 4, color: colors.crop },
    },
    {
      x: dates,
      y: interrowMean,
      mode: "lines+markers",
      name: texts.entrelinha,
      line: { color: colors.interrow, width: 2.5 },
      marker: { size: 4, color: colors.interrow },
    },
  ];
}

function fenologiaTraceDetails(data, column, indexes, colors){
  const dates = indexes.map(index => data.datas[index]);
  return data.rois.map(roi => ({
    x: dates,
    y: indexes.map(index => roi.valores[column]?.[index]),
    mode: "lines",
    name: roi.nome,
    line: {
      color: roi.tipo === "cultura" ? colors.crop : colors.interrow,
      width: 1.2,
      dash: roi.tipo === "cultura" ? "solid" : "dot",
    },
    opacity: 0.7,
    legendgroup: roi.tipo,
    showlegend: true,
    hovertemplate: `${roi.nome}<br>%{x}<br>%{y:.4f}<extra></extra>`,
  }));
}

function FenologiaSection(){
  const [payload, setPayload] = useState(null);
  const [error, setError] = useState("");
  const [scenario, setScenario] = useState("6h18h");
  const [statistic, setStatistic] = useState("p90");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [detailIndex, setDetailIndex] = useState(null);
  const gridRef = React.useRef(null);
  const detailPlotRef = React.useRef(null);
  const detailSectionRef = React.useRef(null);

  React.useEffect(() => {
    let cancelled = false;
    loadFenologiaData().then(data => {
      if(!cancelled) setPayload(data);
    }).catch(loadError => {
      if(!cancelled) setError(loadError.message || "Não foi possível processar os dados fenológicos.");
    });
    return () => { cancelled = true; };
  }, []);

  const plotData = payload?.DADOS[scenario];
  const texts = payload?.TXT;
  const dateIndexes = React.useMemo(() => {
    if(!plotData) return [];
    return plotData.datas.map((date, index) => (
      (!startDate || date >= startDate) && (!endDate || date <= endDate) ? index : -1
    )).filter(index => index >= 0);
  }, [plotData, startDate, endDate]);
  const selectedDates = dateIndexes.map(index => plotData.datas[index]);

  React.useEffect(() => {
    if(!plotData || !gridRef.current || !window.Plotly) return undefined;
    const colors = { crop: "#2E7D32", interrow: "#F9A825" };
    const hosts = [];
    const layoutBase = {
      paper_bgcolor: "#FFFFFF",
      plot_bgcolor: "#FFFFFF",
      autosize: true,
      font: { color: "#2B3140", size: 11, family: "Inter, Arial, sans-serif" },
      margin: { l: 45, r: 15, t: 30, b: 40 },
      xaxis: { gridcolor: "#DEE2E8", zerolinecolor: "#DEE2E8", color: "#5B6472" },
      yaxis: { gridcolor: "#DEE2E8", zerolinecolor: "#DEE2E8", color: "#5B6472" },
      showlegend: true,
      legend: { bgcolor: "rgba(255,255,255,0.85)", bordercolor: "#DEE2E8", borderwidth: 1, font: { size: 10 } },
      hovermode: "x unified",
    };
    gridRef.current.replaceChildren();

    payload.INDICES.forEach(indexName => {
      const card = document.createElement("div");
      card.className = "fenologia__chart-card";
      card.setAttribute("role", "button");
      card.setAttribute("tabindex", "0");
      card.setAttribute("aria-label", `Abrir detalhamento do índice ${indexName}`);
      const plot = document.createElement("div");
      plot.className = "fenologia__chart-plot";
      card.appendChild(plot);
      gridRef.current.appendChild(card);
      hosts.push(plot);

      const layout = JSON.parse(JSON.stringify(layoutBase));
      layout.title = { text: indexName, x: 0.5, xanchor: "center", font: { size: 16, color: "#001B3D" } };
      layout.showlegend = false;
      layout.margin = { l: 40, r: 10, t: 30, b: 35 };
      layout.xaxis.tickformat = "%d/%m";
      layout.xaxis.nticks = 6;
      layout.yaxis.tickformat = ".3f";
      const openDetail = () => setDetailIndex(indexName);
      card.addEventListener("click", openDetail);
      card.addEventListener("keydown", event => {
        if(event.key === "Enter" || event.key === " "){
          event.preventDefault();
          openDetail();
        }
      });
      window.Plotly.newPlot(
        plot,
        fenologiaTraceSeries(plotData, `${indexName}_${statistic}`, dateIndexes, colors, texts),
        { ...layout, height: 360, autosize: true },
        { displayModeBar: false, responsive: true }
      );
    });

    return () => {
      hosts.forEach(host => {
        if(host.data) window.Plotly.purge(host);
      });
      if(gridRef.current) gridRef.current.replaceChildren();
    };
  }, [plotData, statistic, dateIndexes]);

  React.useEffect(() => {
    if(!detailIndex || !plotData || !detailPlotRef.current || !window.Plotly) return undefined;
    const colors = { crop: "#2E7D32", interrow: "#F9A825" };
    const layout = {
      paper_bgcolor: "#FFFFFF",
      plot_bgcolor: "#FFFFFF",
      autosize: true,
      font: { color: "#2B3140", size: 11, family: "Inter, Arial, sans-serif" },
      margin: { l: 45, r: 15, t: 30, b: 40 },
      xaxis: { gridcolor: "#DEE2E8", zerolinecolor: "#DEE2E8", color: "#5B6472", tickformat: "%d/%m" },
      yaxis: { gridcolor: "#DEE2E8", zerolinecolor: "#DEE2E8", color: "#5B6472", tickformat: ".3f" },
      showlegend: true,
      legend: { bgcolor: "rgba(255,255,255,0.85)", bordercolor: "#DEE2E8", borderwidth: 1, font: { size: 10 } },
      hovermode: "closest",
      height: 500,
    };
    window.Plotly.newPlot(
      detailPlotRef.current,
      fenologiaTraceDetails(plotData, `${detailIndex}_${statistic}`, dateIndexes, colors),
      layout,
      { displayModeBar: true, responsive: true }
    );
    detailSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    return () => {
      if(detailPlotRef.current?.data) window.Plotly.purge(detailPlotRef.current);
    };
  }, [detailIndex, plotData, statistic, dateIndexes]);

  React.useEffect(() => () => {
    if(gridRef.current){
      gridRef.current.querySelectorAll(".js-plotly-plot").forEach(plot => {
        if(plot.data) window.Plotly.purge(plot);
      });
    }
    if(detailPlotRef.current?.data) window.Plotly.purge(detailPlotRef.current);
  }, []);

  function resetFilters(){
    setScenario("6h18h");
    setStatistic("p90");
    setStartDate("");
    setEndDate("");
    setDetailIndex(null);
  }

  function changeScenario(nextScenario){
    const nextDates = payload.DADOS[nextScenario].datas;
    const firstDate = nextDates[0];
    const lastDate = nextDates[nextDates.length - 1];
    const clampDate = date => {
      if(!date) return "";
      if(date < firstDate) return firstDate;
      if(date > lastDate) return lastDate;
      return date;
    };
    const nextStartDate = clampDate(startDate);
    let nextEndDate = clampDate(endDate);
    if(nextStartDate && nextEndDate && nextEndDate < nextStartDate){
      nextEndDate = nextStartDate;
    }
    setScenario(nextScenario);
    setStartDate(nextStartDate);
    setEndDate(nextEndDate);
    setDetailIndex(null);
  }

  if(error){
    return (
      <div className="fenologia" role="alert">
        <div className="fenologia__error">
          <strong>Não foi possível carregar o dashboard fenológico.</strong>
          <span>{error}</span>
        </div>
      </div>
    );
  }

  if(!payload){
    return <div className="fenologia"><div className="fenologia__loading">Carregando dados fenológicos...</div></div>;
  }

  const stats = payload.STATS[scenario];
  const dateBounds = plotData.datas;
  const hasDateFilter = Boolean(startDate || endDate);
  const displayedDayCount = hasDateFilter ? selectedDates.length : stats.n_dias;
  const displayedStartDate = hasDateFilter ? selectedDates[0] || "—" : stats.data_ini;
  const displayedEndDate = hasDateFilter ? selectedDates[selectedDates.length - 1] || "—" : stats.data_fim;

  return (
    <div className="fenologia">
      <div className="view-header fenologia__header">
        <div className="eyebrow">ANÁLISE FENOLÓGICA</div>
        <h1>Dashboard Fenológico</h1>
        <p>Câmera Fenológica — Torre Micrometeorológica</p>
      </div>

      <div className="fenologia__controls">
        <div className="fenologia__control">
          <span className="fenologia__label">{texts.cenario}</span>
          <div className="fenologia__toggle" role="group" aria-label="Cenário">
            <button type="button" className={scenario === "6h18h" ? "is-active" : ""} aria-pressed={scenario === "6h18h"} onClick={() => changeScenario("6h18h")}>{texts.c_6h}</button>
            <button type="button" className={scenario === "10h14h" ? "is-active" : ""} aria-pressed={scenario === "10h14h"} onClick={() => changeScenario("10h14h")}>{texts.c_10h}</button>
          </div>
        </div>
        <label className="fenologia__control">
          <span className="fenologia__label">{texts.estatistica}</span>
          <select value={statistic} onChange={event => { setStatistic(event.target.value); setDetailIndex(null); }}>
            {payload.ESTATISTICAS.map(option => <option key={option} value={option}>{texts[`e_${option}`]}</option>)}
          </select>
        </label>
        <div className="fenologia__control">
          <span className="fenologia__label">{texts.periodo}</span>
          <div className="fenologia__date-range">
            <input aria-label="Data inicial" type="date" min={dateBounds[0]} max={dateBounds[dateBounds.length - 1]} value={startDate} onChange={event => {
              const nextStartDate = event.target.value;
              setStartDate(nextStartDate);
              if(nextStartDate && endDate && endDate < nextStartDate) setEndDate(nextStartDate);
            }} />
            <span aria-hidden="true">—</span>
            <input aria-label="Data final" type="date" min={startDate || dateBounds[0]} max={dateBounds[dateBounds.length - 1]} value={endDate} onChange={event => setEndDate(event.target.value)} />
          </div>
        </div>
        <button className="fenologia__reset" type="button" onClick={resetFilters}>{texts.resetar}</button>
      </div>

      <div className="fenologia__cards">
        <article className="fenologia__metric-card">
          <span className="fenologia__metric-label">{texts.dias_dados}</span>
          <strong>{displayedDayCount}</strong>
          <span className="fenologia__metric-sub">{displayedStartDate} → {displayedEndDate}</span>
        </article>
        <article className="fenologia__metric-card">
          <span className="fenologia__metric-label">{texts.rois_mon}</span>
          <strong>{stats.n_rois}</strong>
          <span className="fenologia__metric-sub">{texts.rois_sub}</span>
        </article>
        <article className="fenologia__metric-card">
          <span className="fenologia__metric-label">{texts.imgs_dia}</span>
          <strong>{stats.n_imgs_med.toFixed(1)}</strong>
          <span className="fenologia__metric-sub">{texts.imgs_sub}</span>
        </article>
        <article className="fenologia__metric-card">
          <span className="fenologia__metric-label">{texts.cenario_card}</span>
          <strong>{scenario === "6h18h" ? texts.c_6h : texts.c_10h}</strong>
          <span className="fenologia__metric-sub">{scenario === "6h18h" ? texts.cen_6h_sub : texts.cen_10h_sub}</span>
        </article>
      </div>

      <section className="fenologia__section">
        <h2>{texts.visao_geral}</h2>
        {dateIndexes.length === 0 && <div className="fenologia__no-data">Não há observações no período selecionado.</div>}
        <div className="fenologia__grid" ref={gridRef} />
      </section>

      {detailIndex && (
        <section className="fenologia__detail" ref={detailSectionRef}>
          <div className="fenologia__detail-header">
            <h2>{detailIndex}_{statistic} — {texts.detalhe_tit} {scenario}</h2>
            <button type="button" onClick={() => setDetailIndex(null)}>{texts.fechar}</button>
          </div>
          <div className="fenologia__detail-plot" ref={detailPlotRef} />
        </section>
      )}
    </div>
  );
}

Object.assign(window.CajuCarbo, { FenologiaSection });
