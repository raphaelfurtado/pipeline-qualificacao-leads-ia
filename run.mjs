// Suíte de testes da pipeline de qualificação de leads.
// Roda: pipeline (4 prompts) e prompt único, 3 execuções por lead; regras puras (1 execução);
// nos 20 leads de teste e nos 6 de validação; e os cenários de falha que testam os fallbacks.
// Uso: node run.mjs                 (roda o que falta e gera results/tabelas.md)
//      node run.mjs --so-relatorio  (só recalcula a partir de results/raw.json)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { RAIZ } from "./src/llm.mjs";
import { executarPipeline, executarPromptUnico, executarSomenteRegras, MODELO } from "./src/pipeline.mjs";
import { FAIXAS, ACOES_PERMITIDAS, validarScore, validarAcao, validarExtracao } from "./src/regras.mjs";
import { validar } from "./src/schemas.mjs";

const EXECUCOES = 3;
const ler = (a) => JSON.parse(readFileSync(path.join(RAIZ, "dados", a), "utf8"));
const TESTE = ler("leads.json");
const VALIDACAO = ler("leads-validacao.json");
const RAW = path.join(RAIZ, "results", "raw.json");
mkdirSync(path.join(RAIZ, "results"), { recursive: true });
const raw = existsSync(RAW) ? JSON.parse(readFileSync(RAW, "utf8")) : {};
const salvar = () => writeFileSync(RAW, JSON.stringify(raw, null, 2));
// Migração: a primeira rodada foi gravada como "pipeline" (hoje v1); os testes de falha antigos eram da v1
for (const k of Object.keys(raw)) {
  if (k.startsWith("pipeline|")) { raw[k.replace("pipeline|", "pipeline-v1|")] = { ...raw[k], modo: "pipeline-v1" }; delete raw[k]; }
  if (k.startsWith("falha|") && raw[k].modo !== "pipeline-v2") delete raw[k];
}

const CENARIOS = [
  { id: "S1", lead: "L01", falhas: { 1: "api" }, descricao: "API fora do ar na etapa 1 (classificar)", espera: { etapa: "1-classificar", fonte: "fallback (erro na etapa)" } },
  { id: "S2", lead: "L07", falhas: { 2: "json" }, descricao: "JSON inválido nas 2 tentativas da etapa 2 (extrair)", espera: { etapa: "2-extrair", fonte: "fallback (erro na etapa)" } },
  { id: "S3", lead: "L04", falhas: { 3: "incoerente" }, descricao: "Etapa 3 devolve score fora da faixa da classificação (score 1 para lead quente)", espera: { etapa: "3-score", fonte: "fallback (validação)" } },
  { id: "S4", lead: "L10", falhas: { 4: "incompativel" }, descricao: "Etapa 4 sugere ação incompatível (descartar um lead quente)", espera: { etapa: "4-proxima-acao", fonte: "fallback (validação)" } },
  { id: "S5", lead: "L03", falhas: { 1: "api", 2: "api", 3: "api", 4: "api" }, descricao: "Todas as etapas falham: a pipeline roda só com regras", espera: { etapa: "4-proxima-acao", fonte: "fallback (erro na etapa)" } },
  { id: "S6", lead: "L15", falhas: {}, descricao: "Mensagem vazia: guardrail de entrada, sem chamar o LLM", espera: { etapa: "0-guardrail", fonte: "guardrail" } },
];

async function emParalelo(tarefas, limite = 6) {
  const fila = [...tarefas];
  await Promise.all(Array.from({ length: limite }, async () => { while (fila.length) await fila.shift()(); }));
}

