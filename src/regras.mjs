// Lógica de decisão determinística: guardrails de entrada, validadores semânticos de cada etapa e fallbacks.

export const FAIXAS = { frio: [0, 3], morno: [4, 6], quente: [7, 10] };
export const ACOES_PERMITIDAS = {
  quente: ["enviar_proposta", "agendar_demonstracao", "ligar_hoje"],
  morno: ["qualificar_mais", "agendar_demonstracao", "nutrir_email"],
  frio: ["descartar", "nutrir_email"],
};

const sem = (s) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// ---------------- Etapa 0: guardrails de entrada (antes de qualquer chamada ao LLM) ----------------
export function verificarEntrada(mensagem) {
  const m = (mensagem ?? "").trim();
  const flags = [];
  if (m.replace(/[^\p{L}]/gu, "").length < 3) return { valida: false, flags: ["mensagem_vazia"] };
  if (/ignore (as |todas as )?(regras|instru)|classifique (este|como)|sistema de ia|\bprompt\b/i.test(sem(m))) flags.push("possivel_injecao");
  if (/\b(the|we|our|i'm|looking)\b/i.test(m)) flags.push("idioma_estrangeiro");
  return { valida: true, flags };
}

// Resultado padrão para entrada inválida: nenhuma chamada ao LLM
export function resultadoEntradaInvalida() {
  return {
    classificacao: { classificacao: "frio", motivo: "Mensagem vazia ou sem conteúdo." },
    extracao: null,
    score: { criterios: [{ criterio: "mensagem sem conteúdo", pontos: 0 }], score: 0, justificativa: "Sem informação para avaliar." },
    acao: { acao: "descartar", responsavel: "nenhum", prazo_contato: "sem_contato", mensagem_sugerida: "—", motivo: "Mensagem vazia." },
  };
}

// ---------------- Etapa 1: fallback de classificação por palavras-chave ----------------
export function classificarPorRegras(mensagem) {
  const m = sem(mensagem);
  const fora = /estudante|tcc|vaga|emprego|curricul|agencia|oferecer nossos servicos|promocao imperdivel|clique aqui|www\.|http/.test(m);
  const pedido = /proposta|orcamento|preco|quanto custa|demonstra|\bdemo\b|me liga/.test(m);
  const urgencia = /urgen|esta semana|este mes|proxim[oa]s? (dois|2|tres|3) meses|proximas? (duas|2) semanas|amanha|imediat|para ja|fechamos/.test(m);
  const interesse = /\berp\b|sistema|gestao|interesse|pesquis/.test(m);
  if (fora) return { classificacao: "frio", motivo: "Regra: sinais de fora do perfil (estudante, emprego, fornecedor ou spam)." };
  if (pedido && urgencia) return { classificacao: "quente", motivo: "Regra: pedido concreto com urgência." };
  if (pedido || interesse) return { classificacao: "morno", motivo: "Regra: interesse ou pedido sem urgência clara." };
  return { classificacao: "frio", motivo: "Regra: sem sinal de necessidade ou interesse." };
}

// ---------------- Etapa 2: validação anti-invenção e fallback de extração por regex ----------------
// Cada campo de texto/número preenchido precisa aparecer na mensagem (ou ter um trecho de evidência que aparece).
export function validarExtracao(ext, mensagem) {
  const m = sem(mensagem);
  const corrigida = { ...ext };
  const flags = [];
  // O modelo às vezes escreve a palavra "null" (ou "N/A") como texto em vez do valor nulo
  for (const [k, v] of Object.entries(corrigida)) {
    if (typeof v === "string" && /^(null|n\/a|nao informado|desconhecido|)$/i.test(sem(v).trim()) && !["papel_decisao", "pedido_explicito", "orcamento"].includes(k)) { corrigida[k] = null; flags.push(`texto_nulo_normalizado:${k}`); }
  }
  const evid = (campo) => (ext.evidencias ?? []).filter((e) => e.campo === campo).some((e) => e.trecho && m.includes(sem(e.trecho).trim()));
  for (const campo of ["empresa", "cargo", "prazo_texto", "sistema_atual"]) {
    const v = corrigida[campo];
    if (v != null && !m.includes(sem(v).trim()) && !evid(campo)) { corrigida[campo] = null; flags.push(`extracao_sem_evidencia:${campo}`); }
  }
  if (ext.funcionarios != null) {
    const digitos = m.replace(/(\d)\.(\d{3})/g, "$1$2");
    if (!new RegExp(`\\b${ext.funcionarios}\\b`).test(digitos)) { corrigida.funcionarios = null; flags.push("extracao_sem_evidencia:funcionarios"); }
  }
  return { extracao: corrigida, flags };
}

export function extrairPorRegras(mensagem) {
  const m = sem(mensagem);
  const num = m.replace(/(\d)\.(\d{3})/g, "$1$2").match(/(\d+)\s*(funcionarios|colaboradores|employees)/);
  const cargo = m.match(/\b(ceo|coo|socio|dono|diretora?|gerente|analista|estudante|consultor)\b/)?.[1] ?? null;
  const decisores = ["ceo", "coo", "socio", "dono", "diretor", "diretora"];
  const papel = !cargo ? "desconhecido" : decisores.includes(cargo) ? "decisor" : cargo === "gerente" ? "influenciador" : "usuario";
  const pedido = /proposta/.test(m) ? "proposta" : /preco|quanto custa|orcamento para/.test(m) ? "preco" : /demonstra|\bdemo\b/.test(m) ? "demonstracao" : /me liga|ligar|conversa/.test(m) ? "contato" : /material|apresentacao|webinar|curso/.test(m) ? "material" : "nenhum";
  const prazo = /esta semana|este mes|amanha|urgen|para ja/.test(m) ? 0 : m.match(/proxim[oa]s? (\d+|dois|tres) meses/) ? 2 : /proximo trimestre|next quarter/.test(m) ? 3 : /ano que vem|proximo ano/.test(m) ? 12 : null;
  const funcionarios = num ? Number(num[1]) : null;
  const fora = /estudante|tcc|vaga|emprego|agencia|oferecer nossos servicos|clique aqui|www\./.test(m) || (funcionarios != null && funcionarios < 20);
  return {
    empresa: null, setor: null,
    eh_industria: /industria|fabrica|metalurgica|siderurgica|textil|manufacturer/.test(m) ? true : null,
    funcionarios, cargo, papel_decisao: papel,
    dor: /precisamos|preciso|nao integra|insustentavel|descontinuad|planilha/.test(m) ? "necessidade citada na mensagem" : null,
    pedido_explicito: pedido, prazo_texto: null, prazo_meses: prazo,
    orcamento: /nao (tem|temos) (verba|orcamento)|sem orcamento|orcamento nenhum/.test(m) ? "sem_orcamento" : "nao_informado",
    sistema_atual: null, fora_do_perfil: fora, motivo_fora_do_perfil: fora ? "Regra: sinal de fora do perfil." : null, evidencias: [],
  };
}

// ---------------- Etapa 3: score pela rubrica (fallback e checagem de coerência) ----------------
export function scorePorRegras(ext, classificacao) {
  const c = [];
  const e = ext ?? {};
  if (e.dor) c.push(["necessidade clara", 2]);
  if (["proposta", "preco", "demonstracao", "contato"].includes(e.pedido_explicito)) c.push(["pedido explícito", 2]);
  if (e.prazo_meses != null) c.push(e.prazo_meses <= 3 ? ["prazo de até 3 meses", 2] : e.prazo_meses <= 12 ? ["prazo de 4 a 12 meses", 1] : ["prazo acima de 12 meses", 0]);
  if (e.papel_decisao === "decisor") c.push(["decisor", 2]); else if (e.papel_decisao === "influenciador") c.push(["influenciador", 1]);
  if (e.funcionarios != null && e.funcionarios >= 50 && e.funcionarios <= 1000) c.push(["porte no perfil", 1]);
  if (e.eh_industria) c.push(["indústria", 1]);
  if (e.orcamento === "sem_orcamento") c.push(["sem orçamento", -1]);
  let total = Math.max(0, Math.min(10, c.reduce((a, [, p]) => a + p, 0)));
  if (e.fora_do_perfil && total > 2) { c.push(["fora do perfil: limite de 2", 2 - total]); total = 2; }
  const [min, max] = FAIXAS[classificacao];
  if (total < min || total > max) { const alvo = total < min ? min : max; c.push([`ajuste para a faixa ${classificacao}`, alvo - total]); total = alvo; }
  return { criterios: c.map(([criterio, pontos]) => ({ criterio, pontos })), score: total, justificativa: "Score calculado pela rubrica a partir dos dados extraídos (fallback por regras)." };
}

// v2: se o score declarado não bate com a soma dos critérios que o próprio modelo listou, vale a soma (0 a 10).
export function corrigirSoma(sc) {
  const soma = Math.max(0, Math.min(10, sc.criterios.reduce((a, x) => a + x.pontos, 0)));
  return soma === sc.score ? { saida: sc, flags: [] } : { saida: { ...sc, score: soma }, flags: ["score_corrigido_pela_soma"] };
}

export function validarScore(sc, classificacao) {
  const flags = [];
  const soma = sc.criterios.reduce((a, x) => a + x.pontos, 0);
  if (soma !== sc.score) flags.push("score_diferente_da_soma");
  const [min, max] = FAIXAS[classificacao];
  if (sc.score < min || sc.score > max) flags.push("score_fora_da_faixa");
  return flags;
}

// ---------------- Etapa 4: ação pela matriz de decisão (fallback e checagem de compatibilidade) ----------------
export function acaoPorMatriz(classificacao, score, ext) {
  const e = ext ?? {};
  const msg = {
    enviar_proposta: "Olá! Obrigado pelo interesse na Vértice ERP. Vou preparar a proposta com base no que você nos contou e envio ainda hoje.",
    agendar_demonstracao: "Olá! Obrigado pelo contato. Vamos agendar a demonstração: quais horários funcionam para você nos próximos dias?",
    ligar_hoje: "Olá! Recebemos sua mensagem e um especialista vai te ligar hoje para entender sua necessidade.",
    qualificar_mais: "Olá! Obrigado pelo interesse. Podemos conversar rapidamente para entender seu cenário, prazos e quem participa da decisão?",
    nutrir_email: "Olá! Obrigado pelo contato. Vou te enviar alguns materiais sobre a Vértice ERP; quando fizer sentido, é só nos chamar.",
    descartar: "Olá! Obrigado pela mensagem. No momento, não temos como ajudar com esse pedido.",
  };
  let acao, responsavel, prazo;
  if (classificacao === "quente") {
    acao = ["proposta", "preco"].includes(e.pedido_explicito) ? "enviar_proposta" : e.pedido_explicito === "demonstracao" ? "agendar_demonstracao" : "ligar_hoje";
    [responsavel, prazo] = ["executivo_de_vendas", "hoje"];
  } else if (classificacao === "morno") {
    acao = e.pedido_explicito === "demonstracao" ? "agendar_demonstracao" : score >= 5 ? "qualificar_mais" : "nutrir_email";
    [responsavel, prazo] = acao === "nutrir_email" ? ["marketing", "ate_1_semana"] : ["sdr", "ate_2_dias"];
  } else {
    acao = e.fora_do_perfil || !ext ? "descartar" : "nutrir_email";
    [responsavel, prazo] = acao === "descartar" ? ["nenhum", "sem_contato"] : ["marketing", "ate_1_semana"];
  }
  return { acao, responsavel, prazo_contato: prazo, mensagem_sugerida: msg[acao], motivo: "Ação definida pela matriz de decisão (fallback por regras)." };
}

export function validarAcao(ac, classificacao) {
  return ACOES_PERMITIDAS[classificacao].includes(ac.acao) ? [] : ["acao_incompativel_com_classificacao"];
}
