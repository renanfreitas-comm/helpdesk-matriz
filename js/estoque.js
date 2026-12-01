// ==========================================================================
// LÓGICA DA TELA DE ESTOQUE (controle de equipamentos: chegada, configuração e saída)
// ==========================================================================
import { protegerPagina } from "./auth.js";
import { montarNav } from "./nav.js";
import { exportarCSV, nomeArquivoComData } from "./csv-utils.js";
import { observar, inserir, atualizar, excluir, listarUsuarios } from "./db.js";
import { iniciarPecas } from "./estoque-pecas.js";

let usuarioAtual = null;
let perfilAtual = null;
let listaUsuarios = [];
let listaItens = [];
let itemIdAtual = null;

const tabelaBody = document.getElementById("tabela-estoque");
const modal = document.getElementById("modal-item");
const form = document.getElementById("form-item");
const selectTecnico = document.getElementById("item-tecnico");

const ROTULOS_PRIORIDADE = { baixa: "Baixa", media: "Média", alta: "Alta" };
const ROTULOS_SITUACAO = {
  recebido: "Recebido",
  em_configuracao: "Em configuração",
  aguardando_peca: "Aguardando peça",
  concluido: "Concluído",
  entregue: "Entregue"
};
const CLASSES_SITUACAO = {
  recebido: "badge-situacao-recebido",
  em_configuracao: "badge-situacao-em_configuracao",
  aguardando_peca: "badge-situacao-aguardando_peca",
  concluido: "badge-situacao-concluido",
  entregue: "badge-situacao-entregue"
};

protegerPagina((user, perfil) => {
  usuarioAtual = user;
  perfilAtual = perfil;
  montarNav(perfil, user);
  iniciarPecas(perfil);
  carregarUsuarios().then(() => {
    observarItens();
  });
});

// -------------------- Carregar usuários (para o select de técnico) --------------------
async function carregarUsuarios() {
  listaUsuarios = await listarUsuarios();

  const opcoes = listaUsuarios
    .map((u) => `<option value="${u.uid}">${escaparHTML(u.nome)}</option>`)
    .join("");

  selectTecnico.innerHTML = `<option value="">Sem técnico</option>${opcoes}`;
}

function nomeUsuario(uid) {
  const u = listaUsuarios.find((x) => x.uid === uid);
  return u ? u.nome : "—";
}

function observarItens() {
  observar("itens_estoque", (q) => q.order("equipamento"), (linhas) => {
    listaItens = linhas;
    renderizarTabela();
    abrirPeloEndereco();
  }, (erro) => {
    tabelaBody.innerHTML = `<tr><td colspan="11" class="vazio">Erro ao carregar estoque: ${escaparHTML(erro.message)}</td></tr>`;
  });
}

function obterListaFiltrada() {
  const busca = document.getElementById("filtro-busca-item").value.trim().toLowerCase();
  const fSituacao = document.getElementById("filtro-situacao").value;

  return listaItens.filter((i) => {
    if (fSituacao && i.situacao !== fSituacao) return false;
    if (busca) {
      const alvo = `${i.serviceTag || ""} ${i.equipamento || ""} ${i.serial || ""} ${i.ativo || ""} ${i.lojaSetor || ""}`.toLowerCase();
      if (!alvo.includes(busca)) return false;
    }
    return true;
  });
}

