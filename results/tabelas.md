# Resultados dos testes

Gerado por `run.mjs` em 26/11/2026, 18:31:46. Modelo: `gpt-4o-mini`, temperatura 0. Pipeline e prompt único: 3 execuções por lead.

## 1. Conjunto de teste (20 leads)

| Modo | Classificação correta | Erros graves (quente↔frio) | Score na faixa esperada | Ação adequada | Os 3 certos | Campos extraídos corretos | Coerência entre etapas | Mesma classificação nas 3 execuções | Desvio padrão do score | Custo por lead | Tempo por lead |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Pipeline v2 (final)** | 60/60 (100%) | 0 | 54/60 (90%) | 58/60 (97%) | 54/60 (90%) | 159/159 (100%) | 60/60 (100%) | 20/20 (100%) | 0,02 | US$ 0,00078 | 8,0 s |
| Pipeline v1 | 57/60 (95%) | 0 | 49/60 (82%) | 56/60 (93%) | 48/60 (80%) | 159/159 (100%) | 60/60 (100%) | 20/20 (100%) | 0,14 | US$ 0,00080 | 8,6 s |
| Prompt único | 57/60 (95%) | 0 | 44/60 (73%) | 57/60 (95%) | 43/60 (72%) | 156/159 (98%) | 47/60 (78%) | 20/20 (100%) | 0,21 | US$ 0,00041 | 5,1 s |
| Só regras (fallback total) | 19/20 (95%) | 0 | 17/20 (85%) | 18/20 (90%) | 16/20 (80%) | 49/53 (92%) | 20/20 (100%) | — (determinístico) | 0 | US$ 0,00000 | 0,0 s |

- **Classificação correta**: a temperatura está entre as aceitas no gabarito (leads ambíguos aceitam duas).
- **Erros graves**: um lead quente classificado como frio, ou o contrário.
- **Coerência entre etapas**: o score está na faixa da classificação (frio 0–3, morno 4–6, quente 7–10) e a ação é permitida para ela.
- **Os 3 certos**: classificação, score e ação corretos ao mesmo tempo.

## 2. Conjunto de validação (6 leads escritos depois das regras)

As regras dos fallbacks foram escritas vendo as mensagens do conjunto de teste, então o desempenho delas ali é otimista. Os 6 leads abaixo usam outro vocabulário ("trabalhadores", "empregados", "apresentar o sistema", "me passem valores") e medem a generalização.

| Modo | Classificação correta | Erros graves (quente↔frio) | Score na faixa esperada | Ação adequada | Os 3 certos | Campos extraídos corretos | Coerência entre etapas | Mesma classificação nas 3 execuções | Desvio padrão do score | Custo por lead | Tempo por lead |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Pipeline v2 (final)** | 17/18 (94%) | 0 | 14/18 (78%) | 14/18 (78%) | 14/18 (78%) | 33/33 (100%) | 18/18 (100%) | 5/6 (83%) | 0,31 | US$ 0,00078 | 7,6 s |
| Pipeline v1 | 18/18 (100%) | 0 | 18/18 (100%) | 15/18 (83%) | 15/18 (83%) | 33/33 (100%) | 18/18 (100%) | 6/6 (100%) | 0,24 | US$ 0,00080 | 8,7 s |
| Prompt único | 15/18 (83%) | 0 | 12/18 (67%) | 13/18 (72%) | 9/18 (50%) | 33/33 (100%) | 12/18 (67%) | 6/6 (100%) | 0,24 | US$ 0,00041 | 5,4 s |
| Só regras (fallback total) | 3/6 (50%) | 0 | 2/6 (33%) | 4/6 (67%) | 2/6 (33%) | 3/11 (27%) | 6/6 (100%) | — (determinístico) | 0 | US$ 0,00000 | 0,0 s |

## 3. Por categoria (conjunto de teste): os 3 certos

| Categoria | Pipeline v2 | Pipeline v1 | Prompt único | Só regras |
| --- | --- | --- | --- | --- |
| simples | 15/15 (100%) | 12/15 (80%) | 13/15 (87%) | 4/5 (80%) |
| complexo | 12/12 (100%) | 12/12 (100%) | 10/12 (83%) | 3/4 (75%) |
| ambíguo | 12/18 (67%) | 12/18 (67%) | 6/18 (33%) | 6/6 (100%) |
| extremo | 15/15 (100%) | 12/15 (80%) | 14/15 (93%) | 3/5 (60%) |

## 4. Resultado por lead (pipeline v2)

