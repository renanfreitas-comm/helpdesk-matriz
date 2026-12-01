// ==========================================================================
// ESTOQUE DE PEÇAS: SSD E MEMÓRIA RAM (uma unidade por código)
// ==========================================================================
// - Entrada: escolhe a peça (tipo + modelo) e bipa o service tag / código
//   de barras de cada unidade. O saldo é a quantidade de códigos.
// - Retirada: o técnico bipa os códigos das peças que está levando. O
//   responsável é quem está logado (o banco preenche) e o centro de custo da
//   área que vai usar é obrigatório, só números (ex.: 9915).
// - Tudo passa pelas funções entrada_pecas / retirar_pecas do banco, que
//   gravam movimento, unidades e saldo juntos (supabase/schema.sql).
// ==========================================================================
import { observar, supabase, mensagemErro, paraDate } from "./db.js";
import { exportarCSV, nomeArquivoComData } from "./csv-utils.js";

const ROTULOS_TIPO_PECA = { ssd: "SSD", ram: "Memória RAM" };

let perfil = null;
let listaPecas = [];
let listaMovimentos = [];
let listaUnidades = [];
let codigosEntrada = [];
let codigosRetirada = [];

const $ = (id) => document.getElementById(id);
const normalizar = (v) => String(v || "").trim().replace(/\s+/g, "").toUpperCase();

export function iniciarPecas(perfilAtual) {
  perfil = perfilAtual;
  configurarAbas();
  configurarModais();

  observar("pecas", (q) => q.order("tipo").order("descricao"), (linhas) => {
    listaPecas = linhas;
    $("cont-pecas").textContent = listaPecas.reduce((t, p) => t + (p.saldo || 0), 0);
    renderizarTudo();
  }, (erro) => {
    $("tabela-pecas").innerHTML = `<tr><td colspan="5" class="vazio">Erro ao carregar peças: ${escaparHTML(erro.message)}</td></tr>`;
  });

  observar("pecas_movimentos", (q) => q.order("criado_em", { ascending: false }), (linhas) => {
    listaMovimentos = linhas;
    renderizarTudo();
  }, (erro) => {
    $("tabela-movimentos").innerHTML = `<tr><td colspan="9" class="vazio">Erro ao carregar movimentações: ${escaparHTML(erro.message)}</td></tr>`;
  });

  observar("pecas_unidades", (q) => q.order("codigo"), (linhas) => {
    listaUnidades = linhas;
    renderizarTudo();
    renderizarCodigosRetirada();
  });

  $("filtro-tipo-peca").addEventListener("change", renderizarTudo);
  $("filtro-busca-peca").addEventListener("input", renderizarTudo);

  if (window.location.hash === "#pecas") mostrarAba("pecas");
}

function renderizarTudo() {
  renderizarPecas();
  renderizarMovimentos();
}

// Depois de gravar, recarrega as três listas (saldo e unidades mudam no banco).
function avisarAlteracao() {
  ["pecas", "pecas_movimentos", "pecas_unidades"].forEach((t) =>
    window.dispatchEvent(new CustomEvent("db-alterado", { detail: t })));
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

function codigosDaPeca(pecaId, status = "estoque") {
  return listaUnidades.filter((u) => u.pecaId === pecaId && u.status === status).map((u) => u.codigo);
}

function codigosDoMovimento(m) {
  const campo = m.tipo === "entrada" ? "entradaMovimentoId" : "saidaMovimentoId";
  return listaUnidades.filter((u) => u[campo] === m.id).map((u) => u.codigo);
}

function pecasFiltradas() {
  const tipo = $("filtro-tipo-peca").value;
  const busca = $("filtro-busca-peca").value.trim().toLowerCase();
  return listaPecas.filter((p) => {
    if (tipo && p.tipo !== tipo) return false;
    if (!busca) return true;
    const codigos = listaUnidades.filter((u) => u.pecaId === p.id).map((u) => u.codigo).join(" ");
    return `${p.descricao} ${ROTULOS_TIPO_PECA[p.tipo]} ${codigos}`.toLowerCase().includes(busca);
  });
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
    const codigos = codigosDaPeca(p.id);
    const amostra = codigos.slice(0, 6).join(", ") + (codigos.length > 6 ? ` +${codigos.length - 6}` : "");
    return `
    <tr>
      <td>${ROTULOS_TIPO_PECA[p.tipo] || p.tipo}</td>
      <td><strong>${escaparHTML(p.descricao)}</strong>${amostra ? `<span class="codigo-linha">${escaparHTML(amostra)}</span>` : ""}</td>
      <td class="${p.saldo === 0 ? "saldo-zerado" : ""}">${p.saldo}</td>
      <td>${ultimo ? `${ultimo.tipo === "entrada" ? "Entrada" : "Retirada"} · ${formatarDataHora(ultimo.criadoEm)}` : '<span class="texto-suave">—</span>'}</td>
      <td>
        <div class="acoes-tabela">
          <button class="botao-secundario btn-entrada-peca" data-id="${p.id}">Entrada</button>
          ${p.saldo > 0 ? `<button class="botao-primario btn-retirar-peca">Retirar</button>` : ""}
        </div>
      </td>
    </tr>`;
  }).join("");
  corpo.querySelectorAll(".btn-entrada-peca").forEach((b) => b.addEventListener("click", () => abrirEntrada(b.dataset.id)));
  corpo.querySelectorAll(".btn-retirar-peca").forEach((b) => b.addEventListener("click", () => abrirRetirada()));
}

