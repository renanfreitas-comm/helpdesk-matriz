// ==========================================================================
// LÓGICA DA TELA DE CONFIGURAÇÃO DE MÁQUINAS
// ==========================================================================
import { protegerPagina } from "./auth.js";
import { montarNav } from "./nav.js";
import { exportarCSV, nomeArquivoComData } from "./csv-utils.js";
import { observar, inserir, atualizar, excluir, listarUsuarios, paraDate, buscarTodos, supabase } from "./db.js";
import { avaliarChecklist, ROTULOS_TIPO, ROTULOS_RESOLUCAO } from "./checklist-maquinas.js";

let perfilAtual = null;
let usuarioAtual = null;
let listaMaquinas = [];
let pararObservacaoHistorico = null; // função para cancelar o listener do histórico ao trocar de máquina/fechar modal

const tabelaBody = document.getElementById("tabela-maquinas");
const modal = document.getElementById("modal-maquina");
const form = document.getElementById("form-maquina");
const blocoHistorico = document.getElementById("bloco-historico");
const blocoEnviarEstoque = document.getElementById("bloco-enviar-estoque");

const ROTULOS_STATUS = { ativa: "Configuração", manutencao: "Manutenção", baixada: "Estoque", entregue: "Entregue"  };
const CLASSES_STATUS = { ativa: "badge-status-andamento", manutencao: "badge-status-andamento", baixada: "badge-status-andamento", entregue: "badge-status-resolvido" };

protegerPagina((user, perfil) => {
  usuarioAtual = user;
  perfilAtual = perfil;
  montarNav(perfil, user);
  observarMaquinas();
});

function observarMaquinas() {
  observar("maquinas", (q) => q.order("nome"), (linhas) => {
    listaMaquinas = linhas;
    renderizarTabela();
    abrirPeloEndereco();
  }, (erro) => {
    tabelaBody.innerHTML = `<tr><td colspan="9" class="vazio">Erro ao carregar máquinas: ${escaparHTML(erro.message)}</td></tr>`;
  });
}

function obterListaFiltrada() {
  const fStatus = document.getElementById("filtro-status-maquina").value;
  const busca = document.getElementById("filtro-busca-maquina").value.trim().toLowerCase();

  return listaMaquinas.filter((m) => {
    if (fStatus && m.status !== fStatus) return false;
    if (busca) {
      const alvo = `${m.serviceTag || ""} ${m.nome || ""} ${m.setor || ""} ${m.responsavelUso || ""} ${m.so || ""}`.toLowerCase();
      if (!alvo.includes(busca)) return false;
    }
    return true;
  });
}

function renderizarTabela() {
  const filtradas = obterListaFiltrada();

  if (filtradas.length === 0) {
    tabelaBody.innerHTML = `<tr><td colspan="6" class="vazio">Nenhuma máquina encontrada.</td></tr>`;
    return;
  }

  tabelaBody.innerHTML = filtradas.map((m) => `
    <tr>
      <td><strong>${escaparHTML(m.nome)}</strong>${m.serviceTag ? `<span class="codigo-linha">${escaparHTML(m.serviceTag)}</span>` : ""}</td>
      <td>${escaparHTML(m.setor || "—")}</td>
      <td>${escaparHTML(m.responsavelUso || "—")}</td>
      <td>${escaparHTML(m.so || "—")}</td>
      <td>${escaparHTML(m.ip || "—")}</td>
      <td>${escaparHTML(m.processador || "—")}</td>
      <td>${escaparHTML(m.memoriaRam || "—")}</td>
      <td><span class="badge ${CLASSES_STATUS[m.status] || ""}">${ROTULOS_STATUS[m.status] || m.status}</span>${progressoHTML(m)}</td>
      <td>
        <div class="acoes-tabela">
          <button class="botao-secundario btn-detalhes-maquina" data-id="${m.id}">Detalhes</button>
          ${perfilAtual.papel === "admin" ? `<button class="botao-perigo btn-excluir-maquina" data-id="${m.id}">Excluir</button>` : ""}
        </div>
      </td>
    </tr>
  `).join("");

  document.querySelectorAll(".btn-detalhes-maquina").forEach((b) =>
    b.addEventListener("click", () => abrirModal("editar", b.dataset.id)));
  document.querySelectorAll(".btn-excluir-maquina").forEach((b) =>
    b.addEventListener("click", () => excluirMaquina(b.dataset.id)));
}