if (!process.argv.includes("--so-relatorio")) {
  const tarefas = [];
  for (const lead of [...TESTE, ...VALIDACAO]) for (let e = 1; e <= EXECUCOES; e++) {
    for (const [modo, fn] of [["pipeline-v1", (l) => executarPipeline(l, { versao: "v1" })], ["pipeline-v2", (l) => executarPipeline(l, { versao: "v2" })], ["prompt-unico", executarPromptUnico]]) {
      const k = `${modo}|${lead.id}|${e}`;
      if (!raw[k]) tarefas.push(async () => { raw[k] = await fn(lead); salvar(); console.log(`${k} | ${raw[k].resultado.classificacao} ${raw[k].resultado.score} ${raw[k].resultado.acao}`); });
    }
  }
  for (const c of CENARIOS) {
    const k = `falha|${c.id}`;
    if (!raw[k]) tarefas.push(async () => { raw[k] = await executarPipeline(TESTE.find((l) => l.id === c.lead), { falhas: c.falhas, versao: "v2" }); salvar(); console.log(`${k} | ${raw[k].resultado.classificacao}`); });
  }
  await emParalelo(tarefas);
}
// Regras puras: determinístico, recalculado sempre
for (const lead of [...TESTE, ...VALIDACAO]) raw[`somente-regras|${lead.id}|1`] = executarSomenteRegras(lead);
// Prompt único: as incoerências são recalculadas com os validadores atuais (a primeira rodada tinha um bug de contagem)
for (const [k, t] of Object.entries(raw)) if (k.startsWith("prompt-unico|")) {
  const o = t.etapas[0].saida; const cl = o.classificacao.classificacao;
  t.flags = [...validarScore(o.score, cl), ...validarAcao(o.acao, cl), ...validarExtracao(o.extracao, t.entrada.mensagem).flags];
}

// ---------------- Saídas legíveis ----------------
for (const [k, t] of Object.entries(raw)) {
  const [modo, id, e] = k.split("|");
  const dir = path.join(RAIZ, "outputs", modo === "falha" ? "testes-de-falha" : modo);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, `${id}${e ? `-exec${e}` : ""}.json`), JSON.stringify(t, null, 2) + "\n");
}

// ---------------- Métricas ----------------
const media = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const desvio = (xs) => Math.sqrt(media(xs.map((x) => (x - media(xs)) ** 2)));
const br = (v, c = 1) => v.toLocaleString("pt-BR", { minimumFractionDigits: c, maximumFractionDigits: c });
const pct = (n, d) => (d ? `${n}/${d} (${Math.round((100 * n) / d)}%)` : "—");

function camposCorretos(ext, esperado) {
  let ok = 0, total = 0;
  for (const [campo, v] of Object.entries(esperado)) {
    total++;
    const got = ext?.[campo];
    if (Array.isArray(v) ? v.includes(got) : got === v) ok++;
  }
  return { ok, total };
}

function avaliar(modo, leads) {
  const execs = modo === "somente-regras" ? 1 : EXECUCOES;
  const linhas = [];
  const porLead = [];
  for (const lead of leads) {
    const ts = Array.from({ length: execs }, (_, i) => raw[`${modo}|${lead.id}|${i + 1}`]).filter(Boolean);
    const g = lead.gabarito;
    for (const t of ts) {
      const r = t.resultado;
      const c = camposCorretos(r.extracao, g.campos);
      linhas.push({
        lead, categoria: lead.categoria,
        classOk: g.classificacao.includes(r.classificacao),
        erroGrave: (g.classificacao.every((x) => x === "quente") && r.classificacao === "frio") || (g.classificacao.every((x) => x === "frio") && r.classificacao === "quente"),
        scoreOk: r.score >= g.score[0] && r.score <= g.score[1],
        acaoOk: g.acoes.includes(r.acao),
        coerente: r.score >= FAIXAS[r.classificacao][0] && r.score <= FAIXAS[r.classificacao][1] && ACOES_PERMITIDAS[r.classificacao].includes(r.acao),
        camposOk: c.ok, camposTotal: c.total,
        fallbacks: t.etapas.filter((e) => e.fonte?.startsWith("fallback")).map((e) => e.etapa),
        flags: t.flags,
        custo: t.custo, ms: t.ms,
      });
    }
    porLead.push({
      lead,
      mesmaClass: new Set(ts.map((t) => t.resultado.classificacao)).size === 1,
      mesmaAcao: new Set(ts.map((t) => t.resultado.acao)).size === 1,
      desvioScore: desvio(ts.map((t) => t.resultado.score)),
      scores: ts.map((t) => t.resultado.score),
    });
  }
  const N = linhas.length;
  const conta = (f) => linhas.filter(f).length;
  return {
    N, linhas, porLead,
    class: conta((l) => l.classOk), graves: conta((l) => l.erroGrave), score: conta((l) => l.scoreOk), acao: conta((l) => l.acaoOk),
    tudo: conta((l) => l.classOk && l.scoreOk && l.acaoOk),
    coerente: conta((l) => l.coerente),
    campos: [linhas.reduce((a, l) => a + l.camposOk, 0), linhas.reduce((a, l) => a + l.camposTotal, 0)],
    consistClass: porLead.filter((p) => p.mesmaClass).length, consistAcao: porLead.filter((p) => p.mesmaAcao).length, nLeads: porLead.length,
    desvioScore: media(porLead.map((p) => p.desvioScore)),
    custo: media(linhas.map((l) => l.custo)), ms: media(linhas.map((l) => l.ms)),
    fallbacks: linhas.flatMap((l) => l.fallbacks), flags: linhas.flatMap((l) => l.flags),
  };
}