function movimentosFiltrados() {
  const tipo = $("filtro-tipo-peca").value;
  const busca = $("filtro-busca-peca").value.trim().toLowerCase();
  return listaMovimentos.filter((m) => {
    const p = listaPecas.find((x) => x.id === m.pecaId);
    if (tipo && (!p || p.tipo !== tipo)) return false;
    if (busca) {
      const alvo = `${p ? p.descricao : ""} ${codigosDoMovimento(m).join(" ")} ${m.centroCusto} ${m.responsavelNome || ""} ${m.chamado} ${m.observacao}`.toLowerCase();
      if (!alvo.includes(busca)) return false;
    }
    return true;
  });
}

function renderizarMovimentos() {
  const corpo = $("tabela-movimentos");
  const movs = movimentosFiltrados();
  if (!movs.length) {
    corpo.innerHTML = `<tr><td colspan="9" class="vazio">Nenhuma movimentação.</td></tr>`;
    return;
  }
  corpo.innerHTML = movs.map((m) => {
    const codigos = codigosDoMovimento(m);
    return `
    <tr>
      <td>${formatarDataHora(m.criadoEm)}</td>
      <td><span class="badge badge-mov-${m.tipo}">${m.tipo === "entrada" ? "Entrada" : "Retirada"}</span></td>
      <td>${escaparHTML(nomePeca(listaPecas.find((x) => x.id === m.pecaId)))}</td>
      <td>${m.tipo === "entrada" ? "+" : "−"}${m.quantidade}</td>
      <td>${codigos.length ? `<span class="codigo-linha" style="margin:0">${escaparHTML(codigos.join(", "))}</span>` : '<span class="texto-suave">—</span>'}</td>
      <td>${m.centroCusto ? `<strong>${escaparHTML(m.centroCusto)}</strong>` : '<span class="texto-suave">—</span>'}</td>
      <td>${escaparHTML(m.responsavelNome || "—")}</td>
      <td>${escaparHTML(m.chamado || "—")}</td>
      <td>${escaparHTML(m.observacao || "—")}</td>
    </tr>`;
  }).join("");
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
  $("entrada-tipo").addEventListener("change", preencherSugestoes);

  // O leitor "digita" o código e aperta Enter: o Enter adiciona à lista.
  ligarCampoCodigo("entrada-codigo", "btn-add-codigo-entrada", adicionarCodigoEntrada);
  ligarCampoCodigo("retirada-codigo", "btn-add-codigo-retirada", adicionarCodigoRetirada);

  // Centro de custo: só números (tira letras, espaços e traços ao digitar/colar).
  const cc = $("retirada-centro-custo");
  cc.addEventListener("input", () => { cc.value = cc.value.replace(/\D+/g, "").slice(0, 10); });
}