// Mostra "Checklist 2/3" embaixo do status (só Manutenção e Configuração).
function progressoHTML(m) {
  const r = avaliarChecklist(m.status, m.tipoDestino, m.checklist, Boolean(m.termoPath));
  if (!r.itens.length) return "";
  const feitos = r.itens.length - r.pendencias.length;
  return r.pendencias.length === 0
    ? '<span class="ck-progresso completo">✓ Checklist completo</span>'
    : `<span class="ck-progresso">Checklist ${feitos}/${r.itens.length}</span>`;
}

["filtro-status-maquina"].forEach((id) => document.getElementById(id).addEventListener("change", renderizarTabela));
document.getElementById("filtro-busca-maquina").addEventListener("input", renderizarTabela);

// -------------------- Exportar CSV --------------------
// Exporta exatamente o que está sendo mostrado na tela (respeita os
// filtros/busca ativos no momento). O histórico de manutenções não entra
// no CSV (fica só dentro dos detalhes de cada máquina no site).
document.getElementById("btn-exportar-maquinas").addEventListener("click", () => {
  const cabecalhos = [
    "Service Tag", "Equipamento", "S/N", "Ativo", "Delegação", "Setor",
    "Chamado", "Chegada", "Saida", "Situação", "Observações",
    "Tipo", "Termo anexado", "Checklist pendente"
  ];

  const linhas = obterListaFiltrada().map((m) => [
    m.serviceTag || "",
    m.nome || "",
    m.setor || "",
    m.responsavelUso || "",
    ROTULOS_STATUS[m.status] || m.status || "",
    m.so || "",
    m.ip || "",
    m.processador || "",
    m.memoriaRam || "",
    m.armazenamento || "",
    m.observacoes || "",
    ROTULOS_TIPO[m.tipoDestino] || "",
    m.termoPath ? "Sim" : "Não",
    avaliarChecklist(m.status, m.tipoDestino, m.checklist, Boolean(m.termoPath)).pendencias.join("; ")
  ]);

  exportarCSV(nomeArquivoComData("maquinas"), cabecalhos, linhas);
});

// -------------------- Modal --------------------
let modoAtual = "criar";
let maquinaIdAtual = null;

document.getElementById("btn-nova-maquina").addEventListener("click", () => abrirModal("criar"));
document.getElementById("btn-cancelar-maquina").addEventListener("click", fecharModal);
modal.addEventListener("click", (e) => { if (e.target === modal) fecharModal(); });

const CAMPOS = ["Equipamento", "S/N", "Ativo", "Delegação", "Setoe", "Chamado", "Chegada", "Saida", "Situação", "observacoes"];

// Estado do checklist da máquina aberta no modal.
let checklistAtual = {};     // { manutencao: {...}, configuracao: {...} }
let termoAtual = null;       // { path, nome } do termo já salvo
let termoPendente = null;    // File escolhido e ainda não enviado
let idNovaMaquina = null;    // id gerado aqui para poder enviar o termo antes de criar

