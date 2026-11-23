// Tarefa ditada guarda a gravação (2.100): dita com microfone falso, a nuvem (falsa) devolve a tarefa, a tarefa criada leva
// o recibo do áudio com o texto inteiro, vai assim para a troca com o PC, e o detalhe mostra "De onde ela veio" com o player
// tocando. Tarefa da entrevista leva o trecho dito na anotação.
// node testes/tarefa-com-audio.test.cjs [pasta para prints]   (PLAYWRIGHT_CORE aponta para o playwright-core)
const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const RAIZ = path.resolve(__dirname, '..');
const PRINTS = process.argv[2] || null;
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/json' };
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const NUVEM = 'https://nuvem-falsa.test';
const vigia = setTimeout(() => { console.log('FALHA tempo esgotado'); process.exit(3); }, 120000);
const FALA = 'Preciso comprar ração do cachorro amanhã e lembrar de ligar para a Marília.';

function wav(seg) {
  const taxa = 16000, n = seg * taxa;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(taxa, 24); b.writeUInt32LE(taxa * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let k = 0, i = 44; k < n; k++, i += 2) b.writeInt16LE(Math.round(9000 * Math.sin(k / 12)), i);
  return b;
}

(async () => {
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    const f = path.join(RAIZ, u === '/' ? 'index.html' : u);
    if (!f.startsWith(RAIZ) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TIPOS[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  }).listen(0);
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'tar-audio-'));
  const microfone = path.join(pasta, 'mic.wav');
  fs.writeFileSync(microfone, wav(20));
  const nav = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${microfone}`, '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, permissions: ['microphone'], serviceWorkers: 'block' });
  const pedidos = [];
  await ctx.route(NUVEM + '/**', async (rota) => {
    const url = rota.request().url();
    const corpo = JSON.parse(rota.request().postData() || '{}');
    pedidos.push({ url, corpo });
    if (url.endsWith('/ditado')) {
      return rota.fulfill({ json: { texto: FALA, tarefas: [
        { titulo: 'Comprar ração do cachorro', frase: 'Comprar ração do cachorro amanhã', data: corpo.hoje, hora: null, projeto: null, etiquetas: [], importante: false, notas: null },
        { titulo: 'Ligar para a Marília', frase: 'Ligar para a Marília', data: corpo.hoje, hora: null, projeto: null, etiquetas: [], importante: false, notas: null },
      ] } });
    }
    if (url.endsWith('/tarefas-da-entrevista')) {
      return rota.fulfill({ json: { tarefas: [{ titulo: 'Achar um ateliê', frase: 'Achar um ateliê', data: null, hora: null, projeto: null, etiquetas: [], notas: null, provavel: true, trecho: 'queria achar um ateliê de cerâmica' }] } });
    }
    if (url.endsWith('/tarefas/sincronizar')) return rota.fulfill({ json: { desde: Date.now(), tarefas: [], recusadas: [] } });
    return rota.fulfill({ json: {} });
  });
  const p = await ctx.newPage();
  const erros = [];
  p.on('pageerror', (e) => erros.push(e.message));
  await p.addInitScript((url) => localStorage.setItem('jj-nuvem', JSON.stringify({ url, segredo: 'x' })), NUVEM);
  await p.goto(`http://localhost:${srv.address().port}/index.html?demo`);
  await p.waitForFunction(() => window.JJAudio && typeof window.tarefasDaEntrevista === 'function');
  const print = async (nome) => { if (PRINTS) { fs.mkdirSync(PRINTS, { recursive: true }); await p.screenshot({ path: path.join(PRINTS, nome + '.png') }); } };
  const tarefa = (titulo) => p.evaluate((x) => Object.values(JJ_TAREFAS().lista).find((t) => t.titulo === x), titulo);

  // 1. Dita, para, cria as duas
  await p.evaluate(() => irPara('tarefas'));
  await p.click('#tar-ditar');
  await p.waitForSelector('#dit-parar');
  await espera(3500);
  await p.click('#dit-parar');
  await p.waitForSelector('#dit-salvar:not([hidden])');
  await print('1-conferir');
  await p.click('#dit-salvar');
  await p.waitForFunction(() => Object.values(JJ_TAREFAS().lista).some((t) => t.titulo === 'Ligar para a Marília'));
  const a = await tarefa('Comprar ração do cachorro'), b = await tarefa('Ligar para a Marília');
  assert.ok(a.audio && /^aud\/[0-9a-f]{16}$/.test(a.audio.chave), 'a tarefa leva o recibo do áudio');
  assert.strictEqual(b.audio.chave, a.audio.chave, 'as duas tarefas da mesma fala apontam para a mesma gravação');
  assert.ok(a.audio.duracao >= 2 && a.audio.duracao < 10, 'duração da fala: ' + a.audio.duracao);
  assert.strictEqual(a.audio.segmentos[0][2], FALA, 'o texto inteiro do que foi dito vai junto');
  assert.ok(await p.evaluate((c) => JJAudio.estaNaNuvem({ chave: c, partes: 1 }).then((x) => x === false), a.audio.chave), 'o som ficou guardado neste celular (esperando subir)');

  // 2. Fica na fila da troca com o PC (a troca manda a tarefa inteira; no modo de demonstração ela não roda)
  assert.ok(await p.evaluate((id) => !!JSON.parse(JSON.stringify(JJ_TAREFAS())).pend[id], a.id), 'a tarefa com áudio vai na próxima troca');

  // 3. Detalhe: "De onde ela veio" com o player; toca e não para ao mexer na tarefa
  await p.evaluate((x) => { const el = [...document.querySelectorAll('.tarefa-corpo')].find((c) => c.textContent.includes(x)); el.click(); }, a.titulo);
  await p.waitForSelector('.det2-audio .aud-play');
  assert.match(await p.textContent('.det2-audio-rot'), /De onde ela veio/);
  await p.click('.det2-audio .aud-play');
  await p.waitForFunction(() => { const x = document.querySelector('.det2-audio audio'); return x && x.src && !x.paused; }, null, { timeout: 8000 });
  await p.click('[data-acao="importante"]');
  await espera(400);
  assert.strictEqual(await p.evaluate(() => !document.querySelector('.det2-audio audio').paused), true, 'continua tocando depois de mexer na tarefa');
  await p.click('.det2-audio [data-a="texto"]');
  assert.match(await p.textContent('.det2-audio .aud-texto'), /ração do cachorro/);
  await print('2-detalhe');
  // Tarefa sem gravação não mostra nada
  await p.click('.det2-voltar');
  await espera(400);
  const semAudio = await p.evaluate(() => [...document.querySelectorAll('.tarefa-corpo')].map((c) => c.textContent).find((x) => !/ração|Marília/.test(x)));
  assert.ok(semAudio, 'há tarefa sem gravação na lista');
  await p.evaluate((x) => { const el = [...document.querySelectorAll('.tarefa-corpo')].find((c) => c.textContent.includes(x)); el.click(); }, semAudio.trim().slice(0, 12));
  await espera(300);
  assert.strictEqual(await p.$('.det2-audio'), null, 'sem gravação, sem player');
  await p.click('.det2-voltar');
  await espera(400);

  // 4. Entrevista: o trecho dito vira a anotação
  await p.evaluate(() => window.tarefasDaEntrevista('2026-11-23', 'queria achar um ateliê de cerâmica', () => {}));
  await p.waitForSelector('#tde-criar');
  await espera(700);
  await p.click('#tde-criar');
  await espera(500);
  const at = await tarefa('Achar um ateliê');
  assert.match(at.notas || '', /Você disse na entrevista: “queria achar um ateliê de cerâmica”/);

  assert.deepStrictEqual(erros, [], 'sem erros na página');
  console.log('OK tarefa com áudio (ditado, troca, detalhe, entrevista)');
  clearTimeout(vigia);
  await nav.close(); srv.close();
})().catch((e) => { console.log('FALHA', e.message); process.exit(1); });
