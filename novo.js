// Telas novas do app (Início, Tarefas, Journal, Ajustes) e os avisos. Usa o que o app.js já tem
// (dados, salvar, hoje, HABITOS, entrevista, backup) e conversa com o serviço da Cloudflare do Journal
// do PC: as tarefas vão e voltam por lá, e é de lá que vêm os avisos.
// datas.js e astro.js são cópias dos arquivos do Journal do PC (bloco-de-notas-2/src): copie de novo quando mudarem.
import { lerTarefaRapida, proximaRepeticao, rotuloData, rotuloRepetir, idDaProximaRepeticao } from './datas.js';
import { estacaoAtual, faseDaLua, NOME_ESTACAO } from './astro.js';
import { atualizarAgenda, eventosDoDia, htmlEvento } from './agenda-cel.js';

// ---------- pequenos ajudantes ----------
const lerLS = (k, padrao = null) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? padrao; } catch (e) { return padrao; } };
const gravarLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* segue */ } };
// ---------- app nativo (casca 3+): a ponte JJNativo do Android ----------
// Fora do app (Chrome, Firefox, testes) NATIVO é null e tudo segue como antes.
const NATIVO = window.JJNativo || null;
const pedidosNativos = new Map();
let seqNativo = 0;
window.__jjNativo = (id, ok, msg) => { const f = pedidosNativos.get(id); if (f) { pedidosNativos.delete(id); f({ ok, msg }); } };
const nativo = (metodo, ...args) => new Promise((ok) => { const id = 'n' + (++seqNativo); pedidosNativos.set(id, ok); NATIVO[metodo](id, ...args); });
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const e = (s) => esc(String(s ?? ''));
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const DIAS3 = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MES3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const diaCurto = (k) => { const d = deChave(k); return `${DIAS3[d.getDay()]} ${d.getDate()} ${MES3[d.getMonth()]}`; };
const difDias = (a, b) => Math.round((deChave(a) - deChave(b)) / 864e5);
// Microfone do Claude Design: cápsula cheia sobre uma base mais apagada.
const mic = (t = 24) => `<svg viewBox="0 0 24 24" width="${t}" height="${t}" aria-hidden="true"><rect x="5" y="15" width="14" height="6" rx="2" fill="currentColor" opacity=".7"/><rect x="8" y="2.5" width="8" height="14" rx="4" fill="currentColor"/></svg>`;
const ICONE_MIC = mic(24);
const ICONE_CAMERA = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><rect x="2.5" y="6.5" width="19" height="14" rx="3" fill="#4a3a32"/><rect x="8" y="3.5" width="8" height="4" rx="1.5" fill="#4a3a32"/><circle cx="12" cy="13.5" r="4" fill="#ad9588"/></svg>';

const ESPACOS = [
  { id: 'journal', nome: "Johnny's Journal", cor: '#6EE29A', letra: 'J' },
  { id: 'cursos', nome: 'Cursos', cor: '#A98AF0', letra: 'C' },
  { id: 'faculdade', nome: 'Faculdade', cor: '#6AA08F', letra: 'F' },
  { id: 'para-conferir', nome: 'Para conferir', cor: '#5D6B62', letra: 'P' },
];
const espaco = (id) => ESPACOS.find((x) => x.id === id) || ESPACOS[0];
// Sem coral nem mostarda (essas cores querem dizer atraso e prazo).
const CORES_PROJETO = ['#6EE29A', '#6AA08F', '#8FB8E8', '#E59AC8', '#C9B37E', '#9FD3C7', '#B9A6F2'];
const corProjeto = (nome) => { let s = 0; for (const c of String(nome)) s = (s * 31 + c.charCodeAt(0)) >>> 0; return CORES_PROJETO[s % CORES_PROJETO.length]; };

// ---------- avisinho de baixo com "Desfazer" ----------
let lancheT = null;
function lanche(txt, desfazer) {
  const box = $('lanche');
  $('lanche-txt').textContent = txt;
  $('lanche-acao').hidden = !desfazer;
  $('lanche-acao').onclick = () => { box.hidden = true; desfazer && desfazer(); };
  box.hidden = false;
  clearTimeout(lancheT); lancheT = setTimeout(() => (box.hidden = true), 8000);
}

// ---------- camadas por cima (folha, tela cheia) e o botão Voltar do Android ----------
const camadas = [];
function abrirCamada(fechar) {
  camadas.push(fechar);
  history.pushState({ camada: camadas.length }, '');
}
// Fecha a camada de cima; a promessa resolve quando ela fechou de fato (o Voltar é assíncrono).
const esperando = [];
function fecharCamada() {
  return new Promise((ok) => { if (!camadas.length) { ok(); return; } esperando.push(ok); history.back(); });
}
window.addEventListener('popstate', () => {
  const f = camadas.pop();
  if (f) { f(); esperando.splice(0).forEach((ok) => ok()); return; }
  if (telaAtual === 'entrevista' || telaAtual === 'ajustes') irPara(telaDaBarra);
});

// A alça de cima também serve para puxar a folha para baixo e fechar. Usa eventos de ponteiro
// (funciona no dedo e com o mouse). Puxão curto devolve a folha para o lugar.
const PUXAO_PARA_FECHAR = 100;
function arrastarParaFechar(f, alca) {
  let inicioY = 0, descido = 0, puxando = false;
  const soltar = () => {
    if (!puxando) return;
    puxando = false;
    if (descido > PUXAO_PARA_FECHAR) { fecharCamada(); return; }   // a folha sai pelo fundo e a camada fecha
    f.style.transition = 'transform .16s ease-out';
    f.style.transform = 'translateY(0px)';
  };
  alca.addEventListener('pointerdown', (ev) => {
    if (ev.button) return;
    ev.preventDefault();
    puxando = true; descido = 0; inicioY = ev.clientY;
    f.style.transition = 'none';
    try { alca.setPointerCapture(ev.pointerId); } catch (err) { /* sem captura: segue com o dedo por cima da alça */ }
  });
  alca.addEventListener('pointermove', (ev) => {
    if (!puxando) return;
    descido = Math.max(0, ev.clientY - inicioY);
    f.style.transform = `translateY(${descido}px)`;
  });
  alca.addEventListener('pointerup', soltar);
  alca.addEventListener('pointercancel', soltar);
}

function abrirFolha(conteudo, aoFechar) {
  const f = $('folha');
  f.innerHTML = '';
  f.style.transition = ''; f.style.transform = '';   // a folha de antes pode ter sido arrastada
  const alca = h('<div class="folha-alca" aria-hidden="true"></div>');
  f.appendChild(alca);
  f.appendChild(conteudo);
  f.hidden = false; $('veu').hidden = false;
  arrastarParaFechar(f, alca);
  abrirCamada(() => { f.hidden = true; $('veu').hidden = true; f.innerHTML = ''; aoFechar && aoFechar(); });
}
$('veu').onclick = fecharCamada;

function abrirCheia(conteudo, aoFechar) {
  const c = $('cheia');
  c.innerHTML = '';
  c.appendChild(conteudo);
  c.hidden = false;
  c.scrollTop = 0;
  abrirCamada(() => { c.hidden = true; c.innerHTML = ''; aoFechar && aoFechar(); });
}

// ================= LIGAÇÃO COM O SERVIÇO DO JOURNAL =================
// O endereço e a senha ficam no repositório privado de dados (ligacao.json), que o celular já lê com o
// token do backup. Assim não é preciso digitar nada.
let ligacao = lerLS('jj-nuvem');
async function buscarLigacao() {
  if (ligacao || DEMO || !token()) return ligacao;
  try {
    const r = await fetch(REPO_DADOS.replace(/[^/]+$/, 'ligacao.json') + '?ref=main&t=' + Date.now(), {
      headers: { Authorization: `Bearer ${token()}`, Accept: 'application/vnd.github.raw+json' }, cache: 'no-store',
    });
    if (r.ok) { const l = await r.json(); if (l.url && l.segredo) { ligacao = l; gravarLS('jj-nuvem', l); } }
  } catch (err) { /* sem internet: tenta depois */ }
  return ligacao;
}
async function nuvem(rota, corpo, metodo = 'POST', deNovo = false) {
  const l = await buscarLigacao();
  if (!l) throw new Error('sem-ligacao');
  const r = await fetch(l.url + rota, {
    method: metodo, headers: { 'content-type': 'application/json', 'x-segredo': l.segredo },
    body: metodo === 'GET' ? undefined : JSON.stringify(corpo || {}),
  });
  // Senha recusada: a senha foi trocada no PC (trocar-senha.cmd). Busca a ligação de novo no GitHub e tenta uma vez.
  if (r.status === 403 && !deNovo) { ligacao = null; gravarLS('jj-nuvem', null); return nuvem(rota, corpo, metodo, true); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.erro || 'erro ' + r.status), { status: r.status, espereSegundos: j.espereSegundos });
  return j;
}

// ================= TAREFAS (as mesmas do PC) =================
let T = lerLS('jj-tarefas', null) || { desde: 0, lista: {}, pend: {}, quando: 0 };
if (DEMO) T = tarefasDeExemplo();
const salvarT = () => { if (!DEMO) gravarLS('jj-tarefas', T); };
if (DEMO) window.JJ_TAREFAS = () => T; // para os testes (só no modo de demonstração)
const vivas = () => Object.values(T.lista).filter((t) => !t.apagada);
let sincRodando = false, sincTimer = null;

async function sincTarefas() {
  if (DEMO || sincRodando) return;
  sincRodando = true;
  try {
    const enviadas = Object.keys(T.pend).map((id) => T.lista[id]).filter(Boolean);
    // `relatos`: o que deu errado aqui e a nuvem não veria sozinha (backup no GitHub).
    const r = await nuvem('/tarefas/sincronizar', { aparelho: 'celular', desde: T.desde, mudancas: enviadas, relatos: { backup: lerLS('jj-saude-backup') } });
    const mandadas = new Map(enviadas.map((t) => [t.id, t.mudou]));
    for (const x of r.tarefas || []) {
      const local = T.lista[x.id];
      if (local && (local.mudou || 0) >= x.mudou) continue; // a daqui é a mais nova
      T.lista[x.id] = x;
    }
    // Tarefa recusada pela nuvem continua pendente e vai de novo na próxima troca.
    const fora = new Set((r.recusadas || []).map((x) => x.id));
    for (const [id, m] of mandadas) if (!fora.has(id) && T.lista[id] && T.lista[id].mudou === m) delete T.pend[id];
    T.desde = r.desde; T.quando = Date.now(); T.erro = null; T.fora = fora.size;
    salvarT();
    renderTarefas(); renderInicio();
    // App nativo: o celular agenda os avisos; tarefa nova ou mudada aqui já entra na lista.
    if (NATIVO && (enviadas.length || (r.tarefas || []).length)) NATIVO.atualizarAvisos();
  } catch (err) {
    T.erro = err.message;
    renderSinc();
  } finally { sincRodando = false; }
}
const agendarSincT = (ms = 1500) => { clearTimeout(sincTimer); sincTimer = setTimeout(sincTarefas, ms); };

