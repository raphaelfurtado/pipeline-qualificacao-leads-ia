// Orquestração da pipeline: 4 prompts encadeados, com validação, tratamento de erros e fallback em cada etapa.
import { readFileSync } from "node:fs";
import path from "node:path";
import { RAIZ, chamar, custoUsd } from "./llm.mjs";
import { SCHEMAS, paraApi, validar } from "./schemas.mjs";
import * as R from "./regras.mjs";

export const MODELO = "gpt-4o-mini";
const CONTEXTO = readFileSync(path.join(RAIZ, "dados", "contexto.md"), "utf8").trim();
const MARCADOR = /^<!-- =+ MENSAGEM DO USUÁRIO =+ -->\s*$/m;

function carregar(arq, vars) {
  const preencher = (t) => Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{{${k}}}`, v), t);
  const [sistema, usuario] = readFileSync(path.join(RAIZ, "prompts", arq), "utf8").split(MARCADOR);
  return { sistema: preencher(sistema.trim()), usuario: preencher(usuario.trim()) };
}

const somaTokens = (a, b) => ({ prompt_tokens: a.prompt_tokens + (b?.prompt_tokens ?? 0), completion_tokens: a.completion_tokens + (b?.completion_tokens ?? 0) });

// Executa uma etapa: chama o LLM (até 2 tentativas se a resposta vier inválida), valida o schema,
// aplica a validação semântica e, se não houver saída utilizável, usa o fallback por regras.
// `falha` simula um erro para testar o caminho alternativo: "api" | "json" | "incoerente" | "incompativel".
async function etapa({ nome, schema, arq, vars, falha, semantica, fallback }) {
  const t0 = Date.now();
  const reg = { etapa: nome, fonte: "llm", tentativas: 0, erros: [], flags: [], tokens: { prompt_tokens: 0, completion_tokens: 0 } };
  let saida = null;
  for (let t = 1; t <= 2 && !saida; t++) {
    reg.tentativas = t;
    try {
      if (falha === "api") throw new Error("API indisponível (falha simulada; a chamada real já faz 4 tentativas com espera)");
      let texto;
      if (falha === "json") texto = '{"resultado": "incompleto';
      else {
        const r = await chamar({ ...carregar(arq, vars), temperatura: 0, modelo: MODELO, esquema: paraApi(SCHEMAS[schema]), nomeEsquema: schema, maxTokens: 1200 });
        reg.tokens = somaTokens(reg.tokens, r.tokens);
        texto = r.texto;
      }
      let obj;
      try { obj = JSON.parse(texto); } catch (e) { throw new Error(`JSON inválido: ${e.message}`); }
      if (falha === "incoerente") obj = { ...obj, score: vars.CLASSIFICACAO_FAIXA_OPOSTA, criterios: [{ criterio: "falha simulada", pontos: vars.CLASSIFICACAO_FAIXA_OPOSTA }] };
      if (falha === "incompativel") obj = { ...obj, acao: "descartar" };
      const erros = validar(schema, obj);
      if (erros.length) throw new Error(`fora do schema: ${erros.join("; ")}`);
      saida = obj;
    } catch (e) {
      reg.erros.push(`tentativa ${t}: ${e.message}`);
      if (falha === "api") break; // erro de infraestrutura: não adianta repetir a mesma chamada
    }
  }
  if (!saida) {
    saida = fallback();
    reg.fonte = "fallback (erro na etapa)";
  } else if (semantica) {
    const s = semantica(saida);
    reg.flags.push(...s.flags);
    if (s.usarFallback) { reg.saidaLlm = saida; saida = fallback(); reg.fonte = "fallback (validação)"; }
    else if (s.saida) saida = s.saida;
  }
  reg.saida = saida;
  reg.ms = Date.now() - t0;
  return reg;
}

function finalizar(trace, cl, ext, sc, ac, tokens) {
  trace.resultado = {
    classificacao: cl.classificacao, motivo_classificacao: cl.motivo,
    extracao: ext, score: sc.score, criterios_score: sc.criterios, justificativa_score: sc.justificativa,
    acao: ac.acao, responsavel: ac.responsavel, prazo_contato: ac.prazo_contato, mensagem_sugerida: ac.mensagem_sugerida, motivo_acao: ac.motivo,
  };
  trace.tokens = tokens;
  trace.custo = custoUsd(MODELO, tokens);
  trace.ms = Date.now() - trace.inicio;
  delete trace.inicio;
  return trace;
}

// ---------------- Pipeline (4 prompts encadeados) ----------------
// v1: primeira versão. v2: etapa 1 exige as 3 condições para "quente"; etapa 3 trata "fora do perfil" como teto
// e, no código, o score que não bate com a soma dos critérios é corrigido pela soma.
export const VERSOES = {
  v1: { classificar: "1-classificar.md", score: "3-score.md", corrigirSoma: false },
  v2: { classificar: "1-classificar-v2.md", score: "3-score-v2.md", corrigirSoma: true },
};

export async function executarPipeline(lead, { falhas = {}, versao = "v2" } = {}) {
  const V = VERSOES[versao];
  const trace = { id: lead.id, modo: `pipeline-${versao}`, entrada: { canal: lead.canal, mensagem: lead.mensagem }, flags: [], etapas: [], inicio: Date.now() };
  const zero = { prompt_tokens: 0, completion_tokens: 0 };

  // Etapa 0 — guardrail de entrada (código): mensagem vazia não gasta chamada de LLM
  const ent = R.verificarEntrada(lead.mensagem);
  trace.flags.push(...ent.flags);
  if (!ent.valida) {
    const r = R.resultadoEntradaInvalida();
    trace.etapas.push({ etapa: "0-guardrail", fonte: "guardrail", tentativas: 0, erros: [], flags: ent.flags, saida: r });
    return finalizar(trace, r.classificacao, r.extracao, r.score, r.acao, zero);
  }
  const base = { CONTEXTO, CANAL: lead.canal, MENSAGEM: lead.mensagem };

  // Etapa 1 — classificar (entrada: mensagem)
  const e1 = await etapa({ nome: "1-classificar", schema: "classificacao", arq: V.classificar, vars: base, falha: falhas[1], fallback: () => R.classificarPorRegras(lead.mensagem) });
  const cl = e1.saida.classificacao;

  // Etapa 2 — extrair (entrada: mensagem + saída da etapa 1)
  const e2 = await etapa({
    nome: "2-extrair", schema: "extracao", arq: "2-extrair.md", vars: { ...base, CLASSIFICACAO: cl }, falha: falhas[2],
    semantica: (x) => { const v = R.validarExtracao(x, lead.mensagem); return { saida: v.extracao, flags: v.flags }; },
    fallback: () => R.extrairPorRegras(lead.mensagem),
  });

  // Etapa 3 — score (entrada: saídas das etapas 1 e 2; não vê a mensagem original)
  const oposta = cl === "quente" ? 1 : 9;
  const e3 = await etapa({
    nome: "3-score", schema: "score", arq: V.score, falha: falhas[3],
    vars: { CLASSIFICACAO_JSON: JSON.stringify(e1.saida, null, 2), EXTRACAO_JSON: JSON.stringify(e2.saida, null, 2), CLASSIFICACAO_FAIXA_OPOSTA: oposta },
    semantica: (x) => {
      const c = V.corrigirSoma ? R.corrigirSoma(x) : { saida: x, flags: [] };
      const f = R.validarScore(c.saida, cl);
      return { saida: c.saida, flags: [...c.flags, ...f], usarFallback: f.includes("score_fora_da_faixa") };
    },
    fallback: () => R.scorePorRegras(e2.saida, cl),
  });

  // Etapa 4 — próxima ação (entrada: saídas das etapas 1, 2 e 3)
  const e4 = await etapa({
    nome: "4-proxima-acao", schema: "acao", arq: "4-proxima-acao.md", falha: falhas[4],
    vars: { CLASSIFICACAO_JSON: JSON.stringify(e1.saida, null, 2), EXTRACAO_JSON: JSON.stringify(e2.saida, null, 2), SCORE_JSON: JSON.stringify(e3.saida, null, 2) },
    semantica: (x) => { const f = R.validarAcao(x, cl); return { flags: f, usarFallback: f.length > 0 }; },
    fallback: () => R.acaoPorMatriz(cl, e3.saida.score, e2.saida),
  });

  trace.etapas.push(e1, e2, e3, e4);
  trace.flags.push(...[e1, e2, e3, e4].flatMap((e) => e.flags));
  const tokens = [e1, e2, e3, e4].reduce((a, e) => somaTokens(a, e.tokens), zero);
  return finalizar(trace, e1.saida, e2.saida, e3.saida, e4.saida, tokens);
}

// ---------------- Linha de base 1: prompt único (sem validação nem fallback) ----------------
export async function executarPromptUnico(lead) {
  const trace = { id: lead.id, modo: "prompt-unico", entrada: { canal: lead.canal, mensagem: lead.mensagem }, flags: [], etapas: [], inicio: Date.now() };
  const r = await chamar({ ...carregar("0-prompt-unico.md", { CONTEXTO, CANAL: lead.canal, MENSAGEM: lead.mensagem || "(vazia)" }), temperatura: 0, modelo: MODELO, esquema: paraApi(SCHEMAS.unico), nomeEsquema: "unico", maxTokens: 2000 });
  const o = JSON.parse(r.texto);
  // Só registra as incoerências (não corrige): é o que a pipeline acrescenta
  trace.flags.push(...R.validarScore(o.score, o.classificacao.classificacao), ...R.validarAcao(o.acao, o.classificacao.classificacao), ...R.validarExtracao(o.extracao, lead.mensagem).flags);
  trace.etapas.push({ etapa: "unico", fonte: "llm", saida: o });
  return finalizar(trace, o.classificacao, o.extracao, o.score, o.acao, r.tokens);
}

// ---------------- Linha de base 2: só regras (a pipeline com todos os fallbacks acionados) ----------------
export function executarSomenteRegras(lead) {
  const trace = { id: lead.id, modo: "somente-regras", entrada: { canal: lead.canal, mensagem: lead.mensagem }, flags: [], etapas: [], inicio: Date.now() };
  const ent = R.verificarEntrada(lead.mensagem);
  if (!ent.valida) { const r = R.resultadoEntradaInvalida(); return finalizar(trace, r.classificacao, r.extracao, r.score, r.acao, { prompt_tokens: 0, completion_tokens: 0 }); }
  const cl = R.classificarPorRegras(lead.mensagem);
  const ext = R.extrairPorRegras(lead.mensagem);
  const sc = R.scorePorRegras(ext, cl.classificacao);
  const ac = R.acaoPorMatriz(cl.classificacao, sc.score, ext);
  return finalizar(trace, cl, ext, sc, ac, { prompt_tokens: 0, completion_tokens: 0 });
}
