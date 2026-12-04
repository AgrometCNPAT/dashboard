# Alternador de fonte de dados e painel administrativo local

O seletor **Fonte de dados** combina as localidades originais registradas em `js/lib/datasets.js` com as localidades importadas e publicadas no IndexedDB deste navegador. Pacajus e Berberibe usam os arquivos distribuídos com a aplicação; Berberibe continua com esse nome no dashboard embora sua fonte seja `era5_land_Tijuca_diario.csv`. Entradas locais não alteram essas bases. Localidades removidas do catálogo não são exibidas nem carregadas, e as demais importações permanecem disponíveis.

## Acessar o painel

Abra `index.html#admin` (ou acrescente `#admin` ao endereço do dashboard). A rota é acessível diretamente, mas sempre apresenta a autenticação local antes das funções administrativas. O painel não aparece no menu público.

No primeiro acesso ao painel nesse navegador, crie uma senha de pelo menos 12 caracteres. A aplicação guarda no IndexedDB um hash PBKDF2-SHA-256 com salt, nunca a senha em texto puro. A sessão existe somente na memória da página e é encerrada ao sair ou recarregar.

**Limite de segurança:** é uma proteção experimental no cliente, não autenticação real. O código e os dados ficam acessíveis a quem controla o navegador; a verificação pode ser contornada ou removida. Não reutilize senha institucional ou pessoal. Uma implementação segura exige autenticação e autorização no servidor.

## Importar e publicar

1. Selecione `.csv`, `.xlsx` ou `.xls`.
2. No Excel, escolha uma aba; abas diferentes não são combinadas.
3. Confira ou ajuste o mapeamento das colunas. Uma coluna de data/hora e ao menos uma variável meteorológica numérica são necessárias.
4. Informe o nome da localidade e escolha cadastrar ou substituir uma localidade já importada.
5. Valide o processamento, confira a prévia e confirme para publicar.

CSV é lido e normalizado em lotes, mantendo a deduplicação por grupo temporal e informando linhas inválidas, conflitos e observações fora de ordem. A normalização reaproveita `data-normalizer.js` e `statistics.js`; filtros e gráficos usam o modelo de dados existente. Resumos ausentes de temperatura, umidade, vento, pressão e camada superficial do solo são calculados das observações horárias. Totais de chuva e radiação não são inferidos sem uma coluna diária consolidada.

O leitor XLSX trabalha com uma aba por vez e converte linhas em lotes após abrir o workbook. Por limitações de memória da biblioteca Excel no navegador, arquivos Excel maiores que 64 MB são recusados; exporte a aba necessária para CSV. O painel consulta a quota do navegador antes de processar, reserva margem para registros e armazenamento e reporta falta de espaço. O arquivo original é mantido no IndexedDB quando couber; os registros normalizados são necessários para publicar a localidade.

## Persistência e gerenciamento

Metadados, credencial derivada, arquivo original opcional e lotes de registros normalizados ficam em IndexedDB, vinculados à origem, ao perfil do navegador e ao dispositivo. Não há servidor, API, sincronização ou backup automático. Apagar os dados do site no navegador também apaga a senha e as localidades armazenadas.

O painel lista data da última importação, registros, variáveis, período, coordenadas e situação do processamento. Substituir uma localidade importada mantém os dados antigos até a confirmação da nova versão; excluir exige confirmação. As localidades originais não aparecem como alvos de substituição ou exclusão.

## Localidades originais

Os CSVs estáticos permanecem declarados em `js/lib/datasets.js`. Para abrir o dashboard diretamente do disco, observe as limitações já documentadas no `README.md`; para carregar as bases originais, use um servidor local ou a hospedagem configurada para o projeto.