function mudarTarefa(id, fn) {
  if (!T.lista[id]) return;
  const t = { ...T.lista[id] };
  fn(t);
  t.mudou = Date.now();
  T.lista[id] = t; T.pend[id] = 1;
  salvarT(); renderTarefas(); renderInicio(); agendarSincT();
}
function criarTarefa(info) {
  const id = info.id || ('c' + novoId()), agora = Date.now();
  // Repetição que o PC ou a nuvem já criou com o mesmo id: não cria outra.
  if (info.id && T.lista[id] && !T.lista[id].apagada) return id;
  T.lista[id] = {
    id, titulo: info.titulo, data: info.data || null, hora: info.hora || null, repetir: info.repetir || null,
    projeto: info.projeto || null, etiquetas: info.etiquetas || [], importante: !!info.importante, feita: false,
    concluidaEm: null, notas: info.notas || null, lembrete: info.lembrete || null, origem: null, criada: agora, mudou: agora,
    // 2.100: a gravação de onde a tarefa ditada saiu (o recibo; o som sobe cifrado para a nuvem pelo audio.js)
    ...(info.audio && info.audio.chave ? { audio: info.audio } : {}),
  };
  T.pend[id] = 1;
  salvarT(); renderTarefas(); renderInicio(); agendarSincT();
  talvezPedirAvisos(T.lista[id]);
  return id;
}
function alternarFeita(id) {
  const t = T.lista[id];
  if (!t) return;
  if (t.feita) { mudarTarefa(id, (x) => { x.feita = false; x.concluidaEm = null; }); return; }
  mudarTarefa(id, (x) => { x.feita = true; x.concluidaEm = Date.now(); });
  // Quem conclui cria a próxima repetição (o PC faz igual).
  let proxima = null;
  if (t.repetir && t.data) {
    let p = proximaRepeticao(t.data, t.repetir);
    while (p && p < hoje()) p = proximaRepeticao(p, t.repetir);
    if (p) proxima = criarTarefa({ ...t, id: idDaProximaRepeticao(t, p), data: p, lembrete: null });
  }
  lanche('Concluída', () => {
    mudarTarefa(id, (x) => { x.feita = false; x.concluidaEm = null; });
    if (proxima) mudarTarefa(proxima, (x) => { x.apagada = true; });
  });
}
function apagarTarefa(id) {
  mudarTarefa(id, (x) => { x.apagada = true; });
  lanche('Tarefa apagada', () => mudarTarefa(id, (x) => { x.apagada = false; }));
}
const atrasada = (t) => !t.feita && t.data && t.data < hoje();
const projetos = () => [...new Set(vivas().map((t) => t.projeto).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

function metaTarefa(t) {
  const partes = [];
  if (t.data) partes.push(`<span class="${atrasada(t) ? 'coral' : ''}">${e(rotuloData(t.data, hoje()))}${t.hora ? ' ' + e(t.hora) : ''}</span>`);
  else if (t.hora) partes.push(e(t.hora));
  if (t.repetir) partes.push(`<span title="${e(rotuloRepetir(t.repetir))}">↻</span>`);
  if (t.lembrete) partes.push('<span title="lembrete">⏰</span>');
  if (t.prazo) partes.push(`<span class="mostarda">◷ ${e(curtoPrazo(t.prazo))}</span>`);
  if (t.subtarefas?.length) partes.push(`<span>${t.subtarefas.filter((x) => x.feita).length}/${t.subtarefas.length}</span>`);
  if (t.pomodoros && (t.pomodoros.meta || t.pomodoros.feitos)) partes.push(`<span class="coral">🍅 ${t.pomodoros.feitos || 0}${t.pomodoros.meta ? '/' + t.pomodoros.meta : ''}</span>`);
  if (t.projeto) partes.push(`<span><b style="color:${corProjeto(t.projeto)}">@</b>${e(t.projeto)}</span>`);
  if ((t.origem || '').startsWith('plano:')) partes.push('<span class="selo">Plano</span>');
  return partes.join('<i class="sep">·</i>');
}
function linhaTarefa(t) {
  const el = h(`<div class="tarefa${t.feita ? ' feita' : ''}">
    <button class="circulo${atrasada(t) ? ' atrasada' : ''}" aria-label="${t.feita ? 'Reabrir' : 'Concluir'}: ${e(t.titulo)}">${t.feita ? '✓' : ''}</button>
    <button class="tarefa-corpo"><span class="t-titulo">${e(t.titulo)}</span>${metaTarefa(t) ? `<span class="t-meta">${metaTarefa(t)}</span>` : ''}</button>
    ${t.importante ? '<span class="estrela" aria-label="importante">★</span>' : ''}
  </div>`);
  el.querySelector('.circulo').onclick = () => alternarFeita(t.id);
  el.querySelector('.tarefa-corpo').onclick = () => abrirDetalhe(t.id);
  if (atrasada(t)) el.classList.add('atrasada');
  return el;
}
const ordenar = (a, b) => (a.data || '9999').localeCompare(b.data || '9999') || (a.hora || '99').localeCompare(b.hora || '99') || (b.importante - a.importante) || (a.criada || 0) - (b.criada || 0);

let vista = 'hoje', projetoAberto = null, verConcluidas = false;
function renderSinc() {
  const b = $('tar-sinc');
  const semLig = !ligacao && !DEMO;
  b.classList.toggle('erro', !!T.erro && !semLig);
  b.classList.toggle('desligado', semLig);
  let txt;
  if (DEMO) txt = 'atualizado há 2 min';
  else if (semLig) txt = 'não ligado';
  else if (T.erro && T.erro !== 'sem-ligacao') txt = /failed|network|fetch/i.test(T.erro) ? 'sem internet' : 'falhou: ' + T.erro;
  else if (T.fora) txt = T.fora + (T.fora > 1 ? ' tarefas não foram' : ' tarefa não foi');
  else if (!T.quando) txt = 'ligando…';
  else { const m = Math.floor((Date.now() - T.quando) / 60000); txt = m < 1 ? 'atualizado agora' : `atualizado há ${m} min`; }
  $('tar-sinc-txt').textContent = txt;
  $('tar-sem-ligacao').hidden = !semLig;
}
function secao(titulo, classe = '') { return h(`<h2 class="secao ${classe}">${titulo}</h2>`); }
function vazio(txt) { return h(`<p class="vazio">${txt}</p>`); }

function renderTarefas() {
  renderSinc();
  const lista = $('tar-lista');
  if (!lista) return;
  const abertas = vivas().filter((t) => !t.feita);
  const k = hoje();
  const deHoje = abertas.filter((t) => t.data && t.data <= k);
  const inbox = abertas.filter((t) => !t.data);
  $('tar-abas').querySelectorAll('button').forEach((b) => {
    const v = b.dataset.v;
    b.setAttribute('aria-selected', String(v === vista));
    const n = v === 'hoje' ? deHoje.length : v === 'inbox' ? inbox.length : 0;
    b.innerHTML = `${{ hoje: 'Hoje', proximos: 'Próximos', inbox: 'Sem data', projetos: 'Projetos' }[v]}${n ? ` <small>${n}</small>` : ''}`;
  });
  lista.innerHTML = '';
  if (vista === 'hoje') {
    const atr = deHoje.filter(atrasada).sort(ordenar);
    const hj = deHoje.filter((t) => t.data === k).sort(ordenar);
    if (atr.length) { lista.appendChild(secao('Atrasadas', 'coral')); atr.forEach((t) => lista.appendChild(linhaTarefa(t))); }
    lista.appendChild(secao('Hoje · ' + diaCurto(k)));
    eventosDoDia(k).forEach((ev) => lista.appendChild(h(htmlEvento(ev, k))));
    if (hj.length) hj.forEach((t) => lista.appendChild(linhaTarefa(t)));
    else lista.appendChild(vazio(atr.length ? 'Nada marcado para hoje além das atrasadas.' : 'Nada para hoje. Toque em + para anotar.'));
  } else if (vista === 'proximos') {
    // Começa por hoje (as atrasadas ficam na aba Hoje) e depois os 7 dias seguintes.
    lista.appendChild(secao('Hoje · ' + diaCurto(k)));
    const evHoje = eventosDoDia(k);
    evHoje.forEach((ev) => lista.appendChild(h(htmlEvento(ev, k))));
    const hojeM = abertas.filter((t) => t.data === k).sort(ordenar);
    if (hojeM.length) hojeM.forEach((t) => lista.appendChild(linhaTarefa(t)));
    else if (!evHoje.length) lista.appendChild(h('<p class="nada">Nada marcado</p>'));
    for (let i = 1; i <= 7; i++) {
      const d = somaDias(k, i);
      lista.appendChild(secao(i === 1 ? 'Amanhã · ' + diaCurto(d) : diaCurto(d)));
      const evDia = eventosDoDia(d);
      evDia.forEach((ev) => lista.appendChild(h(htmlEvento(ev, d))));
      const doDia = abertas.filter((t) => t.data === d).sort(ordenar);
      if (doDia.length) doDia.forEach((t) => lista.appendChild(linhaTarefa(t)));
      else if (!evDia.length) lista.appendChild(h('<p class="nada">Nada marcado</p>'));
    }
  } else if (vista === 'inbox') {
    if (inbox.length) inbox.sort(ordenar).forEach((t) => lista.appendChild(linhaTarefa(t)));
    else lista.appendChild(vazio('Nenhuma tarefa sem data.'));
  } else if (projetoAberto) {
    renderProjeto(lista, projetoAberto);
  } else {
    const nomes = projetos();
    if (!nomes.length) lista.appendChild(vazio('Nenhum projeto ainda. Escreva "@nome" na tarefa para criar.'));
    nomes.forEach((p) => {
      const doP = vivas().filter((t) => t.projeto === p);
      const ab = doP.filter((t) => !t.feita).length;
      const b = h(`<button class="linha-projeto"><i class="quadrado" style="background:${corProjeto(p)}"></i><span>${e(p)}</span><small>${ab} ${ab === 1 ? 'aberta' : 'abertas'}</small><b>›</b></button>`);
      b.onclick = () => { projetoAberto = p; verConcluidas = false; renderTarefas(); window.scrollTo(0, 0); };
      lista.appendChild(b);
    });
  }
}
function renderProjeto(lista, p) {
  const doP = vivas().filter((t) => t.projeto === p);
  const ab = doP.filter((t) => !t.feita), fe = doP.filter((t) => t.feita);
  const pct = doP.length ? Math.round((fe.length / doP.length) * 100) : 0;
  const topo = h(`<div class="projeto-topo">
    <button class="link" id="proj-voltar">‹ Projetos</button>
    <h2><i class="quadrado" style="background:${corProjeto(p)}"></i>${e(p)}</h2>
    <p class="meta">${ab.length} ${ab.length === 1 ? 'aberta' : 'abertas'} · ${fe.length} ${fe.length === 1 ? 'feita' : 'feitas'}</p>
    <div class="barra-prog"><i style="width:${pct}%"></i></div>
  </div>`);
  topo.querySelector('#proj-voltar').onclick = () => { projetoAberto = null; renderTarefas(); };
  lista.appendChild(topo);
  const comData = ab.filter((t) => t.data).sort(ordenar), semData = ab.filter((t) => !t.data).sort(ordenar);
  if (comData.length) { lista.appendChild(secao('Com data')); comData.forEach((t) => lista.appendChild(linhaTarefa(t))); }
  if (semData.length) { lista.appendChild(secao('Sem data')); semData.forEach((t) => lista.appendChild(linhaTarefa(t))); }
  if (!ab.length) lista.appendChild(vazio('Tudo feito neste projeto.'));
  if (fe.length) {
    const b = h(`<button class="secao botao-secao">Concluídas (${fe.length}) ${verConcluidas ? '▾' : '▸'}</button>`);
    b.onclick = () => { verConcluidas = !verConcluidas; renderTarefas(); };
    lista.appendChild(b);
    if (verConcluidas) fe.sort((a, b2) => (b2.concluidaEm || 0) - (a.concluidaEm || 0)).forEach((t) => lista.appendChild(linhaTarefa(t)));
  }
}
$('tar-abas').querySelectorAll('button').forEach((b) => (b.onclick = () => { vista = b.dataset.v; projetoAberto = null; renderTarefas(); }));
$('tar-sinc').onclick = () => { $('tar-sinc-txt').textContent = 'atualizando…'; sincTarefas(); };
$('tar-nova').onclick = () => abrirNovaTarefa({ data: vista === 'hoje' ? hoje() : null, projeto: vista === 'projetos' ? projetoAberto : null });
$('tar-ditar').onclick = () => ditarTarefas();
setInterval(renderSinc, 30000);

// ---------- detalhe da tarefa (folha que sobe) ----------
const REPETIR = [['', 'Não repete'], ['diaria', 'Todo dia'], ['semanal', 'Toda semana'], ['mensal', 'Todo mês'], ['anual', 'Todo ano']];
// ---------- detalhe da tarefa (2.70, desenho 1b do Claude Design) ----------
// Tela cheia: topo com ‹ e o projeto, círculo + título, botões de data / prazo / Importante,
// subtarefas, anotações e, embaixo, Repetir, Etiquetas, Lembretes e Pomodoros. Tudo salva sozinho.
// Tocar na data abre a folha de data (frase, atalhos, calendário, hora e repetir).
const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const DIAS_CURTOS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const diaDe = (s) => new Date(s + 'T12:00:00');
const curtoData = (s) => { const d = diaDe(s); return `${DIAS_CURTOS[d.getDay()]} ${d.getDate()} ${MESES_CURTOS[d.getMonth()]}`; };
const curtoPrazo = (s) => { const d = diaDe(s); return `${d.getDate()} ${MESES_CURTOS[d.getMonth()]}`; };
const novoSubId = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function abrirDetalhe(id) {
  if (!T.lista[id]) return;
  const el = h('<div class="det2"></div>');
  // 2.100: tarefa ditada traz a gravação de onde saiu. O player fica fora do redesenho (tocar não para ao mexer na tarefa).
  let caixaAudio = null, player = null;
  const montarAudio = (t) => {
    if (!t.audio || !t.audio.chave || !window.JJAudio) return '';
    if (!caixaAudio) {
      caixaAudio = h('<div class="det2-audio"><p class="det2-audio-rot">De onde ela veio</p><div class="det2-audio-player"></div></div>');
      player = window.JJAudio.montarPlayer(caixaAudio.querySelector('.det2-audio-player'), [t.audio], {
        ui: { buscarLigacao }, reduzirMovimento: matchMedia('(prefers-reduced-motion: reduce)').matches,
      });
    }
    return '<div class="det2-audio-lugar"></div>';
  };
  const desenhar = () => {
    const t = T.lista[id];
    if (!t) return;
    const subs = t.subtarefas || [];
    const pomo = t.pomodoros && (t.pomodoros.meta || t.pomodoros.feitos) ? t.pomodoros : null;
    const rep = typeof t.repetir === 'string' || !t.repetir ? (t.repetir || '') : 'outro';
    el.innerHTML = `
      <div class="det2-topo">
        <button class="det2-voltar" aria-label="Voltar">‹</button>
        <button class="det2-projeto"><i class="ponto" style="background:${t.projeto ? corProjeto(t.projeto) : 'var(--apagado)'}"></i>${e(t.projeto || 'Sem projeto')}</button>
        <button class="det2-mais" aria-label="Mais opções">⋯</button>
      </div>
      <div class="det2-cabeca">
        <button class="circulo grande${t.feita ? ' feito' : ''}" aria-label="${t.feita ? 'Reabrir' : 'Concluir'}">${t.feita ? '✓' : ''}</button>
        <textarea class="det2-titulo${t.feita ? ' riscado' : ''}" rows="1" aria-label="Título">${e(t.titulo)}</textarea>
      </div>
      <div class="det2-botoes">
        <button class="det2-pil" data-acao="data">▣ ${t.data ? e(curtoData(t.data)) + (t.hora ? ' ' + e(t.hora) : '') : 'Data'}</button>
        <button class="det2-pil prazo${t.prazo ? ' marcado' : ''}" data-acao="prazo">◷ ${t.prazo ? e(curtoPrazo(t.prazo)) : 'Prazo'}</button>
        <button class="det2-pil importante${t.importante ? ' ligado' : ''}" data-acao="importante" aria-pressed="${!!t.importante}">! Importante</button>
        <input type="date" class="escondido" id="det2-prazo" value="${e(t.prazo || '')}">
      </div>
      <ul class="det2-subs">
        ${subs.map((s) => `<li data-s="${e(s.id)}"><button class="circulo${s.feita ? ' feito' : ''}" aria-label="${s.feita ? 'Reabrir' : 'Concluir'} subtarefa">${s.feita ? '✓' : ''}</button>
          <span class="${s.feita ? 'riscado' : ''}">${e(s.titulo)}</span><button class="det2-tirar" aria-label="Tirar subtarefa">×</button></li>`).join('')}
        <li class="det2-nova"><span class="mais">+</span><input placeholder="Adicionar subtarefa" enterkeyhint="done" aria-label="Adicionar subtarefa"></li>
      </ul>
      ${t.notasRicas
        ? `<textarea class="det2-notas" rows="4" readonly>${e(t.notas || '')}</textarea><small class="det-aviso">Esta anotação tem lista, imagem ou link: edite no PC.</small>`
        : `<textarea class="det2-notas" rows="4" placeholder="Anotações…" data-c="notas">${e(t.notas || '')}</textarea>`}
      ${montarAudio(t)}
      <label class="det2-linha"><span>Repetir</span><select data-c="repetir">${REPETIR.map(([v, r]) => `<option value="${v}"${v === rep ? ' selected' : ''}>${r}</option>`).join('')}${rep === 'outro' ? `<option value="outro" selected>${e(rotuloRepetir(t.repetir))}</option>` : ''}</select></label>
      <div class="det2-linha"><span>Etiquetas</span><button class="det2-etiquetas">${(t.etiquetas || []).length ? t.etiquetas.map((x) => `<i class="tag">#${e(x)}</i>`).join('') : '<i class="apagado">+</i>'}</button></div>
      <div class="det2-linha"><span>Lembretes</span><button class="det2-lembrete">${t.lembrete ? '⏰ ' + e(curtoData(t.lembrete.slice(0, 10))) + ' ' + e(t.lembrete.slice(11, 16)) : '<i class="apagado">+</i>'}</button>
        <input type="datetime-local" class="escondido" id="det2-lembrete" value="${e(t.lembrete || '')}"></div>
      <div class="det2-linha"><span>Pomodoros</span><span class="det2-pomo"><i aria-hidden="true">🍅</i>
        <button class="det2-passo" data-p="feitos-" aria-label="Um pomodoro a menos"${pomo?.feitos ? '' : ' disabled'}>−</button><b>${pomo?.feitos || 0}</b><button class="det2-passo" data-p="feitos+" aria-label="Contar um pomodoro">+</button>
        <small>meta</small><button class="det2-passo" data-p="meta-" aria-label="Diminuir a meta"${pomo?.meta ? '' : ' disabled'}>−</button><b>${pomo?.meta || 0}</b><button class="det2-passo" data-p="meta+" aria-label="Aumentar a meta">+</button></span></div>
      <p class="meta salvo">Salvo · aparece também no PC</p>`;
    const lugar = el.querySelector('.det2-audio-lugar');
    if (lugar && caixaAudio) lugar.replaceWith(caixaAudio);
    ligar(t);
  };

  // Redesenha no lugar, sem a tela pular: guarda a rolagem e devolve depois (era o "glitch" do pomodoro).
  const mudar = (fn) => {
    const c = $('cheia'), y = c.scrollTop;
    mudarTarefa(id, fn); desenhar();
    c.scrollTop = y;
  };
  function ligar(t) {
    const tit = el.querySelector('.det2-titulo');
    const crescer = () => { tit.style.height = 'auto'; tit.style.height = tit.scrollHeight + 'px'; };
    setTimeout(crescer, 0);
    tit.oninput = crescer;
    tit.onchange = () => { const v = tit.value.trim(); if (v) mudarTarefa(id, (x) => { x.titulo = v; }); };
    el.querySelector('.det2-voltar').onclick = () => fecharCamada();
    el.querySelector('.det2-cabeca .circulo').onclick = () => { alternarFeita(id); desenhar(); };
    el.querySelector('.det2-projeto').onclick = () => {
      const nomes = projetos();
      const resp = prompt('Projeto (deixe vazio para tirar):\n' + nomes.join(', '), t.projeto || '');
      if (resp !== null) mudar((x) => { x.projeto = resp.trim() || null; });
    };
    el.querySelector('.det2-mais').onclick = () => {
      if (confirm('Apagar esta tarefa?')) fecharCamada().then(() => apagarTarefa(id));
    };
    el.querySelector('[data-acao="data"]').onclick = () => abrirFolhaData(id, desenhar);
    const prazo = el.querySelector('#det2-prazo');
    prazo.onchange = () => mudar((x) => { x.prazo = prazo.value || null; });
    el.querySelector('[data-acao="prazo"]').onclick = () => {
      // O prazo usa a mesma folha de data (só o dia vale; "Sem data" tira o prazo).
      escolherData({ data: t.prazo }, (sel) => mudar((x) => { x.prazo = sel.data || null; }));
    };
    el.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => mudar((x) => {
      const [campo, sinal] = [b.dataset.p.slice(0, -1), b.dataset.p.slice(-1)];
      const p = { meta: 0, feitos: 0, ...(x.pomodoros || {}) };
      p[campo] = Math.max(0, (p[campo] || 0) + (sinal === '+' ? 1 : -1));
      x.pomodoros = p.meta || p.feitos ? p : null;
    })));
    el.querySelector('[data-acao="importante"]').onclick = () => mudar((x) => { x.importante = !x.importante; });
    // subtarefas
    el.querySelectorAll('.det2-subs li[data-s]').forEach((li) => {
      const sid = li.dataset.s;
      li.querySelector('.circulo').onclick = () => mudar((x) => { x.subtarefas = (x.subtarefas || []).map((s) => (s.id === sid ? { ...s, feita: !s.feita } : s)); });
      li.querySelector('.det2-tirar').onclick = () => mudar((x) => { x.subtarefas = (x.subtarefas || []).filter((s) => s.id !== sid); });
    });
    const nova = el.querySelector('.det2-nova input');
    const addSub = () => {
      const v = nova.value.trim();
      nova.value = ''; // Enter e "change" chegam juntos: sem isso, a subtarefa entrava duas vezes
      if (!v) return;
      mudar((x) => { x.subtarefas = [...(x.subtarefas || []), { id: novoSubId(), titulo: v, feita: false }]; });
      setTimeout(() => el.querySelector('.det2-nova input')?.focus(), 0);
    };
    nova.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); addSub(); } };
    nova.onchange = addSub;
    // anotações e repetir
    el.querySelectorAll('[data-c]').forEach((c) => (c.onchange = () => {
      const v = c.value.trim();
      mudarTarefa(id, (x) => {
        if (c.dataset.c === 'repetir') { if (v !== 'outro') x.repetir = v || null; } else x[c.dataset.c] = v || null;
      });
    }));
    el.querySelector('.det2-etiquetas').onclick = () => {
      const resp = prompt('Etiquetas (separe com espaço ou vírgula):', (t.etiquetas || []).map((x) => '#' + x).join(' '));
      if (resp !== null) mudar((x) => { x.etiquetas = resp.split(/[,\s]+/).map((s) => s.replace(/^#/, '').toLowerCase()).filter(Boolean); });
    };
    const lem = el.querySelector('#det2-lembrete');
    lem.onchange = () => { mudar((x) => { x.lembrete = lem.value || null; }); if (lem.value) talvezPedirAvisos(T.lista[id]); };
    el.querySelector('.det2-lembrete').onclick = () => {
      if (t.lembrete && confirm('Tirar o lembrete?')) { mudar((x) => { x.lembrete = null; }); return; }
      if (!lem.value) lem.value = `${t.data || hoje()}T09:00`;
      try { lem.showPicker(); } catch (err) { lem.click(); }
    };
  }
  desenhar();
  abrirCheia(el, () => player && player.parar());
}

/** Folha "Reagendar" (abre ao tocar no aviso de uma tarefa): Daqui 1h, Hoje à noite, Amanhã, Próxima segunda ou Escolher data. */
function abrirReagendar(id) {
  const t0 = T.lista[id];
  if (!t0) return;
  const p2 = (n) => String(n).padStart(2, '0');
  const momento = (min) => { const d = new Date(Date.now() + min * 60000); return `${chave(d)}T${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const amanha = somaDias(hoje(), 1);
  let seg = amanha; while (diaDe(seg).getDay() !== 1) seg = somaDias(seg, 1);
  const noite = new Date().getHours() < 19;
  const opcoes = [
    ['Daqui 1 hora', momento(60).slice(11), (x) => { x.lembrete = momento(60); }],
    noite && ['Hoje à noite', '19:00', (x) => { x.lembrete = hoje() + 'T19:00'; }],
    ['Amanhã', diaDe(amanha).toLocaleDateString('pt-BR', { weekday: 'short' }), (x) => { x.data = amanha; x.lembrete = null; }],
    ['Próxima segunda', diaDe(seg).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }), (x) => { x.data = seg; x.lembrete = null; }],
  ].filter(Boolean);
  const el = h(`<div class="reagendar"><h2>Reagendar</h2><p class="meta">${e(t0.titulo)}</p>
    <div class="fdata-atalhos">${opcoes.map((o, i) => `<button data-i="${i}"><span>${o[0]}</span><small>${e(o[1])}</small></button>`).join('')}<button data-i="data"><span>Escolher data…</span></button></div></div>`);
  el.querySelectorAll('button').forEach((b) => {
    b.onclick = () => {
      if (b.dataset.i === 'data') { fecharCamada(); abrirFolhaData(id); return; }
      const antes = { ...T.lista[id] };
      mudarTarefa(id, opcoes[+b.dataset.i][2]);
      fecharCamada();
      lanche('Tarefa reagendada.', () => mudarTarefa(id, (x) => { x.data = antes.data; x.lembrete = antes.lembrete; }));
    };
  });
  abrirFolha(el);
}

/** A folha de data: frase ("toda segunda e sexta"), atalhos, calendário de 2 meses, hora, repetir e Salvar. */
function abrirFolhaData(id, aoSalvar) {
  const t = T.lista[id];
  escolherData({ data: t.data, hora: t.hora, repetir: t.repetir }, (sel) => {
    mudarTarefa(id, (x) => { x.data = sel.data; x.hora = sel.data ? sel.hora : null; x.repetir = sel.repetir; });
    if (sel.hora) talvezPedirAvisos(T.lista[id]);
    aoSalvar && aoSalvar();
  });
}
/** A folha de data (desenho 1b, no jeito do Todoist): frase, atalhos, calendário em semanas a partir de
 *  hoje (rola só ele), e "Adicionar hora" / "Repetir" sempre à vista, sem precisar rolar a folha.
 *  Tem camada própria (#folha-data), então abre por cima do detalhe, da tarefa nova e do ditado. */
const MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
function escolherData(inicial, aoSalvar) {
  const sel = { data: inicial.data || null, hora: inicial.hora || null, repetir: inicial.repetir || null };
  const prox = (n) => somaDias(hoje(), n);
  const diaSemana = (s) => diaDe(s).getDay();
  const proxSegunda = () => { let d = prox(1); while (diaSemana(d) !== 1) d = somaDias(d, 1); return d; };
  const proxSabado = () => { let d = hoje(); while (diaSemana(d) !== 6) d = somaDias(d, 1); return d; };
  // (o $ do app nunca devolve vazio: cria um elemento solto. Aqui precisa saber se a folha já existe.)
  let f = document.getElementById('folha-data');
  if (!f) {
    document.body.insertAdjacentHTML('beforeend', '<div id="veu-data" class="veu-data" hidden></div><div class="folha folha-data" id="folha-data" hidden role="dialog" aria-modal="true"></div>');
    f = document.getElementById('folha-data');
  }
  const veu = document.getElementById('veu-data');
  const el = h('<div class="fdata"></div>');
  const nTarefas = (s) => vivas().filter((x) => !x.feita && x.data === s).length;
  // Semanas a partir do domingo desta semana, por uns 4 meses; o nome do mês entra quando ele muda.
  const calendario = () => {
    let d = somaDias(hoje(), -diaSemana(hoje()));
    let html = '', mesAtual = diaDe(hoje()).getMonth();
    for (let sem = 0; sem < 18; sem++) {
      const linha = [];
      for (let i = 0; i < 7; i++, d = somaDias(d, 1)) {
        const dt = diaDe(d);
        if (dt.getDate() === 1 && dt.getMonth() !== mesAtual) {
          if (linha.length) { html += `<div class="fdata-grade">${linha.join('')}${'<span></span>'.repeat(7 - linha.length)}</div>`; linha.length = 0; }
          mesAtual = dt.getMonth();
          html += `<div class="fdata-mes">${MESES_LONGOS[mesAtual]} ${dt.getFullYear()}</div>`;
          for (let k = 0; k < i; k++) linha.push('<span></span>');
        }
        linha.push(d < hoje() ? '<span></span>' : `<button data-dia="${d}" class="${d === sel.data ? 'escolhido' : ''}${d === hoje() ? ' hoje' : ''}">${dt.getDate()}${nTarefas(d) ? '<i></i>' : ''}</button>`);
      }
      html += `<div class="fdata-grade">${linha.join('')}</div>`;
    }
    return html;
  };
  const desenhar = () => {
    const ref = sel.data || hoje();
    const n = nTarefas(ref);
    el.innerHTML = `
      <div class="fdata-topo"><b>Data</b><span>${sel.data ? e(curtoData(sel.data) + (sel.hora ? ' ' + sel.hora : '')) : 'Sem data'}</span></div>
      <input class="fdata-frase" placeholder="“toda segunda e sexta”, “dia 5 às 9h”…" aria-label="Escrever a data">
      <div class="fdata-atalhos">
        <button data-d="${hoje()}"><i class="ic menta">${diaDe(hoje()).getDate()}</i>Hoje<small>${DIAS_CURTOS[diaSemana(hoje())].toLowerCase()}</small></button>
        <button data-d="${prox(1)}"><i class="ic mostarda">☀</i>Amanhã<small>${DIAS_CURTOS[diaSemana(prox(1))].toLowerCase()}</small></button>
        <button data-d="${proxSabado()}"><i class="ic">▭</i>Este fim de semana<small>sáb</small></button>
        <button data-d="${proxSegunda()}"><i class="ic violeta">→</i>Próxima semana<small>seg</small></button>
        ${sel.data ? '<button data-d=""><i class="ic coral">⊘</i>Sem data<small></small></button>' : ''}
      </div>
      <div class="fdata-cal">
        <div class="fdata-semana">${['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((x) => `<span>${x}</span>`).join('')}</div>
        <div class="fdata-resumo">${e(curtoData(ref).toLowerCase())} · ${n} ${n === 1 ? 'tarefa' : 'tarefas'}</div>
        <div class="fdata-rolagem">${calendario()}</div>
      </div>
      <label class="fdata-linha"><i>◷</i><span>${sel.hora ? 'Hora ' + e(sel.hora) : 'Adicionar hora'}</span><input type="time" value="${e(sel.hora || '')}" aria-label="Hora"></label>
      <label class="fdata-linha"><i>↻</i><span>${sel.repetir ? e(rotuloRepetir(sel.repetir)) : 'Repetir'}</span><select aria-label="Repetir">${REPETIR.map(([v, r]) => `<option value="${v}"${v === (typeof sel.repetir === 'string' ? sel.repetir : '') ? ' selected' : ''}>${r}</option>`).join('')}${sel.repetir && typeof sel.repetir !== 'string' ? `<option value="outro" selected>${e(rotuloRepetir(sel.repetir))}</option>` : ''}</select></label>
      <div class="fdata-baixo"><button class="botao menta" id="fdata-salvar">Salvar</button></div>`;
    const rol = el.querySelector('.fdata-rolagem');
    const marcado = rol.querySelector('.escolhido');
    if (marcado) setTimeout(() => { rol.scrollTop = Math.max(0, marcado.offsetTop - rol.offsetTop - 40); }, 0);
    el.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { sel.data = b.dataset.d || null; if (!sel.data) sel.hora = null; desenhar(); }));
    el.querySelectorAll('[data-dia]').forEach((b) => (b.onclick = () => { const y = rol.scrollTop; sel.data = b.dataset.dia; desenhar(); el.querySelector('.fdata-rolagem').scrollTop = y; }));
    const frase = el.querySelector('.fdata-frase');
    frase.onchange = () => {
      const r = lerTarefaRapida(frase.value, hoje());
      if (!r.data && !r.hora && !r.repetir) { avisar('Não entendi essa data.'); return; }
      if (r.data) sel.data = r.data;
      if (r.hora) { sel.hora = r.hora; if (!sel.data) sel.data = hoje(); }
      if (r.repetir) sel.repetir = r.repetir;
      desenhar();
    };
    frase.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); frase.onchange(); } };
    const hora = el.querySelector('input[type="time"]');
    hora.onchange = () => { sel.hora = hora.value || null; if (sel.hora && !sel.data) sel.data = hoje(); desenhar(); };
    const repe = el.querySelector('select');
    repe.onchange = () => { if (repe.value !== 'outro') sel.repetir = repe.value || null; if (sel.repetir && !sel.data) sel.data = hoje(); desenhar(); };
    el.querySelector('#fdata-salvar').onclick = () => fecharCamada().then(() => aoSalvar({ ...sel }));
  };
  desenhar();
  f.innerHTML = '';
  f.style.transition = ''; f.style.transform = '';
  const alca = h('<div class="folha-alca" aria-hidden="true"></div>');
  f.append(alca, el);
  f.hidden = false; veu.hidden = false;
  veu.onclick = fecharCamada;
  arrastarParaFechar(f, alca);
  abrirCamada(() => { f.hidden = true; veu.hidden = true; f.innerHTML = ''; });
}

// ---------- adicionar rápida (folha sobre o teclado) ----------
function abrirNovaTarefa(pre = {}) {
  // 2.72, no jeito do Todoist: título, descrição, um botão só de data (abre a folha de data), lembrete,
  // e o projeto embaixo. O que se escreve no título ("amanhã 9h", "#casa") continua valendo.
  const ajuste = { data: pre.data || null, hora: null, repetir: null, lembrete: null, projeto: pre.projeto || null };
  const el = h(`<div class="rapida rapida2">
    <div class="campo-rapido"><div class="espelho" aria-hidden="true"></div><input id="rap-texto" autocomplete="off" enterkeyhint="send" placeholder="Nome da tarefa"></div>
    <textarea id="rap-desc" rows="1" placeholder="Descrição" aria-label="Descrição"></textarea>
    <div class="rap-chips" id="rap-chips">
      <button class="det2-pil" data-a="data">▣ <span>Data</span></button>
      <button class="det2-pil" data-a="lembrete" aria-label="Lembrete">⏰ <span>Lembrete</span></button>
    </div>
    <input type="datetime-local" id="rap-lembrete" class="escondido">
    <div class="rap-baixo">
      <button class="rap-projeto" data-a="projeto"><span id="rap-proj-nome">Sem projeto</span> ▾</button>
      <span class="meta" id="rap-resumo"></span>
      <button class="redondo violeta" id="rap-mic" aria-label="Ditar">${ICONE_MIC}</button>
      <button class="redondo menta" id="rap-enviar" aria-label="Adicionar">➤</button></div>
  </div>`);
  const inp = el.querySelector('#rap-texto'), esp = el.querySelector('.espelho'), desc = el.querySelector('#rap-desc');
  const ler = () => lerTarefaRapida(inp.value, hoje());
  const atualizar = () => {
    const r = ler();
    let html = '', i = 0;
    for (const tr of r.trechos) {
      html += e(inp.value.slice(i, tr.inicio)) + `<mark class="m-${tr.tipo}">${e(inp.value.slice(tr.inicio, tr.fim))}</mark>`;
      i = tr.fim;
    }
    esp.innerHTML = html + e(inp.value.slice(i)) + ' ';
    esp.scrollLeft = inp.scrollLeft;
    const data = r.data || ajuste.data, hora = r.hora || ajuste.hora, rep = r.repetir || ajuste.repetir;
    const bData = el.querySelector('[data-a="data"]');
    bData.querySelector('span').textContent = data ? curtoData(data) + (hora ? ' ' + hora : '') + (rep ? ' ↻' : '') : 'Data';
    bData.classList.toggle('marcado', !!data);
    const bLem = el.querySelector('[data-a="lembrete"]');
    bLem.querySelector('span').textContent = ajuste.lembrete ? ajuste.lembrete.slice(11, 16) : 'Lembrete';
    bLem.classList.toggle('marcado', !!ajuste.lembrete);
    const proj = r.projeto || ajuste.projeto;
    el.querySelector('#rap-proj-nome').textContent = proj ? '@' + proj : 'Sem projeto';
    el.querySelector('#rap-resumo').textContent = r.etiquetas.map((x) => '#' + x).join(' ');
  };
  inp.oninput = atualizar;
  inp.onscroll = () => (esp.scrollLeft = inp.scrollLeft);
  desc.oninput = () => { desc.style.height = 'auto'; desc.style.height = Math.min(desc.scrollHeight, 140) + 'px'; };
  const enviar = () => {
    const r = ler();
    if (!r.titulo) { inp.focus(); return; }
    criarTarefa({ ...r, data: r.data || ajuste.data, hora: r.hora || ajuste.hora, repetir: r.repetir || ajuste.repetir,
      projeto: r.projeto || ajuste.projeto, lembrete: ajuste.lembrete, notas: desc.value.trim() || null });
    inp.value = ''; desc.value = ''; desc.style.height = '';
    Object.assign(ajuste, { lembrete: null, hora: null, repetir: null }); atualizar(); inp.focus();
    avisar('Anotada.');
  };
  inp.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); enviar(); } };
  el.querySelector('#rap-enviar').onclick = enviar;
  el.querySelector('#rap-mic').onclick = () => fecharCamada().then(ditarTarefas);
  const lemInp = el.querySelector('#rap-lembrete');
  lemInp.onchange = () => { ajuste.lembrete = lemInp.value || null; atualizar(); };
  // O toque nos botões não tira o foco do campo: senão o teclado fecha e abre de novo e a folha "pula".
  el.addEventListener('pointerdown', (ev) => { if (ev.target.closest('.rap-chips button, .rap-projeto, .escolher-projeto button')) ev.preventDefault(); });
  el.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => {
    const a = b.dataset.a;
    if (a === 'data') {
      const r = ler();
      escolherData({ data: r.data || ajuste.data, hora: r.hora || ajuste.hora, repetir: r.repetir || ajuste.repetir }, (sel) => {
        Object.assign(ajuste, sel); atualizar(); setTimeout(() => inp.focus(), 50);
      });
      return;
    }
    if (a === 'lembrete') {
      if (ajuste.lembrete) { ajuste.lembrete = null; atualizar(); return; }
      lemInp.value = `${ajuste.data || hoje()}T09:00`;
      try { lemInp.showPicker(); } catch (err) { lemInp.click(); }
      return;
    }
    if (a === 'projeto') escolherProjeto(ajuste.projeto, (p) => { ajuste.projeto = p; atualizar(); });
  }));
  abrirFolha(el);
  atualizar();
  setTimeout(() => inp.focus(), 80);
}
function escolherProjeto(atualP, aoEscolher) {
  const nomes = projetos();
  const box = h(`<div class="escolher-projeto">${nomes.map((p) => `<button data-p="${e(p)}"${p === atualP ? ' aria-pressed="true"' : ''}><i class="quadrado" style="background:${corProjeto(p)}"></i>${e(p)}</button>`).join('')}<button data-p="">Sem projeto</button><button data-novo="1">+ Projeto novo</button></div>`);
  const chips = document.querySelector('.rap-baixo') || document.querySelector('#rap-chips');
  document.querySelector('.escolher-projeto')?.remove();
  chips.after(box);
  box.querySelectorAll('button').forEach((b) => (b.onclick = () => {
    let p = b.dataset.p ?? null;
    if (b.dataset.novo) p = (prompt('Nome do projeto') || '').trim() || null;
    box.remove(); aoEscolher(p || null);
  }));
}