function abrirModal(modo, maquinaId = null) {
  modoAtual = modo;
  maquinaIdAtual = maquinaId;
  termoPendente = null;
  document.getElementById("maquina-erro").textContent = "";
  form.reset();
  document.getElementById("maquina-id").value = maquinaId || "";

  document.getElementById("maquina-chamado-auto").hidden = true;
  if (modo === "criar") {
    document.getElementById("modal-maquina-titulo").textContent = "Nova máquina";
    checklistAtual = {};
    termoAtual = null;
    idNovaMaquina = gerarId();
    blocoHistorico.style.display = "none";
    blocoEnviarEstoque.style.display = "none";
    setTimeout(() => inputServiceTag.focus(), 50);   // pronto para bipar
  } else {
    const m = listaMaquinas.find((x) => x.id === maquinaId);
    document.getElementById("modal-maquina-titulo").textContent = m.nome;
    document.getElementById("maquina-nome").value = m.nome || "";
    inputServiceTag.value = m.serviceTag || "";
    document.getElementById("maquina-setor").value = m.setor || "";
    document.getElementById("maquina-responsavel").value = m.responsavelUso || "";
    document.getElementById("maquina-status").value = m.status || "";
    document.getElementById("maquina-so").value = m.so || "";
    document.getElementById("maquina-ip").value = m.ip || "";
    document.getElementById("maquina-processador").value = m.processador || "";
    document.getElementById("maquina-memoria").value = m.memoriaRam || "";
    document.getElementById("maquina-armazenamento").value = m.armazenamento || "";
    document.getElementById("maquina-observacoes").value = m.observacoes || "";
    document.getElementById("maquina-tipo").value = m.tipoDestino || "";
    checklistAtual = clonar(m.checklist);
    termoAtual = m.termoPath ? { path: m.termoPath, nome: m.termoNome || "termo" } : null;

    blocoHistorico.style.display = "block";
    blocoEnviarEstoque.style.display = "block";
    observarHistorico(maquinaId);
    mostrarChamadoAutomatico(m);
  }

  atualizarResumoChecklist();
  verificarServiceTag();
  modal.classList.add("aberto");
}

// Chamado aberto sozinho quando a máquina entrou em manutenção.
async function mostrarChamadoAutomatico(m) {
  const el = document.getElementById("maquina-chamado-auto");
  el.hidden = true;
  if (!m || !m.chamadoManutencaoId) return;
  try {
    const [c] = await buscarTodos("chamados", (q) => q.eq("id", m.chamadoManutencaoId), "id,numero,status,responsavel_nome");
    if (!c || maquinaIdAtual !== m.id) return;
    const rotulo = { aberto: "Aberto", andamento: "Em andamento", resolvido: "Resolvido" }[c.status] || c.status;
    el.innerHTML = `🛠 Chamado de manutenção <a href="chamados.html#c=${encodeURIComponent(c.id)}"><strong>${escaparHTML(c.numero)}</strong></a>
      · <span class="badge badge-status-${c.status}">${rotulo}</span>
      · ${c.responsavelNome ? "com " + escaparHTML(c.responsavelNome) : "aguardando um técnico assumir"}`;
    el.hidden = false;
  } catch (e) { /* sem acesso ao chamado: só não mostra */ }
}

function fecharModal() {
  modal.classList.remove("aberto");
  modalChecklist.classList.remove("aberto");
  if (pararObservacaoHistorico) {
    pararObservacaoHistorico();
    pararObservacaoHistorico = null;
  }
}

