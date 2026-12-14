// PORTAL DA MÍDIA: ponte entre a página midia.html e as planilhas do Google.
// Este arquivo NÃO roda no GitHub: ele é colado em script.google.com (passo a passo em apps-script/LEIA-ME.md).
//
// O que ele guarda e onde:
//  - Banner dos eventos -> coluna "Banner" da planilha da agenda (a mesma que a Ariane alimenta).
//    A imagem enviada pelo portal fica na pasta de banners do Drive (PASTA_BANNERS).
//  - Equipe, Escala, Disponibilidade e Tarefas -> uma planilha particular, "Portal da Mídia (dados)", criada sozinha no seu Drive.
//    Ela não é pública: os e-mails da equipe não aparecem para ninguém de fora.
//    Para criar uma função nova na escala, basta acrescentar uma coluna nela (antes de "Descanso").
//  - Visitas do site    -> busca no GoatCounter com a chave GOATCOUNTER_CHAVE (abaixo).
//  - Fotos dos cultos   -> pasta "Fotos dos cultos (Portal da Cura)" no Drive (criada sozinha, uma subpasta por culto)
//    e aba "Fotos" da planilha de dados. Ficam no Portal da Cura (fotos.html) por HORAS_NO_PORTAL depois do culto
//    e depois são APAGADAS de vez (sem passar pela lixeira), para o Drive nunca encher.

// Código do cliente do "Fazer login com o Google" (Google Cloud). Não é segredo: pode ficar aqui.
const CLIENT_ID = "40038838902-r4jcn68bgja5bs7jb4q13ekur1s69kr3.apps.googleusercontent.com";
const AGENDA_ID = "1W-44JHBbi8hxsPrDh14T-W76qqavTwYkMUBf5EdHcVQ";
const FUSO = "America/Sao_Paulo";
const PASTA_BANNERS = "1cvwejALpxighnGIs0XKmUmsZk069RzvB";
// Chave do GoatCounter (só "Ler estatísticas"). Atenção: este arquivo é público no GitHub, então quem
// achar a chave consegue ver os números de visitas. Para escondê-la, crie a propriedade GOATCOUNTER_CHAVE em
// Configurações do projeto → Propriedades do script: ela vale mais que esta linha.
const GOATCOUNTER_CHAVE = "hszivhndae8x23l8u0ysh6d0m1fv405l8nj6wi165ai3njsdgq";
// Por quanto tempo as fotos de um culto ficam no Portal da Cura, contando do início do culto.
const HORAS_NO_PORTAL = 48;

// Usado só na primeira vez, para montar a planilha de dados.
// Uma função repetida = duas vagas na escala (ex.: duas pessoas na Foto / Vídeo / Postagem).
const FUNCOES_INICIAIS = ["Live", "Staff Live / Luzes", "Foto / Vídeo / Postagem", "Foto / Vídeo / Postagem", "Telão / Luzes", "Som"];
const EQUIPE_INICIAL = [
  ["Bia", "Live"],
  ["Ana", "Staff Live / Luzes"],
  ["Mel", "Foto / Vídeo / Postagem"],
  ["Jhow", "Telão / Luzes"],
  ["Agno", "Som"],
];

// Rode esta função UMA vez pelo editor (botão "Executar"): ela pede as permissões e cria a planilha de dados.
// Rode de novo sempre que o código pedir uma permissão nova (ex.: a do Drive, para enviar banners).
function instalar() {
  const planilha = planilhaDeDados();
  Logger.log("Pronto! Planilha de dados: " + planilha.getUrl());
  ajustarFuncoes();
  const pasta = DriveApp.getFolderById(PASTA_BANNERS);
  Logger.log("Pasta de banners: " + pasta.getName());
  // teste de envio: cria um arquivinho na pasta, tenta liberar o link e joga na lixeira
  const teste = pasta.createFile("teste do portal.txt", "pode apagar");
  Logger.log("Envio de banners: OK");
  try {
    liberarLink(teste);
    Logger.log("Liberar link: OK");
  } catch (e) {
    Logger.log("Liberar link: o Google não deixou (" + e.message + "). Sem problema se a pasta de banners já estiver como \"Qualquer pessoa com o link\".");
  }
  teste.setTrashed(true);

  // FOTOS DOS CULTOS: pasta particular + gatilho que apaga os álbuns vencidos (de hora em hora)
  const pastaFotos = pastaDasFotos();
  Logger.log("Pasta das fotos: " + pastaFotos.getUrl());
  // a pasta inteira fica "Qualquer pessoa com o link": as fotos herdam e aparecem no site (e são apagadas em 48h)
  try {
    liberarLink(pastaFotos);
    Logger.log("Liberar link da pasta das fotos: OK");
  } catch (e) {
    Logger.log("Liberar link da pasta das fotos: o Google NÃO deixou (" + e.message + "). Libere à mão no Drive: "
      + "botão direito na pasta → Compartilhar → Acesso geral: Qualquer pessoa com o link (Leitor).");
  }
  // (troca o gatilho antigo, "fecharAlbunsVencidos", pelo novo)
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === "fecharAlbunsVencidos").forEach((t) => ScriptApp.deleteTrigger(t));
  if (!ScriptApp.getProjectTriggers().some((t) => t.getHandlerFunction() === "apagarAlbunsVencidos")) {
    ScriptApp.newTrigger("apagarAlbunsVencidos").timeBased().everyHours(1).create();
  }
  Logger.log("Gatilho das fotos (de hora em hora): OK");
  Logger.log(typeof Drive !== "undefined" ? "Apagar de vez (serviço Drive): OK"
    : "Serviço Drive desligado: as fotos vão para a lixeira (somem sozinhas em 30 dias). Veja o LEIA-ME.");
}