// ---------- gravar a fala (tarefas e notas): áudio vai para o serviço do Journal (Whisper da Cloudflare) ----------
async function gravarFala({ titulo, aoTexto, soTexto, aoTarefas }) {
  let fluxo;
  try { fluxo = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (err) { avisar('Microfone bloqueado. Segure o ícone do Journal na tela inicial › Informações do app › Permissões › Microfone › Permitir.'); return; }
  const tipo = tipoAudio();
  const el = h(`<div class="ditando">
    <button class="link" id="dit-cancelar">Cancelar</button>
    <h2>${e(titulo)}</h2>
    <div class="onda" aria-hidden="true"></div>
    <p class="relogio" id="dit-relogio">0:00</p>
    <p class="aviso-mudo" role="alert" hidden></p>
    <p class="meta" id="dit-txt">Fale à vontade, com pausas. O texto aparece quando você parar.</p>
    <div class="dit-texto" id="dit-saida" hidden></div>
    <button class="parar" id="dit-parar" aria-label="Parar"><i></i></button>
    <button class="botao menta grande" id="dit-salvar" hidden>Salvar</button>
  </div>`);
  // gravacao.js: tela acesa, aviso e áudio guardado em pedaços neste celular
  const g = JJG.gravar(fluxo, { mimeType: tipo, origem: soTexto ? 'Nota ditada' : 'Tarefas ditadas', avisoEm: el.querySelector('.aviso-mudo') });
  const rec = g.rec;
  let cancelado = false, inicio = Date.now();
  const relogio = setInterval(() => { const s = Math.floor((Date.now() - inicio) / 1000); el.querySelector('#dit-relogio').textContent = `${Math.floor(s / 60)}:${pad(s % 60)}`; }, 500);
  const desligarMedidor = window.medidorDeSom(fluxo, el.querySelector('.onda'), el.querySelector('.aviso-mudo'));
  let fimGravacao = 0;
  const terminar = () => { fimGravacao = fimGravacao || Date.now(); clearInterval(relogio); desligarMedidor(); el.querySelector('.onda').hidden = false; fluxo.getTracks().forEach((x) => x.stop()); };
  abrirCheia(el, () => { cancelado = true; if (rec.state === 'recording') rec.stop(); terminar(); g.cancelada(); });
  el.querySelector('#dit-cancelar').onclick = fecharCamada;
  rec.onstop = async () => {
    terminar();
    if (cancelado) return;
    el.classList.add('pensando');
    el.querySelector('#dit-parar').hidden = true;
    el.querySelector('#dit-txt').textContent = 'Transcrevendo…';
    try {
      const blob = g.blob();
      // Só o texto: pode ser longo, então passa pela medição de som e vai em partes.
      const r = soTexto
        ? { texto: (await JJG.transcreverAudio(blob, enviarParaTexto)).texto, tarefas: [] }
        : await falaParaTexto(blob, { hoje: hoje(), projetos: projetos(), etiquetas: [], app: 'tracker', soTexto: false });
      if (cancelado) return;
      g.concluir('transcrita');
      // 2.100: o áudio fica ligado às tarefas que saírem dele, com o texto inteiro do que foi dito (dá para ouvir depois).
      const segundos = Math.round(((fimGravacao || Date.now()) - inicio) / 100) / 10;
      const reciboAudio = !soTexto && window.JJAudio && (r.texto || '').trim()
        ? window.JJAudio.guardarAudio({ blob, segmentos: [[0, segundos, r.texto.trim()]], duracao: segundos }).catch(() => null)
        : Promise.resolve(null);
      el.classList.remove('pensando');
      // Nada de perder a fala: se a IA não achou tarefa, ela vira UMA nota para conferir (título + texto inteiro).
      if (!soTexto && !r.tarefas.length && (r.texto || '').trim()) {
        const txt = r.texto.trim();
        r.tarefas = [{ titulo: txt.split(/(?<=[.!?])\s/)[0].slice(0, 70), notas: txt, data: null, hora: null, etiquetas: [], importante: false, frase: '' }];
      }
      el.querySelector('#dit-txt').textContent = soTexto ? 'Confira o texto:' : (r.tarefas.length ? 'Confira e edite antes de criar:' : 'Não ouvi nada nessa gravação.');
      const saida = el.querySelector('#dit-saida');
      saida.hidden = false;
      const salvarB = el.querySelector('#dit-salvar');
      if (soTexto) {
        saida.innerHTML = `<textarea rows="8">${e(r.texto)}</textarea>`;
        salvarB.hidden = false;
        salvarB.onclick = () => { const txt = saida.querySelector('textarea').value; fecharCamada().then(() => aoTexto(txt)); };
      } else {
        // Dentro de um projeto aberto, as tarefas ditadas ficam nele, mesmo que a IA tenha sugerido outro.
        const projetoFixo = projetoAberto || null;
        // Tarefa ditada sem data pergunta "Para quando?". Só cria depois que o JV respondeu cada uma.
        const quando = new Array(r.tarefas.length).fill(undefined);   // { data } — data null quer dizer "Sem data"
        const conferir = () => {
          const marcadas = [...saida.querySelectorAll('input:checked')].map((c) => Number(c.dataset.i));
          salvarB.disabled = marcadas.some((i) => !r.tarefas[i].data && !quando[i]);
          salvarB.textContent = (r.tarefas.length === 1 ? 'Criar a tarefa' : `Criar ${r.tarefas.length} tarefas`)
            + (salvarB.disabled ? ' (escolha o dia)' : '');
        };
        // "Para quando?" abre a mesma folha de data do detalhe da tarefa (desenho 1b).
        const pergunta = (i) => r.tarefas[i].data ? '' : `<div class="dit-quando" data-i="${i}">
          <button type="button" class="det2-pil dit-quando-botao">▣ Para quando?</button>
        </div>`;
        // Título e anotação de cada uma ficam editáveis antes de criar.
        saida.innerHTML = r.tarefas.map((t, i) => `<div class="dit-tarefa"><input type="checkbox" checked data-i="${i}" aria-label="Criar esta tarefa"><span>
          <input class="dit-titulo" data-t="${i}" value="${e(t.titulo)}" aria-label="Título da tarefa">
          <small>${e([t.data && rotuloData(t.data, hoje()), t.hora, (projetoFixo || t.projeto) && '@' + (projetoFixo || t.projeto)].filter(Boolean).join(' · '))}</small>
          <textarea class="dit-notas" data-n="${i}" rows="${t.notas ? 3 : 1}" placeholder="Anotação (opcional)" aria-label="Anotação">${e(t.notas || '')}</textarea></span></div>${pergunta(i)}`).join('') || `<p>${e(r.texto)}</p>`;
        const escolher = (i, sel) => {
          quando[i] = sel;
          const b = saida.querySelector(`.dit-quando[data-i="${i}"] button`);
          if (b) {
            b.textContent = '▣ ' + (sel.data ? curtoData(sel.data) + (sel.hora ? ' ' + sel.hora : '') : 'Sem data');
            b.classList.add('escolhido');
          }
          conferir();
        };
        saida.querySelectorAll('.dit-quando').forEach((box) => {
          const i = Number(box.dataset.i);
          box.querySelector('button').onclick = () => escolherData(quando[i] || {}, (sel) => escolher(i, sel));
        });
        saida.querySelectorAll('input[type="checkbox"]').forEach((c) => (c.onchange = conferir));
        salvarB.hidden = !r.tarefas.length;
        salvarB.onclick = async () => {
          const marcadas = [...saida.querySelectorAll('input:checked')].map((c) => Number(c.dataset.i));
          salvarB.disabled = true;
          const audio = await reciboAudio;
          marcadas.forEach((i) => {
            const t = r.tarefas[i];
            const titulo = (saida.querySelector(`[data-t="${i}"]`)?.value || '').trim() || t.titulo;
            const notas = (saida.querySelector(`[data-n="${i}"]`)?.value || '').trim() || null;
            // Título mudado à mão: a frase da IA não vale mais (ela traria o título antigo).
            const frase = titulo === t.titulo ? t.frase : '';
            const q = quando[i] || {};
            aoTarefas({ ...t, titulo, notas, frase, data: t.data || q.data || null, hora: t.hora || q.hora || null, repetir: q.repetir || t.repetir || null, projeto: projetoFixo || t.projeto || null, audio });
          });
          if (audio) window.JJAudio.subirPendentes();
          fecharCamada();
          avisar(marcadas.length === 1 ? 'Tarefa criada.' : `${marcadas.length} tarefas criadas.`);
        };
        conferir();
      }
    } catch (err) {
      el.classList.remove('pensando');
      el.querySelector('#dit-txt').textContent = err.message === 'sem-ligacao' ? 'Falta ligar o backup em Ajustes.' : 'Não consegui transcrever (' + err.message + '). Tente de novo.';
    }
  };
  el.querySelector('#dit-parar').onclick = () => { if (rec.state === 'recording') rec.stop(); };
  g.comecar();
}
// A transcrição da Cloudflare tem uma cota grátis por dia. Se ela acabar, o áudio vai para o Whisper
// do Groq com a chave que já está no celular (a mesma do Gravar da entrevista); a separação das
// tarefas continua no serviço do Journal, que recebe só o texto.
const COTA_ACABOU = /4006|neurons|allocation/i;
async function falaParaTexto(blob, extra) {
  try { return await nuvem('/ditado', { audio: await paraBase64(blob), ...extra }); }
  catch (err) {
    if (!COTA_ACABOU.test(err.message)) throw err;
    if (!chaveGroq()) throw new Error('a cota grátis de transcrição de hoje acabou; volta às 21h. Para não depender dela, ponha a chave do Groq em Ajustes');
    const texto = await textoPeloGroq(blob);
    if (!texto) return { texto: '', tarefas: [] };
    return extra.soTexto ? { texto, tarefas: [] } : nuvem('/ditado', { ...extra, texto });
  }
}
async function textoPeloGroq(blob) {
  const r = await JJG.transcreverGroq(async (modelo) => {
    const form = new FormData();
    form.append('file', blob, `ditado.${/wav/.test(blob.type) ? 'wav' : /ogg/.test(blob.type) ? 'ogg' : 'webm'}`);
    form.append('model', modelo);
    form.append('language', 'pt');
    form.append('response_format', 'verbose_json');
    form.append('temperature', '0');
    form.append('prompt', GROQ_CONTEXTO);
    const res = await fetch(GROQ_URL, { method: 'POST', headers: { Authorization: `Bearer ${chaveGroq()}` }, body: form });
    if (!res.ok) throw new Error(res.status === 401 ? 'o Groq recusou a chave' : res.status === 429 ? 'o Groq também chegou no limite por agora' : 'Groq ' + res.status);
    return res.json();
  });
  return r.texto;
}
// Um pedaço de áudio vira texto no serviço do Journal. Pedaço sem fala não é erro: só não tem texto.
const enviarParaTexto = (blob) => falaParaTexto(blob, { hoje: hoje(), projetos: [], etiquetas: [], app: 'tracker', soTexto: true })
  .then((r) => r.texto || '')
  .catch((err) => { if (/Não ouvi nada/.test(err.message)) return ''; throw err; });
const paraBase64 = (blob) => new Promise((ok, falha) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = falha; r.readAsDataURL(blob); });
function ditarTarefas() {
  gravarFala({
    titulo: 'Ditando tarefas',
    aoTarefas: (t) => criarDaFala(t, projetoAberto),
  });
}
// Uma tarefa que a IA tirou de uma fala vira tarefa de verdade. A escolha de "Para quando?" vale como a data:
// data null (escolhida "Sem data") não vira a data da fala.
function criarDaFala(t, projetoFixo = null, base = hoje()) {
  const r = lerTarefaRapida(t.frase || t.titulo, base);
  criarTarefa({ titulo: t.titulo || r.titulo, data: t.data === undefined ? r.data : t.data, hora: t.hora || r.hora, repetir: t.repetir || r.repetir, projeto: projetoFixo || t.projeto || r.projeto, etiquetas: t.etiquetas?.length ? t.etiquetas : r.etiquetas, importante: t.importante || r.importante, notas: t.notas, audio: t.audio || null });
}

// ---------- tarefas escondidas na entrevista (17/11) ----------
// Ao terminar a entrevista, a fala inteira vai para a nuvem, que acha tudo o que pode virar tarefa. As que parecem tarefa
// de verdade vêm marcadas; as vagas vêm desmarcadas para o JV avaliar. Uma tarefa já oferecida naquele dia não volta
// quando ele revê a entrevista. Sem nada encontrado (ou sem internet), segue direto para o próximo passo.
const chaveOferecida = (t) => String(t.titulo || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
async function tarefasDaEntrevista(k, texto, seguir = () => {}) {
  const fim = () => { try { seguir(); } catch (err) { /* segue */ } };
  if (!(texto || '').trim() || !(await buscarLigacao())) return fim();
  const vistas = lerLS('jj-tarefas-oferecidas') || {};
  const ja = new Set(vistas[k] || []);
  const carregando = h(`<div class="tde tde-pensando"><div class="tde-orbita" aria-hidden="true"><i></i><i></i><i></i></div><p>Procurando tarefas na sua fala…</p><button class="link" id="tde-pular">Pular</button></div>`);
  let pulou = false;
  abrirCheia(carregando, () => { pulou = true; });
  carregando.querySelector('#tde-pular').onclick = () => fecharCamada().then(fim);
  let r;
  try { r = await nuvem('/tarefas-da-entrevista', { texto, hoje: k, projetos: projetos() }); }
  catch (err) { r = { tarefas: [] }; }
  if (pulou) return;
  const lista = (r.tarefas || []).filter((t) => !ja.has(chaveOferecida(t)));
  if (!lista.length) { await fecharCamada(); return fim(); }
  vistas[k] = [...ja, ...lista.map(chaveOferecida)].slice(-80);
  gravarLS('jj-tarefas-oferecidas', vistas);
  await fecharCamada();
  mostrarTarefasDaEntrevista(k, lista, fim);
}
function mostrarTarefasDaEntrevista(k, lista, fim) {
  const quando = lista.map((t) => (t.data ? { data: t.data, hora: t.hora || null } : null));
  const provaveis = lista.filter((t) => t.provavel).length;
  const el = h(`<div class="tde">
    <button class="link" id="tde-agora-nao">Agora não</button>
    <div class="tde-numero"><b>${lista.length}</b><span>${lista.length === 1 ? 'tarefa' : 'tarefas'} na sua fala</span></div>
    <p class="tde-sub">${provaveis ? 'As que parecem tarefa já vêm marcadas. ' : ''}${provaveis < lista.length ? 'Confira as outras: podem ser só vontades.' : ''}</p>
    <div class="tde-lista">${lista.map((t, i) => `<div class="tde-item${t.provavel ? ' marcada' : ''}" style="--i:${i}">
      <label class="tde-marca"><input type="checkbox" data-i="${i}" ${t.provavel ? 'checked' : ''} aria-label="Criar esta tarefa"><i aria-hidden="true"></i></label>
      <div class="tde-corpo">
        <input class="tde-titulo" data-t="${i}" value="${e(t.titulo)}" aria-label="Título da tarefa">
        ${t.trecho ? `<q class="tde-trecho">${e(t.trecho)}</q>` : ''}
        <div class="tde-pe"><button type="button" class="tde-quando" data-q="${i}">${t.data ? e(curtoData(t.data) + (t.hora ? ' ' + t.hora : '')) : 'Sem data'}</button>${t.projeto ? `<small>@${e(t.projeto)}</small>` : ''}</div>
      </div></div>`).join('')}</div>
    <button class="botao menta grande" id="tde-criar"></button>
  </div>`);
  const criarB = el.querySelector('#tde-criar');
  const conferir = () => {
    const n = el.querySelectorAll('.tde-lista input:checked').length;
    criarB.disabled = !n;
    criarB.textContent = n ? (n === 1 ? 'Criar 1 tarefa' : `Criar ${n} tarefas`) : 'Marque o que vira tarefa';
  };
  el.querySelectorAll('.tde-lista input[type="checkbox"]').forEach((c) => (c.onchange = () => { c.closest('.tde-item').classList.toggle('marcada', c.checked); conferir(); }));
  el.querySelectorAll('.tde-quando').forEach((b) => {
    const i = Number(b.dataset.q);
    b.onclick = () => escolherData(quando[i] || {}, (sel) => {
      quando[i] = sel;
      b.textContent = sel.data ? curtoData(sel.data) + (sel.hora ? ' ' + sel.hora : '') : 'Sem data';
    });
  });
  let seguiu = false;
  const seguir = () => { if (!seguiu) { seguiu = true; fim(); } };
  abrirCheia(el, seguir);
  el.querySelector('#tde-agora-nao').onclick = () => fecharCamada();
  criarB.onclick = () => {
    const marcadas = [...el.querySelectorAll('.tde-lista input:checked')].map((c) => Number(c.dataset.i));
    marcadas.forEach((i) => {
      const t = lista[i];
      const titulo = (el.querySelector(`[data-t="${i}"]`).value || '').trim() || t.titulo;
      const q = quando[i];
      // Título mudado à mão: a frase da IA não vale mais. Data: a escolhida na folha, ou a da fala.
      criarDaFala({ ...t, titulo, notas: t.notas || (t.trecho ? 'Você disse na entrevista: “' + t.trecho + '”' : null), frase: titulo === t.titulo ? t.frase : '', data: q ? q.data || null : null, hora: q ? q.hora || null : null, repetir: q ? q.repetir || null : null }, null, k);
    });
    fecharCamada();
    avisar(marcadas.length === 1 ? 'Tarefa criada.' : `${marcadas.length} tarefas criadas.`);
  };
  conferir();
}
window.tarefasDaEntrevista = tarefasDaEntrevista;
window.mostrarTarefasDaEntrevista = mostrarTarefasDaEntrevista;

// ================= JOURNAL (estilo Keep) =================
let filtro = 'tudo', filtroEspaco = null, busca = '';
function itensJournal() {
  const out = [];
  for (const [k, d] of Object.entries(dados.dias || {})) {
    const resp = (d.entrevista && d.entrevista.respostas) || [];
    const temEnt = resp.some(Boolean), tw = (d.tweet || '').trim();
    if (!temEnt && !tw) continue;
    out.push({ id: 'dia-' + k, tipo: temEnt ? 'entrevista' : 'tweet', espaco: 'journal', data: k, dia: k,
      titulo: tw || `Entrevista de ${k.slice(8)}/${k.slice(5, 7)}`, texto: temEnt ? resp.filter(Boolean).join(' ') : '',
      foto: (d.ilustracao && d.ilustracao.foto) || null, t: d.t || 0 });
  }
  for (const m of dados.memorias || []) {
    if (!(m.respostas || []).some(Boolean)) continue;
    out.push({ id: 'mem-' + m.titulo + '|' + m.data, tipo: 'entrevista', memoria: m, espaco: 'journal', data: m.data, titulo: m.titulo, texto: m.respostas.filter(Boolean).join(' '), t: m.t || 0 });
  }
  for (const n of dados.notas || []) {
    if (n.apagada) continue;
    out.push({ id: 'nota-' + n.id, tipo: 'nota', nota: n, espaco: n.espaco || 'journal', data: n.data, titulo: n.titulo || '', texto: n.texto || '', foto: n.foto, t: n.t || 0 });
  }
  return out.sort((a, b) => (b.data || '').localeCompare(a.data || '') || b.t - a.t);
}
// Todas as fotos que nascem no celular, para a galeria do Journal: a ilustração/foto de cada item e as outras imagens de cada dia.
// Cada uma leva o item que abre ao tocar em "Abrir a página" (o dia só aparece como item se tem entrevista ou tweet).
function fotosJournal() {
  const itens = itensJournal();
  const porId = new Map(itens.map((it) => [it.id, it]));
  const out = [], vistos = new Set();
  const somar = (caminho, data, it, titulo, espaco, t) => { if (!caminho || vistos.has(caminho)) return; vistos.add(caminho); out.push({ caminho, data: data || '', it: it || null, titulo: titulo || '', espaco: espaco || 'journal', t: t || 0 }); };
  for (const it of itens) if (it.foto) somar(it.foto, it.data, it, it.titulo, it.espaco, it.t);
  for (const [k, d] of Object.entries(dados.dias || {})) {
    const it = porId.get('dia-' + k) || null;
    for (const x of (d.imagens || [])) if (x && x.foto) somar(x.foto, k, it, it ? it.titulo : `Fotos de ${k.slice(8)}/${k.slice(5, 7)}`, 'journal', x.t || d.t);
  }
  return out;
}
const ROTULO_TIPO = { entrevista: `<span class="tipo violeta">${mic(13)} Entrevista</span>`, tweet: '<span class="tipo violeta">Tweet do dia</span>', nota: '<span class="tipo">Nota</span>' };
const NOME_TIPO = { entrevista: 'Entrevista', tweet: 'Tweet do dia', nota: 'Nota' };
const dataBonita = (k) => { if (!k) return ''; const d = deChave(k); return `${d.getDate()} ${MES3[d.getMonth()]} ${d.getFullYear()}`; }; // o ano aparece sempre (pedido do JV, 14/11)

function cartao(it) {
  const esp = espaco(it.espaco);
  const c = h(`<button class="cartao-j">
    ${it.foto ? '<span class="foto carregando"><img alt="" loading="lazy"></span>' : ''}
    <span class="cj-corpo">${ROTULO_TIPO[it.tipo]}${it.titulo ? `<b>${e(it.titulo)}</b>` : ''}${it.texto ? `<span class="trecho">${e(it.texto.slice(0, 220))}</span>` : ''}
    <span class="cj-pe"><i class="ponto-esp" style="background:${esp.cor}"></i>${e(dataBonita(it.data))}</span></span>
  </button>`);
  if (it.foto) carregarFoto(it.foto, c.querySelector('img'));
  c.onclick = () => abrirItem(it);
  return c;
}

let maisJournal = null;
// Atalho "Entrevista de hoje" (o de cima da aba Journal): o mesmo texto de sempre.
function atalhoEntrevista() {
  const ent = lerDia(hoje()).entrevista;
  const feita = !!(ent && ent.respostas.some(Boolean));
  $('jor-entrevista').innerHTML = `${ICONE_MIC}<span><b>Entrevista de hoje</b> · ${feita ? 'feita' : 'ainda não feita'}</span><b>›</b>`;
  $('jor-entrevista').classList.toggle('feita', feita);
}
function renderJournal() {
  // Com a aba nova (journal-pc.js) carregada, é ela que desenha. Se não carregar, o Journal de antes continua aqui embaixo.
  if (window.JJ_JOR && window.JJ_JOR.ativo) { window.JJ_JOR.render(); return; }
  const mural = $('jor-mural');
  if (!mural) return;
  $('jor-filtros').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.f === filtro)));
  const espBox = $('jor-espacos');
  espBox.innerHTML = '';
  ESPACOS.forEach((s) => {
    const b = h(`<button class="espaco-chip" aria-pressed="${filtroEspaco === s.id}" style="--cor:${s.cor}"><i>${s.letra}</i>${e(s.nome)}</button>`);
    b.onclick = () => { filtroEspaco = filtroEspaco === s.id ? null : s.id; renderJournal(); };
    espBox.appendChild(b);
  });
  const ent = lerDia(hoje()).entrevista;
  const feita = !!(ent && ent.respostas.some(Boolean));
  $('jor-entrevista').innerHTML = `${ICONE_MIC}<span><b>Entrevista de hoje</b> · ${feita ? 'feita' : 'ainda não feita'}</span><b>›</b>`;
  $('jor-entrevista').classList.toggle('feita', feita);

  const q = busca.trim().toLocaleLowerCase('pt-BR');
  const itens = itensJournal().filter((it) => (filtro === 'tudo' || (filtro === 'entrevistas' ? it.tipo !== 'nota' : filtro === 'notas' ? it.tipo === 'nota' : !!it.foto))
    && (!filtroEspaco || it.espaco === filtroEspaco)
    && (!q || (it.titulo + ' ' + it.texto).toLocaleLowerCase('pt-BR').includes(q)));
  mural.innerHTML = '';
  if (!itens.length) {
    mural.appendChild(vazio(q ? 'Nada com essa busca.' : filtro === 'galeria' ? 'Nenhuma nota com foto ainda.' : 'Nada aqui ainda. Faça a entrevista ou toque em + Nota.'));
    return;
  }
  // Duas colunas de alturas diferentes: cada cartão vai para a coluna mais baixa (pela altura estimada).
  const cols = [h('<div class="mural-col"></div>'), h('<div class="mural-col"></div>')];
  const alturas = [0, 0];
  cols.forEach((c) => mural.appendChild(c));
  let i = 0;
  const POR_VEZ = 40;
  const mais = () => {
    for (const fim = Math.min(itens.length, i + POR_VEZ); i < fim; i++) {
      const it = itens[i];
      const alt = (it.foto ? 150 : 0) + 60 + Math.min(220, it.texto.length) * 0.5 + (it.titulo.length > 28 ? 22 : 0);
      const c = alturas[0] <= alturas[1] ? 0 : 1;
      cols[c].appendChild(cartao(it)); alturas[c] += alt;
    }
    if (i < itens.length) {
      const s = h('<div class="sentinela"></div>');
      mural.appendChild(s);
      maisJournal?.disconnect();
      maisJournal = new IntersectionObserver((v) => { if (v[0].isIntersecting) { maisJournal.disconnect(); s.remove(); mais(); } }, { rootMargin: '600px' });
      maisJournal.observe(s);
    }
  };
  mais();
}
$('jor-filtros').querySelectorAll('button').forEach((b) => (b.onclick = () => { filtro = b.dataset.f; renderJournal(); }));
$('jor-lupa').onclick = () => { const i = $('jor-busca'); i.hidden = !i.hidden; if (!i.hidden) i.focus(); else { busca = ''; i.value = ''; renderJournal(); } };
$('jor-busca').oninput = (ev) => { busca = ev.target.value; renderJournal(); };
$('jor-entrevista').onclick = () => abrirEntrevistaDeHoje();
$('jor-nova').onclick = () => abrirNovaNota();

// Entrevista começada antes das 4h: quase sempre é sobre o dia anterior (bug de 23/10). Pergunta o dia,
// com "Ontem" primeiro. Depois das 4h, segue direto com hoje.
function escolherDiaDaEntrevista(aoEscolher) {
  if (new Date().getHours() >= 4) { aoEscolher(hoje()); return; }
  const ontem = somaDias(hoje(), -1);
  const el = h(`<div class="menu-folha escolher-dia">
    <p class="folha-pergunta">Esta entrevista é sobre qual dia?</p>
    <button class="botao menta grande" data-d="${ontem}">Ontem, ${e(diaCurto(ontem))}</button>
    <button class="botao cinza grande" data-d="${hoje()}">Hoje, ${e(diaCurto(hoje()))}</button>
  </div>`);
  el.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => fecharCamada().then(() => aoEscolher(b.dataset.d))));
  abrirFolha(el);
}
window.escolherDiaDaEntrevista = escolherDiaDaEntrevista;

function abrirEntrevistaDeHoje() {
  escolherDiaDaEntrevista((k) => {
    atual = k;
    history.pushState({ tela: 'entrevista' }, '');
    irPara('entrevista');
    iniciarEnt('dia');
  });
}

