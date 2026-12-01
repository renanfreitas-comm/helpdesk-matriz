// ==========================================================================
// ESTOQUE DE PEÇAS: SSD E MEMÓRIA RAM
// ==========================================================================
// - Entrada: registra as peças que chegaram (soma no saldo).
// - Retirada: o técnico logado fica como responsável (o banco preenche, não
//   dá para escolher outra pessoa) e o centro de custo da área que vai usar
//   é obrigatório, só números (ex.: 9915).
// - O saldo só muda por movimentação e nunca fica negativo (regras no banco:
//   tabelas pecas e pecas_movimentos em supabase/schema.sql).
// ==========================================================================
import { observar, inserir, buscarTodos, paraDate } from "./db.js";

// O saldo muda pelo banco ao gravar um movimento: recarrega a lista de peças também.
async function inserirMovimento(dados) {
  await inserir("pecas_movimentos", dados);
  window.dispatchEvent(new CustomEvent("db-alterado", { detail: "pecas" }));
}
import { exportarCSV, nomeArquivoComData } from "./csv-utils.js";

const ROTULOS_TIPO_PECA = { ssd: "SSD", ram: "Memória RAM" };

let perfil = null;
let listaPecas = [];
let listaMovimentos = [];

const $ = (id) => document.getElementById(id);

export function iniciarPecas(perfilAtual) {
  perfil = perfilAtual;
  configurarAbas();
  configurarModais();

  observar("pecas", (q) => q.order("tipo").order("descricao"), (linhas) => {
    listaPecas = linhas;
    $("cont-pecas").textContent = listaPecas.reduce((t, p) => t + (p.saldo || 0), 0);
    renderizarPecas();
    renderizarMovimentos();
  }, (erro) => {
    $("tabela-pecas").innerHTML = `<tr><td colspan="5" class="vazio">Erro ao carregar peças: ${escaparHTML(erro.message)}</td></tr>`;
  });

  observar("pecas_movimentos", (q) => q.order("criado_em", { ascending: false }), (linhas) => {
    listaMovimentos = linhas;
    renderizarPecas();
    renderizarMovimentos();
  }, (erro) => {
    $("tabela-movimentos").innerHTML = `<tr><td colspan="8" class="vazio">Erro ao carregar movimentações: ${escaparHTML(erro.message)}</td></tr>`;
  });

  $("filtro-tipo-peca").addEventListener("change", () => { renderizarPecas(); renderizarMovimentos(); });
  $("filtro-busca-peca").addEventListener("input", () => { renderizarPecas(); renderizarMovimentos(); });

  if (window.location.hash === "#pecas") mostrarAba("pecas");
}

// -------------------- Abas --------------------
function configurarAbas() {
  document.querySelectorAll("#abas-estoque .aba-rapida").forEach((b) =>
    b.addEventListener("click", () => mostrarAba(b.dataset.aba)));
}

function mostrarAba(aba) {
  document.querySelectorAll("#abas-estoque .aba-rapida").forEach((b) => b.classList.toggle("ativa", b.dataset.aba === aba));
  $("aba-equipamentos").hidden = aba !== "equipamentos";
  $("aba-pecas").hidden = aba !== "pecas";
  $("acoes-equipamentos").style.display = aba === "equipamentos" ? "flex" : "none";
  $("acoes-pecas").style.display = aba === "pecas" ? "flex" : "none";
}

// -------------------- Tabelas --------------------
function nomePeca(p) {
  return p ? `${ROTULOS_TIPO_PECA[p.tipo] || p.tipo} · ${p.descricao}` : "(peça excluída)";
}

function pecasFiltradas() {
  const tipo = $("filtro-tipo-peca").value;
  const busca = $("filtro-busca-peca").value.trim().toLowerCase();
  return listaPecas.filter((p) => (!tipo || p.tipo === tipo) &&
    (!busca || `${p.descricao} ${ROTULOS_TIPO_PECA[p.tipo]}`.toLowerCase().includes(busca)));
}

function renderizarPecas() {
  const corpo = $("tabela-pecas");
  const pecas = pecasFiltradas();
  if (!pecas.length) {
    corpo.innerHTML = `<tr><td colspan="5" class="vazio">${listaPecas.length ? "Nenhuma peça encontrada." : "Nenhuma peça cadastrada. Use “+ Entrada de peças”."}</td></tr>`;
    return;
  }
  corpo.innerHTML = pecas.map((p) => {
    const ultimo = listaMovimentos.find((m) => m.pecaId === p.id);
    return `
    <tr>
      <td>${ROTULOS_TIPO_PECA[p.tipo] || p.tipo}</td>
      <td><strong>${escaparHTML(p.descricao)}</strong></td>
      <td class="${p.saldo === 0 ? "saldo-zerado" : ""}">${p.saldo}</td>
      <td>${ultimo ? `${ultimo.tipo === "entrada" ? "Entrada" : "Retirada"} · ${formatarDataHora(ultimo.criadoEm)}` : '<span class="texto-suave">—</span>'}</td>
      <td>
        <div class="acoes-tabela">
          <button class="botao-secundario btn-entrada-peca" data-id="${p.id}">Entrada</button>
          ${p.saldo > 0 ? `<button class="botao-primario btn-retirar-peca" data-id="${p.id}">Retirar</button>` : ""}
        </div>
      </td>
    </tr>`;
  }).join("");
  corpo.querySelectorAll(".btn-entrada-peca").forEach((b) => b.addEventListener("click", () => abrirEntrada(b.dataset.id)));
  corpo.querySelectorAll(".btn-retirar-peca").forEach((b) => b.addEventListener("click", () => abrirRetirada(b.dataset.id)));
}