form.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  const erroEl = document.getElementById("maquina-erro");
  erroEl.textContent = "";

  const serviceTag = normalizarCodigo(inputServiceTag.value);
  const duplicada = maquinaComServiceTag(serviceTag);
  if (duplicada) {
    erroEl.textContent = `A service tag ${serviceTag} já está cadastrada na máquina "${duplicada.nome}".`;
    return;
  }

  const dados = {
    serviceTag,
    nome: document.getElementById("maquina-nome").value.trim(),
    setor: document.getElementById("maquina-setor").value.trim(),
    responsavelUso: document.getElementById("maquina-responsavel").value.trim(),
    status: document.getElementById("maquina-status").value,
    so: document.getElementById("maquina-so").value.trim(),
    ip: document.getElementById("maquina-ip").value.trim(),
    processador: document.getElementById("maquina-processador").value.trim(),
    memoriaRam: document.getElementById("maquina-memoria").value.trim(),
    armazenamento: document.getElementById("maquina-armazenamento").value.trim(),
    observacoes: document.getElementById("maquina-observacoes").value.trim(),
    tipoDestino: document.getElementById("maquina-tipo").value,
    checklist: checklistAtual
  };

  // Entregue só com o checklist completo (o banco confere de novo).
  if (dados.armazenamento === "entregue") {
    const { pendencias } = avaliarChecklist(dados.status, dados.tipoDestino, dados.checklist, Boolean(termoAtual || termoPendente));
    if (pendencias.length) {
      erroEl.textContent = "Para marcar como Entregue, complete o checklist. Falta: " + pendencias.join(", ") + ".";
      return;
    }
  }

  const botao = document.getElementById("btn-salvar-maquina");
  botao.disabled = true;
  botao.textContent = "Salvando...";

  try {
    const idAlvo = modoAtual === "criar" ? idNovaMaquina : maquinaIdAtual;
    const termoAnterior = termoAtual;
    if (termoPendente) {
      botao.textContent = "Enviando termo...";
      termoAtual = await enviarTermo(idAlvo, termoPendente);
      termoPendente = null;   // se salvar falhar, tentar de novo não reenvia o arquivo
    }
    dados.termoPath = termoAtual ? termoAtual.path : null;
    dados.termoNome = termoAtual ? termoAtual.nome : null;

    if (modoAtual === "criar") {
      const nova = await inserir("maquinas", { id: idNovaMaquina, ...dados });
      // Passa a editar a máquina recém-criada para permitir já adicionar histórico.
      if (!listaMaquinas.some((x) => x.id === nova.id)) listaMaquinas.push(nova);
      abrirModal("editar", nova.id);
    } else {
      const antes = listaMaquinas.find((x) => x.id === maquinaIdAtual);
      const salva = await atualizar("maquinas", maquinaIdAtual, dados);
      await removerTermo(termoAnterior, dados.termoPath);
      if (salva.chamadoManutencaoId && salva.chamadoManutencaoId !== (antes && antes.chamadoManutencaoId)) {
        // Entrou em manutenção agora: mostra o chamado aberto em vez de fechar.
        const i = listaMaquinas.findIndex((x) => x.id === salva.id);
        if (i >= 0) listaMaquinas[i] = salva;
        abrirModal("editar", salva.id);
      } else {
        fecharModal();
      }
    }
  } catch (err) {
    erroEl.textContent = err.code === "23505"
      ? "Essa service tag já está cadastrada em outra máquina."
      : "Erro ao salvar: " + err.message;
  } finally {
    botao.disabled = false;
    botao.textContent = "Salvar";
  }
});

// -------------------- Service Tag / código de barras --------------------
// O leitor de código de barras "digita" o código e aperta Enter: aqui o
// Enter só passa para o próximo campo (não salva o formulário).
const inputServiceTag = document.getElementById("maquina-service-tag");
inputServiceTag.addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  inputServiceTag.value = normalizarCodigo(inputServiceTag.value);
  verificarServiceTag();
  document.getElementById("maquina-nome").focus();
});
inputServiceTag.addEventListener("input", verificarServiceTag);
inputServiceTag.addEventListener("blur", () => { inputServiceTag.value = normalizarCodigo(inputServiceTag.value); });

function normalizarCodigo(v) {
  return String(v || "").trim().replace(/\s+/g, "").toUpperCase();
}

function maquinaComServiceTag(tag) {
  if (!tag) return null;
  return listaMaquinas.find((x) => x.id !== maquinaIdAtual && normalizarCodigo(x.serviceTag) === tag) || null;
}

function verificarServiceTag() {
  const aviso = document.getElementById("maquina-service-tag-aviso");
  const dup = maquinaComServiceTag(normalizarCodigo(inputServiceTag.value));
  if (!dup) { aviso.hidden = true; aviso.innerHTML = ""; return; }
  aviso.innerHTML = `<span>Já cadastrada na máquina <strong>${escaparHTML(dup.nome)}</strong>.</span> <button type="button" class="botao-secundario botao-pequeno" id="btn-abrir-dup">Abrir cadastro</button>`;
  aviso.hidden = false;
  document.getElementById("btn-abrir-dup").addEventListener("click", () => {
    modalChecklist.classList.remove("aberto");
    abrirModal("editar", dup.id);
  });
}