function ligarCampoCodigo(idInput, idBotao, aoAdicionar) {
  const input = $(idInput);
  const adicionar = () => {
    const c = normalizar(input.value);
    input.value = "";
    if (c) aoAdicionar(c);
    input.focus();
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); adicionar(); } });
  $(idBotao).addEventListener("click", adicionar);
}

function chipsHTML(codigos, rotular) {
  return codigos.map((c, i) => {
    const { texto, erro } = rotular(c);
    return `<span class="chip-codigo ${erro ? "chip-erro" : ""}">${escaparHTML(c)}${texto ? ` <small>${escaparHTML(texto)}</small>` : ""}<button type="button" data-i="${i}" title="Remover">×</button></span>`;
  }).join("");
}

// ---- Entrada
function preencherSugestoes() {
  const tipo = $("entrada-tipo").value;
  $("lista-pecas").innerHTML = listaPecas.filter((p) => p.tipo === tipo)
    .map((p) => `<option value="${escaparHTML(p.descricao)}"></option>`).join("");
}

function abrirEntrada(pecaId = null) {
  $("form-entrada-peca").reset();
  $("entrada-erro").textContent = "";
  codigosEntrada = [];
  const p = listaPecas.find((x) => x.id === pecaId);
  if (p) {
    $("entrada-tipo").value = p.tipo;
    $("entrada-descricao").value = p.descricao;
  }
  preencherSugestoes();
  renderizarCodigosEntrada();
  $("modal-entrada-peca").classList.add("aberto");
  (p ? $("entrada-codigo") : $("entrada-descricao")).focus();
}

function unidadePorCodigo(c) {
  return listaUnidades.find((u) => normalizar(u.codigo) === c);
}

function adicionarCodigoEntrada(c) {
  $("entrada-erro").textContent = "";
  if (codigosEntrada.includes(c)) { $("entrada-erro").textContent = `O código ${c} já foi bipado.`; return; }
  codigosEntrada.push(c);
  renderizarCodigosEntrada();
}

function renderizarCodigosEntrada() {
  const el = $("entrada-codigos");
  el.innerHTML = chipsHTML(codigosEntrada, (c) => {
    const u = unidadePorCodigo(c);
    if (u && u.status === "estoque") return { texto: "já está no estoque", erro: true };
    if (u) return { texto: "volta ao estoque", erro: false };
    return { texto: "", erro: false };
  });
  el.querySelectorAll("button[data-i]").forEach((b) => b.addEventListener("click", () => {
    codigosEntrada.splice(Number(b.dataset.i), 1);
    renderizarCodigosEntrada();
  }));
  const n = codigosEntrada.length;
  $("entrada-contagem").textContent = n ? `${n} peça${n > 1 ? "s" : ""} bipada${n > 1 ? "s" : ""}.` : "Nenhuma peça bipada.";
}

async function salvarEntrada(evento) {
  evento.preventDefault();
  const erroEl = $("entrada-erro");
  erroEl.textContent = "";
  // Se digitou um código e não apertou Enter, entra também.
  const pendente = normalizar($("entrada-codigo").value);
  if (pendente && !codigosEntrada.includes(pendente)) { codigosEntrada.push(pendente); $("entrada-codigo").value = ""; renderizarCodigosEntrada(); }

  const descricao = $("entrada-descricao").value.trim().replace(/\s+/g, " ");
  if (!descricao) { erroEl.textContent = "Informe a peça (modelo / capacidade)."; return; }
  if (!codigosEntrada.length) { erroEl.textContent = "Bipe o código de pelo menos uma peça."; $("entrada-codigo").focus(); return; }
  const jaNoEstoque = codigosEntrada.filter((c) => { const u = unidadePorCodigo(c); return u && u.status === "estoque"; });
  if (jaNoEstoque.length) { erroEl.textContent = `Já estão no estoque: ${jaNoEstoque.join(", ")}. Remova da lista.`; return; }

  const botao = $("btn-salvar-entrada");
  botao.disabled = true;
  botao.textContent = "Registrando...";
  try {
    const { error } = await supabase.rpc("entrada_pecas", {
      p_tipo: $("entrada-tipo").value,
      p_descricao: descricao,
      p_codigos: codigosEntrada,
      p_observacao: $("entrada-observacao").value.trim()
    });
    if (error) throw new Error(mensagemErro(error));
    avisarAlteracao();
    $("modal-entrada-peca").classList.remove("aberto");
  } catch (err) {
    erroEl.textContent = "Erro ao registrar a entrada: " + err.message;
  } finally {
    botao.disabled = false;
    botao.textContent = "Registrar entrada";
  }
}