function movimentosFiltrados() {
  const tipo = $("filtro-tipo-peca").value;
  const busca = $("filtro-busca-peca").value.trim().toLowerCase();
  return listaMovimentos.filter((m) => {
    const p = listaPecas.find((x) => x.id === m.pecaId);
    if (tipo && (!p || p.tipo !== tipo)) return false;
    if (busca) {
      const alvo = `${p ? p.descricao : ""} ${m.centroCusto} ${m.responsavelNome || ""} ${m.chamado} ${m.observacao}`.toLowerCase();
      if (!alvo.includes(busca)) return false;
    }
    return true;
  });
}

function renderizarMovimentos() {
  const corpo = $("tabela-movimentos");
  const movs = movimentosFiltrados();
  if (!movs.length) {
    corpo.innerHTML = `<tr><td colspan="8" class="vazio">Nenhuma movimentação.</td></tr>`;
    return;
  }
  corpo.innerHTML = movs.map((m) => `
    <tr>
      <td>${formatarDataHora(m.criadoEm)}</td>
      <td><span class="badge badge-mov-${m.tipo}">${m.tipo === "entrada" ? "Entrada" : "Retirada"}</span></td>
      <td>${escaparHTML(nomePeca(listaPecas.find((x) => x.id === m.pecaId)))}</td>
      <td>${m.tipo === "entrada" ? "+" : "−"}${m.quantidade}</td>
      <td>${m.centroCusto ? `<strong>${escaparHTML(m.centroCusto)}</strong>` : '<span class="texto-suave">—</span>'}</td>
      <td>${escaparHTML(m.responsavelNome || "—")}</td>
      <td>${escaparHTML(m.chamado || "—")}</td>
      <td>${escaparHTML(m.observacao || "—")}</td>
    </tr>`).join("");
}

// -------------------- Modais --------------------
function configurarModais() {
  document.querySelectorAll("[data-fechar]").forEach((b) =>
    b.addEventListener("click", () => $(b.dataset.fechar).classList.remove("aberto")));
  ["modal-entrada-peca", "modal-retirada-peca"].forEach((id) =>
    $(id).addEventListener("click", (e) => { if (e.target.id === id) $(id).classList.remove("aberto"); }));

  $("btn-entrada-peca").addEventListener("click", () => abrirEntrada());
  $("btn-retirar-peca").addEventListener("click", () => abrirRetirada());
  $("btn-exportar-pecas").addEventListener("click", exportarMovimentos);
  $("form-entrada-peca").addEventListener("submit", salvarEntrada);
  $("form-retirada-peca").addEventListener("submit", salvarRetirada);

  // Centro de custo: só números (tira letras, espaços, traços na hora de digitar/colar).
  const cc = $("retirada-centro-custo");
  cc.addEventListener("input", () => { cc.value = cc.value.replace(/\D+/g, "").slice(0, 10); });

  $("retirada-peca").addEventListener("change", atualizarMaximoRetirada);
  $("entrada-tipo").addEventListener("change", preencherSugestoes);
}

function preencherSugestoes() {
  const tipo = $("entrada-tipo").value;
  $("lista-pecas").innerHTML = listaPecas.filter((p) => p.tipo === tipo)
    .map((p) => `<option value="${escaparHTML(p.descricao)}"></option>`).join("");
}

function abrirEntrada(pecaId = null) {
  $("form-entrada-peca").reset();
  $("entrada-erro").textContent = "";
  const p = listaPecas.find((x) => x.id === pecaId);
  if (p) {
    $("entrada-tipo").value = p.tipo;
    $("entrada-descricao").value = p.descricao;
  }
  preencherSugestoes();
  $("modal-entrada-peca").classList.add("aberto");
  (p ? $("entrada-quantidade") : $("entrada-descricao")).focus();
}