// Leitura PÚBLICA (sem login), usada pelo Portal da Cura:
//  - sem parâmetro (Agenda): só os banners dos cultos da semana (data, culto e link da imagem, que já é público);
//  - ?fotos=1 (fotos.html e página inicial): os álbuns que estão no ar agora.
// Nada da equipe sai por aqui.
function doGet(e) {
  let resposta;
  try {
    const ontem = hojeISO(-1);
    resposta = e && e.parameter && e.parameter.fotos ? { fotos: fotosPublicas() } : {
      cultos: lerBannersCultos().linhas.filter((l) => l.data >= ontem && l.banner)
        .map((l) => ({ data: l.data, culto: l.culto, banner: l.banner })),
    };
  } catch (err) {
    resposta = { erro: err.message };
  }
  return ContentService.createTextOutput(JSON.stringify(resposta)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  let resposta;
  try {
    const pedido = JSON.parse(e.postData.contents);
    // ADMINISTRAÇÃO DO PORTAL DA CURA (admin.html): a agenda, sem passar pela lista da equipe da Mídia
    if (/^agenda/.test(pedido.acao)) {
      resposta = portalDaCura(pedido, quemAdministra(pedido.token));
      return ContentService.createTextOutput(JSON.stringify(resposta)).setMimeType(ContentService.MimeType.JSON);
    }
    const eu = quemEstaUsando(pedido.token);
    if (pedido.acao === "ping") resposta = { ok: true }; // só registra o acesso (feito em quemEstaUsando)
    else if (pedido.acao === "visitas") resposta = visitas(pedido);
    else if (/^(cofre|salvarSenha|removerSenha)$/.test(pedido.acao)) resposta = cofre(pedido, eu);
    else if (pedido.acao === "enviarFoto") resposta = enviarFoto(pedido, eu);
    else if (/^(fotos|excluirFoto|maisTempo|apagarAlbum)$/.test(pedido.acao)) resposta = fotos(pedido, eu);
    else resposta = executar(pedido, eu);
  } catch (err) {
    resposta = { erro: err.message, codigo: err.codigo || "" };
  }
  return ContentService.createTextOutput(JSON.stringify(resposta)).setMimeType(ContentService.MimeType.JSON);
}

function executar(pedido, eu) {
  const exigirCoordenador = () => { if (!eu.coordenador) throw falha("Só o líder pode fazer isso."); };
  const trava = LockService.getScriptLock();
  if (pedido.acao !== "dados") trava.waitLock(20000);
  try {
    if (pedido.acao === "salvarBanner") salvarBanner(pedido, eu);
    else if (pedido.acao === "enviarBanner") enviarBanner(pedido, eu);
    else if (pedido.acao === "excluirBanner") excluirBanner(pedido, eu);
    else if (pedido.acao === "salvarEscala") { exigirCoordenador(); salvarEscala(pedido, eu); }
    else if (pedido.acao === "salvarMembro") { exigirCoordenador(); salvarMembro(pedido); }
    else if (pedido.acao === "removerMembro") { exigirCoordenador(); removerMembro(pedido); }
    else if (pedido.acao === "salvarAdmin") { exigirCoordenador(); salvarAdmin(pedido); }
    else if (pedido.acao === "removerAdmin") { exigirCoordenador(); removerAdmin(pedido); }
    else if (pedido.acao === "marcarPresenca") marcarPresenca(pedido, eu);
    else if (pedido.acao === "salvarTarefa") { exigirCoordenador(); salvarTarefa(pedido, eu); }
    else if (pedido.acao === "concluirTarefa") concluirTarefa(pedido, eu);
    else if (pedido.acao === "removerTarefa") { exigirCoordenador(); removerTarefa(pedido); }
    else if (pedido.acao !== "dados") throw falha("Ação desconhecida.");
  } finally {
    if (pedido.acao !== "dados") trava.releaseLock();
  }
  return tudo(eu);
}

// Tudo o que a página precisa, de uma vez. E-mails da equipe só vão para o líder.
function tudo(eu) {
  const equipe = lerEquipe().map((m) => eu.coordenador ? m : { nome: m.nome, funcoes: m.funcoes, coordenador: m.coordenador });
  const { funcoes, linhas } = lerEscala();
  const ontem = hojeISO(-1);
  const hoje = hojeISO();
  const umMesAtras = hojeISO(-30);
  return {
    eu: { nome: eu.nome, email: eu.email, funcoes: eu.funcoes, coordenador: eu.coordenador, veCofre: podeVerCofre(eu) },
    funcoes,
    equipe,
    escala: linhas.filter((l) => l.data >= ontem),
    // as 4 últimas escalas que já aconteceram, da mais recente para a mais antiga (para o rodízio)
    historico: linhas.filter((l) => l.data < hoje).sort((a, b) => b.data.localeCompare(a.data)).slice(0, 4),
    disponibilidade: lerDisponibilidade().linhas.filter((l) => l.data >= ontem)
      .map((l) => ({ data: l.data, ocasiao: l.ocasiao, nome: l.nome, resposta: l.resposta })),
    // o líder vê todas; cada pessoa só as dela. Feitas somem depois de 30 dias.
    tarefas: lerTarefas().linhas
      .filter((t) => (eu.coordenador || mesmoNome(t.para, eu.nome)) && (!t.feitaEm || t.feitaEm >= umMesAtras))
      .map((t) => ({ id: t.id, para: t.para, tarefa: t.tarefa, prazo: t.prazo, ocasiao: t.ocasiao, criadaPor: t.criadaPor, feitaEm: t.feitaEm })),
    eventos: comQuemEnviou(lerAgenda().eventos),
    // cultos de rotina que a Administração tirou do site (recesso, feriado): não entram na escala nem nos banners
    cultosFora: lerCultosFora().linhas.map((l) => ({ data: l.data, culto: l.culto })),
    // banners dos cultos da semana (um por data), com quem enviou
    bannersCultos: comQuemEnviou(lerBannersCultos().linhas.filter((l) => l.data >= hoje && l.banner))
      .map((l) => ({ data: l.data, culto: l.culto, banner: l.banner, enviadoPor: l.enviadoPor, enviadoEm: l.enviadoEm })),
    // quem administra o Portal da Cura (só o líder vê e cuida dessa lista)
    admins: eu.coordenador ? lerAdmins().map((a) => ({ linha: a.linha, nome: a.nome, email: a.email, ultimoAcesso: a.ultimoAcesso })) : [],
  };
}

// ---------------------------------------------------------------------------
// QUEM ESTÁ USANDO: confere o login do Google e procura o e-mail na equipe.
function quemEstaUsando(token) {
  const { email, nomeGoogle } = contaGoogle(token);
  const dono = Session.getEffectiveUser().getEmail().toLowerCase();
  const membro = lerEquipe().find((m) => m.email === email);
  if (membro) {
    registrarAcesso(membro);
    return Object.assign({}, membro, { coordenador: membro.coordenador || email === dono });
  }
  // a conta da igreja, fora da lista da equipe: usa o nome da conta Google
  if (email === dono) return { email, nome: nomeGoogle || "Líder", funcoes: [], coordenador: true };
  throw falha(`O e-mail ${email} ainda não está na equipe da Mídia. Peça para o líder cadastrar você.`, "sem-acesso");
}

// Confere o login do Google: { email, nomeGoogle } da conta (ou erro "entrar", e a página pede o login de novo).
function contaGoogle(token) {
  if (!token) throw falha("Entre com sua conta Google.", "entrar");
  const cache = CacheService.getScriptCache();
  const chave = "t" + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
  // guarda e-mail e nome da conta Google por alguns minutos, para não consultar o Google a cada clique
  let email, nomeGoogle;
  try { ({ email, nomeGoogle } = JSON.parse(cache.get(chave)) || {}); } catch (e) {} // formato antigo: consulta de novo
  if (!email) {
    const r = UrlFetchApp.fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(token), { muteHttpExceptions: true });
    const info = JSON.parse(r.getContentText() || "{}");
    if (r.getResponseCode() !== 200 || info.aud !== CLIENT_ID || String(info.email_verified) !== "true") {
      throw falha("Sua entrada expirou. Entre de novo.", "entrar");
    }
    email = String(info.email).toLowerCase();
    nomeGoogle = info.given_name || info.name || "";
    const segundosRestantes = Math.floor(Number(info.exp) - Date.now() / 1000);
    if (segundosRestantes > 5) cache.put(chave, JSON.stringify({ email, nomeGoogle }), Math.min(600, segundosRestantes));
  }
  return { email, nomeGoogle };
}

// ---------------------------------------------------------------------------
// AGENDA (planilha da Ariane): só lê os eventos e escreve na coluna Banner.
function abaDaAgenda() {
  return SpreadsheetApp.openById(AGENDA_ID).getSheets()[0];
}

// Os títulos não ficam necessariamente na linha 1 (hoje a linha 1 tem só o contador "9/17 concluído").
// Procura a primeira linha com "Evento" e "Banner"; o título de cada coluna junta essa linha e as de cima.
function colunasDaAgenda(textos) {
  const cabecalho = textos.slice(0, 10).findIndex((l) => {
    const n = l.map(normalizar);
    return n.some((c) => c.includes("evento")) && n.some((c) => c.includes("banner"));
  });
  if (cabecalho < 0) throw falha('A planilha da agenda precisa das colunas "Evento" e "Banner".');
  const nomes = textos[0].map((_, j) => normalizar(textos.slice(0, cabecalho + 1).map((l) => l[j]).join(" ")));
  const achar = (...chaves) => nomes.findIndex((n) => chaves.some((c) => n.includes(c)));
  const feito = nomes.findIndex((n) => n.includes("✓"));
  return {
    cabecalho, // índice da linha dos títulos (0 = linha 1)
    feito: feito >= 0 ? feito : nomes.findIndex((n) => n.includes("conclu") && !n.includes("evento")),
    data: achar("data", "dia"),
    hora: achar("hor"),
    evento: achar("evento"),
    ministerio: achar("minist"),
    banner: achar("banner"),
    // estas três só a administração do Portal da Cura usa (podem não existir: -1)
    aovivo: achar("ao vivo", "transmi"),
    inscricao: achar("inscri", "formul"),
    obs: achar("local", "obs"),
  };
}

function lerAgenda() {
  const aba = abaDaAgenda();
  const intervalo = aba.getDataRange();
  const textos = intervalo.getDisplayValues();
  const valores = intervalo.getValues();
  const col = colunasDaAgenda(textos);
  const hoje = hojeISO();
  const eventos = [];
  for (let i = col.cabecalho + 1; i < textos.length; i++) {
    const t = textos[i];
    const evento = t[col.evento].trim();
    if (!evento) continue;
    const data = col.data >= 0 ? lerData(t[col.data]) : "";
    if (data && data < hoje) continue;
    // ✓ marcado ("Não mostrar no site", na Administração): some do site, mas a Mídia continua vendo
    // para ir se preparando. Sem data, o ✓ é só um evento antigo dado como concluído: fica de fora.
    const oculto = col.feito >= 0 && marcado(valores[i][col.feito]);
    if (oculto && !data) continue;
    eventos.push({
      linha: i + 1,
      oculto,
      data,
      hora: col.hora >= 0 ? t[col.hora].trim() : "",
      evento,
      ministerio: col.ministerio >= 0 ? t[col.ministerio].trim() : "",
      banner: t[col.banner].trim(),
    });
  }
  return { aba, col, eventos };
}

// A célula Banner do evento pedido. Confere se a linha ainda é o mesmo evento
// (a Ariane pode ter mexido na planilha enquanto a Mídia editava).
function celulaDoBanner(pedido) {
  if (pedido.culto) return celulaDoCulto(pedido); // culto da semana: fica na planilha da Mídia, não na da Ariane
  const aba = abaDaAgenda();
  const col = colunasDaAgenda(aba.getRange(1, 1, Math.min(10, aba.getLastRow()), aba.getLastColumn()).getDisplayValues());
  const linha = Number(pedido.linha);
  const evento = linha > col.cabecalho + 1 ? aba.getRange(linha, col.evento + 1).getDisplayValue().trim() : "";
  if (!evento || evento !== String(pedido.evento || "").trim()) {
    throw falha("A agenda mudou enquanto você editava. Atualize a página e tente de novo.");
  }
  return aba.getRange(linha, col.banner + 1);
}

function salvarBanner(pedido, eu) {
  const link = String(pedido.link || "").trim();
  if (link && !/drive\.google\.com|docs\.google\.com|googleusercontent\.com/.test(link)) {
    throw falha("Use o link do arquivo no Google Drive.");
  }
  celulaDoBanner(pedido).setValue(link);
  if (link) registrarBanner(link, pedido, eu, "link");
}

