import { route, routes, roles } from '../plugin-orca/flow.mjs'
import { skills, books } from '../plugin-orca/catalog.mjs'

const $ = (s) => document.querySelector(s)
const sample = 'Corrija o erro de login e valide o fluxo com um teste.'
export function openHarness({ show, title, bridge, escape: esc, execute }) {
  show(
    title,
    `<div id="factoryFlow">
    <div class="hTabs"><button data-pane="planner">Fluxo</button><button data-pane="skills">Skills · 66</button><button data-pane="books">Playbooks · 22</button></div>
    <div id="planner">
      <label for="requestText">Pedido</label>
      <textarea id="requestText" rows="3" maxlength="2100" placeholder="${sample}"></textarea>
      <div id="flowPreview"></div>
      <p id="flowHint" role="status">Prévia local. Nenhum pedido foi enviado.</p>
      <div class="actions"><button data-act="connect" class="outline">Integrações</button><button class="primary" id="launchFlow" hidden>Executar no Orca</button></div>
    </div>
    <div id="library" hidden>
      <input type="search" id="searchSkills" aria-label="Buscar no catálogo" placeholder="Buscar por nome ou descrição"/>
      <div id="catalogRows"></div>
    </div>
  </div>`,
    'harness',
  )
  const box = $('#factoryFlow'),
    input = $('#requestText'),
    search = $('#searchSkills'),
    start = $('#launchFlow'),
    hint = $('#flowHint')
  let pane = 'planner',
    team,
    loading = false
  function preview() {
    const request = input.value.trim()
    const f = route(request || sample, team?.edit ?? !bridge)
    const seats = team?.selected || []
    const who = {
      lead: seats[0],
      worker: seats[1],
      comments: seats[2] || seats[0],
      judge: seats[2] || seats[0],
      a: seats[0],
      b: seats[1],
    }
    $('#flowPreview').innerHTML =
      `<div class="flowTitle"><span>${esc(f.panel || f.title)}</span><small>${f.write ? 'Edição permitida' : 'Leitura'}</small></div>
      <p>${esc(f.goal)}</p>
      <ol class="phases">${f.plan.map((s, i) => `<li><span>${String(i + 1).padStart(2, '0')}</span><div><b>${esc(s.title)}</b><small>${esc(roles[s.role])}${who[s.role] ? ' · ' + esc(who[s.role]) : ''}${s.parallel ? ' · Em paralelo' : ''}</small></div></li>`).join('')}</ol>
      <div class="skillPills">${[...new Set([...f.named, ...f.plan.flatMap((s) => s.skills)])].map((id) => `<span>${esc(id)}</span>`).join('')}</div>`
    start.disabled = !request || loading
    if (team?.selected?.length && team.harness)
      hint.textContent =
        team.name +
        ' · ' +
        f.plan.length +
        ' sessões' +
        (f.write ? ', até 3 extras se houver correção' : '') +
        '. Usa a cota dos agentes selecionados.'
  }
  function library() {
    const entries =
      pane === 'skills' ? Object.entries(skills) : books.map((id) => [id, routes[id].join(' · ')])
    const query = search.value.trim().toLowerCase()
    const rows = entries.filter(([id, desc]) => (id + ' ' + desc).toLowerCase().includes(query))
    $('#catalogRows').innerHTML =
      rows
        .map(
          ([id, desc]) =>
            `<button class="catalogItem" data-pick="${esc(id)}"><b>/${esc(id)}</b><small>${esc(desc)}</small></button>`,
        )
        .join('') || '<p>Nenhum item encontrado.</p>'
  }
  function select(next) {
    pane = next
    for (const b of box.querySelectorAll('[data-pane]'))
      b.setAttribute('aria-pressed', String(b.dataset.pane === pane))
    $('#planner').hidden = pane !== 'planner'
    $('#library').hidden = pane === 'planner'
    if (pane === 'planner') preview()
    else {
      search.value = ''
      library()
      search.focus()
    }
  }
  box.onclick = (e) => {
    const b = e.target.closest('button')
    if (b?.dataset.pane) select(b.dataset.pane)
    if (b?.dataset.pick) {
      input.value = '/' + b.dataset.pick + ' ' + input.value.replace(/^(?:\/[-\w]+\s*)+/, '')
      select('planner')
      input.focus()
    }
  }
  input.oninput = preview
  search.oninput = library
  select(pane)
  if (bridge)
    bridge
      .request('office.team', {})
      .then((info) => {
        if (!box.isConnected) return
        team = info
        if (info.selected?.length && info.harness) {
          start.hidden = false
          preview()
        } else
          hint.textContent = info.error || 'Ative a equipe com pstack em Integrações para executar.'
      })
      .catch(() => {
        hint.textContent = 'Confira o serviço local em Integrações.'
      })
  start.onclick = async () => {
    if (!input.value.trim() || loading || !team?.workspace) return
    loading = true
    start.disabled = true
    try {
      await execute(input.value.trim(), team.workspace)
    } catch {
      hint.textContent =
        'Não foi possível iniciar. Confira o projeto ativo e aguarde o fim da rodada atual.'
    } finally {
      loading = false
      start.disabled = false
    }
  }
}
