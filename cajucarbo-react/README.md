# CajuCarbo — Data Intelligence Platform (React)

Plataforma científica de visualização de dados ambientais do projeto CajuCarbo (Embrapa), em **React 18** (via CDN, sem etapa de build), com **Three.js** para a abertura 3D e **Plotly.js** para os gráficos.

## Como executar

Este site faz requisições (`fetch`) para carregar o CSV de exemplo e usa `iframe` para os painéis de produção nacional. Por segurança, os navegadores bloqueiam esse tipo de leitura quando o arquivo é aberto diretamente do disco (`file://`). Por isso, sirva a pasta por um servidor local simples:

```bash
# opção 1 — Node
npx serve .

# opção 2 — Python
python -m http.server 8080
```

Depois acesse `http://localhost:8080` (ou a porta indicada) no navegador.

## O que muda em relação à versão anterior

- **Alternador de fonte de dados** no topo do site: troca qual planilha alimenta o dashboard entre **Pacajus**, **Berberibe** e as localidades importadas neste navegador. As médias, amostras visuais, estatísticas e gráficos são recalculados para a fonte selecionada. Detalhes em `ALTERNADOR_DE_DADOS.md`.
- **Filtro temporal centralizado**: Geral, ano, mês, semana ISO 8601 e intervalo de datas, com opções limitadas aos períodos presentes na fonte. Estatísticas, cartões, tabelas e gráficos são recalculados a partir dos registros selecionados.
- **Painel administrativo experimental**: use o botão `Painel administrativo` no cabeçalho, informe a senha fixa definida na implementação e revise/importe CSV ou uma aba escolhida de Excel. As localidades e registros normalizados ficam no IndexedDB e reaparecem no seletor após reabrir o dashboard. Substituição e exclusão atuam apenas sobre localidades importadas neste navegador.
- **Senha e sessão**: a senha desta etapa é `Caju2026!Adm` e deve ser distribuída ao administrador por canal separado. A autorização válida fica em `sessionStorage` da aba até `Encerrar sessão administrativa` ou fechar a aba. A proteção é experimental apenas no cliente, não autenticação segura. O navegador precisa oferecer IndexedDB e espaço disponível; arquivos Excel acima de 64 MB são recusados para limitar o uso de memória. O arquivo original é guardado somente quando a quota permite.
- **Logo da CajuCarbo** aplicada na navegação lateral, na tela de abertura e como favicon (`../brand/cajucarbo-logo.png`).
- **Responsivo e cross-device**: menu lateral virou um drawer com fundo escurecido no mobile, barra superior reorganizada para telas pequenas, e os canvases 3D recalculam tamanho ao redimensionar.
- **Pronto para hospedar no GitHub Pages**: um workflow de GitHub Pages já configurado — veja `DEPLOY.md`.
- **Seção Meteorologia consolidada**: condições atmosféricas, precipitação, umidade e temperatura do solo, radiação e indicadores derivados são organizados em gráficos diários; os filtros temporais são aplicados antes dos cálculos e da agregação. Bases horárias com resumos diários repetidos mantêm o horário (`valid_time`) separado da data dos resumos (`data`), sem multiplicar totais pelas repetições.
- **Fenologia integrada**: seção React com os cenários 6h–18h e 10h–14h, estatísticas, filtros de data e gráficos Plotly. Os dados da referência são mantidos em `js/lib/fenologia-data.json` e incorporados ao bundle pelo build; a interface usa estilos isolados adaptados à paleta clara do CajuCarbo.
- **Navegação**: Visão Geral, Meteorologia, Comparativos, Análise Estatística, Fenologia e Produção Nacional. A localidade selecionada e os identificadores de estação/torre presentes na fonte permanecem visíveis.
- **Reescrito em React**, com componentes por seção (`js/react/*.jsx`) e um estado único de dados (`normalized`, `statistics` e `metadata`) que alimenta os gráficos.
- **Abertura em 3D**: rede de partículas conectadas com movimento suave e reconstrução periódica das ligações.

## Estrutura

```
index.html              → build final (JSX já embutido, ver observação abaixo)
index.template.html     → template usado para gerar o index.html
css/                     → estilos (tokens institucionais Embrapa, dashboard, animações, responsivo)
js/lib/                  → normalização, filtros e métricas temporais, gráficos, dados fenológicos,
                           importação, snapshot da PAM para Produção Nacional, persistência IndexedDB
                           e armazenamento de localidades
js/react/                → componentes React "fonte" (inclui admin.jsx)
../brand/                → logo da CajuCarbo
../era5_land_Pacajus_diario.csv, ../era5_land_Tijuca_diario.csv
                         → bases ERA5 ativas para Pacajus e Berberibe (a segunda permanece identificada como Berberibe no dashboard)
../*.html                → painéis Plotly pré-renderizados de produção nacional de castanha de caju
```

O filtro temporal é aplicado aos dados ambientais carregados no React. A seção Produção Nacional usa um snapshot local da PAM/SIDRA (tabela 1613, produto Castanha de caju) para indicadores e séries anuais por UF; a base é anual, portanto o filtro de mês informa a limitação e não distribui valores mensais inexistentes. As análises HTML publicadas permanecem como painéis complementares e são filtradas pela UF quando a série correspondente está disponível. Linhas ambientais com medições, mas sem data completa, permanecem em **Geral** e são contabilizadas no aviso de qualidade; recortes por data não as incluem.

Na PAM, a variável de área para lavouras permanentes é **Área destinada à colheita** (variável 2313), exibida como área plantada com a nomenclatura oficial indicada na legenda. O snapshot inclui valores observados de 1974 a 2025; valores ausentes permanecem sem registro.

> **Nota sobre o JSX:** os componentes React "de verdade" vivem em `js/react/*.jsx`. Como o Babel standalone
> não consegue buscar arquivos `.jsx` externos quando o site é aberto via `file://`, o `index.html` final
> contém uma cópia desse mesmo código embutida diretamente em tags `<script type="text/babel">`. Ao editar
> a lógica, altere os arquivos em `js/react/` e execute `node build.js` para regenerar o `index.html`.
