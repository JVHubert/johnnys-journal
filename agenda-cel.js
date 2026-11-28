// Google Agenda no celular (2.104.0). Só leitura. Os compromissos vêm do serviço da nuvem (GET /agenda), que lê
// o link secreto guardado lá (ligar-agenda-na-nuvem.cmd no PC). Fica uma cópia no aparelho (jj-agenda) para
// abrir sem internet; atualiza ao abrir o app e quando ele volta para a tela, no máximo a cada 10 minutos.
const CHAVE = 'jj-agenda'
const DEZ_MIN = 10 * 60 * 1000
const DIAS_A_FRENTE = 14

const ler = () => { try { return JSON.parse(localStorage.getItem(CHAVE)) || null } catch { return null } }
const gravar = (v) => { try { localStorage.setItem(CHAVE, JSON.stringify(v)) } catch { /* segue */ } }
const chave = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

let buscando = null
/** Busca na nuvem se a cópia tiver mais de 10 min (ou `forcar`). `nuvem` é a função do novo.js. Devolve se mudou. */
export function atualizarAgenda(nuvem, forcar = false) {
  const c = ler()
  if (!forcar && c && Date.now() - c.quando < DEZ_MIN) return Promise.resolve(false)
  if (buscando) return buscando
  const hoje = new Date()
  const ate = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + DIAS_A_FRENTE)
  buscando = nuvem(`/agenda?de=${chave(hoje)}&ate=${chave(ate)}`, null, 'GET')
    .then((r) => {
      const antes = JSON.stringify(c?.eventos || [])
      gravar({ quando: Date.now(), configurada: !!r.configurada, eventos: r.eventos || [], erro: r.erro || '' })
      return JSON.stringify(r.eventos || []) !== antes
    })
    .catch(() => false)
    .finally(() => { buscando = null })
  return buscando
}

/** Os compromissos que tocam o dia "AAAA-MM-DD", em ordem de horário (dia inteiro primeiro). */
export function eventosDoDia(dia) {
  return (ler()?.eventos || [])
    .filter((ev) => ev.inicio.slice(0, 10) <= dia && ev.fim.slice(0, 10) >= dia)
    .sort((a, b) => (a.diaInteiro === b.diaInteiro ? a.inicio.localeCompare(b.inicio) : a.diaInteiro ? -1 : 1))
}

/** A linha de um compromisso (HTML): hora (ou "dia todo"), título e lugar; tocar abre o dia no Google Agenda. */
export function htmlEvento(ev, dia) {
  const hora = ev.diaInteiro || ev.inicio.slice(0, 10) !== dia ? 'dia todo' : ev.inicio.slice(11, 16)
  const [a, m, d] = dia.split('-').map(Number)
  return `<a class="ev-linha" href="https://calendar.google.com/calendar/r/day/${a}/${m}/${d}" target="_blank" rel="noopener">
    <span class="ev-hora">${esc(hora)}</span><span class="ev-titulo">${esc(ev.titulo)}${ev.lugar ? `<small>${esc(ev.lugar)}</small>` : ''}</span></a>`
}