// -------------------- Checklist (pop-up) --------------------
const modalChecklist = document.getElementById("modal-checklist");
const selDelegacao = document.getElementById("maquina-status");
const selTipo = document.getElementById("maquina-tipo");
const ckTipo = document.getElementById("ck-tipo");
const ckResolucao = document.getElementById("ck-resolucao");
const ckTermo = document.getElementById("ck-termo");
const TAMANHO_MAX_TERMO = 10 * 1024 * 1024; // 10 MB
const TIPOS_TERMO = ["application/pdf", "image/jpeg"];

// Ao escolher Manutenção ou Configuração na Delegação, o checklist abre sozinho.
selDelegacao.addEventListener("change", () => {
  atualizarResumoChecklist();
  if (selDelegacao.value === "manutencao" || selDelegacao.value === "ativa") abrirChecklist();
});
selTipo.addEventListener("change", atualizarResumoChecklist);
document.getElementById("btn-abrir-checklist").addEventListener("click", abrirChecklist);
document.getElementById("btn-fechar-checklist").addEventListener("click", () => modalChecklist.classList.remove("aberto"));
modalChecklist.addEventListener("click", (e) => { if (e.target === modalChecklist) modalChecklist.classList.remove("aberto"); });

function abrirChecklist() {
  const status = selDelegacao.value;
  const erroEl = document.getElementById("checklist-erro");
  erroEl.textContent = "";
  if (status !== "manutencao" && status !== "ativa") {
    alert("Máquinas direcionadas ao Estoque não têm checklist. Escolha Manutenção ou Configuração na Delegação.");
    return;
  }
  const manut = status === "manutencao";
  const nome = document.getElementById("maquina-nome").value.trim() || "nova máquina";
  document.getElementById("checklist-titulo").textContent = manut ? "Checklist de manutenção" : "Checklist de configuração";
  document.getElementById("checklist-subtitulo").textContent = nome;
  document.getElementById("checklist-manutencao").hidden = !manut;
  document.getElementById("checklist-configuracao").hidden = manut;

  const m = checklistAtual.manutencao || {};
  document.getElementById("ck-diagnostico").value = m.diagnostico || "";
  document.getElementById("ck-laudo").value = m.laudo || "";
  ckResolucao.value = m.resolucao || "";
  document.getElementById("ck-resolucao-descricao").value = m.resolucaoDescricao || "";
  modalChecklist.querySelectorAll("input[data-ck]").forEach((cb) => {
    cb.checked = lerCaminho(checklistAtual, cb.dataset.ck) === true;
  });
  ckTipo.value = selTipo.value;
  ckTermo.value = "";
  mostrarTermoAtual();
  atualizarChecklistModal();
  modalChecklist.classList.add("aberto");
}

function mostrarTermoAtual() {
  const el = document.getElementById("ck-termo-atual");
  el.innerHTML = "";
  if (termoPendente) {
    el.textContent = `Arquivo escolhido: ${termoPendente.name} (é enviado ao salvar).`;
  } else if (termoAtual) {
    el.innerHTML = `Termo anexado: <a href="#" id="link-termo">${escaparHTML(termoAtual.nome)}</a> (escolha outro arquivo acima só se quiser substituí-lo)`;
    document.getElementById("link-termo").addEventListener("click", (e) => { e.preventDefault(); abrirTermo(termoAtual.path); });
  } else {
    el.textContent = "Nenhum termo anexado ainda.";
  }
}

// Lê o que está no pop-up (sem salvar ainda).
function lerChecklistModal() {
  const ck = clonar(checklistAtual);
  ck.manutencao = {
    ...(ck.manutencao || {}),
    diagnostico: document.getElementById("ck-diagnostico").value.trim(),
    laudo: document.getElementById("ck-laudo").value.trim(),
    resolucao: ckResolucao.value,
    resolucaoDescricao: document.getElementById("ck-resolucao-descricao").value.trim()
  };
  modalChecklist.querySelectorAll("input[data-ck]").forEach((cb) => gravarCaminho(ck, cb.dataset.ck, cb.checked));
  return ck;
}