// ---- Retirada
function abrirRetirada() {
  $("form-retirada-peca").reset();
  $("retirada-erro").textContent = "";
  codigosRetirada = [];
  renderizarCodigosRetirada();
  $("retirada-responsavel").textContent = `Responsável pela retirada: ${perfil.nome} (você).`;
  $("modal-retirada-peca").classList.add("aberto");
  $("retirada-codigo").focus();
}

function situacaoRetirada(c) {
  const u = unidadePorCodigo(c);
  if (!u) return { texto: "não encontrado", erro: true };
  if (u.status !== "estoque") return { texto: "já retirado", erro: true };
  return { texto: nomePeca(listaPecas.find((p) => p.id === u.pecaId)), erro: false };
}

function adicionarCodigoRetirada(c) {
  $("retirada-erro").textContent = "";
  if (codigosRetirada.includes(c)) { $("retirada-erro").textContent = `O código ${c} já foi bipado.`; return; }
  codigosRetirada.push(c);
  renderizarCodigosRetirada();
}

function renderizarCodigosRetirada() {
  const el = $("retirada-codigos");
  if (!el) return;
  el.innerHTML = chipsHTML(codigosRetirada, situacaoRetirada);
  el.querySelectorAll("button[data-i]").forEach((b) => b.addEventListener("click", () => {
    codigosRetirada.splice(Number(b.dataset.i), 1);
    renderizarCodigosRetirada();
  }));
  const n = codigosRetirada.length;
  $("retirada-contagem").textContent = n ? `${n} peça${n > 1 ? "s" : ""} para retirar.` : "Nenhuma peça bipada.";
}

async function salvarRetirada(evento) {
  evento.preventDefault();
  const erroEl = $("retirada-erro");
  erroEl.textContent = "";
  const pendente = normalizar($("retirada-codigo").value);
  if (pendente && !codigosRetirada.includes(pendente)) { codigosRetirada.push(pendente); $("retirada-codigo").value = ""; renderizarCodigosRetirada(); }

  const centroCusto = $("retirada-centro-custo").value.trim();
  if (!codigosRetirada.length) { erroEl.textContent = "Bipe o código de pelo menos uma peça."; $("retirada-codigo").focus(); return; }
  const invalidos = codigosRetirada.filter((c) => situacaoRetirada(c).erro);
  if (invalidos.length) { erroEl.textContent = `Não dá para retirar: ${invalidos.join(", ")}. Remova da lista.`; return; }
  if (!/^[0-9]{1,10}$/.test(centroCusto)) { erroEl.textContent = "Informe o centro de custo da área que vai usar, só números (ex.: 9915)."; $("retirada-centro-custo").focus(); return; }

  const botao = $("btn-salvar-retirada");
  botao.disabled = true;
  botao.textContent = "Retirando...";
  try {
    // Responsável, data, movimento e baixa no saldo são feitos pelo banco.
    const { error } = await supabase.rpc("retirar_pecas", {
      p_codigos: codigosRetirada,
      p_centro_custo: centroCusto,
      p_chamado: $("retirada-chamado").value.trim(),
      p_observacao: $("retirada-observacao").value.trim()
    });
    if (error) throw new Error(mensagemErro(error));
    avisarAlteracao();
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
  const cabecalhos = ["Data", "Movimento", "Tipo", "Peça", "Quantidade", "Códigos", "Centro de custo", "Responsável", "Chamado", "Observação"];
  const linhas = movimentosFiltrados().map((m) => {
    const p = listaPecas.find((x) => x.id === m.pecaId);
    return [
      formatarDataHora(m.criadoEm),
      m.tipo === "entrada" ? "Entrada" : "Retirada",
      p ? ROTULOS_TIPO_PECA[p.tipo] : "",
      p ? p.descricao : "",
      m.quantidade,
      codigosDoMovimento(m).join(" "),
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