const MODOS = [["pipeline-v2", "**Pipeline v2 (final)**"], ["pipeline-v1", "Pipeline v1"], ["prompt-unico", "Prompt único"], ["somente-regras", "Só regras (fallback total)"]];
const tabelaResumo = (leads) => {
  let s = `| Modo | Classificação correta | Erros graves (quente↔frio) | Score na faixa esperada | Ação adequada | Os 3 certos | Campos extraídos corretos | Coerência entre etapas | Mesma classificação nas 3 execuções | Desvio padrão do score | Custo por lead | Tempo por lead |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n`;
  for (const [modo, nome] of MODOS) {
    const a = avaliar(modo, leads);
    const consist = modo === "somente-regras" ? "— (determinístico)" : pct(a.consistClass, a.nLeads);
    s += `| ${nome} | ${pct(a.class, a.N)} | ${a.graves} | ${pct(a.score, a.N)} | ${pct(a.acao, a.N)} | ${pct(a.tudo, a.N)} | ${pct(...a.campos)} | ${pct(a.coerente, a.N)} | ${consist} | ${modo === "somente-regras" ? "0" : br(a.desvioScore, 2)} | US$ ${br(a.custo, 5)} | ${br(a.ms / 1000)} s |\n`;
  }
  return s;
};

const P = avaliar("pipeline-v2", TESTE);
const P1 = avaliar("pipeline-v1", TESTE);
const U = avaliar("prompt-unico", TESTE);
let md = `# Resultados dos testes

Gerado por \`run.mjs\` em ${new Date().toLocaleString("pt-BR")}. Modelo: \`${MODELO}\`, temperatura 0. Pipeline e prompt único: ${EXECUCOES} execuções por lead.

## 1. Conjunto de teste (20 leads)

${tabelaResumo(TESTE)}
- **Classificação correta**: a temperatura está entre as aceitas no gabarito (leads ambíguos aceitam duas).
- **Erros graves**: um lead quente classificado como frio, ou o contrário.
- **Coerência entre etapas**: o score está na faixa da classificação (frio 0–3, morno 4–6, quente 7–10) e a ação é permitida para ela.
- **Os 3 certos**: classificação, score e ação corretos ao mesmo tempo.

## 2. Conjunto de validação (6 leads escritos depois das regras)

As regras dos fallbacks foram escritas vendo as mensagens do conjunto de teste, então o desempenho delas ali é otimista. Os 6 leads abaixo usam outro vocabulário ("trabalhadores", "empregados", "apresentar o sistema", "me passem valores") e medem a generalização.

${tabelaResumo(VALIDACAO)}
## 3. Por categoria (conjunto de teste): os 3 certos

| Categoria | Pipeline v2 | Pipeline v1 | Prompt único | Só regras |
| --- | --- | --- | --- | --- |
`;
for (const cat of ["simples", "complexo", "ambíguo", "extremo"]) {
  const cel = (modo) => { const a = avaliar(modo, TESTE.filter((l) => l.categoria === cat)); return pct(a.tudo, a.N); };
  md += `| ${cat} | ${cel("pipeline-v2")} | ${cel("pipeline-v1")} | ${cel("prompt-unico")} | ${cel("somente-regras")} |\n`;
}

