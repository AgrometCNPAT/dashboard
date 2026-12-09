# PROMPT CORINGA — ATUALIZAÇÕES E MANUTENÇÃO DA PÁGINA DE FENOLOGIA | CAJUCARBO

Quero realizar uma atualização na página de **Fenologia** do dashboard CajuCarbo.

A alteração específica que desejo realizar será informada ao final deste prompt. Antes de implementá-la, siga rigorosamente todas as diretrizes técnicas e visuais abaixo.

## 1. OBJETIVO E ESCOPO

Trabalhe exclusivamente na página de Fenologia, realizando as modificações solicitadas sem comprometer a arquitetura, a estrutura ou o funcionamento do restante do dashboard.

A página deve continuar integrada ao sistema principal, respeitando sua arquitetura tecnológica, seus padrões de desenvolvimento e sua identidade visual.

**REGRA PRINCIPAL: toda atualização deve ser localizada e restrita à Fenologia. Não quero alterações gerais no dashboard.**

## 2. ANÁLISE ANTES DE MODIFICAR

Antes de implementar qualquer alteração:

1. Analise a estrutura atual do dashboard.
2. Identifique os arquivos e componentes responsáveis pela Fenologia.
3. Examine os códigos HTML, CSS e JavaScript relacionados à página.
4. Identifique a origem dos dados e a lógica de processamento.
5. Analise os gráficos, indicadores, filtros e funcionalidades existentes.
6. Verifique as dependências e possíveis conflitos com componentes compartilhados.
7. Identifique exatamente quais arquivos precisam ser modificados.

Não faça alterações antes de compreender a implementação existente.

## 3. PADRÃO VISUAL E ORGANIZAÇÃO DOS GRÁFICOS

Mantenha a identidade visual do dashboard principal, respeitando:

- Paleta de cores institucional.
- Tipografia.
- Hierarquia de títulos.
- Padrão dos cartões e painéis.
- Espaçamentos e alinhamentos.
- Estilo dos filtros.
- Responsividade.

### Regra permanente para os gráficos

Na seção de visão geral dos índices, mantenha obrigatoriamente a organização vertical:

- Um gráfico por linha.
- Cada gráfico ocupando 100% da largura disponível.
- Todos os gráficos empilhados, um abaixo do outro.
- Altura adequada para leitura dos dados.
- Títulos centralizados.
- Legendas, eixos e marcadores legíveis.
- Espaçamento uniforme entre os gráficos.

**Nunca organize os gráficos lado a lado, em duas colunas, mosaicos ou grades com múltiplos gráficos por linha.**

Preserve também a possibilidade de visualizar gráficos individualmente em detalhes, quando essa funcionalidade estiver disponível.

## 4. INTEGRIDADE E ATUALIZAÇÃO DOS DADOS

Toda modificação relacionada aos dados deve respeitar a fonte oficial existente no projeto.

Quando forem fornecidos novos arquivos, planilhas, conjuntos de dados ou códigos de referência:

- Analise os arquivos enviados.
- Identifique sua estrutura e seus campos.
- Utilize os dados efetivamente fornecidos.
- Preserve a correspondência entre datas e valores.
- Respeite os cenários, índices, estatísticas e demais categorias existentes.
- Atualize corretamente os gráficos e indicadores dependentes.
- Preserve a precisão dos valores.
- Não invente informações.
- Não utilize dados fictícios ou demonstrativos.
- Não substitua dados reais por valores antigos.
- Não elimine registros válidos.
- Não transforme dados ausentes em zero.
- Não limite o histórico sem autorização.

Se houver incompatibilidade entre os novos dados e a estrutura atual, desenvolva uma adaptação específica, sem comprometer a integridade dos dados originais.

Não presuma que arquivos utilizados em atualizações anteriores continuam sendo a fonte mais recente. Sempre verifique os arquivos e dados disponíveis na solicitação atual.

## 5. FUNCIONALIDADES E PROCESSAMENTO