function atualizarChecklistModal() {
  document.getElementById("ck-formatacao-lista").hidden = ckResolucao.value !== "formatacao";
  document.getElementById("ck-termo-bloco").hidden = ckTipo.value !== "backoffice";
  const temTermo = Boolean(termoAtual || termoPendente || (ckTermo.files && ckTermo.files[0]));
  const { pendencias } = avaliarChecklist(selDelegacao.value, ckTipo.value, lerChecklistModal(), temTermo);
  const el = document.getElementById("checklist-pendencias");
  el.classList.toggle("completo", pendencias.length === 0);
  el.textContent = pendencias.length === 0
    ? "✓ Checklist completo — a máquina já pode ser marcada como Entregue."
    : "Falta: " + pendencias.join(", ") + ".";
}
modalChecklist.addEventListener("input", atualizarChecklistModal);
ckTermo.addEventListener("change", () => {
  const f = ckTermo.files && ckTermo.files[0];
  if (f) document.getElementById("ck-termo-atual").textContent = `Arquivo escolhido: ${f.name} (é enviado ao clicar em Salvar checklist).`;
  else mostrarTermoAtual();
});
modalChecklist.addEventListener("change", atualizarChecklistModal);

document.getElementById("btn-salvar-checklist").addEventListener("click", async () => {
  const erroEl = document.getElementById("checklist-erro");
  erroEl.textContent = "";

  const arquivo = ckTermo.files && ckTermo.files[0];
  if (arquivo) {
    if (!TIPOS_TERMO.includes(arquivo.type)) { erroEl.textContent = "O termo precisa ser um arquivo PDF ou JPEG."; return; }
    if (arquivo.size > TAMANHO_MAX_TERMO) { erroEl.textContent = "O termo precisa ter até 10 MB."; return; }
    termoPendente = arquivo;
  }
  checklistAtual = lerChecklistModal();
  selTipo.value = ckTipo.value;

  // Máquina nova: fica guardado e vai junto quando clicar em Salvar no cadastro.
  if (modoAtual === "criar") {
    modalChecklist.classList.remove("aberto");
    atualizarResumoChecklist();
    return;
  }

  // Máquina já cadastrada: grava na hora.
  const botao = document.getElementById("btn-salvar-checklist");
  botao.disabled = true;
  botao.textContent = "Salvando...";
  try {
    const dados = { checklist: checklistAtual, tipoDestino: ckTipo.value };
    const termoAnterior = termoAtual;
    if (termoPendente) {
      botao.textContent = "Enviando termo...";
      termoAtual = await enviarTermo(maquinaIdAtual, termoPendente);
      termoPendente = null;
    }
    dados.termoPath = termoAtual ? termoAtual.path : null;
    dados.termoNome = termoAtual ? termoAtual.nome : null;
    const salva = await atualizar("maquinas", maquinaIdAtual, dados);
    const i = listaMaquinas.findIndex((x) => x.id === salva.id);
    if (i >= 0) listaMaquinas[i] = salva;
    await removerTermo(termoAnterior, dados.termoPath);
    modalChecklist.classList.remove("aberto");
    atualizarResumoChecklist();
  } catch (err) {
    erroEl.textContent = "Erro ao salvar o checklist: " + err.message;
  } finally {
    botao.disabled = false;
    botao.textContent = "Salvar checklist";
  }
});

// Resumo do checklist dentro do cadastro da máquina.
function atualizarResumoChecklist() {
  const el = document.getElementById("maquina-checklist-resumo");
  const status = selDelegacao.value;
  const botao = document.getElementById("btn-abrir-checklist");
  botao.disabled = status !== "manutencao" && status !== "ativa";
  const r = avaliarChecklist(status, selTipo.value, checklistAtual, Boolean(termoAtual || termoPendente));
  if (!r.itens.length) { el.hidden = true; return; }
  const feitos = r.itens.length - r.pendencias.length;
  const resolucao = status === "manutencao" && checklistAtual.manutencao && ROTULOS_RESOLUCAO[checklistAtual.manutencao.resolucao];
  el.hidden = false;
  el.classList.toggle("completo", r.pendencias.length === 0);
  el.textContent = (r.pendencias.length === 0
    ? `✓ Checklist completo (${feitos}/${r.itens.length})`
    : `Checklist ${feitos}/${r.itens.length} — falta: ${r.pendencias.join(", ")}`)
    + (resolucao ? ` · Resolução: ${resolucao}` : "")
    + (termoPendente ? " · termo será enviado ao salvar" : "");
}