// ---------- nota aberta (leitura limpa; editar e trocar foto embaixo) ----------
function abrirItem(it) {
  const esp = espaco(it.espaco);
  let corpo = '';
  if (it.tipo === 'nota') corpo = (it.texto || '').split('\n').filter((l) => l.trim()).map((l) => `<p>${e(l)}</p>`).join('');
  else if (it.memoria || it.dia) {
    const entr = it.memoria || lerDia(it.dia).entrevista;
    const temas = ENTREVISTAS[(entr && entr.modo) || 'dia'];
    corpo = entr ? entr.respostas.map((r, i) => (r ? `<h3>${e(temas[i] ? temas[i].tema : 'Parte ' + (i + 1))}</h3><p>${e(r)}</p>` : '')).join('') : '';
    if (!corpo && it.dia) corpo = `<p>${e(lerDia(it.dia).tweet || '')}</p>`;
  }
  const d = it.data ? deChave(it.data) : null;
  const hora = it.nota && it.nota.criada ? new Date(it.nota.criada).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
  const quando = d ? d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== deChave(hoje()).getFullYear() ? { year: 'numeric' } : {}) }).replace('-feira', '') : '';
  const ehNota = it.tipo === 'nota';
  // Áudio original da entrevista/memória (audio.js): barra "Ouvir a gravação" com o texto de tempos andando junto.
  const entrAudio = it.memoria || (it.dia ? lerDia(it.dia).entrevista : null);
  const audiosDoItem = window.JJAudio && entrAudio ? window.JJAudio.audiosDe(entrAudio) : [];
  // dia só com tweet (entrevista vazia) também se apaga: era o caso em que o JV não achava o botão
  const ehEntDia = (it.tipo === 'entrevista' || it.tipo === 'tweet') && !!it.dia && !it.memoria;
  const outras = it.dia ? (lerDia(it.dia).imagens || []) : [];
  const rotuloApagar = ehEntDia ? 'Apagar esta entrevista' : it.memoria ? 'Apagar esta memória' : 'Apagar esta nota';
  const el = h(`<article class="nota-aberta">
    <div class="na-barra">
      <button class="icone-b" data-a="voltar" aria-label="Voltar">‹</button><span></span>
      <button class="icone-b apagado" data-a="editar" aria-label="Editar">✎</button>
      ${ehNota || ehEntDia || it.memoria ? `<button class="icone-b na-lixo" data-a="apagar-item" aria-label="${rotuloApagar}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg></button><button class="icone-b" data-a="mais" aria-label="Mais opções">⋯</button>` : ''}
    </div>
    ${it.foto ? '<div class="na-foto"><img alt=""></div>' : ''}
    ${outras.length ? `<div class="na-outras faixa-rola" aria-label="Outras imagens do dia">${outras.map((x, i) => `<button class="na-mini" data-i="${i}" aria-label="Imagem ${i + 2}"><img alt=""></button>`).join('')}</div>` : ''}
    <div class="na-corpo">
      <p class="na-tipo"><i style="background:${esp.cor}"></i>${NOME_TIPO[it.tipo]} · ${e(esp.nome)}</p>
      <h1>${e(it.titulo || 'Sem título')}</h1>
      <p class="na-data">${e(quando)}${hora ? ' · ' + hora : ''}</p>
      ${audiosDoItem.length ? '<div class="na-audio"></div>' : (entrAudio && !entrAudio.apagada && window.JJAudio && chaveGroq() ? '<div class="na-juntar"><button class="link" data-a="juntar">Juntar a gravação</button><p class="meta" role="status" hidden></p><input type="file" accept="audio/*,video/mp4" hidden></div>' : '')}
      <div class="na-texto">${corpo}</div>
      ${ehNota || ehEntDia || it.memoria ? `<button class="botao contorno-coral na-apagar" data-a="apagar-item"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg> ${rotuloApagar}</button>` : ''}
    </div>
    <div class="na-pe">
      <span>Edição longa no PC</span>
      ${ehNota ? `<button class="botao cinza" data-a="foto">${it.foto ? 'Trocar foto' : 'Pôr foto'}</button>` : ''}
      ${it.tipo === 'entrevista' && it.dia ? `<button class="botao cinza" data-a="ilustrar">${it.foto ? 'Trocar ilustração' : 'Criar ilustração'}</button><button class="botao cinza" data-a="foto-dia">Pôr foto</button>` : ''}
      <button class="botao menta" data-a="editar">Editar</button>
    </div>
  </article>`);
  if (it.foto) carregarFoto(it.foto, el.querySelector('.na-foto img'));
  el.querySelector('[data-a="voltar"]').onclick = fecharCamada;
  el.querySelectorAll('[data-a="editar"]').forEach((bt) => (bt.onclick = () => {
    fecharCamada().then(() => {
      if (it.tipo === 'nota') editarNota(it.nota);
      else if (it.memoria) { history.pushState({ tela: 'entrevista' }, ''); irPara('entrevista'); ent = { ...it.memoria, passo: 0 }; mostrarEnt('ent-passo'); renderPasso(); }
      else if (it.tipo === 'entrevista') { atual = it.dia; history.pushState({ tela: 'entrevista' }, ''); irPara('entrevista'); iniciarEnt('dia'); }
      else { atual = it.dia; irPara('habitos'); setTimeout(() => $('tweet').focus(), 80); }
    });
  }));
  const ilustrarB = el.querySelector('[data-a="ilustrar"]');
  if (ilustrarB) ilustrarB.onclick = () => fecharCamada().then(() => abrirIlustracao(it.dia));
  const fotoB = el.querySelector('[data-a="foto"]');
  if (fotoB) fotoB.onclick = () => escolherFoto('galeria', async (blob) => { await guardarFotoDaNota(it.nota, blob); fecharCamada(); renderJournal(); });
  // Imagens do dia: "Pôr foto" vira a principal (a anterior passa para as outras); tocar numa das outras
  // deixa trocar a principal ou tirar a imagem do dia.
  const reabrir = async () => {
    await fecharCamada();
    renderJournal(); renderInicio();
    const novo = itensJournal().find((x) => x.id === it.id);
    if (novo) abrirItem(novo);
  };
  const fotoDiaB = el.querySelector('[data-a="foto-dia"]');
  if (fotoDiaB) fotoDiaB.onclick = () => escolherFoto('galeria', async (blob) => { await guardarImagemDoDia(it.dia, blob); await reabrir(); });
  el.querySelectorAll('.na-mini').forEach((b) => {
    const i = Number(b.dataset.i);
    carregarFoto(outras[i].foto, b.querySelector('img'));
    b.onclick = () => {
      const menu = h('<div class="menu-folha"><button data-a="principal">Usar como principal</button><button class="coral" data-a="tirar">Tirar do dia</button></div>');
      menu.querySelector('[data-a="principal"]').onclick = async () => { await fecharCamada(); tornarPrincipal(it.dia, i); await reabrir(); };
      menu.querySelector('[data-a="tirar"]').onclick = async () => {
        await fecharCamada();
        const r = dia(it.dia), tirada = r.imagens[i];
        r.imagens = r.imagens.filter((_, j) => j !== i);
        salvar(); await reabrir();
        lanche('Imagem tirada do dia', () => { const x = dia(it.dia); x.imagens = [...(x.imagens || [])]; x.imagens.splice(i, 0, tirada); salvar(); renderJournal(); });
      };
      abrirFolha(menu);
    };
  });
  // Apagar direto (lixeira no topo e botão no fim do texto), sem passar pelo ⋯: o JV não achava. O lanche oferece Desfazer.
  el.querySelectorAll('[data-a="apagar-item"]').forEach((bt) => (bt.onclick = async () => {
    await fecharCamada();
    if (ehEntDia) apagarEntrevistaDoDia(it.dia);
    else if (it.memoria) apagarMemoria(it.memoria);
    else { const n = it.nota; mexerNota(n.id, (x) => { x.apagada = true; }); lanche('Nota apagada', () => mexerNota(n.id, (x) => { x.apagada = false; })); }
  }));
  const maisB = el.querySelector('[data-a="mais"]');
  if (maisB && ehEntDia) maisB.onclick = () => {
    const menu = h('<div class="menu-folha"><button data-a="mudar-dia">Mudar o dia desta entrevista</button><button class="coral" data-a="apagar">Apagar entrevista</button></div>');
    menu.querySelector('[data-a="mudar-dia"]').onclick = async () => { await fecharCamada(); await fecharCamada(); escolherNovoDia(it.dia); };
    menu.querySelector('[data-a="apagar"]').onclick = async () => { await fecharCamada(); await fecharCamada(); apagarEntrevistaDoDia(it.dia); };
    abrirFolha(menu);
  };
  else if (maisB && it.memoria) maisB.onclick = () => {
    const menu = h('<div class="menu-folha"><button class="coral" data-a="apagar">Apagar memória</button></div>');
    menu.querySelector('[data-a="apagar"]').onclick = async () => { await fecharCamada(); await fecharCamada(); apagarMemoria(it.memoria); };
    abrirFolha(menu);
  };
  else if (maisB) maisB.onclick = () => {
    const menu = h('<div class="menu-folha"><button class="coral" data-a="apagar">Apagar nota</button></div>');
    menu.querySelector('[data-a="apagar"]').onclick = async () => {
      const n = it.nota;
      await fecharCamada(); await fecharCamada();
      mexerNota(n.id, (x) => { x.apagada = true; });
      lanche('Nota apagada', () => mexerNota(n.id, (x) => { x.apagada = false; }));
    };
    abrirFolha(menu);
  };
  // Memória ou entrevista que já existia sem áudio: junta um arquivo de áudio do celular. O texto NÃO muda; a transcrição
  // só serve para saber o tempo de cada frase.
  const juntarB = el.querySelector('[data-a="juntar"]');
  if (juntarB) {
    const arq = el.querySelector('.na-juntar input'), msg = el.querySelector('.na-juntar .meta');
    juntarB.onclick = () => arq.click();
    arq.onchange = async () => {
      const f = arq.files[0]; arq.value = '';
      if (!f) return;
      juntarB.hidden = true; msg.hidden = false; msg.textContent = 'Conferindo o som…';
      try {
        const res = await JJG.transcreverAudio(f, groqTexto, {
          sempreFatiar: true,
          aoProgresso: (fase, i, n) => { msg.textContent = fase === 'medindo' ? 'Conferindo o som…' : n > 1 ? `Transcrevendo parte ${i} de ${n}…` : 'Transcrevendo…'; },
        });
        msg.textContent = 'Guardando o áudio…';
        const rec = await window.JJAudio.guardarAudio({ blob: f, amostras: res.amostras, segmentos: res.segmentos, duracao: res.duracao });
        if (!rec) throw new Error('não consegui guardar o áudio');
        const alvo = it.memoria || lerDia(it.dia).entrevista;
        alvo.audios = [...(alvo.audios || []), rec]; alvo.t = Date.now();
        salvar();
        window.JJAudio.subirPendentes();
        await fecharCamada();
        renderJournal();
        const novo = itensJournal().find((x) => x.id === it.id);
        if (novo) abrirItem(novo);
        lanche('Gravação juntada. O texto continua o mesmo.');
      } catch (err) {
        juntarB.hidden = false;
        msg.textContent = err.message === 'limite' ? 'Passou do limite gratuito por agora. Tente em alguns minutos.' : err.message === 'chave' ? 'O Groq recusou a chave.' : 'Não consegui juntar a gravação (' + err.message + ').';
      }
    };
  }
  let player = null;
  const alvoAudio = el.querySelector('.na-audio');
  if (alvoAudio) {
    const temasA = ENTREVISTAS[(entrAudio && entrAudio.modo) || 'dia'] || [];
    player = window.JJAudio.montarPlayer(alvoAudio, audiosDoItem, {
      ui: { buscarLigacao },
      rotulo: (a, i) => (a.passo != null && temasA[a.passo] ? temasA[a.passo].tema : 'Gravação ' + (i + 1)),
      reduzirMovimento: matchMedia('(prefers-reduced-motion: reduce)').matches,
      foto: carregarFoto,
    });
  }
  abrirCheia(el, () => { if (player) player.parar(); });
}

// ---------- entrevista no dia errado: muda de dia ----------
// O dia de origem fica com uma entrevista vazia marcada `movidaPara` (juntar.js respeita a marca),
// senão a cópia do backup traria a entrevista de volta.
const temTexto = (x) => !!(x && (x.respostas || []).some((r) => r && String(r).trim()));
function escolherNovoDia(de) {
  const el = h(`<div class="menu-folha escolher-dia">
    <p class="folha-pergunta">Para qual dia vai esta entrevista?</p>
    <input class="campo" type="date" id="md-dia" value="${somaDias(de, -1)}" max="${hoje()}">
    <p class="meta" id="md-aviso"></p>
    <button class="botao menta grande" id="md-ok">Mover</button>
  </div>`);
  const campo = el.querySelector('#md-dia'), aviso = el.querySelector('#md-aviso'), okB = el.querySelector('#md-ok');
  const conferir = () => {
    const para = campo.value;
    okB.disabled = !para || para === de;
    const ja = para && lerDia(para).entrevista;
    aviso.textContent = temTexto(ja) ? `O dia ${diaCurto(para)} já tem uma entrevista: ela será trocada por esta.` : '';
    okB.textContent = temTexto(ja) ? 'Trocar e mover' : 'Mover';
  };
  campo.oninput = conferir; conferir();
  okB.onclick = () => fecharCamada().then(() => {
    const para = campo.value;
    const original = lerDia(de).entrevista;
    const antiga = lerDia(para).entrevista;
    dia(para).entrevista = { ...original, respostas: [...original.respostas], data: para, t: Date.now() };
    dia(para).h.journal = true;
    dia(de).entrevista = { modo: original.modo, data: de, respostas: [], movidaPara: para, t: Date.now() };
    // Entrevista desse dia ainda aberta na tela (bug de 24/10): o que for gravado nela vai para o dia novo.
    if (ent && ent.modo === 'dia' && ent.data === de) ent = { ...ent, data: para, respostas: [...original.respostas] };
    salvar(); renderTudo(); renderJournal(); renderInicio();
    lanche(`Entrevista movida para ${diaCurto(para)}`, () => {
      dia(de).entrevista = { ...original, respostas: [...original.respostas], t: Date.now() };
      if (ent && ent.modo === 'dia' && ent.data === para) ent = { ...ent, data: de };
      if (antiga) dia(para).entrevista = { ...antiga, t: Date.now() }; else delete dia(para).entrevista;
      salvar(); renderTudo(); renderJournal(); renderInicio();
    });
  });
  abrirFolha(el);
}

// ---------- notas: criar, editar, foto ----------
function mexerNota(id, fn) {
  const n = (dados.notas || []).find((x) => x.id === id);
  if (!n) return;
  fn(n); n.t = Date.now();
  salvar(); renderJournal(); renderInicio();
}
function abrirNovaNota() {
  let esp = filtroEspaco || 'journal';
  const el = h(`<div class="nova-nota">
    <h2 class="secao">Em qual espaço</h2>
    <div class="faixa-rola" id="nn-espacos"></div>
    <div class="nn-opcoes">
      <button data-a="escrever"><i class="nn-ic menta"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg></i>Escrever</button>
      <button data-a="foto"><i class="nn-ic coral"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg></i>Foto</button>
      <button data-a="ditar"><i class="nn-ic violeta">${ICONE_MIC}</i>Ditar</button>
    </div>
    <div class="nn-foto" hidden><button class="botao contorno" data-a="camera">Câmera</button><button class="botao contorno" data-a="galeria">Galeria</button></div>
  </div>`);
  const renderEsp = () => {
    const box = el.querySelector('#nn-espacos'); box.innerHTML = '';
    ESPACOS.forEach((s) => {
      const b = h(`<button class="espaco-chip" aria-pressed="${esp === s.id}" style="--cor:${s.cor}"><i>${s.letra}</i>${e(s.nome)}</button>`);
      b.onclick = () => { esp = s.id; renderEsp(); };
      box.appendChild(b);
    });
  };
  renderEsp();
  el.querySelector('[data-a="escrever"]').onclick = () => fecharCamada().then(() => editarNota({ espaco: esp }));
  el.querySelector('[data-a="foto"]').onclick = () => { el.querySelector('.nn-foto').hidden = false; };
  const comFoto = (modo) => escolherFoto(modo, (blob) => fecharCamada().then(() => editarNota({ espaco: esp }, blob)));
  el.querySelector('[data-a="camera"]').onclick = () => comFoto('camera');
  el.querySelector('[data-a="galeria"]').onclick = () => comFoto('galeria');
  el.querySelector('[data-a="ditar"]').onclick = () => {
    fecharCamada().then(() => editarNota({ espaco: esp }, null, true));
  };
  abrirFolha(el);
}
function editarNota(n, fotoNova = null, comecarDitando = false) {
  const nova = !n.id;
  const el = h(`<div class="editor-nota">
    <div class="en-barra">
      <button class="link apagado" data-a="cancelar">Cancelar</button>
      <label class="en-espaco"><select data-a="espaco" aria-label="Espaço">${ESPACOS.map((s) => `<option value="${s.id}"${s.id === (n.espaco || 'journal') ? ' selected' : ''}>${e(s.nome)}</option>`).join('')}</select> ▾</label>
      <button class="link forte" data-a="salvar">Salvar</button>
    </div>
    <div class="na-foto" hidden><img alt=""></div>
    <input class="en-titulo" placeholder="Título" value="${e(n.titulo || '')}">
    <textarea class="en-texto" rows="10" placeholder="Escreva aqui…">${e(n.texto || '')}</textarea>
    <div class="en-pe">
      <div class="en-ferramentas">
        <button class="redondo cinza" data-a="camera" aria-label="Foto">${ICONE_CAMERA}</button>
        <button class="redondo violeta" data-a="ditar" aria-label="Ditar">${ICONE_MIC}</button>
      </div>
      <div class="painel-ditado" hidden>
        <div class="onda" aria-hidden="true"></div>
        <p class="dit-estado">Ouvindo… <b class="dit-relogio">0:00</b></p>
        <p class="aviso-mudo" role="alert" hidden></p>
        <div class="dit-botoes">
          <button class="redondo cinza" data-a="camera" aria-label="Foto">${ICONE_CAMERA}</button>
          <button class="parar" data-a="parar" aria-label="Parar"><i></i></button>
          <button class="redondo cinza aa" data-a="teclado" aria-label="Parar e escrever">Aa</button>
        </div>
        <p class="dit-dica">toque no quadrado para parar</p>
      </div>
      <div class="en-foto-opcoes" hidden><button class="botao contorno" data-a="foto-camera">Câmera</button><button class="botao contorno" data-a="foto-galeria">Galeria</button></div>
    </div>
  </div>`);
  const img = el.querySelector('.na-foto img'), texto = el.querySelector('.en-texto');
  const mostrarFoto = (blob) => { fotoNova = blob; img.src = URL.createObjectURL(blob); el.querySelector('.na-foto').hidden = false; };
  if (fotoNova) mostrarFoto(fotoNova);
  else if (n.foto) { el.querySelector('.na-foto').hidden = false; carregarFoto(n.foto, img); }
  let ditado = null;
  el.querySelector('[data-a="cancelar"]').onclick = fecharCamada;
  el.querySelectorAll('[data-a="camera"]').forEach((b) => (b.onclick = () => { el.querySelector('.en-foto-opcoes').hidden = false; }));
  el.querySelector('[data-a="foto-camera"]').onclick = () => escolherFoto('camera', mostrarFoto);
  el.querySelector('[data-a="foto-galeria"]').onclick = () => escolherFoto('galeria', mostrarFoto);
  el.querySelector('[data-a="ditar"]').onclick = () => { ditado = ditarNaNota(el, texto); };
  el.querySelector('[data-a="parar"]').onclick = () => ditado && ditado.parar();
  el.querySelector('[data-a="teclado"]').onclick = () => { if (ditado) ditado.escrever(); else texto.focus(); };
  el.querySelector('[data-a="salvar"]').onclick = async () => {
    if (ditado && ditado.ouvindo()) { avisar('Pare o ditado primeiro (quadrado).'); return; }
    const titulo = el.querySelector('.en-titulo').value.trim(), corpo = texto.value.trim();
    if (!titulo && !corpo && !fotoNova && !n.foto) { fecharCamada(); return; }
    const esp = el.querySelector('[data-a="espaco"]').value;
    let nota = n;
    if (nova) {
      nota = { id: novoId(), espaco: esp, titulo, texto: corpo, foto: null, data: hoje(), criada: Date.now(), t: Date.now() };
      dados.notas = [...(dados.notas || []), nota];
    } else Object.assign(nota, { espaco: esp, titulo, texto: corpo, t: Date.now() });
    if (fotoNova) await guardarFotoDaNota(nota, fotoNova, true);
    salvar();
    fecharCamada();
    renderJournal(); renderInicio();
    avisar(nova ? 'Nota guardada. Ela vai também para o PC.' : 'Nota salva.');
  };
  abrirCheia(el, () => ditado && ditado.cancelar());
  if (comecarDitando) ditado = ditarNaNota(el, texto);
  else if (nova && !n.texto && !fotoNova) setTimeout(() => texto.focus(), 80);
}

// Ditado dentro do editor: o painel de baixo mostra o som que chega (e avisa se ficar mudo);
// ao parar, o áudio vai para o serviço do Journal e o texto entra no fim da nota.
function ditarNaNota(el, texto) {
  const painel = el.querySelector('.painel-ditado'), ferr = el.querySelector('.en-ferramentas');
  const estado = el.querySelector('.dit-estado'), dica = el.querySelector('.dit-dica');
  let rec = null, g = null, fluxo = null, cancelado = false, desligar = () => {}, relogio = null;
  let comecarNaLinha = false;   // botão "Aa": o texto vem e o cursor fica numa linha nova
  const fechar = () => { clearInterval(relogio); desligar(); fluxo && fluxo.getTracks().forEach((x) => x.stop()); painel.hidden = true; ferr.hidden = false; };
  (async () => {
    try { fluxo = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (err) { avisar('Microfone bloqueado. Segure o ícone do Journal na tela inicial › Informações do app › Permissões › Microfone › Permitir.'); return; }
    if (cancelado) { fluxo.getTracks().forEach((x) => x.stop()); return; }
    const tipo = tipoAudio();
    // gravacao.js: tela acesa, aviso e áudio guardado em pedaços neste celular
    g = JJG.gravar(fluxo, { mimeType: tipo, origem: 'Nota ditada', avisoEm: painel.querySelector('.aviso-mudo') });
    rec = g.rec;
    painel.hidden = false; ferr.hidden = true; painel.classList.remove('pensando');
    el.querySelector('[data-a="parar"]').hidden = false;
    dica.textContent = 'toque no quadrado para parar';
    desligar = window.medidorDeSom(fluxo, painel.querySelector('.onda'), painel.querySelector('.aviso-mudo'));
    const inicio = Date.now();
    const mostra = () => { const s = Math.floor((Date.now() - inicio) / 1000); estado.innerHTML = `Ouvindo… <b>${Math.floor(s / 60)}:${pad(s % 60)}</b>`; };
    mostra(); relogio = setInterval(mostra, 500);
    rec.onstop = async () => {
      clearInterval(relogio); desligar(); fluxo.getTracks().forEach((x) => x.stop());
      if (cancelado) return;
      painel.querySelector('.onda').hidden = false;
      painel.classList.add('pensando');
      el.querySelector('[data-a="parar"]').hidden = true;
      estado.textContent = 'Transcrevendo…'; dica.textContent = '';
      try {
        const r = await JJG.transcreverAudio(g.blob(), enviarParaTexto, {
          aoProgresso: (fase, i, n) => { estado.textContent = fase === 'medindo' ? 'Conferindo o som…' : n > 1 ? `Transcrevendo parte ${i} de ${n}…` : 'Transcrevendo…'; },
        });
        if (cancelado) return;
        const novo = (r.texto || '').trim();
        g.concluir('transcrita');
        if (!novo) avisar('Não veio texto dessa gravação. Confira o microfone e tente de novo.');
        else {
          // Cada trecho ditado entra numa linha nova. Nota vazia: entra sozinho, sem linha em branco antes.
          const antes = texto.value.replace(/\s+$/, '');
          texto.value = (antes ? antes + '\n' : '') + novo + (comecarNaLinha ? '\n' : '');
        }
        fechar();
        // "Aa" (parar e escrever): o cursor fica numa linha nova no fim, pronto para digitar.
        if (comecarNaLinha && novo) setTimeout(() => { texto.focus(); texto.setSelectionRange(texto.value.length, texto.value.length); }, 0);
      } catch (err) {
        painel.classList.remove('pensando');
        estado.textContent = err.message === 'sem-ligacao' ? 'Falta ligar o backup em Ajustes.' : 'Não consegui transcrever (' + err.message + ').';
        dica.textContent = '';
        setTimeout(fechar, 4000);
      }
    };
    g.comecar();
  })();
  return {
    parar: () => { if (rec && rec.state === 'recording') rec.stop(); },
    // "Aa": para o ditado e, quando o texto chegar, deixa uma linha nova no fim com o cursor nela.
    escrever: () => { comecarNaLinha = true; if (rec && rec.state === 'recording') rec.stop(); },
    cancelar: () => { cancelado = true; if (rec && rec.state === 'recording') rec.stop(); fechar(); if (g) g.cancelada(); },
    ouvindo: () => !!rec && rec.state === 'recording',
  };
}

// Foto: reduzida no celular (lado maior 1600 px), guardada aqui e enviada para o repositório privado
// (pasta fotos/), de onde o Journal do PC baixa. Sem internet, fica na fila e vai depois.
function escolherFoto(modo, aoEscolher) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*';
  // O atributo (e não a propriedade) é o que o navegador lê para abrir a câmera direto.
  if (modo === 'camera') inp.setAttribute('capture', 'environment');
  inp.onchange = async () => {
    const f = inp.files && inp.files[0];
    if (!f) return;
    try { aoEscolher(await reduzir(f, 1600)); } catch (err) { avisar('Não consegui abrir essa foto.'); }
  };
  inp.click();
}
async function reduzir(arquivo, lado) {
  const bmp = await createImageBitmap(arquivo);
  const k = Math.min(1, lado / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82));
}
const FOTOS = 'jj-fotos';
async function guardarNoCelular(caminho, blob) {
  try { const c = await caches.open(FOTOS); await c.put('/' + caminho, new Response(blob, { headers: { 'content-type': 'image/jpeg' } })); } catch (err) { /* sem cache: só envia */ }
}
async function guardarFotoDaNota(nota, blob, semSalvar = false) {
  const caminho = `fotos/${nota.id}-${Date.now().toString(36)}.jpg`;
  await guardarNoCelular(caminho, blob);
  nota.foto = caminho; nota.fotoPendente = true; nota.t = Date.now();
  if (!semSalvar) salvar();
  enviarFotosPendentes();
}
let enviandoFotos = false;
async function enviarFotosPendentes() {
  if (DEMO || enviandoFotos || !token()) return;
  enviandoFotos = true;
  try {
    // Notas com foto e dias com ilustração escolhida. Depois de subir, o carimbo t muda para o PC
    // trazer de novo a página, agora com a imagem.
    const pendentes = [
      ...(dados.notas || []).filter((x) => x.fotoPendente && x.foto).map((n) => ({ caminho: n.foto, nome: n.id, alvo: n, carimbo: n })),
      ...Object.entries(dados.dias || {}).filter(([, d]) => d.ilustracao && d.ilustracao.fotoPendente && d.ilustracao.foto)
        .map(([k, d]) => ({ caminho: d.ilustracao.foto, nome: 'ilustração ' + k, alvo: d.ilustracao, carimbo: d })),
      ...Object.entries(dados.dias || {}).flatMap(([k, d]) => (d.imagens || []).filter((x) => x && x.fotoPendente && x.foto)
        .map((x) => ({ caminho: x.foto, nome: 'imagem ' + k, alvo: x, carimbo: d }))),
    ];
    for (const x of pendentes) {
      const c = await caches.open(FOTOS);
      const r = await c.match('/' + x.caminho);
      if (!r) { x.alvo.fotoPendente = false; continue; }
      const b64 = await paraBase64(await r.blob());
      const url = REPO_DADOS.replace(/[^/]+$/, x.caminho);
      const p = await fetch(url, { method: 'PUT', headers: { Authorization: `Bearer ${token()}`, Accept: 'application/vnd.github+json' },
        body: JSON.stringify({ message: 'foto ' + x.nome, content: b64, branch: 'main' }) });
      if (p.ok || p.status === 422) { x.alvo.fotoPendente = false; x.carimbo.t = Date.now(); salvar(); }
    }
  } catch (err) { /* sem internet: tenta depois */ } finally { enviandoFotos = false; }
}
const urlsFotos = {};
async function carregarFoto(caminho, img) {
  try {
    if (!urlsFotos[caminho]) {
      const c = await caches.open(FOTOS);
      let r = await c.match('/' + caminho);
      if (!r && token()) {
        const g = await fetch(REPO_DADOS.replace(/[^/]+$/, caminho) + '?ref=main', { headers: { Authorization: `Bearer ${token()}`, Accept: 'application/vnd.github.raw+json' } });
        if (g.ok) { const b = await g.blob(); await c.put('/' + caminho, new Response(b, { headers: { 'content-type': 'image/jpeg' } })); r = await c.match('/' + caminho); }
      }
      if (!r) return;
      urlsFotos[caminho] = URL.createObjectURL(await r.blob());
    }
    img.src = urlsFotos[caminho];
    img.closest('.carregando')?.classList.remove('carregando');
  } catch (err) { /* fica sem a foto */ }
}

// ================= FOTOS DA GALERIA NA ENTREVISTA (2.98.0, app nativo casca 6) =================
// Entrevista do dia: as fotos do dia da entrevista (o dia de onde ela foi aberta). Memória: do início ao fim dela.
// As escolhidas para a nota viram imagens do dia (dia da foto, na memória) e marcam o segundo do áudio em que foram abertas.
async function adicionarImagemAoDia(k, blob) {
  const caminho = `fotos/galeria-${k}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}.jpg`;
  await guardarNoCelular(caminho, blob);
  const r = dia(k);
  const item = { foto: caminho, fotoPendente: true, t: Date.now() };
  if (!(r.ilustracao && r.ilustracao.foto)) r.ilustracao = item;
  else r.imagens = [...(r.imagens || []), item];
  return caminho;
}
let fotosAtivas = null;
async function fotosComecar(alvo, seg) {
  fotosAtivas = null;
  if (!window.JJFotos || !JJFotos.disponivel() || !alvo || lerLS('jj-fotos-na-gravacao', true) === false) return;
  const memoria = alvo.modo === 'memoria';
  const ini = memoria ? (alvo.inicio || '') : alvo.data;
  const fim = memoria ? (alvo.fim || ini) : alvo.data;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ini || '')) return;   // memória sem início: sem fotos
  const { de, ate } = JJFotos.periodo(ini, fim);
  const fotos = await JJFotos.listar(de, ate);
  if (!fotos || !fotos.length) return;
  const rotulo = memoria ? `de ${alvo.titulo}` : alvo.data === hoje() ? 'de hoje' : `de ${alvo.data.slice(8)}/${alvo.data.slice(5, 7)}`;
  fotosAtivas = { alvo, ctl: JJFotos.comecar({ fotos, rotulo, seg, viagem: ini !== fim }) };
}
// Fim da gravação: revisão, cópia das fotos da nota, lixo apagado com uma confirmação. Devolve os marcos [{foto, seg}].
async function fotosTerminar(duracao) {
  if (!fotosAtivas) return [];
  const { ctl, alvo } = fotosAtivas; fotosAtivas = null;
  const r = ctl.terminar();
  if (!r.nota.length && !r.lixo.length && !r.marcos.length) return [];
  const dec = await JJFotos.revisar({ ...r, duracao });
  const porId = new Map(r.fotos.map((f) => [f.id, f]));
  const caminhos = new Map();
  for (const id of dec.nota) {
    try {
      const b = await (await fetch(JJFotos.foto(id))).blob();
      const f = porId.get(id);
      const k = alvo.modo === 'memoria' && f ? chave(new Date(f.quando)) : alvo.data;
      caminhos.set(id, await adicionarImagemAoDia(k, b));
    } catch (err) { /* essa foto fica de fora */ }
  }
  if (caminhos.size) { salvar(); enviarFotosPendentes(); }
  let msg = caminhos.size ? `${caminhos.size} ${caminhos.size === 1 ? 'foto foi' : 'fotos foram'} para a nota.` : '';
  if (dec.lixo.length) {
    const apagou = dec.apagar ? await JJFotos.apagar(dec.lixo) : { ok: false };
    if (apagou.ok) msg += ` ${dec.lixo.length} apagada${dec.lixo.length === 1 ? '' : 's'} da galeria.`;
    else {
      // recusou (ou "Salvar sem apagar"): a lista fica guardada para revisar depois
      const pend = lerLS('jj-lixo-pendente', []);
      gravarLS('jj-lixo-pendente', [...new Set([...pend, ...dec.lixo])]);
      msg += ` A lista de lixo ficou guardada (${dec.lixo.length}).`;
    }
  }
  if (msg.trim()) avisar(msg.trim());
  return r.marcos.filter((m) => caminhos.has(m.id)).map((m) => ({ foto: caminhos.get(m.id), seg: m.seg }));
}
window.fotosNaGravacao = {
  comecar: (alvo, seg) => { fotosComecar(alvo, seg).catch((err) => console.warn('fotos:', err)); },
  terminar: (duracao) => fotosTerminar(duracao).catch((err) => { console.warn('fotos:', err); return []; }),
};

// ================= ILUSTRAÇÃO DO DIA =================
// Ao fim da entrevista (e pelo botão "Criar ilustração" do dia), o serviço do Journal lê a entrevista,
// escolhe a cena e desenha no estilo lápis (IA da Cloudflare). O JV confirma ou pede outra, dizendo o que
// mudar se quiser. A escolhida vira a foto do dia aqui e no calendário do Journal do PC.
const rascunhosIlustra = {}; // a última sugestão de cada dia, para não gastar outro desenho ao voltar
function entrevistaInteira(k) {
  const ent = lerDia(k).entrevista;
  const temas = ENTREVISTAS[(ent && ent.modo) || 'dia'] || [];
  return ((ent && ent.respostas) || []).map((x, i) => (x && String(x).trim() ? `${(temas[i] || {}).tema || 'Parte ' + (i + 1)}: ${String(x).trim()}` : '')).filter(Boolean).join('\n\n');
}
const base64ParaBlob = async (b64) => (await fetch('data:image/png;base64,' + b64)).blob();

// Imagens do dia: uma principal (`ilustracao`, vira a capa no PC) e as outras em `imagens`.
// Uma principal nova não apaga a anterior: ela passa para as outras.
async function guardarImagemDoDia(k, blob, cena = '') {
  const caminho = `fotos/ilustracao-${k}-${Date.now().toString(36)}.jpg`;
  await guardarNoCelular(caminho, blob);
  const r = dia(k);
  if (r.ilustracao && r.ilustracao.foto) r.imagens = [{ ...r.ilustracao }, ...(r.imagens || [])];
  r.ilustracao = { foto: caminho, fotoPendente: true, cena, t: Date.now() };
  salvar();
  enviarFotosPendentes();
}
function tornarPrincipal(k, i) {
  const r = dia(k);
  const x = (r.imagens || [])[i];
  if (!x) return;
  const resto = r.imagens.filter((_, j) => j !== i);
  r.imagens = r.ilustracao && r.ilustracao.foto ? [{ ...r.ilustracao }, ...resto] : resto;
  r.ilustracao = { ...x, t: Date.now() };
  salvar();
}

// Apagar a entrevista do dia: saem junto o tweet e as imagens. A entrevista vazia fica marcada `apagada`
// (o juntar.js respeita, senão a cópia do backup traria de volta; o PC manda a página para a Lixeira).
const CAMPOS_DA_ENTREVISTA = ['entrevista', 'tweet', 'tweetRascunho', 'ilustracao', 'imagens'];
function apagarEntrevistaDoDia(k) {
  const r = dia(k);
  const antes = JSON.parse(JSON.stringify(Object.fromEntries(CAMPOS_DA_ENTREVISTA.filter((c) => c in r).map((c) => [c, r[c]]))));
  CAMPOS_DA_ENTREVISTA.forEach((c) => delete r[c]);
  r.entrevista = { modo: 'dia', data: k, respostas: [], apagada: true, t: Date.now() };
  salvar(); renderTudo();
  lanche('Entrevista apagada', () => {
    const x = dia(k);
    CAMPOS_DA_ENTREVISTA.forEach((c) => delete x[c]);
    Object.assign(x, antes);
    salvar(); renderTudo();
  });
}
window.apagarEntrevistaDoDia = apagarEntrevistaDoDia;
function apagarMemoria(m) {
  const antes = [...(m.respostas || [])];
  Object.assign(m, { respostas: [], apagada: true, t: Date.now() });
  salvar(); renderTudo();
  lanche('Memória apagada', () => { m.respostas = antes; delete m.apagada; m.t = Date.now(); salvar(); renderTudo(); });
}

function abrirIlustracao(k) {
  const texto = entrevistaInteira(k);
  if (!texto) { lanche('Faça a entrevista do dia antes.'); return; }
  const d = deChave(k);
  const quando = d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).replace('-feira', '');
  const escolhida = (lerDia(k).ilustracao || {}).foto;
  // Rascunho do dia (só na memória): as ideias, as já mostradas e o último desenho, para não pedir de novo ao voltar.
  const rasc = rascunhosIlustra[k] || (rascunhosIlustra[k] = { ideias: null, mostradas: [], desenho: null, estado: 'ideias' });
  const el = h(`<article class="ilustra">
    <div class="na-barra"><button class="icone-b" data-a="atras" aria-label="Voltar">‹</button><span></span></div>
    <div class="il-corpo">
      <p class="il-data">${e(quando)}</p>
      <h1 class="il-titulo"></h1>
      <p class="il-sub"></p>

      <section data-e="ideias">
        <div class="il-ideias" role="list"></div>
        <label class="il-propria">Ou escreva a sua cena
          <input class="campo" maxlength="300" placeholder="ex.: meu pai escolhendo a picanha"></label>
        <div class="il-botoes">
          <button class="botao menta grande" data-a="propria" hidden>Desenhar a minha cena</button>
          <button class="botao cinza grande" data-a="mais">Outras 3 ideias</button>
        </div>
      </section>

      <section data-e="desenho" hidden>
        <div class="il-quadro"><img alt="" hidden>
          <svg class="il-lapis" viewBox="0 0 300 120" aria-hidden="true" preserveAspectRatio="none"><path d="M8 88 C 40 20, 70 110, 110 60 S 170 30, 200 74 S 255 100, 292 38"/><path d="M14 104 C 60 80, 100 118, 150 92 S 230 70, 288 102"/></svg>
          <p class="il-espera" role="status"></p></div>
        <p class="il-cena"></p>
        <label class="il-ajuste" hidden>O que mudar? <span>(opcional)</span>
          <input class="campo" maxlength="300" placeholder="ex.: só eu e meu pai, mais de longe"></label>
        <div class="il-botoes" hidden>
          <button class="botao menta grande" data-a="usar">Usar esta</button>
          <button class="botao cinza grande" data-a="outra">Fazer outra</button>
          <button class="link il-voltar-ideias" data-a="ideias">Voltar às ideias</button>
        </div>
      </section>

      <section data-e="instrucoes" hidden>
        <label class="il-instr">Como escolher a cena
          <textarea class="il-instr-escolha" rows="8" maxlength="4000"></textarea></label>
        <label class="il-instr">Estilo do desenho <span>(em inglês: o desenhista entende melhor)</span>
          <textarea class="il-instr-estilo" rows="8" maxlength="4000" lang="en"></textarea></label>
        <p class="il-instr-msg meta" role="status"></p>
        <div class="il-botoes">
          <button class="botao menta grande" data-a="salvar-instr">Salvar</button>
          <button class="botao cinza grande" data-a="padrao-instr">Voltar ao padrão</button>
        </div>
      </section>

      <div class="il-rodape">
        <button class="link il-galeria" data-a="galeria">Usar uma foto da galeria</button>
        <button class="link il-agora-nao" data-a="fechar">${escolhida ? 'Manter a que eu já tinha' : 'Agora não'}</button>
        <button class="link il-ver-instr" data-a="instr">Ver as instruções da IA</button>
      </div>
    </div>
  </article>`);
  const $e = (s) => el.querySelector(s);
  const secao = (n) => $e(`[data-e="${n}"]`);
  const quadro = $e('.il-quadro'), img = $e('.il-quadro img'), espera = $e('.il-espera'), cena = $e('.il-cena');
  const ajuste = $e('.il-ajuste input'), propria = $e('.il-propria input');
  const botoesDesenho = $e('[data-e="desenho"] .il-botoes');
  const lista = $e('.il-ideias');
  const TITULOS = {
    ideias: ['O que eu desenharia', 'Escolha uma ideia. Só desenho depois do seu toque.'],
    desenho: ['Ilustração do dia', ''],
    instrucoes: ['Instruções da IA', 'Mude como a IA escolhe a cena e o estilo do desenho. Vale para os próximos desenhos.'],
  };
  let ocupado = false, voltarPara = 'ideias';

  const ir = (estado) => {
    if (estado !== 'instrucoes') rasc.estado = estado;
    for (const s of ['ideias', 'desenho', 'instrucoes']) secao(s).hidden = s !== estado;
    $e('.il-titulo').textContent = TITULOS[estado][0];
    $e('.il-sub').textContent = TITULOS[estado][1]; $e('.il-sub').hidden = !TITULOS[estado][1];
    $e('.il-ver-instr').hidden = estado === 'instrucoes';
    $e('.il-galeria').hidden = estado === 'instrucoes';
    $e('.il-agora-nao').hidden = estado === 'instrucoes';
    $e('.il-corpo').scrollIntoView({ block: 'start' });
  };
  const erroBonito = (err) => {
    const msg = String(err.message || err);
    return COTA_ACABOU.test(msg) ? 'Os desenhos grátis de hoje acabaram. Tente de novo amanhã.'
      : msg === 'sem-ligacao' || err instanceof TypeError ? 'Sem conexão com o serviço do Journal. Tente quando tiver internet.'
      : 'Não consegui agora (' + msg + ').';
  };

  // ----- ideias -----
  const desenharIdeias = (ideias) => {
    lista.innerHTML = '';
    ideias.forEach((ideia, i) => {
      const b = h(`<button class="il-ideia" role="listitem" style="--i:${i}"><span class="il-num" aria-hidden="true">${i + 1}</span><span class="il-ideia-txt"></span><span class="il-toque">Toque para desenhar</span></button>`);
      b.querySelector('.il-ideia-txt').textContent = ideia.cena;
      b.onclick = () => desenhar({ cena: ideia.cena, cenaEn: ideia.cenaEn });
      lista.appendChild(b);
    });
  };
  const esqueletos = () => {
    lista.innerHTML = [0, 1, 2].map((i) => `<div class="il-ideia esqueleto" style="--i:${i}" aria-hidden="true"><span class="il-num">${i + 1}</span><span class="il-linha"></span></div>`).join('');
  };
  const pedirIdeias = async () => {
    if (ocupado) return;
    ocupado = true;
    esqueletos();
    $e('.il-sub').textContent = 'Lendo o seu dia para pensar em três cenas…';
    $e('[data-a="mais"]').disabled = true;
    try {
      const r = await nuvem('/ilustracao/ideias', { texto, anteriores: rasc.mostradas.slice(-9), pessoas: await fotosDasPessoas() });
      rasc.ideias = r.ideias;
      r.ideias.forEach((i) => rasc.mostradas.push(i.cena));
      desenharIdeias(r.ideias);
      $e('.il-sub').textContent = TITULOS.ideias[1];
    } catch (err) {
      lista.innerHTML = '';
      const p = h('<p class="il-erro" role="alert"></p>'); p.textContent = erroBonito(err); lista.appendChild(p);
      $e('.il-sub').textContent = '';
    } finally { ocupado = false; $e('[data-a="mais"]').disabled = false; }
  };

  // 2.105.0: rostos de verdade. As fotos de "Como a pessoa é" (o JV e quem a entrevista cita; só adultos, até 4)
  // vão de exemplo para o desenho (só para a Cloudflare). Calculado uma vez por ilustração.
  let pessoasDaIlustracao = null;
  const fotosDasPessoas = async () => {
    if (!pessoasDaIlustracao) pessoasDaIlustracao = await Promise.resolve(window.JJ_PC?.pessoasComFoto?.(texto) || []).catch(() => []);
    return pessoasDaIlustracao;
  };

  // ----- desenho -----
  const mostrar = (r) => {
    rasc.desenho = r;
    img.src = 'data:image/png;base64,' + r.imagem; img.hidden = false;
    espera.textContent = ''; espera.hidden = true;
    quadro.classList.remove('desenhando');
    cena.textContent = r.cena || '';
    $e('.il-ajuste').hidden = false; botoesDesenho.hidden = false;
    botoesDesenho.querySelectorAll('.botao').forEach((b) => (b.hidden = false));
  };
  // pedido: { cena, cenaEn } (uma ideia pronta) ou { ajuste } (a IA refaz a escolha com o pedido do JV)
  const desenhar = async (pedido) => {
    if (ocupado) return;
    ocupado = true;
    ir('desenho');
    const refazendo = !!rasc.desenho && pedido.refazer;
    quadro.classList.add('desenhando');
    if (!refazendo) { img.hidden = true; img.removeAttribute('src'); cena.textContent = pedido.cena || ''; $e('.il-ajuste').hidden = true; botoesDesenho.hidden = true; rasc.desenho = null; }
    espera.hidden = false; espera.textContent = refazendo ? 'Desenhando outra versão…' : 'Desenhando… (uns 5 segundos)';
    botoesDesenho.querySelectorAll('button').forEach((b) => (b.disabled = true));
    try {
      const corpo = pedido.cenaEn ? { cena: pedido.cena, cenaEn: pedido.cenaEn }
        : { texto, ajuste: pedido.ajuste || '', cenaAnterior: pedido.cenaAnterior || '' };
      corpo.pessoas = await fotosDasPessoas();
      const r = await nuvem('/ilustracao-do-dia', corpo);
      mostrar({ ...r, ideia: pedido.cenaEn ? { cena: pedido.cena, cenaEn: pedido.cenaEn } : { cena: r.cena, cenaEn: r.cenaEn } });
      ajuste.value = '';
    } catch (err) {
      espera.textContent = erroBonito(err);
      if (rasc.desenho) { img.hidden = false; botoesDesenho.hidden = false; $e('.il-ajuste').hidden = false; }
      else { botoesDesenho.hidden = false; botoesDesenho.querySelectorAll('.botao').forEach((b) => (b.hidden = true)); }   // sem desenho ainda: só "Voltar às ideias"
      quadro.classList.remove('desenhando');
    } finally {
      ocupado = false;
      botoesDesenho.querySelectorAll('button').forEach((b) => (b.disabled = false));
    }
  };

  // ----- instruções da IA -----
  const carregarInstrucoes = async () => {
    const msg = $e('.il-instr-msg');
    msg.textContent = 'Carregando…';
    try {
      const r = await nuvem('/ilustracao/instrucoes', null, 'GET');
      $e('.il-instr-escolha').value = r.escolha; $e('.il-instr-estilo').value = r.estilo;
      msg.textContent = '';
    } catch (err) { msg.textContent = erroBonito(err); }
  };
  $e('[data-a="instr"]').onclick = () => { voltarPara = rasc.estado; ir('instrucoes'); carregarInstrucoes(); };
  $e('[data-a="salvar-instr"]').onclick = async () => {
    const msg = $e('.il-instr-msg');
    try {
      await nuvem('/ilustracao/instrucoes', { escolha: $e('.il-instr-escolha').value, estilo: $e('.il-instr-estilo').value });
      msg.textContent = 'Salvo. Vale a partir das próximas ideias e desenhos.';
    } catch (err) { msg.textContent = erroBonito(err); }
  };
  $e('[data-a="padrao-instr"]').onclick = async () => {
    const msg = $e('.il-instr-msg');
    try {
      const r = await nuvem('/ilustracao/instrucoes', { padrao: true });
      $e('.il-instr-escolha').value = r.escolha; $e('.il-instr-estilo').value = r.estilo;
      msg.textContent = 'Voltei ao padrão.';
    } catch (err) { msg.textContent = erroBonito(err); }
  };

  // ----- botões -----
  $e('[data-a="atras"]').onclick = () => { if (!secao('instrucoes').hidden) ir(voltarPara); else fecharCamada(); };
  $e('[data-a="fechar"]').onclick = fecharCamada;
  $e('[data-a="mais"]').onclick = pedirIdeias;
  propria.oninput = () => { $e('[data-a="propria"]').hidden = !propria.value.trim(); };
  $e('[data-a="propria"]').onclick = () => { const t = propria.value.trim(); if (t) { propria.value = ''; $e('[data-a="propria"]').hidden = true; desenhar({ ajuste: t, cena: t }); } };
  $e('[data-a="ideias"]').onclick = () => { if (!ocupado) ir('ideias'); };
  // Fazer outra: com texto em "O que mudar?" a IA refaz a cena com o pedido; sem texto, a mesma ideia com outra semente.
  $e('[data-a="outra"]').onclick = () => {
    const mudar = ajuste.value.trim();
    const ideia = rasc.desenho && rasc.desenho.ideia;
    if (!mudar && ideia && ideia.cenaEn) desenhar({ ...ideia, refazer: true });
    else desenhar({ ajuste: mudar, cenaAnterior: ideia ? ideia.cenaEn : '', refazer: true });
  };
  $e('[data-a="usar"]').onclick = async () => {
    if (!rasc.desenho) return;
    const feito = rasc.desenho;
    const blob = await reduzir(await base64ParaBlob(feito.imagem), 1600);
    await guardarImagemDoDia(k, blob, feito.cena || '');
    delete rascunhosIlustra[k];
    await fecharCamada();
    renderJournal(); renderInicio();
    lanche(escolhida ? 'Ilustração guardada como principal. A anterior continua no dia.' : 'Ilustração guardada. Ela vai para o Journal do PC.');
  };
  $e('[data-a="galeria"]').onclick = () => escolherFoto('galeria', async (blob) => {
    await guardarImagemDoDia(k, blob);
    await fecharCamada();
    renderJournal(); renderInicio();
    lanche(escolhida ? 'Foto guardada como principal. A anterior continua no dia.' : 'Foto guardada como principal do dia.');
  });

  abrirCheia(el);
  // Abre SEM desenhar: o desenho só sai depois que o JV toca numa ideia (ou já mostra o último, se voltou).
  if (rasc.desenho && rasc.estado === 'desenho') { ir('desenho'); mostrar(rasc.desenho); }
  else {
    ir('ideias');
    if (rasc.ideias) desenharIdeias(rasc.ideias); else pedirIdeias();
  }
}
window.abrirIlustracao = abrirIlustracao;

// ================= BOLETIM DO JV11 + "SEU DIA" =================
// O botão "Abrir o boletim" do Telegram abre o Journal em #boletim=<data>&k=<chave>. O boletim (a página do JV11)
// aparece aqui dentro; ao chegar perto do fim, sobe a folha "Seu dia" (tarefas de hoje e hábitos que faltam).
const JV11_URL = 'https://jv11-news.jvhubert.workers.dev';
const chaveJv11 = () => (lerLS('jj-jv11', null) || {}).k || null;
let jv11Hoje = lerLS('jj-jv11-hoje', null); // { data, minutos, manchete }
let buscandoJv11 = false;
async function atualizarJv11() {
  if (buscandoJv11 || DEMO) return;
  const k = chaveJv11();
  if (!k || (jv11Hoje && jv11Hoje.quando && 'tweet' in jv11Hoje && Date.now() - jv11Hoje.quando < 3600_000 && jv11Hoje.data === hoje())) return;
  buscandoJv11 = true;
  try {
    const r = await fetch(`${JV11_URL}/b/hoje.json?k=${encodeURIComponent(k)}`);
    if (r.ok) { const j = await r.json(); jv11Hoje = { ...j, quando: Date.now() }; gravarLS('jj-jv11-hoje', jv11Hoje); renderInicio(); }
  } catch (err) { /* sem internet: fica o que já tinha */ }
  buscandoJv11 = false;
}

/** Chips dos hábitos que faltam hoje (Início e "Seu dia"). `aoMudar` redesenha quem chamou. */
function chipsDeHabitos(box, aoMudar, antesDeIr, filtro) {
  const k = hoje();
  box.innerHTML = '';
  const faltam = HABITOS.filter((x) => ativo(x, k) && !['ok', 'na'].includes(estado(x, k)) && (!filtro || filtro(x)));
  if (!faltam.length) box.appendChild(h(`<p class="meta">${filtro ? 'Os da manhã já estão marcados.' : 'Todos marcados hoje.'}</p>`));
  faltam.forEach((x) => {
    // Água e PM3 têm quantidade: o toque abre a tela Hábitos de hoje para marcar lá.
    const b = h(`<button class="chip-habito"><i class="caixa"></i>${e(x.curto)}</button>`);
    b.onclick = async () => {
      if (x.tipo) { if (antesDeIr) await antesDeIr(); atual = k; irPara('habitos'); mostrarPainelHab('hoje'); return; }
      const r = dia(k);
      r.h[x.id] = true;
      salvar(); aoMudar(); renderInicio();
      lanche(`${x.curto}: feito`, () => { const r2 = dia(k); delete r2.h[x.id]; salvar(); aoMudar(); renderInicio(); });
    };
    box.appendChild(b);
  });
}

const fecharTodasCamadas = async () => { while (camadas.length) await fecharCamada(); };

// Pela manhã (antes do meio-dia) "Seu dia" mostra só os hábitos do grupo Manhã. A entrevista oferecida é a de
// ontem, se faltou; a de hoje só aparece a partir das 18h. Sem nenhuma das duas, o botão some.
const entrevistaFeita = (k) => { const ent = lerDia(k).entrevista; return !!(ent && ent.respostas.some(Boolean)); };
function entrevistaParaOferecer() {
  const ontem = somaDias(hoje(), -1);
  if (!entrevistaFeita(ontem)) return { k: ontem, texto: 'Fazer a entrevista de ontem' };
  if (new Date().getHours() >= 18 && !entrevistaFeita(hoje())) return { k: hoje(), texto: 'Fazer a entrevista de hoje' };
  return null;
}
function abrirSeuDia() {
  if (document.querySelector('.seu-dia')) return;
  const k = hoje();
  const manha = new Date().getHours() < 12;
  const filtro = manha ? (x) => x.grupo === 'Manhã' : null;
  const ent = entrevistaParaOferecer();
  const el = h(`<div class="seu-dia"><h2>Seu dia</h2><p class="meta" id="sd-resumo"></p>
    <div class="card" id="sd-tarefas-box"><div id="sd-tarefas"></div></div>
    <h2 class="secao">${manha ? 'Hábitos da manhã' : 'Hábitos que faltam'}</h2><div class="chips-habito" id="sd-habitos"></div>
    ${ent ? `<button class="botao violeta grande" id="sd-entrevista">${e(ent.texto)}</button>` : ''}
    <button class="botao grande" id="sd-inicio">Ir para o Início</button></div>`);
  const desenhar = () => {
    const lista = vivas().filter((t) => !t.feita && t.data && t.data <= k).sort((a, b) => (atrasada(b) - atrasada(a)) || ordenar(a, b));
    const box = el.querySelector('#sd-tarefas'); box.innerHTML = '';
    if (!lista.length) box.appendChild(vazio('Nada para hoje.'));
    lista.slice(0, 6).forEach((t) => box.appendChild(linhaTarefa(t)));
    if (lista.length > 6) box.appendChild(h(`<p class="meta" style="padding:8px 14px">e mais ${lista.length - 6} em Tarefas</p>`));
    const faltam = HABITOS.filter((x) => ativo(x, k) && !['ok', 'na'].includes(estado(x, k)) && (!filtro || filtro(x))).length;
    el.querySelector('#sd-resumo').textContent = `${lista.length} ${lista.length === 1 ? 'tarefa' : 'tarefas'} para hoje · ${faltam} ${faltam === 1 ? 'hábito' : 'hábitos'}${manha ? ' da manhã' : ''} para marcar`;
    chipsDeHabitos(el.querySelector('#sd-habitos'), desenhar, fecharTodasCamadas, filtro);
  };
  desenhar();
  if (ent) el.querySelector('#sd-entrevista').onclick = async () => {
    await fecharTodasCamadas(); irPara('inicio');
    atual = ent.k; history.pushState({ tela: 'entrevista' }, ''); irPara('entrevista'); iniciarEnt('dia');
  };
  el.querySelector('#sd-inicio').onclick = async () => { await fecharTodasCamadas(); irPara('inicio'); };
  abrirFolha(el);
}

function abrirBoletim(data) {
  const k = chaveJv11();
  boletimAberto = data;
  if (!k) { avisar('Falta a chave do JV11. Toque em "Abrir o boletim" no Telegram.'); return; }
  const mins = jv11Hoje && jv11Hoje.data === data && jv11Hoje.minutos ? `${jv11Hoje.minutos} min` : '';
  const el = h(`<div class="boletim">
    <div class="bol-topo"><button class="bol-fechar" aria-label="Fechar o boletim">‹</button><b>JV11</b><small>${e(mins)}</small><button class="bol-dia">Seu dia</button></div>
    <div class="bol-barra"><i></i></div>
    <iframe class="bol-quadro" title="Boletim do JV11" src="${JV11_URL}/b/${encodeURIComponent(data)}?k=${encodeURIComponent(k)}&de=journal"></iframe></div>`);
  el.querySelector('.bol-fechar').onclick = () => fecharCamada();
  el.querySelector('.bol-dia').onclick = () => abrirSeuDia();
  abrirCheia(el);
}
let boletimAberto = null;
// Edições já lidas (qualquer dia), para a aba News marcar o que falta ler.
const lidosJv11 = () => new Set(lerLS('jj-jv11-lidos', []));
function marcarLido(data) {
  const s = lidosJv11(); if (!data || s.has(data)) return;
  s.add(data); gravarLS('jj-jv11-lidos', [...s].sort().slice(-1000));
  renderNews();
}
window.addEventListener('message', (ev) => {
  if (ev.origin !== JV11_URL || !ev.data || !ev.data.jv11) return;
  if (ev.data.jv11 === 'progresso') {
    const barra = document.querySelector('.bol-barra i');
    if (!barra) return;
    const v = Math.min(1, Math.max(0, Number(ev.data.v) || 0));
    barra.style.setProperty('--v', v);
    if (v >= 0.92) marcarLido(boletimAberto);
    if (v >= 0.92 && boletimAberto === hoje() && lerLS('jj-jv11-lido', null) !== hoje()) {
      gravarLS('jj-jv11-lido', hoje());
      renderInicio(); // "Seu dia" não abre mais sozinho (pedido do JV, 25/11): só pelo botão do topo ou o do fim do boletim
    }
  } else if (ev.data.jv11 === 'seudia') abrirSeuDia();
});

// ================= ABA NEWS: todas as edições do JV11 =================
// A lista vem do Worker (/b/lista.json) e fica guardada no aparelho, para abrir rápido e sem internet.
let edicoesJv11 = lerLS('jj-jv11-edicoes', []);
let buscandoEdicoes = false;
let falhaEdicoes = '';
async function atualizarEdicoes(forcar) {
  const k = chaveJv11();
  if (!k || buscandoEdicoes || DEMO) return;
  buscandoEdicoes = true;
  try {
    const r = await fetch(`${JV11_URL}/b/lista.json?k=${encodeURIComponent(k)}`);
    if (r.ok) { falhaEdicoes = ''; edicoesJv11 = (await r.json()).edicoes || []; if (!edicoesJv11.length) falhaEdicoes = 'Nenhuma edição guardada ainda.'; gravarLS('jj-jv11-edicoes', edicoesJv11); renderNews(); }
    else { falhaEdicoes = 'O JV11 não respondeu agora. Tente de novo em instantes.'; renderNews(); }
  } catch (err) { falhaEdicoes = 'Sem internet agora. As edições aparecem quando a conexão voltar.'; renderNews(); }
  buscandoEdicoes = false;
}
const MESES_NEWS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SEMANA_NEWS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const SEMANA_LONGA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
// Desenha na caixa que a aba Journal cria quando o espaço "News" está escolhido (sem a caixa, não faz nada).
function renderNews() {
  const lista = (document.querySelector('#jor-mural .news-caixa')); if (!lista) return;
  lista.innerHTML = '<p class="meta news-resumo" id="news-resumo"></p>';
  if (!chaveJv11()) { lista.appendChild(vazio('Toque uma vez em "Abrir o boletim" no Telegram para ligar o JV11 a este aparelho.')); return; }
  const eds = edicoesJv11;
  if (!eds.length) { lista.appendChild(vazio(falhaEdicoes || 'Buscando as edições...')); return; }
  const lidos = lidosJv11();
  if (lerLS('jj-jv11-lido', null)) lidos.add(lerLS('jj-jv11-lido', null));
  const faltam = eds.filter((x) => !lidos.has(x.data)).length;
  $('news-resumo').textContent = `${eds.length} ${eds.length === 1 ? 'edição guardada' : 'edições guardadas'}${faltam ? ` · ${faltam} sem ler` : ' · todas lidas'}`;
  const dt = (d) => new Date(d + 'T12:00:00');
  const [prim, ...resto] = eds;
  const p = dt(prim.data);
  const ehHoje = prim.data === hoje();
  const destaque = h(`<button class="news-destaque">
    <div class="news-dia-grande"><b>${p.getDate()}</b><span>${ehHoje ? 'Hoje' : SEMANA_LONGA[p.getDay()]}<br>${MESES_NEWS[p.getMonth()]} de ${p.getFullYear()}</span></div>
    <p class="news-manchete">${e(prim.manchete || 'Edição do JV11')}</p>
    <span class="botao menta">${lidos.has(prim.data) ? 'Reler' : 'Ler'}${prim.minutos ? ` em ${prim.minutos} min` : ''}</span></button>`);
  destaque.onclick = () => abrirBoletim(prim.data);
  lista.appendChild(destaque);
  let mesAtual = '';
  resto.forEach((x, i) => {
    const d = dt(x.data);
    const mes = `${MESES_NEWS[d.getMonth()]} de ${d.getFullYear()}`;
    if (mes !== mesAtual) { mesAtual = mes; lista.appendChild(h(`<h2 class="news-mes">${mes[0].toUpperCase() + mes.slice(1)}</h2>`)); }
    const lido = lidos.has(x.data);
    const b = h(`<button class="news-item${lido ? ' lido' : ''}" style="--i:${Math.min(i, 12)}" aria-label="Edição de ${d.getDate()} de ${MESES_NEWS[d.getMonth()]}${lido ? ', lida' : ''}">
      <span class="news-data"><b>${d.getDate()}</b><small>${SEMANA_NEWS[d.getDay()]}</small></span>
      <span class="news-txt"><p>${e(x.manchete || 'Edição do JV11')}</p>${x.minutos ? `<small>${x.minutos} min de leitura</small>` : ''}</span>
      <i class="news-ponto"></i></button>`);
    b.onclick = () => abrirBoletim(x.data);
    lista.appendChild(b);
  });
}
const temNews = () => !!chaveJv11();

// Cartão "JV11 de hoje" no Início: aparece quando o boletim de hoje existe; depois de lido, vira uma linha discreta.
function renderJv11Inicio() {
  const box = $('ini-jv11-box');
  const k = chaveJv11();
  if (!k || !jv11Hoje || jv11Hoje.data !== hoje()) { box.hidden = true; return; }
  const lido = lerLS('jj-jv11-lido', null) === hoje();
  box.hidden = false;
  box.className = 'card jv11-card' + (lido ? ' lido' : '');
  box.innerHTML = lido
    ? `<div class="jv11-linha"><span>JV11 de hoje · lido</span><button class="link" id="jv11-ler">Reler ›</button></div>`
    : (() => {
      // O convite é o próprio tweet do JV11 que abre o boletim (foto, nome, frase do dia e os números), com o botão.
      const tw = jv11Hoje.tweet || {};
      const hora = (tw.quando || '').split('·').pop().trim();
      return `<div class="jv11-tweet">
        <img class="jv11-foto" src="icons/jv11.jpg" alt="" width="44" height="44">
        <div class="jv11-corpo">
          <p class="jv11-quem"><b>JV11</b><svg class="jv11-selo" viewBox="0 0 24 24" aria-label="verificado"><path fill="currentColor" d="M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81C14.67 2.63 13.43 1.750 12 1.75s-2.67.88-3.33 2.19c-1.4-.46-2.91-.2-3.92.81s-1.26 2.52-.8 3.91C2.63 9.33 1.75 10.57 1.75 12s.88 2.67 2.2 3.34c-.46 1.39-.21 2.9.8 3.91s2.52 1.26 3.91.81c.67 1.31 1.9 2.19 3.34 2.19s2.68-.88 3.34-2.19c1.39.45 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.910 2.19-3.34z"/><path fill="var(--painel)" d="M10.54 16.4l-3.6-3.6 1.42-1.41 2.18 2.18 4.93-4.93 1.41 1.41z"/></svg><span>@jv11news${hora ? ' · ' + e(hora) : ''}</span></p>
          <p class="jv11-frase">${e(tw.frase || jv11Hoje.manchete || 'O boletim do dia está pronto.')}</p>
          ${tw.edicao ? `<p class="jv11-edicao">${e(tw.edicao)}</p>` : ''}
          <button class="botao menta" id="jv11-ler">Ler o boletim${jv11Hoje.minutos ? ` em ${jv11Hoje.minutos} min` : ''}</button>
        </div></div>`;
    })();
  $('jv11-ler').onclick = () => abrirBoletim(jv11Hoje.data);
}

// ================= INÍCIO =================
const PREFS_PADRAO = { contadores: true, lua: true, hoje: true, habitos: true, neste: true, entrevista: true };
let prefs = { ...PREFS_PADRAO, ...lerLS('jj-inicio', {}) };
const LETRAS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

function svgEstacao(nome, progresso) {
  // Ícone que vai se enchendo de baixo para cima conforme a estação passa.
  const forma = {
    primavera: '<path d="M12 21v-7"/><circle cx="12" cy="9" r="2.4"/><path d="M12 6.6c0-2 1-3.6 2.4-3.6 0 1.8-.9 3-2.4 3.6zM12 6.6C12 4.6 11 3 9.6 3c0 1.8.9 3 2.4 3.6zM9.6 9c-2 0-3.6-1-3.6-2.4 1.8 0 3 .9 3.6 2.4zM14.4 9c2 0 3.6-1 3.6-2.4-1.8 0-3 .9-3.6 2.4zM12 17c-2-2.6-4.6-2.6-6-1.6 1.4 2.4 3.8 2.6 6 1.6zM12 17c2-2.6 4.6-2.6 6-1.6-1.4 2.4-3.8 2.6-6 1.6z"/>',
    verao: '<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>',
    outono: '<path d="M12 21v-4M12 17c-5 0-8-3.5-8-8.5C7 8.5 9 6 12 3c3 3 5 5.5 8 5.5 0 5-3 8.5-8 8.5z"/>',
    inverno: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 4l3 2 3-2M9 20l3-2 3 2"/>',
  }[nome];
  const y = 24 - 24 * progresso;
  const id = 'enche-' + Math.random().toString(36).slice(2, 7);
  return `<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
    <defs><clipPath id="${id}"><rect x="0" y="${y}" width="24" height="24"/></clipPath></defs>
    <g stroke="#735E53">${forma}</g><g stroke="#F2E7DF" fill="rgba(242,231,223,.25)" clip-path="url(#${id})">${forma}</g></svg>`;
}
function svgLua(fase) {
  // Hemisfério sul: a parte iluminada da crescente fica à esquerda.
  const r = 10, ilum = (1 - Math.cos(2 * Math.PI * fase)) / 2;
  const crescente = fase < 0.5;
  const k = Math.abs(1 - 2 * ilum) * r;
  const lado = crescente ? 0 : 1;
  const varre = crescente ? (ilum < 0.5 ? 1 : 0) : (ilum < 0.5 ? 0 : 1);
  return `<svg viewBox="0 0 24 24" width="30" height="30"><circle cx="12" cy="12" r="${r}" fill="#281B15" stroke="#4A3A32"/>
    <path d="M12 2 A${r} ${r} 0 0 ${lado} 12 22 A${k} ${r} 0 0 ${varre} 12 2z" fill="#F2E7DF"/></svg>`;
}
// Aniversários dos próximos 7 dias: vêm da nuvem (o PC manda as pessoas); fica guardado para abrir sem internet.
let aniversarios = lerLS('jj-aniv', { quando: 0, lista: [] });
let buscandoAniv = false;
async function atualizarAniversarios() {
  if (buscandoAniv) return;
  if (DEMO) { if (!aniversarios.lista.length) aniversarios = { quando: Date.now(), lista: [{ id: 'd1', nome: 'Ed', dia: somaDias(hoje(), 3), idade: 30 }, { id: 'd2', nome: 'Ana', dia: hoje(), idade: null }] }; return; }
  if (!ligacao || Date.now() - aniversarios.quando < 3 * 3600_000) return;
  buscandoAniv = true;
  try {
    const r = await nuvem('/avisos/aniversarios', null, 'GET');
    aniversarios = { quando: Date.now(), lista: r.aniversarios || [] };
    gravarLS('jj-aniv', aniversarios);
    renderInicio();
  } catch (err) { /* sem internet: fica o que já tinha */ }
  buscandoAniv = false;
}

function cartoesContadores() {
  const lista = [];
  const est = estacaoAtual(new Date());
  // Texto curto como o da Lua ("cheia em 12 dias"): "fim em 39 dias" cabe no cartão; "faltam N dias para o ..." estourava.
  const dd = (n) => (n === 1 ? '1 dia' : n + ' dias');
  const txtEst = est.metade
    ? `fim em <b class="mostarda">${dd(est.faltam)}</b>`
    : `há <b>${dd(est.passados)}</b>`;
  lista.push(`<div class="contador">${svgEstacao(est.estacao, est.progresso)}<span><b class="c-nome">${NOME_ESTACAO[est.estacao]}</b><small>${txtEst}</small></span></div>`);
  if (prefs.lua) {
    const lua = faseDaLua(new Date());
    lista.push(`<div class="contador">${svgLua(lua.fase)}<span><b class="c-nome">${lua.nome}</b><small>${lua.emDias ? `${lua.proxima} em ${lua.emDias} ${lua.emDias === 1 ? 'dia' : 'dias'}` : `${lua.proxima} hoje`}</small></span></div>`);
  }
  for (const a of aniversarios.lista) {
    const n = difDias(a.dia, hoje());
    if (n < 0 || n > 7) continue;
    const idade = a.idade ? `faz ${a.idade}` : '';
    const quando = n === 0 ? 'é hoje!' : n === 1 ? 'amanhã' : `em ${n} dias`;
    lista.push(`<div class="contador pessoal aniv${n === 0 ? ' hoje-aniv' : ''}"><b class="grande-n ${n === 0 ? '' : 'mostarda'}">${n}</b><span><b class="c-nome">${e(a.nome)}</b><small class="mostarda">${[idade, quando].filter(Boolean).join(' · ')}</small></span></div>`);
  }
  for (const c of dados.contadores || []) {
    const n = difDias(c.data, hoje());
    const nome = `<b class="c-nome">${e(c.nome)}</b>`;
    const txt = n > 0 ? `<b class="mostarda grande-n">${n}</b><span>${nome}<small class="mostarda">faltam ${n === 1 ? '1 dia' : n + ' dias'}</small></span>`
      : n === 0 ? `<b class="grande-n">0</b><span>${nome}<small>é hoje</small></span>`
      : `<b class="grande-n">${-n}</b><span>${nome}<small>há ${-n === 1 ? '1 dia' : -n + ' dias'}</small></span>`;
    lista.push(`<div class="contador pessoal">${txt}</div>`);
  }
  lista.push('<button class="contador mais" id="ini-mais-contador">+ Contador</button>');
  return lista.join('');
}
// Cartão "Aniversários" do Início, como o do PC: próximos 30 dias, idade quando há ano, hoje em destaque.
// Com a chave dos dados: a lista de pessoas que o PC mandou. Sem ela: a lista da nuvem (só os próximos 7 dias).
let pintandoAniv = 0;
async function pintarAniversarios() {
  const box = $('ini-aniv-box');
  if (!box) return;
  const vez = ++pintandoAniv;
  let r = null;
  try { r = window.JJ_JOR && window.JJ_JOR.aniversarios ? await window.JJ_JOR.aniversarios() : null; } catch (err) { r = null; }
  if (vez !== pintandoAniv) return;
  if (!r) {
    r = { mesQueVem: [], lista: aniversarios.lista.map((a) => ({ id: a.id, nome: a.nome, dia: a.dia, dias: difDias(a.dia, hoje()), idade: a.idade || null })).filter((a) => a.dias >= 0 && a.dias <= 30).sort((a, b) => a.dias - b.dias) };
  }
  box.hidden = !r.lista.length && !r.mesQueVem.length;
  if (box.hidden) return;
  const quando = (a) => (a.dias === 0 ? 'hoje' : a.dias === 1 ? 'amanhã' : `em ${a.dias} dias`);
  const linha = (a) => {
    const [, mm, dd] = a.dia.split('-');
    return `<li class="aniv-linha${a.dias === 0 ? ' hoje' : ''}"><span class="aniv-folha"><b>${Number(dd)}</b><small>${MES3[Number(mm) - 1]}</small></span><span class="aniv-corpo"><b>${e(a.nome)}</b><small>${a.idade ? `faz ${a.idade}` : 'aniversário'}</small></span><span class="aniv-quando">${quando(a)}</span></li>`;
  };
  const MAX = 4;
  const expandido = box.dataset.aberto === '1';
  const visiveis = expandido ? r.lista : r.lista.slice(0, MAX);
  box.innerHTML = `<div class="card-topo"><h2 class="titulo-card">Aniversários <small>próximos 30 dias</small></h2></div>
    ${r.mesQueVem.length ? `<p class="aniv-mes">Mês que vem: ${r.mesQueVem.map((x) => `${e(x.nome)} (${x.dia})`).join(', ')}</p>` : ''}
    ${visiveis.length ? `<ul class="aniv-lista">${visiveis.map(linha).join('')}</ul>` : ''}
    ${r.lista.length > MAX ? `<button type="button" class="link aniv-mais">${expandido ? 'Mostrar menos' : `Ver mais ${r.lista.length - MAX}`}</button>` : ''}`;
  const mais = box.querySelector('.aniv-mais');
  if (mais) mais.onclick = () => { box.dataset.aberto = expandido ? '0' : '1'; pintarAniversarios(); };
}
window.JJ_ini = { aniversarios: pintarAniversarios };

function renderInicio() {
  if (window.JJ_WIDGET) window.JJ_WIDGET();
  if (!$('ini-ano').isConnected) return;
  atualizarAniversarios();
  pintarAniversarios();
  atualizarJv11();
  renderJv11Inicio();
  if (window.JJ_FIN) window.JJ_FIN.pintarCartao();
  const agora = new Date(), k = hoje();
  $('ini-data').textContent = agora.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  // ano em 12 tracinhos
  const m = agora.getMonth(), diasMes = new Date(agora.getFullYear(), m + 1, 0).getDate();
  const ano = agora.getFullYear(), diasAno = (new Date(ano + 1, 0, 1) - new Date(ano, 0, 1)) / 864e5;
  $('ini-ano-pct').textContent = Math.round(((agora - new Date(ano, 0, 1)) / 864e5 / diasAno) * 100) + '%';
  $('ini-ano').innerHTML = LETRAS.map((l, i) => `<span class="mes${i < m ? ' passado' : i === m ? ' atual' : ''}"><i style="${i === m ? `--p:${Math.round((agora.getDate() / diasMes) * 100)}%` : ''}"></i><small>${l}</small></span>`).join('');
  // contadores
  $('ini-contadores-box').hidden = !prefs.contadores;
  if (prefs.contadores) {
    const car = $('ini-contadores');
    car.innerHTML = cartoesContadores();
    car.querySelector('#ini-mais-contador').onclick = () => abrirAjustes('contadores');
    pontosCarrossel();
  }
  // tarefas de hoje
  $('ini-hoje-box').hidden = !prefs.hoje;
  if (prefs.hoje) {
    const box = $('ini-hoje'); box.innerHTML = '';
    const lista = vivas().filter((t) => !t.feita && t.data && t.data <= k).sort((a, b) => (atrasada(b) - atrasada(a)) || ordenar(a, b));
    if (!ligacao && !DEMO) box.appendChild(vazio('Ligue o backup em Ajustes para ver as tarefas do PC aqui.'));
    const evHoje = eventosDoDia(k);
    evHoje.forEach((ev) => box.appendChild(h(htmlEvento(ev, k))));
    if ((ligacao || DEMO) && !lista.length && !evHoje.length) box.appendChild(vazio('Nada para hoje.'));
    lista.slice(0, 3).forEach((t) => box.appendChild(linhaTarefa(t)));
    $('ini-hoje-n').textContent = lista.length || '';
    $('ini-ver-tudo').textContent = 'Ver tudo ›';
  }
  // hábitos que faltam
  $('ini-habitos-box').hidden = !prefs.habitos;
  if (prefs.habitos) {
    chipsDeHabitos($('ini-habitos'), renderInicio);
  }
  pintarNeste();
  // entrevista
  const ent = lerDia(k).entrevista;
  const feita = !!(ent && ent.respostas.some(Boolean));
  const b = $('ini-entrevista');
  b.hidden = !prefs.entrevista;
  b.innerHTML = feita ? 'Entrevista feita ✓' : `${mic(18)}Fazer a entrevista de hoje`;
  b.className = feita ? 'botao contorno grande' : 'botao violeta grande';
}
// "Neste dia" do Início: a mesma data em anos anteriores. Junta o que nasceu no celular com o diário antigo do PC
// (páginas do espaço Johnny's Journal, desde 2016), que só aparece com a chave dos dados aberta.
let pintandoNeste = 0;
async function pintarNeste() {
  const box = $('ini-neste-box');
  if (!box) return;
  const vez = ++pintandoNeste;
  const k = hoje(), md = k.slice(5), ano = Number(k.slice(0, 4));
  if (!prefs.neste) { box.hidden = true; return; }
  const cel = itensJournal().filter((it) => it.data && it.data.slice(5) === md && Number(it.data.slice(0, 4)) < ano)
    .map((it) => ({ data: it.data, titulo: it.titulo, texto: it.texto, foto: it.foto, abrir: () => abrirItem(it) }));
  let pc = [];
  try { pc = window.JJ_JOR && window.JJ_JOR.nesteDia ? await window.JJ_JOR.nesteDia(k) : []; } catch (err) { pc = []; }
  if (vez !== pintandoNeste) return;
  const lista = [...cel, ...pc.map((x) => ({ data: x.data, titulo: x.titulo, texto: x.previa, imagem: x.imagem, abrir: x.abrir }))]
    .sort((a, b) => b.data.localeCompare(a.data));
  box.hidden = !lista.length;
  if (!lista.length) return;
  const el = $('ini-neste'); el.innerHTML = '';
  lista.forEach((it) => {
    const anos = ano - Number(it.data.slice(0, 4));
    const temFoto = it.foto || it.imagem;
    const c = h(`<button class="neste">${temFoto ? '<span class="foto"><img alt=""></span>' : ''}<span class="neste-txt"><small class="menta">há ${anos} ${anos === 1 ? 'ano' : 'anos'} · ${it.data.slice(0, 4)}</small><b>${e(it.titulo || 'Sem título')}</b><span class="trecho">${e((it.texto || '').slice(0, 140))}</span></span></button>`);
    if (it.foto) carregarFoto(it.foto, c.querySelector('img'));
    else if (it.imagem) it.imagem().then((u) => { if (u) c.querySelector('img').src = u; }).catch(() => {});
    c.onclick = it.abrir;
    el.appendChild(c);
  });
}
function pontosCarrossel() {
  const car = $('ini-contadores'), box = $('ini-pontos');
  const desenhar = () => {
    const paginas = Math.max(1, Math.ceil((car.scrollWidth - 4) / car.clientWidth));
    const atualP = Math.round(car.scrollLeft / Math.max(1, car.clientWidth));
    box.innerHTML = paginas > 1 ? Array.from({ length: paginas }, (_, i) => `<i class="${i === atualP ? 'ativo' : ''}"></i>`).join('') : '';
  };
  car.onscroll = desenhar;
  requestAnimationFrame(desenhar);
}
$('ini-ajustes').onclick = () => abrirAjustes();
$('ini-ver-tudo').onclick = () => { vista = 'hoje'; irPara('tarefas'); };
$('ini-entrevista').onclick = () => abrirEntrevistaDeHoje();
// Na tela Hábitos, a entrevista é a do dia que está aberto ali. Antes das 4h, pergunta se é a de ontem.
$('ent-hoje-btn').onclick = () => {
  const abrir = () => { history.pushState({ tela: 'entrevista' }, ''); irPara('entrevista'); iniciarEnt('dia'); };
  if (atual === hoje() && window.escolherDiaDaEntrevista) window.escolherDiaDaEntrevista((k) => { atual = k; abrir(); });
  else abrir();
};
$('ent-fechar').onclick = () => history.back();
window.aoMudarEntrevista = () => { renderInicio(); renderJournal(); };

// ================= AJUSTES =================
function abrirAjustes(foco) {
  history.pushState({ tela: 'ajustes' }, '');
  irPara('ajustes');
  renderAjustes();
  if (foco === 'contadores') setTimeout(() => $('aj-contadores').scrollIntoView({ block: 'center' }), 50);
}
$('aj-fechar').onclick = () => history.back();
const chave2 = (rotulo, ligado, aoMudar, extra = '') => {
  const el = h(`<div class="linha-chave"><span>${rotulo}</span>${extra}<button class="chave" role="switch" aria-checked="${ligado}" aria-label="${rotulo}"><i></i></button></div>`);
  el.querySelector('.chave').onclick = (ev) => { const v = ev.currentTarget.getAttribute('aria-checked') !== 'true'; ev.currentTarget.setAttribute('aria-checked', String(v)); aoMudar(v); };
  return el;
};
let ajustesAvisos = null;

// ================= MUDANÇA PARA O APP NOVO (casca 3) =================
// O app novo não enxerga o que o Chrome guardou. No app antigo, "Preparar a mudança" baixa um arquivo com tudo o que
// está neste celular (hábitos, entrevistas, tarefas, token do backup, chave do Groq, preferências), cifrado com um
// código de 6 números que aparece na tela. No app novo, a primeira tela pede o arquivo e o código.
// Ficam de fora: a trava (a digital é cadastrada de novo) e a chave das páginas do PC (pede a senha dos dados de novo).
const MUDANCA_FORA = new Set(['jj-trava', 'jj-casca', 'jj-atualizou']);
const MUDANCA_VOLTAS = 150000;
async function chaveDaMudanca(codigo, sal) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(codigo), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: sal, iterations: MUDANCA_VOLTAS, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const bytesParaB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const b64ParaBytes = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
async function montarMudanca(codigo) {
  const tudo = {};
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && !MUDANCA_FORA.has(k)) tudo[k] = localStorage.getItem(k); }
  const sal = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await chaveDaMudanca(codigo, sal), new TextEncoder().encode(JSON.stringify(tudo))));
  return { journalMudanca: 1, criada: new Date().toISOString(), chaves: Object.keys(tudo).length, sal: bytesParaB64(sal), iv: bytesParaB64(iv), dados: bytesParaB64(cifrado) };
}
async function abrirMudanca(arquivo, codigo) {
  const pacote = JSON.parse(arquivo);
  if (pacote.journalMudanca !== 1) throw new Error('arquivo');
  let texto;
  try { texto = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ParaBytes(pacote.iv) }, await chaveDaMudanca(codigo, b64ParaBytes(pacote.sal)), b64ParaBytes(pacote.dados))); }
  catch (err) { throw new Error('codigo'); }
  return JSON.parse(texto);
}
window.JJ_MUDANCA = { montarMudanca, abrirMudanca };
function renderAjMudanca() {
  const caixa = $('aj-mudanca-box'), box = $('aj-mudanca');
  if (!caixa || !box) return;
  // App antigo (Chrome): leva para o app novo. App novo: leva para outro celular (e traz de outro, se começou do zero).
  caixa.hidden = false;
  const titulo = caixa.querySelector('.secao');
  if (titulo) titulo.textContent = NATIVO ? 'Mudar de celular' : 'Mudar para o app novo';
  box.innerHTML = '';
  box.appendChild(h(NATIVO
    ? `<div><p>Vai trocar de celular? Prepare a mudança aqui e mande o arquivo para o novo (Quick Share serve). Vai tudo: hábitos, entrevistas, tarefas, o backup e a chave do Groq. Não precisa criar token.</p>
      <button class="botao menta" id="mud-preparar">Preparar a mudança</button><div id="mud-pronta" hidden></div>
      <p class="meta">Já está no celular novo? <button class="link" id="mud-trazer-aqui">Trazer de outro celular</button></p></div>`
    : `<div><p>O Journal vai virar um app de verdade. Antes de instalar o novo, prepare a mudança: ela leva tudo o que está neste celular.</p>
      <button class="botao menta" id="mud-preparar">Preparar a mudança</button><div id="mud-pronta" hidden></div></div>`));
  const aqui = box.querySelector('#mud-trazer-aqui');
  if (aqui) aqui.onclick = () => abrirCheia(telaTrazer(false));
  box.querySelector('#mud-preparar').onclick = async (ev) => {
    const b = ev.currentTarget; b.disabled = true; b.textContent = 'Preparando…';
    try {
      const codigo = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
      const pacote = await montarMudanca(codigo);
      const nome = `journal-mudanca-${hoje()}.json`;
      const blob = new Blob([JSON.stringify(pacote)], { type: 'application/json' });
      if (NATIVO) {
        const r = await nativo('salvar', nome, 'application/json', await paraBase64(blob));
        if (!r.ok) throw new Error(r.msg || 'não salvou');
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = nome; a.click();
      }
      const pronta = box.querySelector('#mud-pronta');
      pronta.hidden = false;
      pronta.innerHTML = `<p class="mud-codigo" aria-label="Código da mudança">${codigo.slice(0, 3)} ${codigo.slice(3)}</p>
        <p class="meta">Anote este código. O arquivo <b>${e(nome)}</b> foi para Downloads. ${NATIVO ? 'Mande para o celular novo, instale o Journal lá, escolha o arquivo e digite o código. Depois, digite de novo a senha dos dados e ligue a digital.' : 'No app novo, escolha o arquivo e digite o código.'}</p>`;
      b.textContent = 'Preparar de novo';
    } catch (err) { avisar('Não consegui preparar (' + err.message + ').'); b.textContent = 'Preparar a mudança'; }
    b.disabled = false;
  };
}
// A tela que traz os dados: nas boas-vindas do app novo (comZero) e em Ajustes > Mudar de celular.
function telaTrazer(comZero) {
  const el = h(`<div class="mud">
    <div class="mud-marca" aria-hidden="true">J</div>
    <h1>${comZero ? 'O Journal agora é um app' : 'Trazer de outro celular'}</h1>
    <p class="meta">Traga o que estava no outro celular (ou no app antigo): hábitos, entrevistas, tarefas, o backup e a chave do Groq.</p>
    <ol class="mud-passos">
      <li><b>Escolha o arquivo da mudança</b><span>Ele está em Downloads, com o nome journal-mudanca.</span>
        <button class="botao contorno" id="mud-arquivo">Escolher o arquivo</button><input type="file" id="mud-input" accept="application/json,.json" hidden><small id="mud-nome"></small></li>
      <li><b>Digite o código de 6 números</b><span>O que apareceu quando você preparou a mudança.</span>
        <input class="campo mud-cod" id="mud-cod" inputmode="numeric" maxlength="7" autocomplete="off" placeholder="000 000"></li>
    </ol>
    <p class="mud-erro" role="alert"></p>
    <button class="botao menta grande" id="mud-trazer" disabled>Trazer meus dados</button>
    ${comZero ? '<button class="link" id="mud-zero">Começar do zero</button>' : ''}
  </div>`);
  let arquivo = null;
  const cod = el.querySelector('#mud-cod'), trazer = el.querySelector('#mud-trazer'), erro = el.querySelector('.mud-erro');
  const conferir = () => { trazer.disabled = !(arquivo && cod.value.replace(/\D/g, '').length === 6); };
  el.querySelector('#mud-arquivo').onclick = () => el.querySelector('#mud-input').click();
  el.querySelector('#mud-input').onchange = async (ev) => {
    const f = ev.target.files && ev.target.files[0]; if (!f) return;
    arquivo = await f.text(); el.querySelector('#mud-nome').textContent = f.name; conferir();
  };
  cod.oninput = conferir;
  trazer.onclick = async () => {
    trazer.disabled = true; trazer.textContent = 'Trazendo…'; erro.textContent = '';
    try {
      const tudo = await abrirMudanca(arquivo, cod.value.replace(/\D/g, ''));
      for (const [k, v] of Object.entries(tudo)) if (!MUDANCA_FORA.has(k)) localStorage.setItem(k, v);
      gravarLS('jj-mudanca', { quando: Date.now(), chaves: Object.keys(tudo).length });
      location.reload();
    } catch (err) {
      erro.textContent = err.message === 'codigo' ? 'Código errado. Confira os 6 números.' : err.message === 'arquivo' ? 'Esse arquivo não é o da mudança.' : 'Não consegui trazer (' + err.message + ').';
      trazer.textContent = 'Trazer meus dados'; conferir();
    }
  };
  const zero = el.querySelector('#mud-zero');
  if (zero) zero.onclick = () => { if (confirm('Começar sem os dados do outro celular? Dá para trazer depois em Ajustes > Mudar de celular.')) { gravarLS('jj-mudanca', { quando: Date.now(), zero: true }); fecharCamada(); } };
  return el;
}
// No app novo, sem dados ainda: a tela de boas-vindas traz a mudança.
function boasVindasDoAppNovo() {
  if (!NATIVO || DEMO || token() || lerLS('jj-mudanca', null)) return;
  abrirCheia(telaTrazer(true));
}
setTimeout(boasVindasDoAppNovo, 300);
// Avisos no app nativo (casca 4+): o celular agenda sozinho, com a lista que a nuvem entrega. Liga sozinho na primeira vez
// (o JV já usava os avisos no app antigo) e, nas outras aberturas, só pede a lista de novo.
async function ligarAvisosNativos() {
  const l = await buscarLigacao();
  if (!l) return { ok: false, msg: 'falta ligar o backup' };
  return nativo('ligarAvisos', l.url, l.segredo);
}
setTimeout(async () => {
  if (!NATIVO || DEMO || typeof NATIVO.avisosLigados !== 'function') return;
  if (NATIVO.avisosLigados()) { NATIVO.atualizarAvisos(); return; }
  if (await buscarLigacao()) ligarAvisosNativos();
}, 2500);

// ================= TRAVA COM A DIGITAL =================
// Usa a chave de acesso do Android (a mesma que os sites usam para entrar sem senha): o app pede a digital
// (ou o PIN do celular) ao abrir e ao voltar depois de alguns minutos fora. Os dados continuam no celular
// como antes: a trava só fecha a porta de entrada. O index.html já esconde tudo antes de desenhar.
const TRAVA_MINUTOS = 5;
const bytesAleatorios = (n) => crypto.getRandomValues(new Uint8Array(n));
const paraB64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const trava = () => lerLS('jj-trava', null);
async function pedirDigital() {
  const t = trava();
  if (!t) return true;
  if (NATIVO) return (await nativo('digital', 'Destravar o Journal')).ok;
  try {
    await navigator.credentials.get({ publicKey: { challenge: bytesAleatorios(32), allowCredentials: [{ type: 'public-key', id: deB64url(t.id) }], userVerification: 'required', timeout: 60000 } });
    return true;
  } catch (err) { return false; }
}
let destravando = false;
async function destravar() {
  if (destravando) return;
  destravando = true; $('trava-erro').textContent = '';
  if (await pedirDigital()) {
    // O logo cresce e some enquanto o app aparece por trás (0,4 s); sem movimento, destrava direto.
    const t = $('trava'), calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (calmo) document.documentElement.classList.remove('trancado');
    else { document.documentElement.classList.add('destravando'); t.classList.add('saindo'); setTimeout(() => { document.documentElement.classList.remove('trancado', 'destravando'); t.classList.remove('saindo'); }, 400); }
  } else $('trava-erro').textContent = 'Não destravou. Toque no botão para tentar de novo.';
  destravando = false;
}
$('trava-abrir').onclick = destravar;
let foraDesde = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { foraDesde = Date.now(); return; }
  if (trava() && foraDesde && Date.now() - foraDesde > TRAVA_MINUTOS * 60000) { document.documentElement.classList.add('trancado'); destravar(); }
});
// depois do resto do arquivo carregar (o deB64url fica lá embaixo, com os avisos)
if (document.documentElement.classList.contains('trancado')) setTimeout(destravar, 0);
async function ligarTrava() {
  if (NATIVO) {
    if (!NATIVO.temDigital()) { avisar('Cadastre uma digital ou um PIN nas Configurações do Android primeiro.'); return; }
    const r = await nativo('digital', 'Ligar a trava do Journal');
    if (r.ok) { gravarLS('jj-trava', { nativo: true, desde: Date.now() }); avisar('Trava ligada. O Journal vai pedir a digital ao abrir.'); }
    else avisar('A trava não foi ligada (' + (r.msg || 'cancelado') + ').');
    return;
  }
  if (!window.PublicKeyCredential) { avisar('Este navegador não tem a trava com digital.'); return; }
  try {
    const cred = await navigator.credentials.create({ publicKey: {
      rp: { name: "Johnny's Journal" }, user: { id: bytesAleatorios(16), name: 'Journal', displayName: "Johnny's Journal" },
      challenge: bytesAleatorios(32), pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' }, timeout: 60000,
    } });
    gravarLS('jj-trava', { id: paraB64url(cred.rawId), desde: Date.now() });
    avisar('Trava ligada. O Journal vai pedir a digital ao abrir.');
  } catch (err) { avisar(err.name === 'NotAllowedError' ? 'A trava não foi ligada (cancelado).' : 'Não consegui ligar a trava (' + err.message + ').'); }
}
function renderAjTrava() {
  const box = $('aj-trava'); box.innerHTML = '';
  box.appendChild(chave2('Pedir a digital ao abrir', !!trava(), async (v) => {
    if (v) await ligarTrava();
    else if (await pedirDigital()) { try { localStorage.removeItem('jj-trava'); } catch (err) { /* segue */ } avisar('Trava desligada.'); }
    else avisar('Para desligar, confirme com a digital.');
    renderAjTrava();
  }));
  box.appendChild(h(`<p class="meta">Pede de novo quando o app volta depois de ${TRAVA_MINUTOS} minutos fora. Sem a digital, o PIN do celular também destrava.</p>`));
}

// Gravações guardadas neste celular: ouvir, transcrever de novo, baixar, apagar.
const ESTADO_GRAVACAO = { gravando: 'Gravando agora', pronta: 'Ainda sem texto', interrompida: 'Interrompida, áudio salvo', transcrita: 'Transcrita' };
async function renderAjGravacoes() {
  const box = $('aj-gravacoes');
  let lista;
  try { lista = await JJG.listar(); }
  catch (err) { box.innerHTML = '<p class="meta">Este navegador não deixou guardar gravações.</p>'; return; }
  box.innerHTML = '<p class="meta">O áudio fica só neste celular. Gravação já transcrita some depois de 30 dias; as outras ficam até você apagar.</p>';
  if (!lista.length) { box.appendChild(h('<p class="meta">Nenhuma gravação guardada.</p>')); return; }
  for (const m of lista) {
    const d = new Date(m.inicio);
    const dur = JJG.mmss(((m.fim || m.ultimo || m.inicio) - m.inicio) / 1000);
    const quando = `${pad(d.getDate())}/${pad(d.getMonth() + 1)} às ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const el = h(`<div class="grav-item">
      <b>${e(m.origem || 'Gravação')}</b>
      <small>${quando} · ${dur} · ${ESTADO_GRAVACAO[m.estado] || ''}</small>
      <div class="grav-acoes"${m.estado === 'gravando' ? ' hidden' : ''}>
        <button class="link" data-a="ouvir">Ouvir</button>
        <button class="link" data-a="transcrever">Transcrever</button>
        <button class="link" data-a="baixar">Baixar</button>
        <button class="link apagado" data-a="apagar">Apagar</button>
      </div>
    </div>`);
    el.querySelector('[data-a="ouvir"]').onclick = async (ev) => {
      ev.currentTarget.hidden = true;
      const a = document.createElement('audio');
      a.controls = true; a.src = URL.createObjectURL(await JJG.audioDe(m.id));
      el.appendChild(a); a.play().catch(() => {});
    };
    el.querySelector('[data-a="transcrever"]').onclick = async (ev) => {
      const b = ev.currentTarget;
      if (b.disabled) return;
      b.disabled = true;
      try {
        const envia = chaveGroq() ? groqTexto : enviarParaTexto;
        const r = await JJG.transcreverAudio(await JJG.audioDe(m.id), envia, {
          aoProgresso: (fase, i, n) => { b.textContent = fase === 'medindo' ? 'Conferindo o som…' : n > 1 ? `Parte ${i} de ${n}…` : 'Transcrevendo…'; },
        });
        const texto = (r.texto || '').trim();
        if (!texto) { avisar('Não veio texto dessa gravação.'); return; }
        await JJG.marcar(m.id, 'transcrita');
        // Vira uma nota para conferir: nada é salvo até você tocar em Salvar.
        editarNota({ espaco: 'journal', titulo: `${m.origem || 'Gravação'} (${pad(d.getDate())}/${pad(d.getMonth() + 1)})`, texto });
      } catch (err) {
        avisar('Não consegui transcrever (' + (err.message === 'limite' ? 'limite do Groq por agora; tente em alguns minutos' : err.message === 'chave' ? 'o Groq recusou a chave' : err.message) + ').');
      } finally { b.disabled = false; b.textContent = 'Transcrever'; }
    };
    el.querySelector('[data-a="baixar"]').onclick = async () => {
      const blob = await JJG.audioDe(m.id);
      const nome = `gravacao-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.${/ogg/.test(m.tipo) ? 'ogg' : 'webm'}`;
      if (NATIVO) { const r = await nativo('salvar', nome, blob.type || 'audio/ogg', await paraBase64(blob)); avisar(r.ok ? 'Salvo em Downloads: ' + nome : 'Não consegui salvar (' + r.msg + ').'); return; }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = nome;
      a.click();
    };
    el.querySelector('[data-a="apagar"]').onclick = async () => {
      if (!confirm('Apagar esta gravação do celular? O áudio não volta.')) return;
      await JJG.apagar(m.id);
      renderAjGravacoes();
    };
    box.appendChild(el);
  }
}