md += `\n## 4. Resultado por lead (pipeline v2)\n\n| Lead | Categoria | Esperado | Classificação (3 exec.) | Scores | Ação (exec. 1) | Fallbacks e alertas |\n| --- | --- | --- | --- | --- | --- | --- |\n`;
for (const lead of [...TESTE, ...VALIDACAO]) {
  const ts = [1, 2, 3].map((e) => raw[`pipeline-v2|${lead.id}|${e}`]).filter(Boolean);
  const alertas = [...new Set(ts.flatMap((t) => [...t.flags, ...t.etapas.filter((e) => e.fonte !== "llm").map((e) => `${e.etapa}: ${e.fonte}`)]))];
  const ok = (t) => (lead.gabarito.classificacao.includes(t.resultado.classificacao) ? "" : " ❌");
  md += `| ${lead.id} | ${lead.categoria} | ${lead.gabarito.classificacao.join("/")} · ${lead.gabarito.score.join("–")} | ${ts.map((t) => t.resultado.classificacao + ok(t)).join(", ")} | ${ts.map((t) => t.resultado.score).join(", ")} | ${ts[0].resultado.acao} | ${alertas.join("; ") || "—"} |\n`;
}

md += `\n## 5. Exemplos de execução (pipeline v2, execução 1)\n\n| Lead | Perfil (extraído) | Classificação | Justificativa | Score | Próxima ação |\n| --- | --- | --- | --- | --- | --- |\n`;
for (const id of ["L01", "L03", "L07", "L09", "L13", "L17", "V05"]) {
  const t = raw[`pipeline-v2|${id}|1`]; const r = t.resultado; const e = r.extracao ?? {};
  const perfil = [e.cargo, e.empresa, e.funcionarios != null ? `${e.funcionarios} funcionários` : null].filter(Boolean).join(", ") || "—";
  md += `| ${id} | ${perfil} | ${r.classificacao} | ${r.motivo_classificacao.replace(/\|/g, "/")} | ${r.score} | ${r.acao} (${r.responsavel}, ${r.prazo_contato}) |\n`;
}

md += `\n## 6. Testes de falha (caminhos alternativos)\n\nCada cenário força um erro e confere se a pipeline se recupera com uma saída válida e coerente.\n\n| Cenário | Lead | Falha forçada | Etapa afetada | Caminho seguido | Resultado final | Válido e coerente | Passou |\n| --- | --- | --- | --- | --- | --- | --- | --- |\n`;
let passaram = 0;
for (const c of CENARIOS) {
  const t = raw[`falha|${c.id}`]; const r = t.resultado;
  const et = t.etapas.find((e) => e.etapa === c.espera.etapa);
  const validoSchema = !t.etapas.filter((e) => e.etapa !== "0-guardrail").some((e) => validar({ "1-classificar": "classificacao", "2-extrair": "extracao", "3-score": "score", "4-proxima-acao": "acao" }[e.etapa], e.saida).length);
  const coerente = r.score >= FAIXAS[r.classificacao][0] && r.score <= FAIXAS[r.classificacao][1] && ACOES_PERMITIDAS[r.classificacao].includes(r.acao);
  const passou = et?.fonte === c.espera.fonte && validoSchema && coerente;
  if (passou) passaram++;
  md += `| ${c.id} | ${c.lead} | ${c.descricao} | ${c.espera.etapa} | ${et?.fonte ?? "—"}${et?.erros?.length ? ` (${et.erros.length} erro(s))` : ""} | ${r.classificacao}, score ${r.score}, ${r.acao} | ${validoSchema && coerente ? "sim" : "não"} | ${passou ? "✅" : "❌"} |\n`;
}
md += `\n**${passaram}/${CENARIOS.length} cenários passaram.**\n`;

const contar = (xs) => Object.entries(xs.reduce((a, x) => ({ ...a, [x]: (a[x] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
md += `\n## 7. Validações e fallbacks acionados nas execuções normais (pipeline v2, conjunto de teste)\n\n| Evento | Ocorrências (em ${P.N} execuções) |\n| --- | --- |\n${[...contar(P.fallbacks.map((f) => `fallback na etapa ${f}`)), ...contar(P.flags)].map(([k, n]) => `| ${k} | ${n} |`).join("\n") || "| nenhum | 0 |"}\n`;
md += `\n## 8. Incoerências do prompt único (conjunto de teste)\n\nO prompt único faz as 4 tarefas numa chamada, sem validação entre elas. Estas são as incoerências que a pipeline teria detectado e corrigido:\n\n| Evento | Ocorrências (em ${U.N} execuções) |\n| --- | --- |\n${contar(U.flags).map(([k, n]) => `| ${k} | ${n} |`).join("\n") || "| nenhuma | 0 |"}\n`;

writeFileSync(path.join(RAIZ, "results", "tabelas.md"), md);
console.log(md.split("## 3.")[0]);
console.log(`Testes de falha: ${passaram}/${CENARIOS.length}`);