// -------------------- Termo de responsabilidade (Storage "termos") --------------------
async function enviarTermo(maquinaId, arquivo) {
  const caminho = `${maquinaId}/${Date.now()}-${nomeArquivoSeguro(arquivo.name)}`;
  const { error } = await supabase.storage.from("termos")
    .upload(caminho, arquivo, { contentType: arquivo.type, upsert: false });
  if (error) throw new Error("Falha ao enviar o termo: " + error.message);
  return { path: caminho, nome: arquivo.name };
}

async function removerTermo(anterior, novoPath) {
  if (!anterior || !anterior.path || anterior.path === novoPath) return;
  try { await supabase.storage.from("termos").remove([anterior.path]); } catch (e) { /* fica órfão, sem problema */ }
}

// Link temporário (5 min) para abrir o termo.
async function abrirTermo(caminho) {
  const aba = window.open("", "_blank");
  const { data, error } = await supabase.storage.from("termos").createSignedUrl(caminho, 300);
  if (error || !data) {
    if (aba) aba.close();
    alert("Não foi possível abrir o termo: " + (error ? error.message : "arquivo não encontrado"));
    return;
  }
  if (aba) aba.location.href = data.signedUrl; else window.location.href = data.signedUrl;
}

async function excluirMaquina(id) {
  if (!confirm("Excluir esta máquina do cadastro? O histórico de manutenções dela também será apagado.")) return;
  try {
    // O histórico da máquina é apagado junto pelo próprio banco.
    await excluir("maquinas", id);
  } catch (err) {
    alert("Erro ao excluir: " + err.message);
  }
}
// -------------------- Enviar ao estoque --------------------
// Cria um item novo em Estoque já preenchido com os dados desta máquina.
// Não mexe no status da máquina (ela continua Ativa/Manutenção/Baixada
// normalmente) — é só uma cópia inicial dos dados pro Estoque.
document.getElementById("btn-enviar-estoque").addEventListener("click", async () => {
  const m = listaMaquinas.find((x) => x.id === maquinaIdAtual);
  if (!m) return;

  if (!confirm(`Enviar "${m.nome}" para o Estoque? Um novo item será criado lá com os dados desta máquina já preenchidos.`)) return;

  const botao = document.getElementById("btn-enviar-estoque");
  botao.disabled = true;
  botao.textContent = "Enviando...";

  try {
    // Tenta casar o "usuário responsável" da máquina (texto livre) com um
    // usuário cadastrado do mesmo nome, pra já vincular o técnico no
    // Estoque também. Se não achar, deixa o campo em branco (dá pra
    // escolher manualmente na tela de Estoque).
    let tecnicoUid = null;
    let tecnicoNome = null;
    if (m.responsavelUso) {
      const usuarios = await listarUsuarios();
      const encontrado = usuarios.find(
        (u) => (u.nome || "").trim().toLowerCase() === m.responsavelUso.trim().toLowerCase()
      );
      if (encontrado) {
        tecnicoUid = encontrado.uid;
        tecnicoNome = encontrado.nome;
      }
    }

    const observacoes = [
      `Enviado do módulo de Máquinas em ${new Date().toLocaleDateString("pt-BR")} por ${perfilAtual.nome}.`,
      m.observacoes ? `Observações da máquina: ${m.observacoes}` : ""
    ].filter(Boolean).join(" ");

    await inserir("itens_estoque", {
      equipamento: m.nome || "",
      serviceTag: m.serviceTag || "",
      serial: m.setor || "",
      ativo: m.nome || "",
      chegada: hojeISO(),
      saida: "",
      delegacao: "",
      lojaSetor: m.setor || "",
      prioridade: "media",
      tecnicoUid,
      situacao: "recebido",
      observacoes
    });

    alert("Item criado no Estoque com os dados desta máquina! Abra a tela Estoque para completar o restante (S/N, técnico responsável etc.).");
  } catch (err) {
    alert("Erro ao enviar ao estoque: " + err.message);
  } finally {
    botao.disabled = false;
    botao.textContent = "Enviar ao estoque";
  }
});