async function renderAjustes() {
  renderAjTrava();
  renderAjGravacoes();
  const ini = $('aj-inicio'); ini.innerHTML = '';
  [['contadores', 'Contadores'], ['lua', 'Fase da Lua'], ['hoje', 'Tarefas de hoje'], ['habitos', 'Hábitos que faltam'], ['neste', 'Neste dia'], ['entrevista', 'Atalho da entrevista']]
    .forEach(([k, r]) => ini.appendChild(chave2(r, prefs[k], (v) => { prefs[k] = v; gravarLS('jj-inicio', prefs); renderInicio(); })));
  renderAjContadores();
  renderAjHabitos();
  mostrarVersao();
  $('aj-ligacao').textContent = DEMO ? '' : ligacao ? 'Ligado ao Journal do PC: as tarefas vão e voltam.' : token() ? 'Procurando a ligação com o PC…' : '';
  // avisos (os horários ficam no serviço, que é quem manda)
  const av = $('aj-avisos');
  const ligadoAqui = NATIVO ? NATIVO.avisosLigados() : lerLS('jj-avisos', {}).ligado && typeof Notification !== 'undefined' && Notification.permission === 'granted';
  av.innerHTML = '';
  renderAjMudanca();
  if (!ligacao && !DEMO) { av.appendChild(h('<p class="meta">Ligue o backup primeiro: os avisos vêm do Journal do PC.</p>')); return; }
  const st = h(`<div class="linha-chave"><span>${ligadoAqui ? 'Avisos ligados neste celular' : 'Avisos desligados neste celular'}</span><button class="botao contorno pequeno">${ligadoAqui ? 'Testar' : 'Ligar'}</button></div>`);
  st.querySelector('button').onclick = async () => {
    if (NATIVO) {
      if (ligadoAqui) { NATIVO.testarAviso(); return; }
      const r = await ligarAvisosNativos();
      avisar(r.ok ? 'Avisos ligados neste app.' : 'Não consegui ligar (' + r.msg + ').');
      renderAjustes(); return;
    }
    if (!ligadoAqui) { abrirPedidoAvisos(); return; }
    try { let r = await nuvem('/avisos/testar', {}); if (!r.enviados && await renovarInscricao()) r = await nuvem('/avisos/testar', {}); avisar(r.enviados ? 'Aviso de teste enviado.' : 'Nenhum celular inscrito. Toque em Ligar.'); } catch (err) { avisar('Não consegui: ' + err.message); }
  };
  av.appendChild(st);
  try { ajustesAvisos = DEMO ? { manha: '08:00', entrevista: '22:00', manhaLigado: true, entrevistaLigado: true, lembretesLigado: true } : await nuvem('/avisos/ajustes', null, 'GET'); }
  catch (err) { av.appendChild(h('<p class="meta">Sem internet: os horários aparecem quando voltar.</p>')); return; }
  const mudar = async (campo, valor) => { ajustesAvisos[campo] = valor; if (!DEMO) try { await nuvem('/avisos/ajustes', { [campo]: valor }); if (NATIVO) NATIVO.atualizarAvisos(); } catch (err) { avisar('Não consegui salvar (internet?).'); } };
  const hora = (campo) => `<input type="time" class="hora-aviso" data-campo="${campo}" value="${ajustesAvisos[campo]}">`;
  av.appendChild(chave2('Resumo da manhã', ajustesAvisos.manhaLigado, (v) => mudar('manhaLigado', v), hora('manha')));
  av.appendChild(chave2('Lembretes das tarefas', ajustesAvisos.lembretesLigado, (v) => mudar('lembretesLigado', v)));
  av.appendChild(chave2('Entrevista da noite', ajustesAvisos.entrevistaLigado, (v) => mudar('entrevistaLigado', v), hora('entrevista')));
  av.querySelectorAll('.hora-aviso').forEach((i) => (i.onchange = () => i.value && mudar(i.dataset.campo, i.value)));
}
function renderAjContadores() {
  const box = $('aj-contadores'); box.innerHTML = '';
  const lista = dados.contadores || [];
  const gravar = (nova) => { dados.contadores = nova; dados.contadoresT = Date.now(); salvar(); renderAjContadores(); renderInicio(); };
  lista.forEach((c, i) => {
    const l = h(`<div class="linha-contador"><span><b>${e(c.nome)}</b><small class="meta">${e(c.data.split('-').reverse().join('/'))}</small></span>
      <button aria-label="Subir" ${i === 0 ? 'disabled' : ''}>↑</button><button aria-label="Descer" ${i === lista.length - 1 ? 'disabled' : ''}>↓</button><button aria-label="Apagar" class="coral">✕</button></div>`);
    const [sobe, desce, apaga] = l.querySelectorAll('button');
    sobe.onclick = () => { const n = lista.slice(); [n[i - 1], n[i]] = [n[i], n[i - 1]]; gravar(n); };
    desce.onclick = () => { const n = lista.slice(); [n[i + 1], n[i]] = [n[i], n[i + 1]]; gravar(n); };
    apaga.onclick = () => { const n = lista.filter((_, j) => j !== i); gravar(n); lanche('Contador apagado', () => gravar(lista)); };
    box.appendChild(l);
  });
  const f = h(`<form class="novo-contador"><input class="campo" name="nome" placeholder="Ex.: Casa nova" required><input class="campo" type="date" name="data" required><button class="botao menta">Adicionar</button></form>`);
  f.onsubmit = (ev) => { ev.preventDefault(); const nome = f.nome.value.trim(), data = f.data.value; if (nome && data) gravar([...lista, { id: novoId(), nome, data }]); };
  box.appendChild(f);
}