function renderizarTabela() {
  const filtrados = obterListaFiltrada();

  if (filtrados.length === 0) {
    tabelaBody.innerHTML = `<tr><td colspan="11" class="vazio">Nenhum item encontrado.</td></tr>`;
    return;
  }

  tabelaBody.innerHTML = filtrados.map((i) => `
    <tr>
      <td><strong>${escaparHTML(i.equipamento)}</strong>${i.serviceTag ? `<span class="codigo-linha">${escaparHTML(i.serviceTag)}</span>` : ""}</td>
      <td>${escaparHTML(i.serial || "—")}</td>
      <td>${escaparHTML(i.ativo || "—")}</td>
      <td>${formatarData(i.chegada)}</td>
      <td>${escaparHTML(i.delegacao || "—")}</td>
      <td><span class="badge badge-prioridade-${i.prioridade || "media"}">${ROTULOS_PRIORIDADE[i.prioridade] || "—"}</span></td>
      <td>${formatarData(i.saida)}</td>
      <td>${i.tecnicoNome ? escaparHTML(i.tecnicoNome) : '<span class="texto-suave">—</span>'}</td>
      <td>${escaparHTML(i.lojaSetor || "—")}</td>
      <td><span class="badge ${CLASSES_SITUACAO[i.situacao] || ""}">${ROTULOS_SITUACAO[i.situacao] || i.situacao || "—"}</span></td>
      <td>
        <div class="acoes-tabela">
          <button class="botao-secundario btn-editar-item" data-id="${i.id}">Editar</button>
          ${perfilAtual.papel === "admin" ? `<button class="botao-perigo btn-excluir-item" data-id="${i.id}">Excluir</button>` : ""}
        </div>
      </td>
    </tr>`
  ).join("");

  document.querySelectorAll(".btn-editar-item").forEach((b) =>
    b.addEventListener("click", () => abrirModal("editar", b.dataset.id)));
  document.querySelectorAll(".btn-excluir-item").forEach((b) =>
    b.addEventListener("click", () => excluirItem(b.dataset.id)));
}

document.getElementById("filtro-busca-item").addEventListener("input", renderizarTabela);
document.getElementById("filtro-situacao").addEventListener("change", renderizarTabela);

// -------------------- Exportar CSV --------------------
// Exporta exatamente o que está sendo mostrado na tela (respeita os
// filtros/busca ativos no momento).
document.getElementById("btn-exportar-estoque").addEventListener("click", () => {
  const cabecalhos = [
    "Service Tag", "Equipamento", "S/N", "Ativo", "Chegada", "Delegação", "Prioridade",
    "Saída", "Técnico", "Loja/Setor", "Situação"
  ];

  const linhas = obterListaFiltrada().map((i) => [
    i.serviceTag || "",
    i.equipamento || "",
    i.serial || "",
    i.ativo || "",
    formatarDataSimples(i.chegada),
    i.delegacao || "",
    ROTULOS_PRIORIDADE[i.prioridade] || "",
    formatarDataSimples(i.saida),
    i.tecnicoNome || "",
    i.lojaSetor || "",
    ROTULOS_SITUACAO[i.situacao] || i.situacao || ""
  ]);

  exportarCSV(nomeArquivoComData("estoque"), cabecalhos, linhas);
});

// -------------------- Modal --------------------
let modoAtual = "criar";

document.getElementById("btn-novo-item").addEventListener("click", () => abrirModal("criar"));
document.getElementById("btn-cancelar-item").addEventListener("click", fecharModal);
modal.addEventListener("click", (e) => { if (e.target === modal) fecharModal(); });

function abrirModal(modo, itemId = null) {
  modoAtual = modo;
  itemIdAtual = itemId;
  document.getElementById("item-erro").textContent = "";
  form.reset();
  document.getElementById("item-id").value = itemId || "";

  if (modo === "criar") {
    document.getElementById("modal-item-titulo").textContent = "Novo item";
    document.getElementById("item-prioridade").value = "media";
    document.getElementById("item-situacao").value = "recebido";
    setTimeout(() => document.getElementById("item-service-tag").focus(), 50);   // pronto para bipar
  } else {
    const item = listaItens.find((x) => x.id === itemId);
    document.getElementById("modal-item-titulo").textContent = item.equipamento;
    document.getElementById("item-equipamento").value = item.equipamento || "";
    document.getElementById("item-service-tag").value = item.serviceTag || "";
    document.getElementById("item-serial").value = item.serial || "";
    document.getElementById("item-ativo").value = item.ativo || "";
    document.getElementById("item-chegada").value = item.chegada || "";
    document.getElementById("item-saida").value = item.saida || "";
    document.getElementById("item-delegacao").value = item.delegacao || "";
    document.getElementById("item-loja-setor").value = item.lojaSetor || "";
    document.getElementById("item-prioridade").value = item.prioridade || "media";
    selectTecnico.value = item.tecnicoUid || "";
    document.getElementById("item-situacao").value = item.situacao || "recebido";
  }

  modal.classList.add("aberto");
}