function hojeISO() {
  const hoje = new Date();
  const offset = hoje.getTimezoneOffset();
  const local = new Date(hoje.getTime() - offset * 60000);
  return local.toISOString().slice(0, 10);
}

// -------------------- Histórico de manutenções --------------------
function observarHistorico(maquinaId) {
  if (pararObservacaoHistorico) pararObservacaoHistorico();

  pararObservacaoHistorico = observar("maquina_historico",
    (q) => q.eq("maquina_id", maquinaId).order("criado_em", { ascending: false }),
    (registros) => {
    const listaEl = document.getElementById("lista-historico");

    if (registros.length === 0) {
      listaEl.innerHTML = '<p class="texto-suave">Nenhum registro ainda.</p>';
      return;
    }

    listaEl.innerHTML = registros.map((r) => `
      <div style="padding:8px 0; border-bottom:1px solid var(--cor-borda); font-size:14px;">
        <strong>${escaparHTML(r.tecnicoNome)}</strong>
        <span class="texto-suave"> — ${formatarDataHora(r.criadoEm)}</span>
        <p style="margin:4px 0 0;">${escaparHTML(r.descricao)}</p>
      </div>
    `).join("");
  }, undefined, { filtroRealtime: `maquina_id=eq.${maquinaId}` });
}

document.getElementById("btn-add-historico").addEventListener("click", async () => {
  const input = document.getElementById("novo-historico-texto");
  const texto = input.value.trim();
  if (!texto || !maquinaIdAtual) return;

  try {
    // Quem registrou e quando são preenchidos pelo banco.
    await inserir("maquina_historico", { maquinaId: maquinaIdAtual, descricao: texto });
    input.value = "";
  } catch (err) {
    alert("Erro ao adicionar histórico: " + err.message);
  }
});

// -------------------- Utilitários --------------------
function clonar(obj) {
  return obj && typeof obj === "object" ? JSON.parse(JSON.stringify(obj)) : {};
}

function lerCaminho(obj, caminho) {
  return caminho.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), obj);
}

function gravarCaminho(obj, caminho, valor) {
  const partes = caminho.split(".");
  let o = obj;
  partes.slice(0, -1).forEach((k) => { if (!o[k] || typeof o[k] !== "object") o[k] = {}; o = o[k]; });
  o[partes[partes.length - 1]] = valor;
}

function gerarId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
    (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
}

function nomeArquivoSeguro(nome) {
  const limpo = String(nome)
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/_+/g, "_")
    .slice(-120);
  return limpo || "termo";
}

function escaparHTML(texto) {
  const div = document.createElement("div");
  div.textContent = texto ?? "";
  return div.innerHTML;
}

function formatarDataHora(timestamp) {
  const d = paraDate(timestamp);
  if (!d) return "";
  return d.toLocaleDateString("pt-BR") + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

// -------------------- Links diretos --------------------
// maquinas.html#novo abre o cadastro; maquinas.html#m=<id> abre a máquina
// (usado pela busca da tela inicial).
let enderecoTratado = false;
function abrirPeloEndereco() {
  if (enderecoTratado) return;
  enderecoTratado = true;
  const h = window.location.hash;
  history.replaceState(null, "", window.location.pathname);
  if (h === "#novo") abrirModal("criar");
  const m = h.match(/^#m=(.+)$/);
  if (m && listaMaquinas.some((x) => x.id === decodeURIComponent(m[1]))) abrirModal("editar", decodeURIComponent(m[1]));
}
