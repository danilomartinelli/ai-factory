import { route, routes, roles, providersByRole } from '../plugin-orca/flow.mjs'
import { skills, books } from '../plugin-orca/catalog.mjs'

const $ = (s) => document.querySelector(s)
const sample = 'Corrija o erro de login e valide o fluxo com um teste.'
let draft = ''
export function openHarness({ show, title, bridge, escape: esc, onStart }) {
  show(
    title,
    `<div id="factoryFlow">
    <div class="hTabs"><button data-pane="planner">Fluxo</button><button data-pane="skills">Skills · 66</button><button data-pane="books">Playbooks · 22</button></div>
    <div id="planner">
      <label for="requestText">Pedido</label>
      <textarea id="requestText" rows="3" maxlength="2100" placeholder="${sample}"></textarea>
      <div id="flowTarget"></div>
      <p id="flowHint" role="status">Prévia local. Nenhum pedido foi enviado.</p>
      <div class="actions"><button class="primary" id="launchFlow" disabled ${bridge ? '' : 'hidden'}>Executar no Orca</button><button id="refreshFlow" class="outline" hidden>Atualizar fluxo</button><button data-act="connect" class="outline">Integrações</button></div>
      <div id="flowPreview"></div>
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
    hint = $('#flowHint'),
    target = $('#flowTarget'),
    retry = $('#refreshFlow')
  input.value = draft
  let pane = 'planner',
    team,
    loading = false
  const saved = () => !!(team?.selected?.length && team.harness)
  function providers() {
    const provider = target.querySelector('select')?.value
    return saved() ? team.selected : provider ? [provider] : []
  }
  function preview() {
    draft = input.value
    const request = draft.trim()
    const f = route(request || sample, saved() ? team.edit : !bridge)
    const who = providersByRole(providers())
    $('#flowPreview').innerHTML =
      `<div class="flowTitle"><span>${esc(f.panel || f.title)}</span><small>${f.write ? 'Edição permitida' : 'Leitura'}</small></div>
      <p>${esc(f.goal)}</p>
      <ol class="phases">${f.plan.map((s, i) => `<li><span>${String(i + 1).padStart(2, '0')}</span><div><b>${esc(s.title)}</b><small>${esc(roles[s.role])}${who[s.role] ? ' · ' + esc(who[s.role]) : ''}${s.parallel ? ' · Em paralelo' : ''}</small></div></li>`).join('')}</ol>
      <div class="skillPills">${[...new Set([...f.named, ...f.plan.flatMap((s) => s.skills)])].map((id) => `<span>${esc(id)}</span>`).join('')}</div>`
    start.disabled = !request || loading || !team || !providers().length
    if (!loading && team && providers().length)
      hint.textContent =
        (saved() ? 'Equipe ativa' : 'Rodada avulsa em leitura, sem salvar a equipe') +
        ' · ' +
        f.plan.length +
        ' sessões' +
        (f.write ? ', até 3 extras se houver correção' : '') +
        '. Usa a cota dos agentes selecionados.' +
        (team.hostId?.startsWith('runtime:')
          ? ' O pedido passa pelo CLI do Orca. Evite segredos.'
          : '')
  }
  function library() {
    const entries =
      pane === 'skills'
        ? Object.entries(skills)
        : books.map((id) => [id, routes[id].join(' · ')])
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
    if (!loading && b?.dataset.pick) {
      input.value = '/' + b.dataset.pick + ' ' + input.value.replace(/^(?:\/[-\w]+\s*)+/, '')
      select('planner')
      input.focus()
    }
  }
  input.oninput = preview
  search.oninput = library
  select(pane)
  function busy(value) {
    loading = value
    input.readOnly = value
    for (const el of box.querySelectorAll('button, select')) el.disabled = value
    start.disabled = value || !input.value.trim() || !providers().length
  }
  async function load() {
    team = undefined
    target.replaceChildren()
    retry.hidden = true
    start.disabled = true
    hint.textContent = 'Consultando o projeto e os provedores do Orca…'
    try {
      const info = await bridge.request('office.team', {}, { timeoutMs: 16000 })
      if (!box.isConnected) return
      if (info.error || !info.workspace) {
        hint.textContent = info.error || 'Escolha o projeto em Integrações.'
        retry.hidden = false
        return
      }
      team = info
      target.innerHTML =
        '<p class="projectPath"><b>' +
        esc(team.name) +
        '</b>' +
        (team.execution ? ' · ' + esc(team.execution) : '') +
        '</p>'
      if (!saved()) {
        if (!team.agents?.length) {
          hint.textContent =
            'Nenhum provedor detectado. Abra um agente de terminal neste projeto do Orca e atualize o fluxo.'
          retry.hidden = false
          return
        }
        target.insertAdjacentHTML(
          'beforeend',
          '<label for="flowProvider">Provedor para todas as etapas</label><select id="flowProvider">' +
            team.agents
              .map((id) => '<option value="' + esc(id) + '">' + esc(id) + '</option>')
              .join('') +
            '</select>',
        )
        target.querySelector('select').onchange = preview
      }
      preview()
    } catch {
      hint.textContent =
        'O Orca não respondeu. Confira a conexão do projeto e atualize o fluxo.'
      retry.hidden = false
    }
  }
  if (bridge) {
    retry.onclick = load
    load()
  }
  start.onclick = async () => {
    const goal = input.value.trim()
    if (!goal || loading || !team?.workspace || !providers().length) return
    busy(true)
    retry.hidden = true
    hint.textContent = 'Confirmando o projeto e iniciando a rodada…'
    try {
      const { workspace, hostId, path } = team
      const result = await bridge.request(
        'office.flow',
        {
          goal,
          workspace,
          hostId,
          path,
          agents: providers(),
          once: !saved(),
          edit: saved() && !!team.edit,
        },
        { timeoutMs: 24000 },
      )
      if (!box.isConnected || !box.closest('dialog')?.open) return
      if (result.error || !result.id) {
        hint.textContent =
          result.error || 'O Orca não confirmou o pedido. Confira Tarefas → Delegadas.'
        retry.hidden = false
        return
      }
      draft = ''
      onStart(result.id)
    } catch {
      hint.textContent =
        'Sem confirmação do Orca. Confira Tarefas → Delegadas antes de tentar novamente.'
      retry.hidden = false
    } finally {
      busy(false)
    }
  }
}