// Hábitos: a lista fica em dados.habitos (vale a mais nova, juntar.js) e o PC lê a mesma.
// O id nunca muda; parar põe "ate" = ontem e o histórico fica (habitos-lista.js).
function renderAjHabitos() {
  const box = $('aj-habitos'); box.innerHTML = '';
  const lista = JJH.habitosDe(dados);
  const gravar = (nova) => {
    dados.habitos = nova; dados.habitosT = Date.now(); HABITOS = JJH.habitosDe(dados);
    salvar(); renderAjHabitos(); renderTudo(); renderInicio();
  };
  const opcoesGrupo = (atual) => JJH.GRUPOS.map((g) => `<option${g === atual ? ' selected' : ''}>${g}</option>`).join('');
  lista.forEach((hb, i) => {
    const parado = hb.ate && hb.ate < hoje();
    const detalhe = parado ? `Parado desde ${e(hb.ate.split('-').reverse().join('/'))}` : e([hb.grupo, hb.sub].filter(Boolean).join(' · '));
    const l = h(`<div class="linha-habito${parado ? ' parado' : ''}"><button class="lh-nome" data-a="editar"><b>${e(hb.nome)}</b><small class="meta">${detalhe}</small></button>
      <button aria-label="Subir" ${i === 0 ? 'disabled' : ''}>↑</button><button aria-label="Descer" ${i === lista.length - 1 ? 'disabled' : ''}>↓</button></div>`);
    const [editar, sobe, desce] = l.querySelectorAll('button');
    sobe.onclick = () => gravar(JJH.mover(lista, hb.id, -1));
    desce.onclick = () => gravar(JJH.mover(lista, hb.id, 1));
    editar.onclick = () => {
      const f = h(`<form class="menu-folha editar-habito">
        <p class="folha-pergunta">Hábito</p>
        <input class="campo" name="nome" maxlength="60" required value="${e(hb.nome)}" aria-label="Nome">
        <input class="campo" name="sub" maxlength="80" placeholder="Detalhe (opcional)" value="${e(hb.sub || '')}" aria-label="Detalhe">
        <select class="campo" name="grupo" aria-label="Quando">${opcoesGrupo(hb.grupo)}</select>
        <button class="botao menta grande" type="submit">Salvar</button>
        <button class="botao cinza grande" type="button" data-a="parar">${parado ? 'Voltar a acompanhar' : 'Parar de acompanhar'}</button>
      </form>`);
      f.onsubmit = (ev) => { ev.preventDefault(); fecharCamada().then(() => gravar(JJH.renomear(lista, hb.id, { nome: f.nome.value, sub: f.sub.value, grupo: f.grupo.value }))); };
      f.querySelector('[data-a="parar"]').onclick = () => fecharCamada().then(() => {
        if (parado) { gravar(JJH.voltar(lista, hb.id)); return; }
        gravar(JJH.parar(lista, hb.id, hoje(), somaDias(hoje(), -1)));
        lanche('Hábito parado: o histórico fica', () => gravar(lista));
      });
      abrirFolha(f);
    };
    box.appendChild(l);
  });
  const f = h(`<form class="novo-habito"><input class="campo" name="nome" maxlength="60" placeholder="Novo hábito. Ex.: Meditar 10 min" required>
    <select class="campo" name="grupo" aria-label="Quando">${opcoesGrupo('Durante o dia')}</select><button class="botao menta">Adicionar</button></form>`);
  f.onsubmit = (ev) => { ev.preventDefault(); const nome = f.nome.value.trim(); if (nome) gravar(JJH.adicionar(lista, { nome, grupo: f.grupo.value }, hoje())); };
  box.appendChild(f);
}