// Recebe a imagem (o arquivo original, ou JPG de alta qualidade quando a página precisou converter),
// salva na pasta de banners, libera "Qualquer pessoa com o link" e coloca o link na coluna Banner.
const TIPOS_DE_IMAGEM = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

function enviarBanner(pedido, eu) {
  const celula = celulaDoBanner(pedido); // confere antes de criar o arquivo
  const tipo = TIPOS_DE_IMAGEM[pedido.tipo] ? pedido.tipo : "image/jpeg";
  const bytes = Utilities.base64Decode(String(pedido.base64 || ""));
  if (!bytes.length) throw falha("A imagem chegou vazia. Tente de novo.");
  if (bytes.length > 12 * 1024 * 1024) throw falha("Imagem grande demais (máximo 12 MB).");
  const nome = `${pedido.data || "sem data"} - ${String(pedido.evento).trim()}`.replace(/[\/:*?"<>|]/g, "-") + "." + TIPOS_DE_IMAGEM[tipo];
  let arquivo;
  try {
    arquivo = DriveApp.getFolderById(PASTA_BANNERS).createFile(Utilities.newBlob(bytes, tipo, nome));
  } catch (e) {
    throw falha("Não consegui salvar a imagem na pasta de banners do Drive (" + e.message + "). Avise o líder.");
  }
  // o arquivo herda o compartilhamento da pasta; se o Google não deixar mudar aqui, segue assim mesmo
  try { liberarLink(arquivo); } catch (e) { console.warn("Liberar link: " + e.message); }
  const link = `https://drive.google.com/file/d/${arquivo.getId()}/view`;
  celula.setValue(link);
  registrarBanner(link, pedido, eu, "enviado");
}

// ---------------------------------------------------------------------------
// BANNERS DOS CULTOS DA SEMANA (Culto de Oração, Culto da Família, Santa Ceia…): um por data.
// Ficam na aba "Banners dos cultos" da planilha da Mídia; a Agenda do site lê pelo doGet (acima).
function lerBannersCultos() {
  const aba = abaDeDados("Banners dos cultos", ["Data", "Culto", "Banner"]);
  const linhas = aba.getDataRange().getDisplayValues().slice(1)
    .map((l, i) => ({ linha: i + 2, data: l[0].trim(), culto: l[1].trim(), banner: l[2].trim() }))
    .filter((l) => l.data && l.culto);
  return { aba, linhas };
}

// A célula Banner do culto naquela data (cria a linha na primeira vez).
function celulaDoCulto(pedido) {
  const data = String(pedido.data || "");
  const culto = String(pedido.evento || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !culto) throw falha("Culto ou data inválidos. Atualize a página.");
  const { aba, linhas } = lerBannersCultos();
  const existente = linhas.find((l) => l.data === data && mesmoNome(l.culto, culto));
  if (existente) return aba.getRange(existente.linha, 3);
  aba.appendRow([data, culto, ""]);
  return aba.getRange(aba.getLastRow(), 3);
}

// ---------------------------------------------------------------------------
// QUEM ENVIOU CADA BANNER: fica na planilha particular (aba "Banners"), não na da Ariane.
function lerBanners() {
  const aba = abaDeDados("Banners", ["Arquivo", "Evento", "Data", "Enviado por", "Enviado em", "Como"]);
  const linhas = aba.getDataRange().getDisplayValues().slice(1)
    .map((l) => ({ arquivo: l[0].trim(), evento: l[1].trim(), enviadoPor: l[3].trim(), enviadoEm: l[4].trim(), como: l[5].trim() }))
    .filter((b) => b.arquivo);
  return { aba, linhas };
}

function registrarBanner(link, pedido, eu, como) {
  const arquivo = idDoDrive(link);
  if (!arquivo) return;
  lerBanners().aba.appendRow([arquivo, String(pedido.evento || "").trim(), pedido.data || "", eu.nome, agora(), como]);
}

// o registro mais novo de cada arquivo
function registroDoBanner(banners, link) {
  const arquivo = idDoDrive(link);
  return arquivo ? banners.filter((b) => b.arquivo === arquivo).pop() : undefined;
}

function comQuemEnviou(eventos) {
  const banners = lerBanners().linhas;
  return eventos.map((e) => {
    const r = e.banner ? registroDoBanner(banners, e.banner) : undefined;
    return r ? Object.assign({}, e, { enviadoPor: r.enviadoPor, enviadoEm: r.enviadoEm }) : e;
  });
}

// Tira o banner do evento (a coluna Banner fica vazia e o evento volta a ser pendência).
// Pode excluir: o líder, ou quem enviou. Se a imagem foi enviada pelo portal, ela vai para a lixeira do Drive.
function excluirBanner(pedido, eu) {
  const celula = celulaDoBanner(pedido);
  const atual = celula.getDisplayValue().trim();
  if (!atual) return;
  if (atual !== String(pedido.banner || "").trim()) throw falha("O banner mudou enquanto você olhava. Atualize a página.");
  const registro = registroDoBanner(lerBanners().linhas, atual);
  if (!eu.coordenador && !(registro && mesmoNome(registro.enviadoPor, eu.nome))) {
    throw falha("Só o líder ou quem enviou pode excluir este banner.");
  }
  celula.setValue("");
  if (registro && registro.como === "enviado") {
    try { DriveApp.getFileById(registro.arquivo).setTrashed(true); } catch (e) { console.warn("Lixeira: " + e.message); }
  }
}

function idDoDrive(texto) {
  const m = String(texto).match(/drive\.google\.com\/.*(?:\/d\/|[?&]id=)([\w-]{20,})/);
  return m ? m[1] : "";
}

// "Qualquer pessoa com o link" pode ver (para a imagem aparecer no site). Serve para arquivo e para pasta.
// Não mexe se já estiver assim. Se o Google recusar pelo DriveApp, tenta pelo serviço Drive API (outro caminho).
function liberarLink(item) {
  if (item.getSharingAccess() === DriveApp.Access.ANYONE_WITH_LINK) return;
  try {
    item.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {
    if (typeof Drive === "undefined") throw e;
    Drive.Permissions.create({ type: "anyone", role: "reader", allowFileDiscovery: false }, item.getId());
  }
}

// Ajuste das funções (roda pelo instalar; pode rodar de novo sem problema):
//  - "Telão" passa a ser "Telão / Luzes" (na escala e na equipe);
//  - "Foto / Vídeo / Postagem" ganha uma segunda vaga (uma coluna a mais, logo ao lado).
function ajustarFuncoes() {
  const planilha = planilhaDeDados();
  const escala = planilha.getSheetByName("Escala");
  const cabecalho = escala.getRange(1, 1, 1, escala.getLastColumn()).getDisplayValues()[0];
  const telao = cabecalho.findIndex((c) => normalizar(c) === "telao");
  if (telao >= 0) escala.getRange(1, telao + 1).setValue("Telão / Luzes");
  const fotos = cabecalho.map((c, i) => (normalizar(c) === normalizar("Foto / Vídeo / Postagem") ? i : -1)).filter((i) => i >= 0);
  if (fotos.length === 1) {
    escala.insertColumnAfter(fotos[0] + 1);
    escala.getRange(1, fotos[0] + 2).setValue("Foto / Vídeo / Postagem");
  }
  const equipe = planilha.getSheetByName("Equipe");
  if (equipe.getLastRow() > 1) {
    const funcoes = equipe.getRange(2, 3, equipe.getLastRow() - 1, 1);
    funcoes.setValues(funcoes.getDisplayValues().map(([texto]) => [
      texto.split(/[,;]/).map((f) => f.trim()).filter(Boolean).map((f) => (normalizar(f) === "telao" ? "Telão / Luzes" : f)).join(", "),
    ]));
  }
  Logger.log("Funções da escala: " + lerEscala().funcoes.join(" | "));
}

// ---------------------------------------------------------------------------
// SANTA CEIA NO 2º DOMINGO (dez/2026): rodar UMA VEZ pelo editor (escolha "moverSantaCeia" e clique em Executar).
// Antes a Santa Ceia era no 1º domingo do mês e, nesse dia, não havia Culto da Família. Agora é no 2º domingo.
// Nas datas de hoje em diante:
//  - Santa Ceia marcada num 1º domingo vai para o 2º domingo do mesmo mês (às 09h, na agenda da Ariane);
//  - Culto da Família marcado num 2º domingo vai para o 1º domingo do mesmo mês (que agora tem Culto da Família).
// Vale para a agenda da Ariane e para as abas Escala, Disponibilidade e Banners dos cultos da planilha da Mídia.
// Se no dia novo já existir o mesmo culto, a linha não é mexida (aparece no registro, para conferir à mão).
// Pode rodar de novo sem problema: o que já foi movido não é movido outra vez.
function moverSantaCeia() {
  const trava = LockService.getScriptLock();
  trava.waitLock(30000);
  try {
    const hoje = hojeISO();
    const registro = [];
    const novaData = (iso, nome) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || iso < hoje) return "";
      const n = normalizar(nome);
      if (n.includes("ceia") && domingoDoMes(iso) === 1) return somarDiasISO(iso, 7);
      if (n.includes("culto da familia") && domingoDoMes(iso) === 2) return somarDiasISO(iso, -7);
      return "";
    };

    // abas da planilha da Mídia: Data na coluna A, culto na coluna B (na Disponibilidade, a pessoa na C)
    [["Escala", false], ["Disponibilidade", true], ["Banners dos cultos", false]].forEach(([nome, porPessoa]) => {
      const aba = planilhaDeDados().getSheetByName(nome);
      if (!aba || aba.getLastRow() < 2) return;
      const tabela = aba.getDataRange().getDisplayValues();
      const chave = (l, data) => [data, normalizar(l[1]), porPessoa ? normalizar(l[2]) : ""].join("|");
      const existentes = new Set(tabela.slice(1).map((l) => chave(l, l[0].trim())));
      tabela.forEach((l, i) => {
        if (i === 0) return;
        const nova = novaData(l[0].trim(), l[1]);
        if (!nova) return;
        const quem = porPessoa ? ` (${l[2]})` : "";
        if (existentes.has(chave(l, nova))) {
          registro.push(`${nome}: NÃO movi ${l[1]}${quem} de ${l[0]} — já existe em ${nova}. Confira à mão.`);
          return;
        }
        aba.getRange(i + 1, 1).setNumberFormat("@").setValue(nova);
        existentes.add(chave(l, nova));
        registro.push(`${nome}: ${l[1]}${quem} ${l[0]} → ${nova}`);
      });
    });

    // agenda da Ariane
    const { aba, col, linhas } = lerAgendaCompleta();
    const fuso = aba.getParent().getSpreadsheetTimeZone();
    linhas.forEach((e) => {
      const nova = novaData(e.data, e.evento);
      if (!nova) return;
      if (linhas.some((x) => x.data === nova && mesmoNome(x.evento, e.evento))) {
        registro.push(`Agenda: NÃO movi ${e.evento} de ${e.data} — já existe em ${nova}. Confira à mão.`);
        return;
      }
      aba.getRange(e.linha, col.data + 1).setNumberFormat("dd/MM/yyyy").setValue(Utilities.parseDate(nova, fuso, "yyyy-MM-dd"));
      if (col.hora >= 0 && normalizar(e.evento).includes("ceia")) aba.getRange(e.linha, col.hora + 1).setNumberFormat("HH:mm").setValue("09:00");
      registro.push(`Agenda: ${e.evento} ${e.data} → ${nova}`);
    });

    Logger.log(registro.length ? registro.join("\n") : "Nada para mover: já está tudo no domingo certo.");
  } finally {
    trava.releaseLock();
  }
}

// "2026-12-13" -> 2 (é o 2º domingo do mês); 0 se não for domingo
function domingoDoMes(iso) {
  const [a, m, d] = iso.split("-").map(Number);
  if (new Date(Date.UTC(a, m - 1, d)).getUTCDay() !== 0) return 0;
  return Math.ceil(d / 7);
}

function somarDiasISO(iso, dias) {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// ADMINISTRAÇÃO DO PORTAL DA CURA (admin.html): a Ariane cuida da agenda sem precisar abrir a planilha.
// A planilha da agenda continua sendo onde tudo fica (o site lê dela, como sempre): esta parte só lê e escreve nela.
// Quem entra: as pessoas da aba "Portal da Cura" da planilha de dados (o líder da Mídia cadastra pelo Portal da Mídia,
// na aba Equipe), o líder da Mídia e a conta da igreja.
// A coluna Banner é da Mídia: aqui ela só aparece, nunca é alterada.
const CABECALHO_ADMINS = ["E-mail", "Nome", "Último acesso"];
const MINISTERIOS_PADRAO = ["Cura Nossa Terra", "Jovens", "Louvor", "Dança", "Infantil", "Mídia"];

function lerAdmins() {
  const aba = abaDeDados("Portal da Cura", CABECALHO_ADMINS);
  return aba.getDataRange().getDisplayValues().slice(1)
    .map((l, i) => ({ linha: i + 2, email: l[0].trim().toLowerCase(), nome: l[1].trim(), ultimoAcesso: (l[2] || "").trim() }))
    .filter((a) => a.email && a.nome);
}

function quemAdministra(token) {
  const { email, nomeGoogle } = contaGoogle(token);
  const admin = lerAdmins().find((a) => a.email === email);
  if (admin) {
    registrarAcessoAdmin(admin);
    return { email, nome: admin.nome, liderDaMidia: false };
  }
  const dono = Session.getEffectiveUser().getEmail().toLowerCase();
  const membro = lerEquipe().find((m) => m.email === email);
  if ((membro && membro.coordenador) || email === dono) {
    return { email, nome: membro ? membro.nome : nomeGoogle || "Líder", liderDaMidia: true };
  }
  throw falha(`O e-mail ${email} ainda não pode administrar o Portal da Cura. Peça para o líder da Mídia cadastrar você.`, "sem-acesso");
}

// Último acesso (coluna C), no máximo a cada 2 minutos por pessoa
function registrarAcessoAdmin(admin) {
  const cache = CacheService.getScriptCache();
  const chave = "visto-admin:" + admin.email;
  if (cache.get(chave)) return;
  abaDeDados("Portal da Cura", CABECALHO_ADMINS).getRange(admin.linha, 3).setValue(agora());
  cache.put(chave, "1", 120);
}

// O líder da Mídia cadastra (linha 0 = nova pessoa) e remove quem administra o Portal da Cura.
function salvarAdmin(pedido) {
  const nome = String(pedido.nome || "").trim();
  const email = String(pedido.email || "").trim().toLowerCase();
  if (!nome) throw falha("Escreva o nome.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw falha("Escreva o e-mail do Google da pessoa (é com ele que ela entra).");
  const linha = Number(pedido.linha) || 0;
  const admins = lerAdmins();
  if (admins.some((a) => a.linha !== linha && a.email === email)) throw falha("Esse e-mail já está na lista.");
  const aba = abaDeDados("Portal da Cura", CABECALHO_ADMINS);
  if (!linha) {
    aba.appendRow([email, nome, ""]);
    return;
  }
  const atual = admins.find((a) => a.linha === linha);
  if (!atual) throw falha("A lista mudou. Atualize a página e tente de novo.");
  aba.getRange(linha, 1, 1, 3).setValues([[email, nome, atual.email === email ? atual.ultimoAcesso : ""]]);
}

function removerAdmin(pedido) {
  const atual = lerAdmins().find((a) => a.linha === Number(pedido.linha) && a.email === String(pedido.email || "").toLowerCase());
  if (!atual) throw falha("A lista mudou. Atualize a página e tente de novo.");
  abaDeDados("Portal da Cura", CABECALHO_ADMINS).deleteRow(atual.linha);
}

// Pedidos da página admin.html: "agenda" (só ler), "agendaSalvar" (novo ou editar) e "agendaRemover".
// A resposta sempre traz a agenda inteira atualizada.
function portalDaCura(pedido, eu) {
  if (pedido.acao !== "agenda") {
    const trava = LockService.getScriptLock();
    trava.waitLock(20000);
    try {
      if (pedido.acao === "agendaSalvar") salvarEvento(pedido);
      else if (pedido.acao === "agendaRemover") removerEvento(pedido);
      else if (pedido.acao === "agendaCulto") mostrarCulto(pedido, eu);
      else throw falha("Ação desconhecida.");
    } finally {
      trava.releaseLock();
    }
  }
  const { aba, col, linhas } = lerAgendaCompleta();
  const desde = hojeISO(-60); // os que já passaram ficam visíveis por 2 meses, só para consulta
  return Object.assign({
    eu: { nome: eu.nome, email: eu.email, liderDaMidia: eu.liderDaMidia },
    eventos: comQuemEnviou(linhas.filter((e) => !e.data || e.data >= desde)),
    cultosFora: lerCultosFora().linhas.map((l) => ({ data: l.data, culto: l.culto })),
    tem: { aovivo: col.aovivo >= 0, inscricao: col.inscricao >= 0, obs: col.obs >= 0, ministerio: col.ministerio >= 0 },
  }, ministeriosDaAgenda(aba, col, linhas));
}

// CULTOS DE ROTINA FORA DO SITE: a Administração desliga um culto numa data (recesso, feriado...).
// Fica na aba "Cultos fora do site" da planilha da AGENDA (não na da Mídia): assim o site lê direto,
// junto com a agenda, sem passar pelo Apps Script (comum.js, carregarCultosFora). Uma linha = um culto que não acontece.
const ABA_CULTOS_FORA = "Cultos fora do site";

function lerCultosFora() {
  const planilha = SpreadsheetApp.openById(AGENDA_ID);
  let aba = planilha.getSheetByName(ABA_CULTOS_FORA);
  if (!aba) {
    aba = planilha.insertSheet(ABA_CULTOS_FORA, planilha.getNumSheets()); // no fim: a agenda continua sendo a 1ª aba
    aba.getRange(1, 1, aba.getMaxRows(), 4).setNumberFormat("@");
    aba.appendRow(["Data", "Culto", "Tirado por", "Em"]);
    aba.setFrozenRows(1);
  }
  const desde = hojeISO(-8); // a última semana também (a aba Fotos da Mídia olha 7 dias para trás)
  const linhas = aba.getDataRange().getDisplayValues().slice(1)
    .map((l, i) => ({ linha: i + 2, data: l[0].trim(), culto: l[1].trim() }))
    .filter((l) => /^\d{4}-\d{2}-\d{2}$/.test(l.data) && l.culto && l.data >= desde);
  return { aba, linhas };
}

// mostrar = true: o culto volta para o site nessa data; false: sai do site
function mostrarCulto(pedido, eu) {
  const data = String(pedido.data || "");
  const culto = textoSeguro(pedido.culto, 60);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !culto) throw falha("Culto ou data inválidos. Atualize a página.");
  const { aba, linhas } = lerCultosFora();
  const iguais = linhas.filter((l) => l.data === data && mesmoNome(l.culto, culto));
  if (pedido.mostrar) iguais.reverse().forEach((l) => aba.deleteRow(l.linha)); // de baixo para cima
  else if (!iguais.length) aba.appendRow([data, culto, eu.nome, agora()]);
}

// Todas as linhas com evento (inclusive as que já passaram e as marcadas com ✓)
function lerAgendaCompleta() {
  const aba = abaDaAgenda();
  const intervalo = aba.getDataRange();
  const textos = intervalo.getDisplayValues();
  const valores = intervalo.getValues();
  const col = colunasDaAgenda(textos);
  const pegar = (t, i) => (i >= 0 ? String(t[i]).trim() : "");
  const linhas = [];
  for (let i = col.cabecalho + 1; i < textos.length; i++) {
    const t = textos[i];
    const evento = pegar(t, col.evento);
    if (!evento) continue;
    linhas.push({
      linha: i + 1,
      evento,
      data: lerData(pegar(t, col.data)),
      dataTexto: pegar(t, col.data),
      hora: pegar(t, col.hora),
      ministerio: pegar(t, col.ministerio),
      aovivo: col.aovivo >= 0 && marcado(valores[i][col.aovivo]),
      inscricao: pegar(t, col.inscricao),
      obs: pegar(t, col.obs),
      banner: pegar(t, col.banner),
      oculto: col.feito >= 0 && marcado(valores[i][col.feito]), // ✓ marcado: some do site
    });
  }
  return { aba, col, linhas };
}

// Opções de ministério. Se a coluna tiver uma lista suspensa na planilha, vale a lista dela
// (e, se ela não aceitar outro valor, a página não oferece "Outro").
function ministeriosDaAgenda(aba, col, linhas) {
  if (col.ministerio < 0) return { ministerios: [], ministerioLivre: true };
  const lista = [];
  const juntar = (n) => { n = String(n).trim(); if (n && !lista.some((x) => mesmoNome(x, n))) lista.push(n); };
  const regra = aba.getRange(col.cabecalho + 2, col.ministerio + 1).getDataValidation();
  const tipo = regra ? regra.getCriteriaType() : null;
  if (tipo === SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST) regra.getCriteriaValues()[0].forEach(juntar);
  else if (tipo === SpreadsheetApp.DataValidationCriteria.VALUE_IN_RANGE) regra.getCriteriaValues()[0].getDisplayValues().flat().forEach(juntar);
  if (lista.length) return { ministerios: lista, ministerioLivre: regra.getAllowInvalid() };
  MINISTERIOS_PADRAO.forEach(juntar);
  linhas.forEach((e) => juntar(e.ministerio));
  return { ministerios: lista, ministerioLivre: true };
}

// A linha do evento que está sendo editado (conferindo se ainda é o mesmo evento),
// ou, para um evento novo, a primeira linha vazia (a planilha já tem linhas prontas com a caixinha) ou uma no fim.
function linhaDoEvento(pedido) {
  const aba = abaDaAgenda();
  const textos = aba.getDataRange().getDisplayValues();
  const col = colunasDaAgenda(textos);
  if (col.data < 0) throw falha('A planilha da agenda precisa da coluna "Data".');
  const linha = Number(pedido.linha) || 0;
  if (linha) {
    const atual = linha > col.cabecalho + 1 && linha <= textos.length ? textos[linha - 1][col.evento].trim() : "";
    if (!atual || atual !== String(pedido.eventoAntes || "").trim()) {
      throw falha("A agenda mudou enquanto você editava. Atualize a página e tente de novo.");
    }
    return { aba, col, linha, nova: false };
  }
  const vazia = textos.findIndex((t, i) => i > col.cabecalho && [col.data, col.hora, col.evento].every((c) => c < 0 || !t[c].trim()));
  return vazia >= 0 ? { aba, col, linha: vazia + 1, nova: false } : { aba, col, linha: textos.length + 1, nova: true };
}

// Texto que vai para a planilha: sem espaços sobrando e sem virar fórmula (começando com "=")
const textoSeguro = (texto, maximo = 200) => String(texto || "").replace(/\s+/g, " ").trim().replace(/^[=+@-]+/, "").trim().slice(0, maximo);

function salvarEvento(pedido) {
  const evento = textoSeguro(pedido.evento, 120);
  const data = String(pedido.data || "");
  const hora = String(pedido.hora || "");
  const inscricao = String(pedido.inscricao || "").trim();
  if (!evento) throw falha("Escreva o nome do evento.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) throw falha("Escolha a data do evento.");
  if (hora && !/^\d{2}:\d{2}$/.test(hora)) throw falha("Horário inválido.");
  if (inscricao && !/^https?:\/\/\S+$/i.test(inscricao)) throw falha("O link de inscrição precisa começar com https://");

  const { aba, col, linha, nova } = linhaDoEvento(pedido);
  const celula = (c) => aba.getRange(linha, c + 1);
  const fuso = aba.getParent().getSpreadsheetTimeZone();
  celula(col.data).setNumberFormat("dd/MM/yyyy").setValue(Utilities.parseDate(data, fuso, "yyyy-MM-dd"));
  if (col.hora >= 0) celula(col.hora).setNumberFormat("HH:mm").setValue(hora);
  celula(col.evento).setValue(evento);
  if (col.ministerio >= 0) celula(col.ministerio).setValue(textoSeguro(pedido.ministerio, 60));
  if (col.aovivo >= 0) celula(col.aovivo).setValue(pedido.aovivo ? "Sim" : "Não");
  if (col.inscricao >= 0) celula(col.inscricao).setValue(inscricao);
  if (col.obs >= 0) celula(col.obs).setValue(textoSeguro(pedido.obs));
  // linha vazia reaproveitada: não herda banner que tenha sobrado nela
  if (!pedido.linha && col.banner >= 0) celula(col.banner).setValue("");
  if (col.feito >= 0) {
    if (nova) celula(col.feito).insertCheckboxes();
    celula(col.feito).setValue(!!pedido.oculto);
  }
}

// Excluir: limpa as colunas da agenda nessa linha (a caixinha e a formatação ficam, como as outras linhas vazias).
function removerEvento(pedido) {
  if (!Number(pedido.linha)) throw falha("Evento inválido.");
  const { aba, col, linha } = linhaDoEvento(pedido);
  [col.data, col.hora, col.evento, col.ministerio, col.aovivo, col.banner, col.inscricao, col.obs]
    .filter((c) => c >= 0)
    .forEach((c) => aba.getRange(linha, c + 1).clearContent());
  if (col.feito >= 0) aba.getRange(linha, col.feito + 1).setValue(false);
}

// ---------------------------------------------------------------------------
// PLANILHA DE DADOS (particular): Equipe e Escala.
function planilhaDeDados() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty("DADOS_ID");
  if (id) return SpreadsheetApp.openById(id);

  // A conta que instala (a da igreja) é sempre líder, mesmo sem estar na lista.
  // Os e-mails pessoais da equipe são preenchidos depois, pelo portal.
  const planilha = SpreadsheetApp.create("Portal da Mídia (dados)");
  const equipe = planilha.getSheets()[0].setName("Equipe");
  equipe.appendRow(["E-mail", "Nome", "Funções", "Líder"]);
  EQUIPE_INICIAL.forEach(([nome, funcao]) => equipe.appendRow(["", nome, funcao, nome === "Jhow" ? "Sim" : ""]));
  const escala = planilha.insertSheet("Escala");
  escala.getRange("A:A").setNumberFormat("@"); // data como texto (aaaa-mm-dd), sem o Sheets converter
  escala.appendRow(["Data", "Culto / Evento", ...FUNCOES_INICIAIS, "Descanso", "Atualizado por", "Atualizado em"]);
  [equipe, escala].forEach((aba) => aba.setFrozenRows(1));
  props.setProperty("DADOS_ID", planilha.getId());
  return planilha;
}

function lerEquipe() {
  const aba = planilhaDeDados().getSheetByName("Equipe");
  return aba.getDataRange().getDisplayValues().slice(1)
    .map((l, i) => ({
      linha: i + 2,
      email: l[0].trim().toLowerCase(),
      nome: l[1].trim(),
      funcoes: l[2].split(/[,;]/).map((f) => f.trim()).filter(Boolean),
      coordenador: marcado(l[3]),
      ultimoAcesso: (l[4] || "").trim(),
      veCofre: marcado(l[5] || ""), // coluna F: "Vê o cofre"
    }))
    .filter((m) => m.nome);
}

// Último acesso de cada pessoa (coluna E da aba Equipe), para o líder saber quem está usando o portal.
// Grava no máximo a cada 2 minutos por pessoa, para não escrever na planilha a cada clique.
function registrarAcesso(membro) {
  const cache = CacheService.getScriptCache();
  const chave = "visto:" + membro.email;
  if (cache.get(chave)) return;
  const aba = planilhaDeDados().getSheetByName("Equipe");
  if (!aba.getRange(1, 5).getDisplayValue()) aba.getRange(1, 5).setValue("Último acesso");
  aba.getRange(membro.linha, 5).setNumberFormat("@").setValue(agora());
  cache.put(chave, "1", 120);
}

function salvarMembro(pedido) {
  const nome = String(pedido.nome || "").trim();
  const email = String(pedido.email || "").trim().toLowerCase();
  if (!nome) throw falha("Escreva o nome.");
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw falha("E-mail inválido.");
  const aba = planilhaDeDados().getSheetByName("Equipe");
  const linha = Number(pedido.linha) || 0;
  const repetido = lerEquipe().find((m) => m.linha !== linha && ((email && m.email === email) || m.nome.toLowerCase() === nome.toLowerCase()));
  if (repetido) throw falha(`Já existe alguém com esse ${repetido.email === email ? "e-mail" : "nome"} na equipe.`);
  const valores = [[email, nome, (pedido.funcoes || []).join(", "), pedido.coordenador ? "Sim" : ""]];
  const linhaFinal = linha > 1 ? linha : aba.getLastRow() + 1;
  aba.getRange(linhaFinal, 1, 1, 4).setValues(valores);
  if (!aba.getRange(1, 6).getDisplayValue()) aba.getRange(1, 6).setValue("Vê o cofre");
  aba.getRange(linhaFinal, 6).setValue(pedido.veCofre ? "Sim" : "");
}

function removerMembro(pedido) {
  const aba = planilhaDeDados().getSheetByName("Equipe");
  const linha = Number(pedido.linha);
  if (linha < 2 || aba.getRange(linha, 2).getDisplayValue().trim() !== pedido.nome) {
    throw falha("A equipe mudou. Atualize a página e tente de novo.");
  }
  aba.deleteRow(linha);
}

function lerEscala() {
  const aba = planilhaDeDados().getSheetByName("Escala");
  const tabela = aba.getDataRange().getDisplayValues();
  const cabecalho = tabela[0].map((c) => c.trim());
  const fimFuncoes = cabecalho.findIndex((c) => normalizar(c) === "descanso");
  // função repetida = mais uma vaga; a segunda vira "Nome (2)", para cada vaga ter a sua pessoa
  const vistas = {};
  const funcoes = cabecalho.slice(2, fimFuncoes).map((c) => {
    vistas[c] = (vistas[c] || 0) + 1;
    return vistas[c] > 1 ? `${c} (${vistas[c]})` : c;
  });
  const linhas = tabela.slice(1).map((l, i) => {
    const pessoas = {};
    funcoes.forEach((f, j) => { if (l[2 + j].trim()) pessoas[f] = l[2 + j].trim(); });
    return { linha: i + 2, data: l[0].trim(), nome: l[1].trim(), pessoas, descanso: l[fimFuncoes].trim() };
  }).filter((l) => l.data && l.nome);
  return { aba, funcoes, fimFuncoes, linhas };
}

function salvarEscala(pedido, eu) {
  const data = String(pedido.data || "");
  const nome = String(pedido.nome || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !nome) throw falha("Data ou culto inválido.");
  const { aba, funcoes, linhas } = lerEscala();
  const pessoas = pedido.pessoas || {};
  const quando = Utilities.formatDate(new Date(), FUSO, "dd/MM/yyyy HH:mm");
  const valores = [[data, nome, ...funcoes.map((f) => pessoas[f] || ""), String(pedido.descanso || "").trim(), eu.nome, quando]];
  const existente = linhas.find((l) => l.data === data && l.nome === nome);
  if (existente) aba.getRange(existente.linha, 1, 1, valores[0].length).setValues(valores);
  else aba.appendRow(valores[0]);
}

// ---------------------------------------------------------------------------
// DISPONIBILIDADE: cada pessoa diz se vai estar. Só informa o líder; não impede escalar.
function lerDisponibilidade() {
  const aba = abaDeDados("Disponibilidade", ["Data", "Culto / Evento", "Nome", "Resposta", "Atualizado em"]);
  const linhas = aba.getDataRange().getDisplayValues().slice(1)
    .map((l, i) => ({ linha: i + 2, data: l[0].trim(), ocasiao: l[1].trim(), nome: l[2].trim(), resposta: normalizar(l[3]) }))
    .filter((l) => l.data && l.nome);
  return { aba, linhas };
}

function marcarPresenca(pedido, eu) {
  const data = String(pedido.data || "");
  const ocasiao = String(pedido.ocasiao || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !ocasiao) throw falha("Data ou culto inválido.");
  const resposta = { sim: "Sim", nao: "Não" }[pedido.resposta] || ""; // vazio = apagar a resposta
  const { aba, linhas } = lerDisponibilidade();
  const existente = linhas.find((l) => l.data === data && l.ocasiao === ocasiao && mesmoNome(l.nome, eu.nome));
  const valores = [data, ocasiao, eu.nome, resposta, agora()];
  if (existente && resposta) aba.getRange(existente.linha, 1, 1, valores.length).setValues([valores]);
  else if (existente) aba.deleteRow(existente.linha);
  else if (resposta) aba.appendRow(valores);
}

// ---------------------------------------------------------------------------
// TAREFAS: o líder cria (com prazo: um culto/evento ou uma data); a pessoa marca como feita.
function lerTarefas() {
  const aba = abaDeDados("Tarefas", ["ID", "Para", "Tarefa", "Prazo", "Culto / Evento", "Criada por", "Criada em", "Feita em"]);
  const linhas = aba.getDataRange().getDisplayValues().slice(1)
    .map((l, i) => ({
      linha: i + 2, id: l[0].trim(), para: l[1].trim(), tarefa: l[2].trim(), prazo: l[3].trim(),
      ocasiao: l[4].trim(), criadaPor: l[5].trim(), feitaEm: l[7].trim(),
    }))
    .filter((t) => t.id && t.tarefa);
  return { aba, linhas };
}

function salvarTarefa(pedido, eu) {
  const para = String(pedido.para || "").trim();
  const tarefa = String(pedido.tarefa || "").trim();
  const prazo = String(pedido.prazo || "");
  if (!tarefa) throw falha("Escreva a tarefa.");
  if (!lerEquipe().some((m) => mesmoNome(m.nome, para))) throw falha("Escolha uma pessoa da equipe.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(prazo)) throw falha("Escolha o prazo da tarefa.");
  const ocasiao = String(pedido.ocasiao || "").trim();
  if (pedido.id) { // editar: troca para quem, o quê, prazo e evento; mantém quem criou e se já foi feita
    const { aba, tarefa: existente } = acharTarefa(pedido);
    aba.getRange(existente.linha, 2, 1, 4).setValues([[para, tarefa, prazo, ocasiao]]);
    return;
  }
  lerTarefas().aba.appendRow([Utilities.getUuid().slice(0, 8), para, tarefa, prazo, ocasiao, eu.nome, agora(), ""]);
}

function acharTarefa(pedido) {
  const dados = lerTarefas();
  const tarefa = dados.linhas.find((t) => t.id === pedido.id);
  if (!tarefa) throw falha("Essa tarefa não existe mais. Atualize a página.");
  return { aba: dados.aba, tarefa };
}

function concluirTarefa(pedido, eu) {
  const { aba, tarefa } = acharTarefa(pedido);
  if (!eu.coordenador && !mesmoNome(tarefa.para, eu.nome)) throw falha("Essa tarefa é de outra pessoa.");
  aba.getRange(tarefa.linha, 8).setValue(pedido.feita ? agora() : ""); // coluna "Feita em"
}

function removerTarefa(pedido) {
  const { aba, tarefa } = acharTarefa(pedido);
  aba.deleteRow(tarefa.linha);
}

// ---------------------------------------------------------------------------
// COFRE DE SENHAS: usuário e senha das redes sociais e demais acessos (aba "Cofre" da planilha particular).
// As senhas NÃO vão junto com o resto dos dados: só quando a pessoa abre o cofre.
// Quem vê: o líder e quem tiver "Vê o cofre" marcado no cadastro da equipe. Só o líder cadastra, edita e remove.
function podeVerCofre(eu) {
  return !!(eu.coordenador || eu.veCofre);
}

function lerCofre() {
  const aba = abaDeDados("Cofre", ["ID", "Nome", "Usuário", "Senha", "Obs.", "Quem vê", "Atualizado por", "Atualizado em"]);
  const linhas = aba.getDataRange().getDisplayValues().slice(1)
    .map((l, i) => ({
      linha: i + 2, id: l[0].trim(), nome: l[1].trim(), usuario: l[2], senha: l[3], obs: l[4],
      atualizadoPor: l[6].trim(), atualizadoEm: l[7].trim(),
    }))
    .filter((c) => c.id && c.nome);
  return { aba, linhas };
}

function cofre(pedido, eu) {
  if (!podeVerCofre(eu)) throw falha("Você ainda não tem acesso ao cofre. Peça para o líder liberar no seu cadastro.");
  if (pedido.acao !== "cofre") {
    if (!eu.coordenador) throw falha("Só o líder pode mexer no cofre.");
    const trava = LockService.getScriptLock();
    trava.waitLock(20000);
    try {
      const { aba, linhas } = lerCofre();
      const existente = pedido.id ? linhas.find((c) => c.id === pedido.id) : null;
      if (pedido.id && !existente) throw falha("Esse acesso não existe mais. Atualize a página.");
      if (pedido.acao === "removerSenha") {
        aba.deleteRow(existente.linha);
      } else {
        const nome = String(pedido.nome || "").trim();
        if (!nome) throw falha("Escreva o nome do acesso (ex.: Instagram).");
        const valores = [existente ? existente.id : Utilities.getUuid().slice(0, 8), nome, String(pedido.usuario || "").trim(),
          String(pedido.senha || ""), String(pedido.obs || "").trim(), "", eu.nome, agora()];
        if (existente) aba.getRange(existente.linha, 1, 1, valores.length).setValues([valores]);
        else aba.appendRow(valores);
      }
    } finally {
      trava.releaseLock();
    }
  }
  const acessos = lerCofre().linhas
    .sort((a, b) => a.nome.localeCompare(b.nome))
    .map((c) => ({ id: c.id, nome: c.nome, usuario: c.usuario, senha: c.senha, obs: c.obs,
      atualizadoPor: c.atualizadoPor, atualizadoEm: c.atualizadoEm }));
  return { cofre: acessos };
}

// ---------------------------------------------------------------------------
// FOTOS DOS CULTOS: a equipe envia pelo Portal da Mídia; os membros veem no Portal da Cura (fotos.html).
// Cada culto vira um álbum: uma subpasta no Drive + uma linha na aba "Fotos".
// A pasta principal é PARTICULAR. Cada foto recebe "Qualquer pessoa com o link" para aparecer no site.
// Quando vence, o gatilho apagarAlbunsVencidos (de hora em hora, criado pelo instalar) APAGA a pasta do álbum de vez.
// A linha na aba "Fotos" fica, com a data em que foi apagado (coluna H).
const CHAVE_FOTOS_PUBLICAS = "fotos:publicas";

function pastaDasFotos() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty("PASTA_FOTOS_ID");
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) { console.warn("Pasta das fotos sumiu, criando outra: " + e.message); }
  }
  const pasta = DriveApp.createFolder("Fotos dos cultos (Portal da Cura)");
  props.setProperty("PASTA_FOTOS_ID", pasta.getId());
  try { liberarLink(pasta); } catch (e) { console.warn("Liberar link da pasta das fotos: " + e.message); }
  return pasta;
}

