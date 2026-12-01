# Grill: Legenda de comunicação no modo VIEW

Date: 2026-12-01

## Intent

Dar ao leitor do modo VIEW (link compartilhado e embed) uma legenda gerada automaticamente,
no estilo de overlay flutuante, com foco na **comunicação** (edges). Deve explicar o que cada
estilo de aresta significa e ajudar a encontrar onde cada tipo de comunicação acontece.
O autor pode ajustar a legenda, mas sem precisar mantê-la à mão.

## Constraints

- Fiel ao desenho: a legenda descreve apenas o que o canvas realmente renderiza, sem
  inventar uma regra de cor que o canvas não aplica.
- Gerada automaticamente: nenhum item é criado manualmente.
- Diagramas existentes não mudam de aparência sozinhos.
- O nó de export (PNG/SVG/GIF) continua existindo, porque o overlay não aparece na imagem.

## Key decisions

- Decisão: no VIEW, um overlay fixo na viewport substitui o `LegendNode`. O nó continua
  apenas para export. Motivo: o overlay fica legível em qualquer zoom e não sai da tela.
  Alternativa rejeitada: mostrar os dois no VIEW.
- Decisão: cada item de comunicação é uma **assinatura visual** (cor + traço + espessura +
  animação + pontas). Motivo: fidelidade ao desenho atual. Alternativa rejeitada: colorir
  arestas por `kind` com uma paleta padrão, o que mudaria a renderização de todos os diagramas.
- Decisão: o nome gerado é `kind` + `technology` das conexões daquela assinatura (até 2
  tecnologias e "+N"). O `label` da conexão não entra. Alternativa rejeitada: agrupar só por
  technology, sem considerar o visual.
- Decisão: a personalização se limita a **renomear** e **ocultar** itens, editados no
  DiagramPanel (o VIEW é só leitura). Os ajustes ficam no `Diagram`
  (`legend.overrides[signatureKey] = { label?, hidden? }`) e valem para o overlay e para o
  nó de export. Um override sem assinatura fica guardado e volta a valer se a assinatura
  reaparecer. A limpeza acontece só ao salvar. Alternativas rejeitadas: reordenar, criar itens
  manuais, editar no VIEW.
- Decisão: `showLegend` passa a ter três estados. Ausente = auto (o overlay aparece no VIEW
  com 2 ou mais assinaturas de comunicação). `true` = sempre. `false` = nunca. O nó de export
  só aparece com `true` explícito. Alternativa rejeitada: manter o opt-in atual, com o qual
  quase ninguém veria a legenda.
- Decisão: o overlay é recolhível pelo leitor (estado salvo em localStorage). No link
  compartilhado começa aberto e no embed começa recolhido. O host do embed pode forçar com
  `legend: "open" | "collapsed" | "off"` no protocolo.
- Decisão: passar o mouse sobre um item destaca as arestas daquela assinatura e esmaece as
  outras. Um clique fixa o destaque, e um segundo clique ou Esc o remove.
- Decisão: o `LegendContent` é desacoplado do lugar onde é exibido, para que um futuro
  painel lateral apenas mude a legenda de lugar. Alternativa rejeitada nesta entrega: painel
  lateral no VIEW, porque seria usado só para a legenda.
- Decisão: a fase 1 entra com o atalho **"Colorir por tecnologia"** no DiagramPanel. Ele grava
  `style.color` (paleta de 8 cores, contraste nos dois temas) só nas conexões ainda sem cor.
  As tecnologias são agrupadas com normalização leve (trim + case-insensitive), sem juntar
  sinônimos. Conexões sem technology ficam com a cor padrão e aparecem no grupo "sem
  tecnologia". Antes de aplicar, mostra quantas conexões vão mudar e pede confirmação. Pode
  ser desfeito pelo histórico. Com mais de 8 tecnologias, as cores repetem e o painel avisa.
  Motivo: sem variação visual, a legenda de um diagrama típico teria só 2 itens
  (sólida/tracejada).

## Surfaced assumptions

- Hoje o `kind` da conexão não altera a cor da aresta. A cor vem apenas de `style.color`.
- O "modo VIEW" é o `ViewerCanvas`, usado pelo `ViewerPage` (link) e pelo `EmbedPreview`
  (embed.html / extensão VSCode).
- O destaque por conjunto de arestas não existe ainda (hoje o destaque depende da seleção).
  Provavelmente vai precisar de uma className nas arestas, como `kindMarkersFor` já faz.
- O overlay não pode colidir com `ViewerKindOverlay` nem com `SharedDiagramBanner`. Se
  colidir, vai para baixo, à esquerda.
- Os estados transitórios (ghosts de versão, flow mode, destaque) não entram no cálculo
  das assinaturas.

## Open questions

- Nome de fallback de uma assinatura sem `kind` e sem `technology` (provavelmente o nome
  da interaction: "síncrona"/"assíncrona").
- Paleta exata das 8 cores.

## Out of scope

- Fase 2: seção de elementos (tipos estruturais com ícone/cor, nuvem agrupada por família
  AWS/GCP/Azure, papéis do diagram-kind). Texto, notas e boundaries ficam fora dessa seção.
- Colorir arestas por `kind` automaticamente.
- Filtrar (ocultar) arestas a partir da legenda.
- Painel lateral no VIEW.
- Reordenar itens ou criar itens manuais.
- Juntar sinônimos de technology.