async function salvarEntrada(evento) {
  evento.preventDefault();
  const erroEl = $("entrada-erro");
  erroEl.textContent = "";
  const tipo = $("entrada-tipo").value;
  const descricao = $("entrada-descricao").value.trim().replace(/\s+/g, " ");
  const quantidade = parseInt($("entrada-quantidade").value, 10);
  const observacao = $("entrada-observacao").value.trim();

  if (!descricao) { erroEl.textContent = "Informe a peça (modelo / capacidade)."; return; }
  if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 10000) { erroEl.textContent = "Quantidade inválida."; return; }

  const botao = $("btn-salvar-entrada");
  botao.disabled = true;
  botao.textContent = "Registrando...";
  try {
    // Mesma peça (tipo + descrição, sem diferenciar maiúsculas) soma no saldo dela.
    let peca = listaPecas.find((p) => p.tipo === tipo && p.descricao.trim().toLowerCase() === descricao.toLowerCase());
    if (!peca) {
      try {
        peca = await inserir("pecas", { tipo, descricao });
      } catch (err) {
        // Outra pessoa cadastrou a mesma peça agora há pouco: usa a dela.
        const [existente] = await buscarTodos("pecas", (q) => q.eq("tipo", tipo).ilike("descricao", descricao));
        if (!existente) throw err;
        peca = existente;
      }
    }
    await inserirMovimento({ pecaId: peca.id, tipo: "entrada", quantidade, observacao });
    $("modal-entrada-peca").classList.remove("aberto");
  } catch (err) {
    erroEl.textContent = "Erro ao registrar a entrada: " + err.message;
  } finally {
    botao.disabled = false;
    botao.textContent = "Registrar entrada";
  }
}

function abrirRetirada(pecaId = null) {
  const disponiveis = listaPecas.filter((p) => p.saldo > 0);
  if (!disponiveis.length) {
    alert("Não há SSD nem memória RAM em estoque para retirar.");
    return;
  }
  $("form-retirada-peca").reset();
  $("retirada-erro").textContent = "";
  $("retirada-peca").innerHTML = disponiveis
    .map((p) => `<option value="${p.id}">${escaparHTML(nomePeca(p))} — ${p.saldo} em estoque</option>`).join("");
  if (pecaId && disponiveis.some((p) => p.id === pecaId)) $("retirada-peca").value = pecaId;
  atualizarMaximoRetirada();
  $("retirada-responsavel").textContent = `Responsável pela retirada: ${perfil.nome} (você).`;
  $("modal-retirada-peca").classList.add("aberto");
  $("retirada-centro-custo").focus();
}

function atualizarMaximoRetirada() {
  const p = listaPecas.find((x) => x.id === $("retirada-peca").value);
  $("retirada-quantidade").max = p ? p.saldo : 1;
}

async function salvarRetirada(evento) {
  evento.preventDefault();
  const erroEl = $("retirada-erro");
  erroEl.textContent = "";
  const pecaId = $("retirada-peca").value;
  const peca = listaPecas.find((x) => x.id === pecaId);
  const quantidade = parseInt($("retirada-quantidade").value, 10);
  const centroCusto = $("retirada-centro-custo").value.trim();
  const chamado = $("retirada-chamado").value.trim();
  const observacao = $("retirada-observacao").value.trim();

  if (!peca) { erroEl.textContent = "Escolha a peça."; return; }
  if (!/^[0-9]{1,10}$/.test(centroCusto)) { erroEl.textContent = "Informe o centro de custo da área que vai usar, só números (ex.: 9915)."; return; }
  if (!Number.isInteger(quantidade) || quantidade < 1) { erroEl.textContent = "Quantidade inválida."; return; }
  if (quantidade > peca.saldo) { erroEl.textContent = `Só há ${peca.saldo} em estoque.`; return; }

  const botao = $("btn-salvar-retirada");
  botao.disabled = true;
  botao.textContent = "Retirando...";
  try {
    // Responsável, data e baixa no saldo são feitos pelo banco.
    await inserirMovimento({ pecaId, tipo: "saida", quantidade, centroCusto, chamado, observacao });
    $("modal-retirada-peca").classList.remove("aberto");
  } catch (err) {
    erroEl.textContent = "Erro ao retirar: " + err.message;
  } finally {
    botao.disabled = false;
    botao.textContent = "Retirar";
  }
}

// -------------------- Exportar --------------------
function exportarMovimentos() {
  const cabecalhos = ["Data", "Movimento", "Tipo", "Peça", "Quantidade", "Centro de custo", "Responsável", "Chamado", "Observação"];
  const linhas = movimentosFiltrados().map((m) => {
    const p = listaPecas.find((x) => x.id === m.pecaId);
    return [
      formatarDataHora(m.criadoEm),
      m.tipo === "entrada" ? "Entrada" : "Retirada",
      p ? ROTULOS_TIPO_PECA[p.tipo] : "",
      p ? p.descricao : "",
      m.quantidade,
      m.centroCusto || "",
      m.responsavelNome || "",
      m.chamado || "",
      m.observacao || ""
    ];
  });
  exportarCSV(nomeArquivoComData("estoque-pecas"), cabecalhos, linhas);
}

// -------------------- Utilitários --------------------
function escaparHTML(texto) {
  const div = document.createElement("div");
  div.textContent = texto ?? "";
  return div.innerHTML;
}

function formatarDataHora(valor) {
  const d = paraDate(valor);
  if (!d) return "";
  return d.toLocaleDateString("pt-BR") + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}
