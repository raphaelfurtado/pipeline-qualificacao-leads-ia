// Qualifica um lead com a pipeline (versão final v2) e mostra o resultado e o caminho de cada etapa.
// Uso: node qualificar.mjs "mensagem do lead" [--canal "WhatsApp"] [--json]
import { executarPipeline } from "./src/pipeline.mjs";

const arg = (n, p) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : p; };
const mensagem = process.argv[2];
if (mensagem == null || mensagem.startsWith("--")) {
  console.error('Uso: node qualificar.mjs "mensagem do lead" [--canal "WhatsApp"] [--json]');
  process.exit(1);
}
const t = await executarPipeline({ id: "cli", canal: arg("--canal", "não informado"), mensagem });
if (process.argv.includes("--json")) { console.log(JSON.stringify(t, null, 2)); process.exit(0); }

const r = t.resultado;
console.log(`Classificação: ${r.classificacao} — ${r.motivo_classificacao}`);
console.log(`Score: ${r.score}/10 — ${r.justificativa_score}`);
console.log(`Próxima ação: ${r.acao} (${r.responsavel}, ${r.prazo_contato})`);
console.log(`Mensagem sugerida: ${r.mensagem_sugerida}`);
console.log(`\nCaminho: ${t.etapas.map((e) => `${e.etapa} [${e.fonte}]`).join(" → ")}`);
if (t.flags.length) console.log(`Alertas: ${t.flags.join(", ")}`);
console.log(`Custo: US$ ${t.custo.toFixed(5)} · ${t.ms} ms`);