// Versão do app que está rodando neste celular (vem do sw.js), no pé dos Ajustes.
function mostrarVersao() {
  const sw = navigator.serviceWorker && navigator.serviceWorker.controller;
  const escrever = (v) => {
    const [data, hora] = String(v.publicada || '').split('T');
    const [a, m, d] = data.split('-');
    $('aj-versao').textContent = `Versão do app: ${v.versao}${d ? ` · publicada em ${d}/${m}/${a}${hora ? ' às ' + hora : ''}` : ''}`;
  };
  if (!sw) { $('aj-versao').textContent = 'Versão do app: sem a cópia offline neste aparelho'; return; }
  const canal = new MessageChannel();
  canal.port1.onmessage = (ev) => escrever(ev.data || {});
  sw.postMessage('versao', [canal.port2]);
}

// "Procurar atualização": confere o site (o sw.js novo se instala e a tela recarrega sozinha) e,
// se houver, a casca do APK (isso só muda quando o app Android em si muda, o que é raro).
const CASCA_API = 'https://api.github.com/repos/JVHubert/journal-apk/releases/tags/ultima';
const CASCA_APK = 'https://github.com/JVHubert/journal-apk/releases/download/ultima/journal.apk';
try { const c = new URLSearchParams(location.search).get('casca'); if (c) localStorage.setItem('jj-casca', c); } catch (err) { /* segue */ }
$('aj-atualizar').onclick = async () => {
  const msg = $('aj-atualizar-msg'), btn = $('aj-atualizar');
  btn.disabled = true; msg.textContent = 'Procurando…';
  try {
    const reg = window.JJ_SW;
    if (reg) {
      await reg.update();
      // se há versão nova, o controllerchange recarrega a tela em instantes
      await new Promise((r) => setTimeout(r, 2500));
    }
    let casca = null;
    try {
      const r = await fetch(CASCA_API + '?t=' + Date.now(), { headers: { Accept: 'application/vnd.github+json' } });
      if (r.ok) { const m = /casca\s*(\d+)/i.exec((await r.json()).name || ''); if (m) casca = +m[1]; }
    } catch (err) { /* sem casca publicada ainda */ }
    const minha = +(localStorage.getItem('jj-casca') || 0);
    if (casca && minha && casca > minha) {
      msg.textContent = 'Há um app novo (casca ' + casca + ').';
      btn.textContent = 'Baixar o app novo'; btn.disabled = false;
      btn.onclick = () => { location.href = CASCA_APK; };
      return;
    }
    msg.textContent = 'Você já está na versão mais nova.';
  } catch (err) {
    msg.textContent = 'Não consegui procurar agora (sem internet?).';
  }
  btn.disabled = false;
};
if (localStorage.getItem('jj-atualizou')) {
  try { localStorage.removeItem('jj-atualizou'); } catch (err) { /* segue */ }
  setTimeout(() => { const el = $('aj-versao'); lanche('App atualizado.'); }, 800);
}