function fecharModal() {
  modal.classList.remove("aberto");
}

form.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const erroEl = document.getElementById("item-erro");
  erroEl.textContent = "";

  const equipamento = document.getElementById("item-equipamento").value.trim();
  const serviceTag = document.getElementById("item-service-tag").value.trim().replace(/\s+/g, "").toUpperCase();
  const serial = document.getElementById("item-serial").value.trim();
  const ativo = document.getElementById("item-ativo").value.trim();
  const chegada = document.getElementById("item-chegada").value;
  const saida = document.getElementById("item-saida").value;
  const delegacao = document.getElementById("item-delegacao").value.trim();
  const lojaSetor = document.getElementById("item-loja-setor").value.trim();
  const prioridade = document.getElementById("item-prioridade").value;
  const tecnicoUid = selectTecnico.value || null;
  const situacao = document.getElementById("item-situacao").value;

  const dados = {
    serviceTag,
    equipamento,
    serial,
    ativo,
    chegada,
    saida,
    delegacao,
    lojaSetor,
    prioridade,
    tecnicoUid,          // o nome do técnico é preenchido pelo banco
    situacao
  };

  const botao = document.getElementById("btn-salvar-item");
  botao.disabled = true;
  botao.textContent = "Salvando...";

  try {
    if (modoAtual === "criar") {
      await inserir("itens_estoque", dados);
    } else {
      await atualizar("itens_estoque", itemIdAtual, dados);
    }
    fecharModal();
  } catch (err) {
    erroEl.textContent = "Erro ao salvar: " + err.message;
  } finally {
    botao.disabled = false;
    botao.textContent = "Salvar";
  }
});

async function excluirItem(id) {
  if (!confirm("Excluir este item do estoque? Essa ação não pode ser desfeita.")) return;
  try {
    await excluir("itens_estoque", id);
  } catch (err) {
    alert("Erro ao excluir: " + err.message);
  }
}

// Leitor de código de barras: o Enter só passa para o próximo campo.
document.getElementById("item-service-tag").addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  document.getElementById("item-equipamento").focus();
});

// -------------------- Utilitários --------------------
function escaparHTML(texto) {
  const div = document.createElement("div");
  div.textContent = texto ?? "";
  return div.innerHTML;
}

function formatarData(iso) {
  if (!iso) return '<span class="texto-suave">—</span>';
  const [ano, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${ano}`;
}

// Igual a formatarData, mas devolve texto puro (sem HTML) — usada no
// export CSV, onde não faz sentido ter uma tag <span> dentro da célula.
function formatarDataSimples(iso) {
  if (!iso) return "";
  const [ano, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${ano}`;
}

// -------------------- Links diretos --------------------
// estoque.html#novo abre "Novo item"; estoque.html#i=<id> abre o item
// (usados pelas ações rápidas e pela busca da tela inicial).
let enderecoTratado = false;
function abrirPeloEndereco() {
  if (enderecoTratado) return;
  enderecoTratado = true;
  const h = window.location.hash;
  history.replaceState(null, "", window.location.pathname);
  if (h === "#novo") abrirModal("criar");
  const m = h.match(/^#i=(.+)$/);
  if (m && listaItens.some((x) => x.id === decodeURIComponent(m[1]))) abrirModal("editar", decodeURIComponent(m[1]));
}