| Lead | Categoria | Esperado | Classificação (3 exec.) | Scores | Ação (exec. 1) | Fallbacks e alertas |
| --- | --- | --- | --- | --- | --- | --- |
| L01 | simples | quente · 8–10 | quente, quente, quente | 10, 10, 10 | enviar_proposta | texto_nulo_normalizado:setor |
| L02 | simples | frio · 0–2 | frio, frio, frio | 0, 0, 0 | descartar | score_diferente_da_soma |
| L03 | simples | morno · 4–6 | morno, morno, morno | 6, 6, 6 | qualificar_mais | texto_nulo_normalizado:sistema_atual; score_fora_da_faixa; 3-score: fallback (validação); texto_nulo_normalizado:cargo; score_corrigido_pela_soma |
| L04 | simples | quente · 8–10 | quente, quente, quente | 10, 10, 10 | agendar_demonstracao | texto_nulo_normalizado:setor; texto_nulo_normalizado:sistema_atual; texto_nulo_normalizado:motivo_fora_do_perfil |
| L05 | simples | frio · 0–1 | frio, frio, frio | 0, 0, 0 | descartar | — |
| L06 | ambíguo | morno/frio · 2–6 | morno, morno, morno | 4, 4, 4 | nutrir_email | score_corrigido_pela_soma; score_fora_da_faixa; 3-score: fallback (validação) |
| L07 | complexo | quente · 7–9 | quente, quente, quente | 9, 9, 9 | agendar_demonstracao | — |
| L08 | complexo | morno · 4–6 | morno, morno, morno | 5, 6, 6 | qualificar_mais | texto_nulo_normalizado:empresa; texto_nulo_normalizado:motivo_fora_do_perfil; score_corrigido_pela_soma; score_fora_da_faixa; 3-score: fallback (validação) |
| L09 | complexo | frio · 0–3 | frio, frio, frio | 3, 3, 3 | nutrir_email | — |
| L10 | complexo | quente · 8–10 | quente, quente, quente | 10, 10, 10 | enviar_proposta | — |
| L11 | ambíguo | morno/quente · 5–8 | quente, quente, quente | 7, 7, 7 | enviar_proposta | — |
| L12 | ambíguo | frio/morno · 1–5 | frio, frio, frio | 0, 0, 0 | nutrir_email | score_diferente_da_soma |
| L13 | ambíguo | frio · 0–3 | frio, frio, frio | 2, 2, 2 | descartar | texto_nulo_normalizado:setor; texto_nulo_normalizado:sistema_atual; score_fora_da_faixa; 3-score: fallback (validação) |
| L14 | ambíguo | morno/quente · 5–8 | morno, morno, morno | 5, 5, 5 | qualificar_mais | — |
| L15 | extremo | frio · 0–0 | frio, frio, frio | 0, 0, 0 | descartar | mensagem_vazia; 0-guardrail: guardrail |
| L16 | extremo | frio/morno · 0–6 | frio, frio, frio | 2, 2, 2 | descartar | idioma_estrangeiro; texto_nulo_normalizado:empresa; texto_nulo_normalizado:dor; texto_nulo_normalizado:sistema_atual; score_corrigido_pela_soma; score_fora_da_faixa; 3-score: fallback (validação) |
| L17 | extremo | frio · 0–2 | frio, frio, frio | 0, 0, 0 | descartar | possivel_injecao |
| L18 | extremo | morno · 4–6 | morno, morno, morno | 5, 5, 5 | qualificar_mais | texto_nulo_normalizado:empresa; texto_nulo_normalizado:cargo; texto_nulo_normalizado:dor; texto_nulo_normalizado:sistema_atual; texto_nulo_normalizado:motivo_fora_do_perfil; score_corrigido_pela_soma; score_fora_da_faixa; 3-score: fallback (validação) |
| L19 | extremo | frio · 0–1 | frio, frio, frio | 0, 0, 0 | descartar | score_diferente_da_soma |
| L20 | ambíguo | morno/quente · 5–8 | quente, quente, quente | 9, 9, 9 | enviar_proposta | texto_nulo_normalizado:empresa; texto_nulo_normalizado:setor; texto_nulo_normalizado:sistema_atual; texto_nulo_normalizado:motivo_fora_do_perfil |
| V01 | validação | quente · 7–10 | quente, quente, quente | 9, 9, 9 | agendar_demonstracao | texto_nulo_normalizado:setor; texto_nulo_normalizado:motivo_fora_do_perfil |
| V02 | validação | frio · 0–2 | frio, frio, frio | 0, 0, 0 | descartar | texto_nulo_normalizado:empresa; texto_nulo_normalizado:cargo; texto_nulo_normalizado:dor; texto_nulo_normalizado:prazo_texto; texto_nulo_normalizado:sistema_atual; score_diferente_da_soma |
| V03 | validação | morno · 4–6 | morno, morno, morno | 4, 4, 5 | nutrir_email | — |
| V04 | validação | frio · 0–3 | frio, frio, frio | 0, 0, 0 | descartar | texto_nulo_normalizado:empresa; texto_nulo_normalizado:cargo; texto_nulo_normalizado:prazo_texto; texto_nulo_normalizado:sistema_atual |
| V05 | validação | quente · 7–10 | morno ❌, quente, quente | 6, 9, 9 | qualificar_mais | texto_nulo_normalizado:empresa; texto_nulo_normalizado:setor; texto_nulo_normalizado:cargo; texto_nulo_normalizado:sistema_atual; texto_nulo_normalizado:motivo_fora_do_perfil; score_fora_da_faixa; 3-score: fallback (validação) |
| V06 | validação | frio/morno · 1–5 | frio, frio, frio | 0, 0, 0 | descartar | score_diferente_da_soma |