function lerAlbuns() {
  const aba = abaDeDados("Fotos", ["Data", "Culto / Evento", "Hora", "Pasta", "No portal até", "Criado por", "Criado em", "Apagado em"]);
  const linhas = aba.getDataRange().getDisplayValues().slice(1)
    .map((l, i) => ({
      linha: i + 2, data: l[0].trim(), culto: l[1].trim(), hora: l[2].trim(), pasta: l[3].trim(),
      ate: l[4].trim(), criadoPor: l[5].trim(), apagadoEm: l[7].trim(),
    }))
    .filter((a) => a.data && a.culto && a.pasta);
  return { aba, linhas };
}

const albumNoAr = (a) => !a.apagadoEm && !!a.ate && a.ate > agora();

function acharAlbum(pedido) {
  const album = lerAlbuns().linhas.find((a) => a.data === String(pedido.data || "") && mesmoNome(a.culto, pedido.culto));
  if (!album) throw falha("Esse álbum não existe mais. Atualize a página.");
  return album;
}

// "2026-11-29" + "18:00" + 48h -> "2026-12-01 18:00" (hora de Brasília)
function somarHoras(data, hora, horas) {
  const inicio = Utilities.parseDate(`${data} ${hora || "12:00"}`, FUSO, "yyyy-MM-dd HH:mm");
  return Utilities.formatDate(new Date(inicio.getTime() + horas * 3600000), FUSO, "yyyy-MM-dd HH:mm");
}

