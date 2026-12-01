// ==========================================================================
// CHECKLISTS DAS MÁQUINAS — mesmas regras de public.maquina_pendencias()
// (supabase/schema.sql). A tela usa para mostrar o progresso e avisar antes
// de salvar; quem garante de verdade é o banco.
// ==========================================================================

export const ROTULOS_TIPO = { backoffice: "Backoffice", loja: "Loja" };

export const ROTULOS_RESOLUCAO = {
  formatacao: "Formatação",
  troca_peca: "Troca de peça",
  ajuste: "Ajuste de configuração / software",
  limpeza: "Limpeza / manutenção física",
  outro: "Outro"
};

const preenchido = (v) => typeof v === "string" && v.trim() !== "";

/**
 * @param {string} status        delegação: "manutencao" | "ativa" (configuração) | "baixada"
 * @param {string} tipo          "backoffice" | "loja" | ""
 * @param {object} checklist     o jsonb maquinas.checklist
 * @param {boolean} temTermo     termo de responsabilidade anexado (ou escolhido)
 * @returns {{ itens: {rotulo:string, ok:boolean}[], pendencias: string[] }}
 */
export function avaliarChecklist(status, tipo, checklist, temTermo) {
  const ck = checklist && typeof checklist === "object" ? checklist : {};
  const itens = [];

  if (status === "manutencao") {
    const m = ck.manutencao || {};
    itens.push({ rotulo: "Diagnóstico técnico", ok: preenchido(m.diagnostico) });
    itens.push({ rotulo: "Laudo", ok: preenchido(m.laudo) });
    itens.push({ rotulo: "Resolução do problema", ok: preenchido(m.resolucao) });
    if (m.resolucao === "formatacao") {
      const f = m.formatacao || {};
      itens.push({ rotulo: "Formatar", ok: f.formatar === true });
      itens.push({ rotulo: "Configurar", ok: f.configurar === true });
      itens.push({ rotulo: "Conferir N-able e domínio", ok: f.nable_dominio === true });
      itens.push({ rotulo: "Verificar integridade do firmware", ok: f.firmware === true });
    }
  } else if (status === "ativa") {
    const c = ck.configuracao || {};
    itens.push({ rotulo: "Formatação", ok: c.formatacao === true });
    itens.push({ rotulo: "Configuração", ok: c.configuracao === true });
    itens.push({ rotulo: "Conferir N-able e domínio", ok: c.nable_dominio === true });
    itens.push({ rotulo: "Tipo da máquina (Backoffice ou Loja)", ok: tipo === "backoffice" || tipo === "loja" });
    if (tipo === "backoffice") {
      itens.push({ rotulo: "Termo de responsabilidade anexado (PDF ou JPEG)", ok: Boolean(temTermo) });
    }
  }

  return { itens, pendencias: itens.filter((i) => !i.ok).map((i) => i.rotulo) };
}