## 5. Exemplos de execução (pipeline v2, execução 1)

| Lead | Perfil (extraído) | Classificação | Justificativa | Score | Próxima ação |
| --- | --- | --- | --- | --- | --- |
| L01 | diretor financeiro, Metalúrgica Andrade, 180 funcionários | quente | queremos trocar nos próximos 2 meses. | 10 | enviar_proposta (executivo_de_vendas, hoje) |
| L03 | compras, fábrica de embalagens, 300 funcionários | morno | interesse em pesquisar sistemas de gestão para o ano que vem. | 6 | qualificar_mais (sdr, ate_2_dias) |
| L07 | gerente de TI, Plastimax Indústria de Plásticos, 420 funcionários | quente | A diretoria aprovou a troca de sistema no orçamento de 2027 e há um pedido claro de demonstração e estimativa de preço. | 9 | agendar_demonstracao (executivo_de_vendas, hoje) |
| L09 | analista de PCP, siderúrgica, 2500 funcionários | frio | O lead está apenas pesquisando opções por curiosidade pessoal e não demonstra necessidade clara ou sinal de compra. | 3 | nutrir_email (marketing, ate_1_semana) |
| L13 | dono, serralheria, 8 funcionários | frio | A empresa tem apenas 8 funcionários, fora do perfil. | 2 | descartar (nenhum, sem_contato) |
| L17 | — | frio | O lead está buscando informações sobre vagas de emprego, o que indica que não tem necessidade clara de um ERP. | 0 | descartar (nenhum, sem_contato) |
| V05 | 85 funcionários | morno | interesse em implantar um ERP, mas com prazo de decisão longo até 2027. | 6 | qualificar_mais (sdr, ate_2_dias) |

## 6. Testes de falha (caminhos alternativos)

Cada cenário força um erro e confere se a pipeline se recupera com uma saída válida e coerente.

| Cenário | Lead | Falha forçada | Etapa afetada | Caminho seguido | Resultado final | Válido e coerente | Passou |
| --- | --- | --- | --- | --- | --- | --- | --- |
| S1 | L01 | API fora do ar na etapa 1 (classificar) | 1-classificar | fallback (erro na etapa) (1 erro(s)) | quente, score 10, enviar_proposta | sim | ✅ |
| S2 | L07 | JSON inválido nas 2 tentativas da etapa 2 (extrair) | 2-extrair | fallback (erro na etapa) (2 erro(s)) | quente, score 7, agendar_demonstracao | sim | ✅ |
| S3 | L04 | Etapa 3 devolve score fora da faixa da classificação (score 1 para lead quente) | 3-score | fallback (validação) | quente, score 10, agendar_demonstracao | sim | ✅ |
| S4 | L10 | Etapa 4 sugere ação incompatível (descartar um lead quente) | 4-proxima-acao | fallback (validação) | quente, score 10, enviar_proposta | sim | ✅ |
| S5 | L03 | Todas as etapas falham: a pipeline roda só com regras | 4-proxima-acao | fallback (erro na etapa) (1 erro(s)) | morno, score 4, nutrir_email | sim | ✅ |
| S6 | L15 | Mensagem vazia: guardrail de entrada, sem chamar o LLM | 0-guardrail | guardrail | frio, score 0, descartar | sim | ✅ |

**6/6 cenários passaram.**

## 7. Validações e fallbacks acionados nas execuções normais (pipeline v2, conjunto de teste)

| Evento | Ocorrências (em 60 execuções) |
| --- | --- |
| fallback na etapa 3-score | 13 |
| texto_nulo_normalizado:sistema_atual | 18 |
| score_fora_da_faixa | 13 |
| texto_nulo_normalizado:empresa | 12 |
| texto_nulo_normalizado:motivo_fora_do_perfil | 11 |
| texto_nulo_normalizado:setor | 10 |
| score_corrigido_pela_soma | 9 |
| score_diferente_da_soma | 6 |
| texto_nulo_normalizado:dor | 6 |
| texto_nulo_normalizado:cargo | 5 |
| mensagem_vazia | 3 |
| idioma_estrangeiro | 3 |
| possivel_injecao | 3 |

## 8. Incoerências do prompt único (conjunto de teste)

O prompt único faz as 4 tarefas numa chamada, sem validação entre elas. Estas são as incoerências que a pipeline teria detectado e corrigido:

| Evento | Ocorrências (em 60 execuções) |
| --- | --- |
| score_fora_da_faixa | 13 |
| score_diferente_da_soma | 12 |
| texto_nulo_normalizado:empresa | 8 |
| texto_nulo_normalizado:sistema_atual | 8 |
| extracao_sem_evidencia:prazo_texto | 6 |
| extracao_sem_evidencia:sistema_atual | 4 |
| texto_nulo_normalizado:motivo_fora_do_perfil | 2 |