// agora + horas, no mesmo formato de agora()
function daquiA(horas) {
  return Utilities.formatDate(new Date(Date.now() + horas * 3600000), FUSO, "yyyy-MM-dd HH:mm");
}

// O álbum do culto (cria a subpasta e a linha na primeira foto).
// Fica no ar até o início do culto + HORAS_NO_PORTAL; se isso já passou (fotos enviadas bem depois), conta de agora.
function albumPara(pedido, eu) {
  const data = String(pedido.data || "");
  const culto = String(pedido.culto || "").replace(/\s+/g, " ").trim().slice(0, 80);
  const hora = /^\d{2}:\d{2}$/.test(pedido.hora || "") ? pedido.hora : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !culto) throw falha("Escolha o culto ou evento das fotos.");
  if (data > hojeISO()) throw falha("Esse culto ainda não aconteceu. Escolha a data certa.");
  const procurar = () => lerAlbuns().linhas.find((a) => a.data === data && mesmoNome(a.culto, culto));
  let album = procurar();
  if (album && !album.apagadoEm) return album;
  const trava = LockService.getScriptLock();
  trava.waitLock(20000);
  try {
    album = procurar(); // outra foto pode ter criado o álbum enquanto esperava
    if (album && !album.apagadoEm) return album;
    const pasta = pastaDasFotos().createFolder(`${data} - ${culto}`.replace(/[\/:*?"<>|]/g, "-"));
    let ate = somarHoras(data, hora, HORAS_NO_PORTAL);
    if (ate <= agora()) ate = daquiA(HORAS_NO_PORTAL);
    const valores = [data, culto, hora, pasta.getId(), ate, eu.nome, agora(), ""];
    const { aba } = lerAlbuns();
    // álbum já apagado e enviaram fotos de novo: começa outro na mesma linha
    if (album) aba.getRange(album.linha, 1, 1, valores.length).setValues([valores]);
    else aba.appendRow(valores);
    return procurar();
  } finally {
    trava.releaseLock();
  }
}

// As fotos do álbum, da mais antiga para a mais nova. comQuem = também quem enviou (só o Portal da Mídia usa).
function fotosDoAlbum(album, comQuem) {
  const arquivos = DriveApp.getFolderById(album.pasta).searchFiles("trashed = false and mimeType contains 'image/'");
  const lista = [];
  while (arquivos.hasNext()) {
    const f = arquivos.next();
    const foto = { id: f.getId(), criada: f.getDateCreated().getTime() };
    if (comQuem) foto.enviadoPor = String(f.getDescription() || "").replace(/^Enviada por /, "");
    lista.push(foto);
  }
  return lista.sort((a, b) => a.criada - b.criada);
}

// Deixa a pasta do álbum como "Qualquer pessoa com o link" (uma vez só; depois fica guardado por 6 horas).
function pastaLiberada(album) {
  const cache = CacheService.getScriptCache();
  const chave = "pasta-liberada:" + album.pasta;
  if (cache.get(chave)) return true;
  try {
    liberarLink(DriveApp.getFolderById(album.pasta));
    cache.put(chave, "1", 21600);
    return true;
  } catch (e) {
    console.warn("Liberar link da pasta: " + e.message);
    return false;
  }
}

// Recebe UMA foto (a página manda uma por vez, para não estourar o limite do Google).
function enviarFoto(pedido, eu) {
  const tipo = TIPOS_DE_IMAGEM[pedido.tipo] ? pedido.tipo : "image/jpeg";
  const bytes = Utilities.base64Decode(String(pedido.base64 || ""));
  if (!bytes.length) throw falha("A foto chegou vazia. Tente de novo.");
  if (bytes.length > 20 * 1024 * 1024) throw falha("Foto grande demais (máximo 20 MB).");
  const album = albumPara(pedido, eu);
  const nome = String(pedido.nome || "foto").replace(/\.[^.]*$/, "").replace(/[\/:*?"<>|]/g, "-").slice(0, 60) || "foto";
  let arquivo;
  try {
    arquivo = DriveApp.getFolderById(album.pasta).createFile(Utilities.newBlob(bytes, tipo, `${nome}.${TIPOS_DE_IMAGEM[tipo]}`));
    arquivo.setDescription("Enviada por " + eu.nome);
  } catch (e) {
    throw falha("Não consegui salvar a foto no Drive (" + e.message + "). Avise o líder.");
  }
  // A PASTA do álbum fica "Qualquer pessoa com o link" e as fotos herdam: assim o Google não precisa mudar
  // o compartilhamento de cada foto (com muitas fotos seguidas ele recusa). Só se a pasta não puder, tenta a foto.
  if (albumNoAr(album) && !pastaLiberada(album)) {
    try { liberarLink(arquivo); } catch (e) { console.warn("Liberar link da foto: " + e.message); }
  }
  CacheService.getScriptCache().remove(CHAVE_FOTOS_PUBLICAS);
  return { ok: true, id: arquivo.getId() };
}

// Portal da Mídia: lista os álbuns (e as ações de excluir foto, liberar e tirar do ar).
// Os álbuns vêm à parte (e não junto com "dados"), porque abrir cada pasta do Drive leva um tempinho.
function fotos(pedido, eu) {
  if (pedido.acao !== "fotos") {
    const trava = LockService.getScriptLock();
    trava.waitLock(20000);
    try {
      const album = acharAlbum(pedido);
      if (pedido.acao === "excluirFoto") excluirFoto(album, pedido, eu);
      else {
        if (!eu.coordenador) throw falha("Só o líder pode fazer isso.");
        if (album.apagadoEm) throw falha("Esse álbum já foi apagado.");
        if (pedido.acao === "maisTempo") maisTempo(album);
        else apagarAlbum(album);
      }
    } finally {
      trava.releaseLock();
    }
    CacheService.getScriptCache().remove(CHAVE_FOTOS_PUBLICAS);
  }
  // as últimas 3 semanas (os apagados aparecem só como registro)
  const desde = hojeISO(-21);
  const albuns = lerAlbuns().linhas
    .filter((a) => a.data >= desde)
    .sort((a, b) => (b.data + b.hora).localeCompare(a.data + a.hora))
    .map((a) => ({
      data: a.data, culto: a.culto, hora: a.hora, ate: a.ate, apagadoEm: a.apagadoEm, noAr: albumNoAr(a),
      criadoPor: a.criadoPor, pasta: a.apagadoEm ? "" : `https://drive.google.com/drive/folders/${a.pasta}`,
      fotos: a.apagadoEm ? [] : fotosDoAlbum(a, true).map((f) => ({ id: f.id, enviadoPor: f.enviadoPor })),
    }));
  return { albuns, pastaFotos: pastaDasFotos().getUrl() };
}

// Pode excluir: o líder, ou quem enviou. Apaga de vez.
function excluirFoto(album, pedido, eu) {
  const arquivo = DriveApp.getFileById(String(pedido.id || ""));
  // só apaga o que estiver dentro da pasta deste álbum (nunca outro arquivo do Drive)
  const pais = arquivo.getParents();
  let doAlbum = false;
  while (pais.hasNext()) if (pais.next().getId() === album.pasta) doAlbum = true;
  if (!doAlbum) throw falha("Essa foto não é deste álbum. Atualize a página.");
  const quem = String(arquivo.getDescription() || "").replace(/^Enviada por /, "");
  if (!eu.coordenador && !mesmoNome(quem, eu.nome)) throw falha("Só o líder ou quem enviou pode excluir esta foto.");
  apagarDeVez(arquivo.getId(), arquivo);
}

// Apaga sem passar pela lixeira (libera o espaço na hora). Numa pasta, apaga tudo o que está dentro.
// Precisa do serviço "Drive API" ligado (vem no appsscript.json). Sem ele, manda para a lixeira (some em 30 dias).
function apagarDeVez(id, item) {
  if (typeof Drive !== "undefined") {
    Drive.Files.remove(id);
    return;
  }
  (item || DriveApp.getFolderById(id)).setTrashed(true);
}

// O líder dá mais HORAS_NO_PORTAL a um álbum que ainda está no ar, a contar de agora.
function maisTempo(album) {
  lerAlbuns().aba.getRange(album.linha, 5).setValue(daquiA(HORAS_NO_PORTAL)); // "No portal até"
}

// Apaga o álbum: some do Portal da Cura e a pasta é apagada de vez. A linha da aba "Fotos" fica como registro.
function apagarAlbum(album) {
  try {
    apagarDeVez(album.pasta);
  } catch (e) {
    console.warn("Apagar álbum " + album.culto + ": " + e.message); // pasta já apagada à mão no Drive: segue
  }
  lerAlbuns().aba.getRange(album.linha, 8).setValue(agora()); // "Apagado em"
}

// Roda sozinho de hora em hora (gatilho criado pelo instalar).
function apagarAlbunsVencidos() {
  const vencidos = lerAlbuns().linhas.filter((a) => !a.apagadoEm && a.ate && a.ate <= agora());
  vencidos.forEach(apagarAlbum);
  if (vencidos.length) CacheService.getScriptCache().remove(CHAVE_FOTOS_PUBLICAS);
}

// Nome antigo do gatilho (antes de as fotos serem apagadas). Fica até o instalar trocar o gatilho.
function fecharAlbunsVencidos() {
  apagarAlbunsVencidos();
}

// O que o Portal da Cura mostra: os álbuns no ar, só com o id das fotos. Guardado por 2 minutos.
function fotosPublicas() {
  const cache = CacheService.getScriptCache();
  const guardado = cache.get(CHAVE_FOTOS_PUBLICAS);
  if (guardado) return JSON.parse(guardado);
  const lista = lerAlbuns().linhas
    .filter(albumNoAr)
    .sort((a, b) => (b.data + b.hora).localeCompare(a.data + a.hora))
    .map((a) => ({ data: a.data, culto: a.culto, hora: a.hora, ate: a.ate, fotos: fotosDoAlbum(a).map((f) => f.id) }))
    .filter((a) => a.fotos.length);
  const texto = JSON.stringify(lista);
  if (texto.length < 90000) cache.put(CHAVE_FOTOS_PUBLICAS, texto, 120);
  return lista;
}

// ---------------------------------------------------------------------------
// VISITAS DO SITE (GoatCounter). Qualquer pessoa da equipe pode ver.
// Guarda a resposta por 5 minutos: abrir e fechar a seção não gasta o limite de consultas do GoatCounter.
const GOATCOUNTER = "https://curanossaterra.goatcounter.com/api/v0";

function visitas(pedido) {
  const hora = /^\d{4}-\d{2}-\d{2}T\d{2}:00:00Z$/;
  if (!hora.test(pedido.start) || !hora.test(pedido.end)) throw falha("Período inválido.");
  const cache = CacheService.getScriptCache();
  const chaveCache = `visitas:${pedido.start}:${pedido.end}`;
  const guardado = cache.get(chaveCache);
  if (guardado) return JSON.parse(guardado);

  const chave = PropertiesService.getScriptProperties().getProperty("GOATCOUNTER_CHAVE") || GOATCOUNTER_CHAVE;
  if (!chave) throw falha("Falta a chave do GoatCounter (GOATCOUNTER_CHAVE) no Apps Script.");
  const periodo = `start=${encodeURIComponent(pedido.start)}&end=${encodeURIComponent(pedido.end)}`;
  const consultas = {
    total: `/stats/total?${periodo}`,
    hits: `/stats/hits?${periodo}&limit=100`,
    origens: `/stats/toprefs?${periodo}&limit=8`,
    aparelhos: `/stats/sizes?${periodo}`,
    locais: `/stats/locations?${periodo}&limit=8`,
  };
  const resposta = {};
  // uma por vez: o GoatCounter recusa muitas consultas juntas. Erro passageiro: espera e tenta de novo.
  Object.keys(consultas).forEach((nome) => {
    for (let tentativa = 0; ; tentativa++) {
      const r = UrlFetchApp.fetch(GOATCOUNTER + consultas[nome], { headers: { Authorization: "Bearer " + chave }, muteHttpExceptions: true });
      const codigo = r.getResponseCode();
      if (codigo === 200) { resposta[nome] = JSON.parse(r.getContentText()); break; }
      if (codigo === 401 || codigo === 403) throw falha("A chave do GoatCounter não vale mais. Troque a GOATCOUNTER_CHAVE no Apps Script.");
      if (tentativa === 2) throw falha("O GoatCounter não respondeu agora. Tente de novo em instantes.");
      Utilities.sleep(1500);
    }
  });
  const texto = JSON.stringify(resposta);
  if (texto.length < 90000) cache.put(chaveCache, texto, 300);
  return resposta;
}

// ---------------------------------------------------------------------------
// AJUDANTES

// Abas que nasceram depois da planilha de dados: são criadas na primeira vez que alguém usa.
// Tudo como texto, para o Sheets não transformar datas e horários.
function abaDeDados(nome, cabecalho) {
  const planilha = planilhaDeDados();
  let aba = planilha.getSheetByName(nome);
  if (!aba) {
    aba = planilha.insertSheet(nome);
    aba.getRange(1, 1, aba.getMaxRows(), cabecalho.length).setNumberFormat("@");
    aba.appendRow(cabecalho);
    aba.setFrozenRows(1);
  }
  return aba;
}

// "2026-11-22 18:30": dá para ordenar e comparar como texto
function agora() {
  return Utilities.formatDate(new Date(), FUSO, "yyyy-MM-dd HH:mm");
}

function mesmoNome(a, b) {
  return !!a && normalizar(a) === normalizar(b || "");
}

function falha(mensagem, codigo) {
  const erro = new Error(mensagem);
  erro.codigo = codigo;
  return erro;
}

function normalizar(texto) {
  return String(texto).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

function marcado(valor) {
  return valor === true || /^(true|verdadeiro|sim|s|x|✓)$/i.test(String(valor).trim());
}

function hojeISO(somarDias) {
  const d = new Date(Date.now() + (somarDias || 0) * 86400000);
  return Utilities.formatDate(d, FUSO, "yyyy-MM-dd");
}

// "06/02/2027" ou "6/2" (sem ano: este ano, ou o próximo se já passou faz tempo) -> "2027-02-06"
function lerData(texto) {
  const m = String(texto).trim().match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (!m) return "";
  const hoje = hojeISO();
  let ano = m[3] ? Number(m[3].length === 2 ? "20" + m[3] : m[3]) : Number(hoje.slice(0, 4));
  const montar = (a) => `${a}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  if (!m[3] && montar(ano) < hojeISO(-60)) ano++;
  return montar(ano);
}
