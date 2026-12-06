// Entrevista de domingo: no domingo a entrevista do dia ganha os temas da semana (ENTREVISTA_DOMINGO em app.js);
// nos outros dias e nas entrevistas antigas nada muda. Só dados de demonstração (?demo), nada é salvo.
// node testes/entrevista-domingo.test.cjs   (PLAYWRIGHT_CORE aponta para o playwright-core)
const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const RAIZ = path.resolve(__dirname, '..');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/json' };
const vigia = setTimeout(() => { console.log('FALHA tempo esgotado'); process.exit(3); }, 120000);

(async () => {
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    const f = path.join(RAIZ, u === '/' ? 'index.html' : u);
    if (!f.startsWith(RAIZ) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TIPOS[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  }).listen(0);
  const nav = await chromium.launch({ channel: 'msedge', headless: true });
  const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  const erros = [];
  p.on('pageerror', (e) => erros.push(e.message));
  await p.goto(`http://localhost:${srv.address().port}/index.html?demo`);
  await p.waitForFunction(() => typeof window.escolherDiaDaEntrevista === 'function' && typeof temasDaEntrevista === 'function');

  const DOM = '2026-12-06', SAB = '2026-12-05', DOM_ANTIGO = '2026-11-29';
  const nomes = (e) => p.evaluate((e) => temasDaEntrevista(e).map((t) => t.tema), e);

  // 1. a lista do domingo: semana antes de "A próxima semana", sem "Amanhã"
  const lista = await nomes({ modo: 'dia', lista: 'domingo' });
  assert.deepStrictEqual(lista.slice(-3), ['A semana que passou', 'Como você está', 'A próxima semana']);
  assert.ok(!lista.includes('Amanhã'));
  assert.strictEqual(lista.length, 9);
  assert.strictEqual((await nomes({ modo: 'dia' })).length, 7, 'sem a marca, a lista é a de sempre');
  assert.strictEqual((await nomes({ modo: 'memoria' })).length, 7);
  assert.strictEqual((await nomes(null)).length, 7);

  // 2. entrevista nova num domingo ganha a marca e mostra "1 de 9"; num sábado não
  await p.evaluate(([dom, sab]) => { atual = dom; iniciarEnt('dia'); }, [DOM, SAB]);
  assert.strictEqual(await p.evaluate(() => ent.lista), 'domingo');
  assert.match(await p.textContent('#ent-prog'), /^1 de 9/);
  await p.evaluate(() => { ent.passo = 7; renderPasso(); });
  assert.strictEqual(await p.textContent('#ent-tema'), 'Como você está');
  assert.ok((await p.textContent('#ent-perguntas')).includes('Uma música que você ouviu nesta semana.'));
  await p.evaluate(() => { ent.passo = 8; renderPasso(); });
  assert.strictEqual(await p.textContent('#ent-prox'), 'Terminar');
  // grava resposta no último tema: a marca vai junto para o dia guardado
  await p.evaluate(() => { document.getElementById('ent-resposta').value = 'semana boa'; guardarResposta(); });
  const guardada = await p.evaluate((k) => dados.dias[k].entrevista, DOM);
  assert.strictEqual(guardada.lista, 'domingo');
  assert.strictEqual(guardada.respostas[8], 'semana boa');
  // o texto para o Claude usa o nome certo do tema
  assert.ok((await p.evaluate((e) => textoParaClaude(e), guardada)).includes('## A próxima semana\nsemana boa'));
  // reabrir: continua com 9 temas
  await p.evaluate((k) => { atual = k; iniciarEnt('dia'); }, DOM);
  assert.match(await p.textContent('#ent-prog'), /^1 de 9/);

  await p.evaluate((k) => { atual = k; iniciarEnt('dia'); }, SAB);
  assert.strictEqual(await p.evaluate(() => ent.lista), undefined);
  assert.match(await p.textContent('#ent-prog'), /^1 de 7/);

  // 3. entrevista antiga de domingo (sem marca, com respostas) continua com 7 temas, mesmo reaberta num domingo
  await p.evaluate((k) => { const r = dia(k); r.entrevista = { modo: 'dia', data: k, respostas: ['a', 'b', '', '', '', '', 'amanhã eu vou'], t: Date.now() }; salvar(); atual = k; iniciarEnt('dia'); }, DOM_ANTIGO);
  assert.strictEqual(await p.evaluate(() => ent.lista), undefined);
  assert.match(await p.textContent('#ent-prog'), /^1 de 7/);
  await p.evaluate(() => { document.getElementById('ent-resposta').value = 'mexi'; guardarResposta(); });
  assert.strictEqual(await p.evaluate((k) => dados.dias[k].entrevista.lista, DOM_ANTIGO), undefined, 'guardar de novo não põe a marca');
  assert.ok((await p.evaluate((k) => textoParaClaude(dados.dias[k].entrevista), DOM_ANTIGO)).includes('## Amanhã\namanhã eu vou'));

  // 4. contagem "n de N temas" nos cartões e em Guardadas
  await p.evaluate((k) => { atual = k; renderHoje(); }, DOM);
  assert.match(await p.textContent('#ent-hoje-status'), /feita · 1 de 9 temas/);
  await p.evaluate((k) => { atual = k; renderHoje(); }, DOM_ANTIGO);
  assert.match(await p.textContent('#ent-hoje-status'), /feita · 2 de 7 temas|feita · 3 de 7 temas/);

  // 5. entrevista vazia/apagada num domingo (sem respostas) ganha a lista nova
  await p.evaluate(() => { const r = dia('2026-11-22'); r.entrevista = { modo: 'dia', data: '2026-11-22', respostas: [], apagada: true, t: Date.now() }; atual = '2026-11-22'; iniciarEnt('dia'); });
  assert.strictEqual(await p.evaluate(() => ent.lista), 'domingo');

  assert.deepStrictEqual(erros, []);
  console.log('OK entrevista de domingo');
  await nav.close(); srv.close(); clearTimeout(vigia);
})().catch((err) => { console.log('FALHA', err.message); process.exit(1); });