Preserve todas as funcionalidades existentes que não estejam diretamente envolvidas na alteração solicitada.

Isso inclui, quando presentes:

- Filtros de cenário.
- Filtros estatísticos.
- Seleção de datas.
- Botão para resetar filtros.
- Cartões de indicadores.
- Gráficos interativos.
- Visualização detalhada.
- Séries temporais.
- Separação entre cultura e entrelinha.
- ROIs monitoradas.
- Legendas e informações ao passar o cursor.
- Atualização dinâmica dos componentes.

Qualquer nova funcionalidade deve ser integrada sem eliminar ou prejudicar as funcionalidades anteriores.

Os filtros devem atualizar os componentes correspondentes de maneira consistente. Não crie elementos meramente decorativos.

## 6. ISOLAMENTO DAS ALTERAÇÕES

Para evitar efeitos colaterais:

- Isole os estilos CSS da Fenologia.
- Evite seletores globais.
- Evite conflitos entre identificadores HTML.
- Evite sobrescrever funções e variáveis globais.
- Reaproveite componentes existentes quando apropriado.
- Não duplique funcionalidades.
- Não substitua bibliotecas sem necessidade.
- Não altere componentes compartilhados sem comprovar sua necessidade.

Crie novos arquivos somente quando necessário e respeite a organização atual do projeto.

## 7. PROTEÇÃO DO RESTANTE DO DASHBOARD

É expressamente proibido realizar alterações não solicitadas nas seguintes áreas:

- Visão geral.
- Meteorologia.
- Produção Nacional.
- Filtros de localidades.
- Filtros de estados e meses.
- Filtros de períodos.
- Gráficos meteorológicos.
- Gráficos de produção.
- Tabelas e indicadores de outras seções.
- Painel administrativo.
- Importação de arquivos.
- Armazenamento de dados.
- Backend.
- Sistema de relatórios.
- Menu principal.
- Navegação geral.

A única exceção é algum ajuste técnico estritamente indispensável para a integração da alteração solicitada. Mesmo nesse caso, o comportamento anterior deve ser preservado.

Não aproveite a atualização para refatorar, reorganizar ou redesenhar outras partes do sistema.

## 8. TESTES E VALIDAÇÃO

Após cada atualização, verifique:

**Fenologia:**
- A página abre normalmente.
- Os gráficos apresentam os dados corretos.
- Os gráficos continuam organizados verticalmente.
- Os filtros funcionam.
- Os indicadores são atualizados corretamente.
- As datas e os valores estão correspondentes.
- As funcionalidades anteriores continuam disponíveis.
- Não existem erros no console.
- A responsividade está preservada.

**Restante do dashboard:**
- A navegação continua funcionando.
- Meteorologia permanece intacta.
- Produção Nacional permanece intacta.
- Os filtros das outras seções continuam funcionando.
- O painel administrativo permanece intacto.
- Os dados e funcionalidades existentes não foram comprometidos.

Compare o comportamento antes e depois das modificações.

## 9. ENTREGA

Ao finalizar, informe:

1. O que foi atualizado.
2. Quais funcionalidades foram modificadas ou adicionadas.
3. Quais arquivos foram criados.
4. Quais arquivos foram modificados.
5. Quais testes foram realizados.
6. Se existem limitações ou problemas pendentes.

Não declare que algo foi corrigido sem efetivamente implementar e testar a alteração.

---

# ALTERAÇÃO SOLICITADA NESTA EXECUÇÃO

[DESCREVA AQUI A MODIFICAÇÃO QUE DESEJA REALIZAR NA PÁGINA DE FENOLOGIA.]

Implemente somente o que foi solicitado, respeitando todas as regras anteriores.

**INSTRUÇÃO FINAL: trabalhe de maneira cirúrgica, preserve os dados e as funcionalidades existentes e mantenha todas as alterações isoladas na página de Fenologia. O dashboard principal deve continuar estruturalmente e funcionalmente igual, independentemente da atualização realizada.**