// ================= AVISOS =================
function talvezPedirAvisos(t) {
  if (!t || !(t.hora || t.lembrete) || DEMO) return;
  const st = lerLS('jj-avisos', {});
  if (st.ligado || st.perguntado) return;
  st.perguntado = Date.now(); gravarLS('jj-avisos', st);
  setTimeout(abrirPedidoAvisos, 400);
}
function abrirPedidoAvisos() {
  const el = h(`<div class="pedido-avisos">
    <i class="sino"><svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg></i>
    <h2>Posso te avisar na hora certa?</h2>
    <ul><li><b>8:00</b> resumo das tarefas do dia</li><li><b>na hora</b> lembrete de cada tarefa com horário</li><li><b>22:00</b> hora da entrevista</li></ul>
    <button class="botao menta grande" data-a="sim">Permitir avisos</button>
    <button class="link" data-a="nao">Agora não</button>
  </div>`);
  el.querySelector('[data-a="nao"]').onclick = fecharCamada;
  el.querySelector('[data-a="sim"]').onclick = async () => {
    try { await inscreverAvisos(); fecharCamada(); avisar('Avisos ligados.'); if (telaAtual === 'ajustes') renderAjustes(); }
    catch (err) { avisar(err.message === 'negado' ? 'Os avisos estão bloqueados. Segure o ícone do Journal na tela inicial › Informações do app › Notificações › ligar.' : 'Não consegui ligar: ' + err.message); }
  };
  abrirFolha(el);
}
const deB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
/**
 * Garante que este aparelho está inscrito nos avisos. A nuvem apaga a inscrição quando o Google a recusa (foi o que
 * aconteceu ao trocar o navegador pelo app, em 12/11/2026: os lembretes pararam em silêncio). Por isso o app se
 * reinscreve sozinho uma vez por dia (e quando o "Testar" acha zero aparelhos), com um endereço novo.
 */
async function renovarInscricao() {
  if (DEMO || typeof Notification === 'undefined' || Notification.permission !== 'granted' || !('serviceWorker' in navigator) || !('PushManager' in window)) return false;
  const reg = await navigator.serviceWorker.ready;
  const { chave } = await nuvem('/avisos/chave', null, 'GET');
  let sub = await reg.pushManager.getSubscription();
  if (sub) { try { await sub.unsubscribe(); } catch (err) { /* segue */ } }
  sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: deB64url(chave) });
  await nuvem('/avisos/inscrever', { inscricao: sub.toJSON(), aparelho: navigator.userAgent.includes('Android') ? 'celular' : 'outro' });
  gravarLS('jj-avisos', { ...lerLS('jj-avisos', {}), ligado: true, renovado: hoje() });
  return true;
}
setTimeout(() => { if (lerLS('jj-avisos', {}).renovado !== hoje()) renovarInscricao().catch(() => { /* tenta de novo na próxima abertura */ }); }, 5000);

async function inscreverAvisos() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) throw new Error('este navegador não aceita avisos');
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('negado');
  const reg = await navigator.serviceWorker.ready;
  const { chave } = await nuvem('/avisos/chave', null, 'GET');
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: deB64url(chave) });
  await nuvem('/avisos/inscrever', { inscricao: sub.toJSON(), aparelho: navigator.userAgent.includes('Android') ? 'celular' : 'outro' });
  gravarLS('jj-avisos', { ...lerLS('jj-avisos', {}), ligado: true });
}

// ================= navegação e endereços vindos dos avisos =================
function iconesBarra() {
  document.querySelectorAll('.barra button').forEach((b) => {
    const img = b.querySelector('img');
    const ativoB = b.hasAttribute('aria-current');
    img.src = `icons/nav/${img.dataset.icone}-${ativoB ? 'ativo' : 'inativo'}.svg`;
  });
}
window.aoMostrarTela = (tela) => {
  iconesBarra();
  if (tela === 'inicio') renderInicio();
  if (tela === 'tarefas') { renderTarefas(); sincTarefas(); }
  if (tela === 'journal') { renderJournal(); window.JJ_PC?.renderPortal?.(); }
  if (tela === 'ajustes') window.JJ_PC?.renderAjustes?.();
  if (tela === 'habitos') mostrarPainelHab(painelHab);
};
let painelHab = 'hoje';
function mostrarPainelHab(p) {
  painelHab = p;
  $('hab-hoje').setAttribute('aria-pressed', String(p === 'hoje'));
  $('hab-mes').setAttribute('aria-pressed', String(p === 'mes'));
  $('hab-painel-hoje').hidden = p !== 'hoje';
  $('hab-painel-mes').hidden = p !== 'mes';
  if (p === 'mes') { mesRef = deChave(atual); mesRef.setDate(1); renderMes(); } else renderHoje();
}
$('hab-hoje').onclick = () => mostrarPainelHab('hoje');
$('hab-mes').onclick = () => mostrarPainelHab('mes');

function seguirEndereco(hash) {
  if (!hash) return;
  if (hash === '#tarefas-hoje') { vista = 'hoje'; irPara('tarefas'); }
  else if (hash === '#entrevista') abrirEntrevistaDeHoje();
  // #ditar: microfone do widget (casca 5) — abre direto o ditado de tarefas, que mostra as tarefas para confirmar
  else if (hash === '#ditar') { vista = 'hoje'; irPara('tarefas'); setTimeout(ditarTarefas, 250); }
  else if (hash.startsWith('#boletim=')) {
    // #boletim=<data>&k=<chave>: vem do botão do Telegram. A chave fica só neste aparelho.
    const p = new URLSearchParams(hash.slice(1));
    if (p.get('k')) gravarLS('jj-jv11', { k: p.get('k') });
    if (/^\d{4}-\d{2}-\d{2}$/.test(p.get('boletim') || '')) setTimeout(() => abrirBoletim(p.get('boletim')), 400);
  }
  else if (hash.startsWith('#tarefa=')) {
    // #tarefa=<id> abre o detalhe; #tarefa=<id>&reagendar abre direto a folha Reagendar (toque no aviso).
    irPara('tarefas');
    const [bruto, ...resto] = hash.slice(8).split('&');
    const id = decodeURIComponent(bruto), reagendar = resto.includes('reagendar');
    let tentativas = 0;
    const abrir = () => {
      if (T.lista[id]) return reagendar ? abrirReagendar(id) : abrirDetalhe(id);
      if (++tentativas < 12) setTimeout(abrir, 500); // as tarefas ainda estão chegando da nuvem
    };
    setTimeout(abrir, 300);
  }
  history.replaceState(null, '', location.pathname + location.search);
}
navigator.serviceWorker?.addEventListener('message', (ev) => { if (ev.data && ev.data.abrir) seguirEndereco(ev.data.abrir); });
window.JJ_SEGUIR = seguirEndereco;

// ---------- widget (casca 5) ----------
// Garrafas tocadas no widget com o app fechado chegam como "pendentes": valem como se fossem tocadas aqui.
// Depois de qualquer mudança, o widget recebe a água e as tarefas de hoje.
function widgetSincronizar() {
  if (!NATIVO || typeof NATIVO.widgetAgua !== 'function' || DEMO) return;
  try {
    const pend = NATIVO.widgetAgua();
    if (pend) {
      const w = JSON.parse(pend);
      if (/^\d{4}-\d{2}-\d{2}$/.test(w.dia || '')) {
        const r = dia(w.dia);
        if (r.agua !== w.agua) { r.agua = w.agua; NATIVO.widgetAguaAplicada(); salvar(); if (typeof renderHoje === 'function') renderHoje(); renderInicio(); return; }
      }
      NATIVO.widgetAguaAplicada();
    }
    const k = hoje();
    const tarefasHoje = vivas().filter((t) => !t.feita && t.data && t.data <= k).length;
    NATIVO.atualizarWidget(k, lerDia(k).agua || 0, tarefasHoje);
  } catch (err) { /* o widget nunca atrapalha */ }
}
let widgetT = null;
window.JJ_WIDGET = () => { clearTimeout(widgetT); widgetT = setTimeout(widgetSincronizar, 300); };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') window.JJ_WIDGET(); });
setTimeout(widgetSincronizar, 1200);

// Compartilhar → Journal (Android): o link/texto chega como ?title=&text=&url=. Abre uma folha com duas escolhas:
// virar tarefa (vai para o PC pela troca de tarefas) ou virar nota do celular.
function abrirCompartilhado(partes) {
  const vistos = new Set();
  const texto = partes.filter((p) => { const t = p.trim(); if (!t || vistos.has(t)) return false; vistos.add(t); return true; }).join('\n').slice(0, 4000);
  if (!texto) return;
  const linhas = texto.split('\n');
  const el = h(`<div class="compartilhado"><h2>Guardar no Journal</h2>
    <p class="comp-previa">${e(texto.slice(0, 300))}${texto.length > 300 ? '…' : ''}</p>
    <button class="botao menta grande" data-a="tarefa">Virar tarefa</button>
    <button class="botao grande" data-a="nota">Virar nota</button></div>`);
  el.querySelector('[data-a="tarefa"]').onclick = async () => {
    const titulo = linhas[0].slice(0, 200);
    criarTarefa({ titulo, notas: linhas.slice(1).join('\n') || null, data: hoje() });
    await fecharCamada();
    irPara('tarefas');
    lanche('Tarefa criada com o que você compartilhou.');
  };
  el.querySelector('[data-a="nota"]').onclick = async () => {
    await fecharCamada();
    editarNota({ titulo: linhas[0].length <= 80 && linhas.length > 1 ? linhas[0] : '', texto: linhas[0].length <= 80 && linhas.length > 1 ? linhas.slice(1).join('\n') : texto });
  };
  abrirFolha(el);
}
{
  const q = new URLSearchParams(location.search);
  if (q.has('title') || q.has('text') || q.has('url')) {
    const partes = [q.get('title') || '', q.get('text') || '', q.get('url') || ''];
    history.replaceState(null, '', location.pathname);
    setTimeout(() => abrirCompartilhado(partes), 500);
  }
}

// Tweet do dia pelo serviço do Journal (Gemini); o app.js chama ao fim da entrevista.
window.tweetPelaNuvem = async (texto) => (await nuvem('/tweet', { texto })).tweet || null;
window.renderNovo = () => { renderInicio(); renderTarefas(); renderJournal(); };
window.aoSincronizar = async () => {
  const antes = ligacao;
  await buscarLigacao();
  if (!antes && ligacao) { renderNovo(); sincTarefas(); }
  enviarFotosPendentes();
  try { if (window.jjEspelho) window.jjEspelho.agendar(500); } catch (err) { /* o espelho nunca atrapalha */ }
};
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { sincTarefas(); renderInicio(); pedirAgenda(); } });
// 2.104.0: compromissos do Google Agenda (pela nuvem) no Hoje da Início e nas abas Hoje e Próximos das Tarefas.
function pedirAgenda() { if (DEMO) return; atualizarAgenda(nuvem).then((mudou) => { if (mudou) { renderInicio(); renderTarefas(); } }); }
pedirAgenda();
setInterval(() => { if (document.visibilityState === 'visible') sincTarefas(); }, 60000);

// ================= PÁGINAS DO PC (Etapa 2) =================
// Seção nova e separada (paginas.js, pc-sync.js, armazem.js): só ela usa o IndexedDB "jj-dados". Se falhar ao carregar, o resto do app segue igual.
import('./paginas.js').then((m) => m.iniciar({ abrirCamada, fecharCamada, abrirFolha, buscarLigacao, nuvem })).catch((err) => console.warn('páginas do PC indisponíveis:', err));
// A aba Journal organizada como o PC (espaços, linha do tempo única, Pessoas e lugares). Se não carregar, vale o Journal de antes.
// Finanças (financas.js): lançamentos do banco, categorias e dúvidas. As ligações abaixo são tudo o que ele precisa do app.
const ligacoesFinancas = { nuvem, abrirFolha, abrirCamada, fecharCamada, abrirDesbloqueio: () => window.JJ_PC?.abrir?.(), abrirFinancas: () => { window.irPara('journal'); window.JJ_JOR?.abrirFinancas?.(); } };
import('./financas.js').then((m) => m.iniciar(ligacoesFinancas)).catch((err) => console.warn('Finanças indisponíveis:', err));
import('./journal-pc.js').then((m) => m.iniciar({ financas: ligacoesFinancas, tarefas: vivas, alternarFeita, criarTarefaDoTexto: (texto) => { const r = lerTarefaRapida(texto, hoje()); if (r.titulo) criarTarefa(r); }, ESPACOS, itensJournal, fotosJournal, cartao, atalhoEntrevista, abrirItem, abrirCamada, fecharCamada, abrirFolha, carregarFoto, temNews, desenharNews: () => { renderNews(); atualizarEdicoes(); }, mudouAlgo: () => { pintarAniversarios(); pintarNeste(); } })).catch((err) => console.warn('Journal por espaços indisponível:', err));

// ================= ESPELHO CIFRADO DOS DADOS (Etapa 2, Fase 4c) =================
// Segundo canal, em paralelo ao backup do GitHub: dias, notas, memórias, contadores, hábitos e plano também vão (cifrados) pela nuvem
// e voltam do PC. Só roda com a chave dos dados aberta; sem ela nada muda. Junta com o mesmo juntar.js do GitHub (idempotente).
// Áudio original das entrevistas (audio.js): sobe cifrado em segundo plano e toca com o texto andando junto.
import('./fotos-entrevista.js').catch((err) => console.warn('fotos da entrevista indisponíveis:', err));
import('./audio.js').then((m) => { window.JJAudio = m; if (!DEMO) m.iniciarSubida({ buscarLigacao }); }).catch((err) => console.warn('áudio das entrevistas indisponível:', err));
import('./espelho.js').then((m) => m.iniciar({
  demo: DEMO, nuvem, buscarLigacao,
  lerDados: () => dados,
  juntar: (local, remoto) => JJ.juntar(local, remoto),
  aoAplicar: (junto) => { dados = junto; HABITOS = JJH.habitosDe(dados); fotoDias = copiaDias(dados.dias); salvar(); renderTudo(); },
})).catch((err) => console.warn('espelho dos dados indisponível:', err));

// ================= dados de exemplo (?demo) =================
function tarefasDeExemplo() {
  const k = hoje(), t0 = Date.now();
  const l = [
    ['Pagar a conta de luz', somaDias(k, -1), null, 'Casa', true],
    ['Ligar para o dentista', k, '10:00', null, false],
    ['Revisar o roteiro do curso', k, null, 'Curso', false, 'plano:x'],
    ['Comprar fita crepe', k, '18:30', 'Casa', false],
    ['Enviar o relatório', somaDias(k, 1), '09:00', 'Trabalho', true],
    ['Treino de perna', somaDias(k, 2), '07:00', null, false],
    ['Ler o capítulo 3', null, null, 'Curso', false],
    ['Trocar a lâmpada da cozinha', null, null, 'Casa', false],
  ];
  const lista = {};
  l.forEach(([titulo, data, hora, projeto, importante, origem], i) => {
    const id = 'ex' + i;
    lista[id] = { id, titulo, data, hora, projeto, importante, origem: origem || null, etiquetas: [], feita: false, criada: t0 - i, mudou: t0 };
  });
  lista.exf = { id: 'exf', titulo: 'Montar a estante', data: somaDias(k, -2), projeto: 'Casa', feita: true, concluidaEm: t0, etiquetas: [], criada: t0, mudou: t0 };
  if (!dados.contadores) dados.contadores = [{ id: 'c1', nome: 'Casa nova', data: somaDias(k, 23) }, { id: 'c2', nome: 'Sem açúcar', data: somaDias(k, -41) }];
  if (!dados.notas) dados.notas = [
    { id: 'n1', espaco: 'cursos', titulo: 'Ideias para a aula 4', texto: 'Começar pelo exemplo da padaria. Mostrar o antes e o depois.', data: somaDias(k, -1), t: t0 },
    { id: 'n2', espaco: 'journal', titulo: 'Caminhada no parque', texto: 'O céu ficou laranja perto das seis. Muita gente com cachorro.', data: somaDias(k, -3), t: t0 },
  ];
  return { desde: 0, lista, pend: {}, quando: Date.now() };
}

// ================= começo =================
const inicialTela = new URLSearchParams(location.search).get('tela');
irPara(inicialTela && document.getElementById('tela-' + inicialTela) ? inicialTela : 'inicio');
// O Chrome (motor do app) oferece senha, cartão e endereço nos campos. Aqui nenhum campo é desse tipo: desliga.
// ("off" é ignorado pelo Chrome nesses casos; um valor que não existe é o jeito de ele desistir.)
function semSugestoes(raiz) {
  raiz.querySelectorAll('input, textarea').forEach((c) => {
    if (c.dataset.sem) return;
    c.dataset.sem = '1';
    c.setAttribute('autocomplete', c.type === 'password' ? 'new-password' : 'nope');
    c.setAttribute('data-lpignore', 'true');
    c.setAttribute('data-form-type', 'other');
  });
}
semSugestoes(document);
new MutationObserver((ms) => { if (ms.some((m) => m.addedNodes.length)) semSugestoes(document); }).observe(document.body, { childList: true, subtree: true });
seguirEndereco(location.hash);
buscarLigacao().then(() => { renderNovo(); sincTarefas(); });
enviarFotosPendentes();

// ================= DESLIZAR PARA OS LADOS (2.72) =================
// Deslizar o dedo para a esquerda/direita troca a aba de Tarefas (Hoje ↔ Próximos ↔ Sem data ↔ Projetos)
// e o dia em Hábitos. Só conta um gesto bem horizontal, para não brigar com a rolagem da página.
function aoDeslizar(el, paraEsquerda, paraDireita) {
  if (!el) return;
  let x0 = null, y0 = 0;
  el.addEventListener('touchstart', (ev) => {
    if (ev.touches.length !== 1 || ev.target.closest('input, textarea, select, .faixa-rola, .quadro-colunas')) { x0 = null; return; }
    x0 = ev.touches[0].clientX; y0 = ev.touches[0].clientY;
  }, { passive: true });
  el.addEventListener('touchend', (ev) => {
    if (x0 === null) return;
    const dx = ev.changedTouches[0].clientX - x0, dy = ev.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
    if (dx < 0) paraEsquerda(); else paraDireita();
  }, { passive: true });
}
{
  const ordem = () => [...$('tar-abas').querySelectorAll('button')].map((b) => b.dataset.v);
  const ir = (passo) => {
    const o = ordem(), i = o.indexOf(vista);
    const nova = o[Math.min(o.length - 1, Math.max(0, i + passo))];
    if (nova && nova !== vista) { vista = nova; projetoAberto = null; renderTarefas(); }
  };
  aoDeslizar($('tela-tarefas') || $('tar-lista'), () => ir(1), () => ir(-1));
  aoDeslizar($('hab-painel-hoje'), () => { if (!$('dia-prox').disabled) $('dia-prox').click(); }, () => { if (!$('dia-ant').disabled) $('dia-ant').click(); });
}
