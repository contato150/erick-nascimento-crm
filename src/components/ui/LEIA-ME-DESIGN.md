# Sistema de design do CRM (fase 1)

Vitrine com todas as peças: abra `/design` no navegador.

## Padrões (src/app/globals.css)
- Cores por significado: esmeralda = positivo/ação principal; dourado = destaque/pré-reserva; coral = gasto/perigo; âmbar = atenção; azul = informação; zinco = neutro.
- Variáveis: `--obs-radius-*`, `--obs-shadow-card|pop`, `--obs-ring`, `--obs-{emerald,coral,amber,sky}-{text,bg,border}`.
- Utilitários: `obs-press` (encolhe ao tocar), `obs-focus` (anel de foco), `obs-shimmer` (carregando), `obs-shake` (erro), `obs-pulse-dot` (novidade).

## Movimento (src/components/ui/movimento.ts)
- `DURACAO`: micro 140 ms, entrada 240 ms, saída 160 ms, janela 320 ms. Nada acima de 500 ms.
- `CURVA.saida` para entradas, `MOLA` para indicadores/arrastar.
- Variantes prontas: `entrar`, `cascata` + `itemCascata(i)` (máx. 8 animados), `fundoJanela`, `janela(celular)`.
- Animar só transform e opacity. "Reduzir movimento" do aparelho vira fade (ObsidianMotionProvider).

## Peças (src/components/ui)
| Peça | Arquivo | Para quê |
| --- | --- | --- |
| Botao | Botao.tsx | primario, secundario, fantasma, dourado, perigo; `carregando`; `desabilitadoPorque` mostra o que falta |
| Campo, AreaTexto, Selecao, LegendaObrigatorio | Campo.tsx | rótulo, asterisco vermelho, dica e erro acessíveis |
| Cartao, CabecalhoCartao | Cartao.tsx | superfície de vidro + cabeçalho com ícone |
| Selo | Selo.tsx | status com cor forte + texto; `pulsando` para novidade |
| Abas | Abas.tsx | pílula ativa deslizando |
| EstadoVazio | EstadoVazio.tsx | lista vazia que diz o que fazer |
| Esqueleto, EsqueletoCartao | Esqueleto.tsx | carregamento |
| ProvedorAvisos, useAviso | Toast.tsx | avisos rápidos com "Desfazer" |

Janelas continuam com `ObsidianModal`/`ObsidianSheet`/`JanelaNoTopo` (MotionPrimitives.tsx).
