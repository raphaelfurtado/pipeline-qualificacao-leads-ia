// Contratos (JSON Schema) da saída de cada etapa. Enviados à API como structured output (strict)
// e conferidos de novo localmente pelo Ajv, com as restrições numéricas que o modo strict não aceita.
import Ajv from "ajv";

const texto = { type: "string", minLength: 1 };
const textoOuNulo = { type: ["string", "null"] };

export const SCHEMAS = {
  classificacao: {
    type: "object", additionalProperties: false, required: ["classificacao", "motivo"],
    properties: { classificacao: { type: "string", enum: ["frio", "morno", "quente"] }, motivo: texto },
  },
  extracao: {
    type: "object", additionalProperties: false,
    required: ["empresa", "setor", "eh_industria", "funcionarios", "cargo", "papel_decisao", "dor", "pedido_explicito", "prazo_texto", "prazo_meses", "orcamento", "sistema_atual", "fora_do_perfil", "motivo_fora_do_perfil", "evidencias"],
    properties: {
      empresa: textoOuNulo,
      setor: textoOuNulo,
      eh_industria: { type: ["boolean", "null"] },
      funcionarios: { type: ["integer", "null"], minimum: 0 },
      cargo: textoOuNulo,
      papel_decisao: { type: "string", enum: ["decisor", "influenciador", "usuario", "desconhecido"] },
      dor: textoOuNulo,
      pedido_explicito: { type: "string", enum: ["proposta", "preco", "demonstracao", "contato", "material", "nenhum"] },
      prazo_texto: textoOuNulo,
      prazo_meses: { type: ["integer", "null"], minimum: 0 },
      orcamento: { type: "string", enum: ["aprovado", "em_discussao", "sem_orcamento", "nao_informado"] },
      sistema_atual: textoOuNulo,
      fora_do_perfil: { type: "boolean" },
      motivo_fora_do_perfil: textoOuNulo,
      evidencias: {
        type: "array",
        items: { type: "object", additionalProperties: false, required: ["campo", "trecho"], properties: { campo: { type: "string" }, trecho: { type: "string" } } },
      },
    },
  },
  score: {
    type: "object", additionalProperties: false, required: ["criterios", "score", "justificativa"],
    properties: {
      criterios: {
        type: "array",
        items: { type: "object", additionalProperties: false, required: ["criterio", "pontos"], properties: { criterio: { type: "string" }, pontos: { type: "integer" } } },
      },
      score: { type: "integer", minimum: 0, maximum: 10 },
      justificativa: texto,
    },
  },
  acao: {
    type: "object", additionalProperties: false, required: ["acao", "responsavel", "prazo_contato", "mensagem_sugerida", "motivo"],
    properties: {
      acao: { type: "string", enum: ["ligar_hoje", "agendar_demonstracao", "enviar_proposta", "qualificar_mais", "nutrir_email", "descartar"] },
      responsavel: { type: "string", enum: ["executivo_de_vendas", "sdr", "marketing", "nenhum"] },
      prazo_contato: { type: "string", enum: ["hoje", "ate_2_dias", "ate_1_semana", "sem_contato"] },
      mensagem_sugerida: texto,
      motivo: texto,
    },
  },
};

// Linha de base: as 4 saídas numa só resposta
SCHEMAS.unico = {
  type: "object", additionalProperties: false, required: ["classificacao", "extracao", "score", "acao"],
  properties: { classificacao: SCHEMAS.classificacao, extracao: SCHEMAS.extracao, score: SCHEMAS.score, acao: SCHEMAS.acao },
};

// Para a API: remove palavras-chave que o modo strict não aceita (continuam validadas localmente)
export function paraApi(s) {
  if (Array.isArray(s)) return s.map(paraApi);
  if (!s || typeof s !== "object") return s;
  const fora = new Set(["minimum", "maximum", "minLength", "maxLength"]);
  return Object.fromEntries(Object.entries(s).filter(([k]) => !fora.has(k)).map(([k, v]) => [k, paraApi(v)]));
}

const ajv = new Ajv({ allErrors: true });
const validadores = Object.fromEntries(Object.entries(SCHEMAS).map(([k, s]) => [k, ajv.compile(s)]));
export function validar(nome, obj) {
  const v = validadores[nome];
  return v(obj) ? [] : v.errors.map((e) => `${e.instancePath || "(raiz)"} ${e.message}`);
}
