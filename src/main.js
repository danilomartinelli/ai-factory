import { roles, stations, providersByRole } from '../plugin-orca/flow.mjs'
import { openHarness } from './harness'
import { Workflow } from 'lucide'
import { bridge, officeStream } from './orca'
import './style.css'
import { office } from './office'
import { simulation, names } from './sim'
import codex from '@lobehub/icons-static-svg/icons/openai.svg?raw'
import claude from '@lobehub/icons-static-svg/icons/claude-color.svg?raw'
import cursor from '@lobehub/icons-static-svg/icons/cursor.svg?raw'
import grok from '@lobehub/icons-static-svg/icons/grokbot.svg?raw'
import gemini from '@lobehub/icons-static-svg/icons/gemini-color.svg?raw'
import {
  createElement,
  MessagesSquare,
  Users,
  Layers,
  Box,
  PanelsTopLeft,
  ListTodo,
  Plug,
  Plus,
  ChevronDown,
  Pause,
  Play,
  Check,
  Maximize,
  Minimize,
  Minus,
  Scan,
  Bot,
  Activity,
  History,
  FileCode2,
  CircleCheck,
  X,
  Radio,
  Gamepad2,
  Clock3,
  TriangleAlert,
  Download,
  Copy,
  Send,
} from 'lucide'

const $ = (s) => document.querySelector(s)
const ic = (n) => createElement(n, { 'aria-hidden': 'true' }).outerHTML
const esc = (v) =>
  String(v)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const btn = (icon, title, action, cl = 'icon') =>
  `<button data-act="${action}" class="${cl}" title="${title}" aria-label="${title}">${ic(icon)}</button>`
const colors = ['#61b9ff', '#ff9466', '#b58bff', '#56dabb', '#ffcd63', '#ff8bc6']
const logo = (i) =>
  `<div class="logo" style="--color:${colors[i]}">${[codex, claude, cursor, gemini, ic(Bot), grok][i]}</div>`
const sim = simulation()
const local =
  !!bridge || (!import.meta.env.DEV && ['localhost', '127.0.0.1'].includes(location.hostname))
const phases = {
  start: 'Processando solicitação',
  read: 'Consultando arquivos',
  edit: 'Editando arquivos',
  tool: 'Usando ferramenta',
  terminal: 'Usando o terminal',
}
const roleOffice = () =>
  live &&
  !!bridge &&
  (state.meeting
    ? !!state.meeting.flow
    : state.roster?.harness !== false && state.service?.managed !== false)
const robotName = (i) => (roleOffice() ? roles[stations[i]] : names[i])
const robotLogo = (i) =>
  roleOffice() ? `<div class="logo" style="--color:${colors[i]}">${ic(Bot)}</div>` : logo(i)
const belongs = (t, i) => t.agent === i && (!roleOffice() || !!t.role)
const running = (i) => state.tasks.filter((t) => belongs(t, i) && t.status === 'running')
function activityLabel(i, t) {
  if (roleOffice() && !t && !attending(i)) {
    if (!connected) return 'Conectando ao Orca'
    const provider = providersByRole(state.roster?.agents || [])[stations[i]]
    return provider ? 'Provedor · ' + provider : 'Configure a equipe em Integrações'
  }
  if (t?.delegated || t?.native) return t.title
  if (state.tasks.some((j) => belongs(j, i) && j.status === 'waiting') && !t)
    return 'Aguardando sua resposta no Orca'
  if (state.nativeOnly) return 'Aguardando atividade no Orca'
  if (attending(i))
    return state.meeting.speaker === i
      ? 'Preparando resposta'
      : i === state.messages?.[0]?.agent
        ? 'Falando'
        : 'Ouvindo a equipe'
  if (live && i >= 4 && state.automation?.mode === 'rules') return 'Apoio por regras locais'
  if (live && i >= 4)
    return state.members?.includes(i) ? 'Disponível para reunião' : 'Aguardando configuração'
  if (!live) return t?.title || 'Aguardando tarefa'
  if (!connected) return 'Reconectando ao painel'
  if (!t)
    return i === 3
      ? 'Integração manual'
      : state.seen?.[i]
        ? 'Aguardando nova tarefa'
        : 'Aguardando primeiro evento'
  const count = running(i).length
  return count > 1 ? count + ' sessões em andamento' : phases[t.phase] || t.title
}

let state = sim,
  live = false,
  connected = false,
  paused = false,
  speed = 1,
  view = -1,
  modalPage = '',
  lastLog,
  toastTimer
const modal = $('dialog')
function toast(text) {
  clearTimeout(toastTimer)
  $('#toast').textContent = text
  $('#toast').classList.add('show')
  toastTimer = setTimeout(() => $('#toast').classList.remove('show'), 3000)
}
$('nav').innerHTML = ['Escritório', 'Tarefas', 'Harness', 'Integrações']
  .map(
    (v, i) =>
      `<button data-act="${['home', 'tasks', 'harness', 'connect'][i]}" aria-label="${v}" class="${!i ? 'active' : ''}">${ic([PanelsTopLeft, ListTodo, Workflow, Plug][i])}<span>${v}</span></button>`,
  )
  .join('')
$('#add').innerHTML = ic(Plus) + 'Nova tarefa'
$('#add').dataset.act = 'new'
$('#zoom').innerHTML =
  btn(Minus, 'Diminuir zoom', 'minus') +
  '<span>100%</span>' +
  btn(Plus, 'Aumentar zoom', 'plus') +
  '<i></i>' +
  btn(Scan, 'Centralizar câmera', 'home')
const labels = names.map((v, i) => {
  const tag = document.createElement('button')
  tag.className = 'tag'
  tag.dataset.act = 'bot' + i
  tag.innerHTML = '<span class="dot"></span>' + v
  const speech = document.createElement('span')
  speech.className = 'speech'
  speech.dataset.act = 'messages'
  tag.style.setProperty('--color', colors[i])
  tag.append(speech)
  $('#tags').append(tag)
  return tag
})
let scene
try {
  scene = office(
    $('#room'),
    labels,
    details,
    (v) => ($('#zoom span').textContent = Math.round(v * 100) + '%'),
  )
} catch (e) {
  console.error(e)
  $('#room').innerHTML =
    '<p class="warning">Ative o WebGL 2 no navegador para ver o escritório 3D.</p>'
  $('#tags').hidden = true
}
let floor = 0,
  feedMode = 'chat',
  lastMessage = null,
  wasMeeting = false
const attending = (i) =>
  !!state.meeting && (!live || (state.meeting.participants ?? state.members)?.includes(i))
const modeLabel = {
  orca: 'Agentes do Orca',
  rules: 'Regras locais',
  models: 'Modelos',
  off: 'Desativada',
  sim: 'Simulação',
}
let autoId = null
function followDelegation() {
  const room = state.meeting
  const id = room?.automatic ? room.id : null
  if (id === autoId) return
  const leaving = !!autoId && !room
  autoId = id
  if (!id && !leaving) return
  if (id) feedMode = 'chat'
  floor = id ? 1 : 0
  scene?.changeFloor(floor)
  document.body.classList.toggle('upstairs', floor === 1)
  focusAt(-1)
  renderFeed()
}
function residents() {
  return names
    .map((_, i) => i)
    .filter((i) => (floor === 1 ? i >= 4 || attending(i) : i < 4 && !attending(i)))
}
function changeFloor(index, focus = -1) {
  floor = index
  scene?.changeFloor(index)
  document.body.classList.toggle('upstairs', !!index)
  focusAt(focus)
  refresh()
}
function navigateToBot(i) {
  changeFloor(i >= 4 || attending(i) ? 1 : 0, i)
}
function chatLine({ agent, to, text, time, mode, actor, target }) {
  return `<div class="chatLine" style="--color:${colors[agent]}"><div>${actor && mode === 'orca' ? robotLogo(agent) : logo(agent)}<b>${esc(actor || names[agent])}</b><span>→ ${esc(target || names[to])}</span><time>${new Date(time).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time></div><p>${esc(text)}</p>${mode ? '<small>' + modeLabel[mode] + '</small>' : ''}</div>`
}
function renderFeed() {
  const list = state.messages || []
  const content = list.map(chatLine).join('') || '<p class="sub">Nenhuma conversa ainda.</p>'
  const header = $('#activity h2')
  header.innerHTML = `<button data-act="chat" class="${feedMode === 'chat' ? 'chosen' : ''}">${ic(MessagesSquare)}Conversas</button><button data-act="activity" class="${feedMode === 'activity' ? 'chosen' : ''}">${ic(Activity)}Atividade</button>${btn(History, 'Abrir histórico', 'log')}`
  $('#feed').innerHTML = feedMode === 'chat' ? content : events(state.log.slice(0, 10))
  if (modalPage === 'log')
    $('#history').innerHTML = feedMode === 'chat' ? content : events(state.log)
}
function displayTeam() {
  const present = residents()
  document.querySelectorAll('.agent').forEach((row, i) => (row.hidden = !present.includes(i)))
  $('#agents .count').textContent = present.length
  $('#agents').classList.toggle('compact', !!state.meeting)
  $('#return').hidden = !!present.length
  const list = state.messages || []
  const speech = list.find(
    (m) =>
      present.includes(m.agent) &&
      (live ? Date.now() - m.time < 8500 : state.clock - m.at < 9.8),
  )
  labels.forEach((tag, i) => {
    const b = tag.querySelector('.speech')
    let text = i === speech?.agent ? speech.text : ''
    if (!speech && state.meeting?.speaker === i) text = 'Pensando…'
    if (b.textContent !== text) b.textContent = text
    tag.classList.toggle('speaking', !!text)
  })
  if (lastMessage !== list[0] || state.log[0] !== lastLog) {
    lastLog = state.log[0]
    lastMessage = list[0]
    renderFeed()
  }
  const inRoom = !!state.meeting
  const auto = state.meeting?.automatic
  const action = state.nativeOnly
    ? 'Ativar delegação'
    : inRoom
      ? floor
        ? auto
          ? 'Parar delegação'
          : 'Encerrar reunião'
        : 'Ver reunião'
      : 'Reunir equipe'
  const status = $('#autoStatus')
  const label = auto
    ? state.meeting.flow || modeLabel[state.meeting.mode] + ' · ' + names[state.meeting.source]
    : state.automation?.harness
      ? 'pstack'
      : modeLabel[state.automation?.mode]
  status.hidden = !auto && (!live || !label)
  status.title = state.nativeOnly ? 'Conectar o AI Factory local' : 'Ver tarefas delegadas'
  status.dataset.act = state.nativeOnly ? 'connect' : 'delegated'
  status.textContent = state.nativeOnly
    ? 'Somente Orca'
    : label
      ? (state.meeting?.flow ? 'pstack · ' : 'Delegação · ') +
        label +
        (state.automation?.queued ? ' · ' + state.automation.queued + ' na fila' : '')
      : ''
  if ($('#meeting .invite')?.textContent !== action)
    $('#meeting').innerHTML =
      `<button class="invite" data-act="meet" title="${action}" aria-label="${action}">${ic(inRoom && floor ? X : Users)}${action}</button>`
  if (!state.meeting?.error) $('#meeting .fault')?.remove()
  if (state.meeting?.error && !$('#meeting .fault'))
    $('#meeting').insertAdjacentHTML(
      'afterbegin',
      '<span class="fault">' + esc(state.meeting.error) + '</span>',
    )
  if (inRoom !== wasMeeting) {
    wasMeeting = inRoom
    if (!inRoom && floor === 1 && !live) {
      floor = 0
      document.body.classList.remove('upstairs')
      scene?.changeFloor(0)
      focusAt(-1)
      queueMicrotask(refresh)
    }
    if (!inRoom && floor === 1 && view >= 0 && view < 4) focusAt(-1)
    controls()
  }
  return speech?.agent ?? -1
}
async function meetingCommand(action, goal, workspace) {
  if (bridge)
    return bridge.request(
      'office.meeting',
      action === 'finish'
        ? { action, id: state.meeting.id }
        : { action, goal, ...(workspace ? { workspace } : {}) },
    )
  const response = await fetch('/api/meeting', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-AI-Factory': 'meeting' },
    body: JSON.stringify({ action, goal, id: state.meeting?.id }),
  })
  if (!response.ok) throw Error()
}
async function meet() {
  if (state.nativeOnly) return setup()
  if (state.meeting) {
    if (!floor) return changeFloor(1)
    if (!live) sim.finish()
    else
      try {
        await meetingCommand('finish')
      } catch {
        return toast('Não foi possível encerrar a reunião.')
      }
    changeFloor(0)
    return
  }
  let native
  if (live && bridge && state.service?.managed) {
    if (state.automation?.mode !== 'orca' && !state.members?.length) return commands.harness()
    if (state.automation?.mode === 'orca') {
      try {
        native = await bridge.request('office.team', {})
      } catch {
        return setup()
      }
      if (!native.selected?.length) return commands.harness()
    }
  }
  if (live && !native && (!local || !connected || !(state.members?.length >= 2))) {
    show(
      ic(Users) + 'Reunir equipe',
      `<p>Para conversar ao vivo, configure dois ou mais modelos com uma API compatível com Chat Completions.</p><ol><li>Na pasta local do projeto, copie <b>team.example.json</b> para <b>team.local.json</b>.</li><li>Defina a URL, o modelo e, quando necessário, a chave de cada participante. ${bridge ? 'Reabra o Orca.' : 'Reinicie o painel com <b>npm start</b>.'}</li></ol><p>A delegação por regras já funciona sem modelos. Para compartilhar pedidos com os modelos automaticamente, use <b>"automatic": true</b>. As chamadas podem gerar custos.</p><div class="actions"><button class="primary" data-act="tryMeet">Simular reunião</button><button class="outline" data-act="connect">Integrações</button></div>`,
    )
    return
  }
  const members = live ? state.members : names.map((_, i) => i)
  show(
    ic(Users) + 'Reunir equipe',
    `
 <p>${native?.execution ? esc(native.name) + ' · ' + esc(native.execution) : '2º andar · Sala de estratégia'}</p>
 <div class="roster">${native ? (native.harness ? stations.slice(0, 4).map((role) => roles[role]) : native.selected).map((id) => '<span>' + esc(id) + '</span>').join('') : members.map((i) => `<span>${logo(i)}${names[i]}</span>`).join('')}</div>
 <form><label for="goal">Objetivo da reunião</label><textarea id="goal" required maxlength="180" rows="2">Planejar a próxima entrega do painel</textarea>
 <p>${native ? 'Os agentes usarão as contas e permissões do Orca. A rodada consome cota e pode gerar custos.' : live ? 'O objetivo e as falas serão enviados aos modelos configurados. Esta rodada pode gerar custos. Nenhum arquivo será alterado.' : 'Os agentes vão simular uma conversa e dividir o objetivo em seis tarefas.'}</p>
 <div class="actions"><button class="primary">${ic(Users)}Iniciar reunião</button><button type="button" data-act="close" class="outline">Cancelar</button></div></form>`,
  )
  $('#goal').select()
  $('form').onsubmit = async (e) => {
    e.preventDefault()
    const goal = $('#goal').value.trim()
    if (!goal) return
    if (!live) {
      sim.gather(goal)
      paused = false
    } else {
      const submit = $('form .primary')
      submit.disabled = true
      try {
        await meetingCommand('start', goal, native?.workspace)
      } catch {
        submit.disabled = false
        submit.textContent = 'Falha. Tentar de novo'
        return
      }
    }
    modal.close()
    feedMode = 'chat'
    changeFloor(1)
    renderFeed()
  }
}
// Live updates must not remove an open menu or the button holding focus.
function menuTrigger(id, action, icon, label) {
  const container = $('#' + id)
  let button = container.firstElementChild
  if (!button) {
    button = document.createElement('button')
    button.dataset.act = action
    button.setAttribute('aria-haspopup', 'true')
    button.setAttribute('aria-expanded', 'false')
    container.append(button)
  }
  if (button.textContent !== label) {
    button.innerHTML = ic(icon) + '<span>' + esc(label) + '</span>' + ic(ChevronDown)
    button.setAttribute('aria-label', label)
  }
}
function controls() {
  const action = live ? 'Detecção automática' : 'Nova tarefa'
  $('#add').setAttribute('aria-label', action)
  $('#add').innerHTML = ic(live ? Radio : Plus) + (live ? 'Detecção' : 'Nova tarefa')
  menuTrigger(
    'mode',
    'mode',
    live ? Radio : Gamepad2,
    !live ? 'Simulação' : connected ? 'Ao vivo' : 'Sem conexão',
  )
  menuTrigger('floors', 'floor', Layers, floor ? '2º · Estratégia' : '1º · Engenharia')
  menuTrigger('cameras', 'camera', Box, view < 0 ? 'Visão geral' : robotName(view))
  const full = document.body.classList.contains('immersive')
  $('#expand').innerHTML = btn(
    full ? Minimize : Maximize,
    full ? 'Mostrar painel' : 'Expandir escritório',
    'full',
  )
  $('#playback').innerHTML = live
    ? ''
    : btn(paused ? Play : Pause, paused ? 'Retomar simulação' : 'Pausar simulação', 'pause') +
      `<i></i><button title="Velocidade da simulação" data-act="speed">${speed}×</button>`
}
function focusAt(i) {
  view = i
  scene?.moveTo(i)
  controls()
}
$('#agents').innerHTML =
  `<h2>${ic(Bot)}Agentes <span class="count">4</span></h2>` +
  names
    .map(
      (name, i) =>
        `<button class="agent" data-act="bot${i}" style="--color:${colors[i]}">${logo(i)}<div class="info"><div class="liner"><b>${name}</b><span class="status"></span></div><span class="sub"></span><div class="prog"></div></div></button>`,
    )
    .join('')
$('#agents').insertAdjacentHTML(
  'beforeend',
  '<button id="return" data-act="level1">Equipe no 2º andar ↗</button>',
)
$('#activity').innerHTML =
  `<h2>${ic(Activity)}Atividade ${btn(History, 'Histórico de atividade', 'log')}</h2><div id="feed"></div>`
const active = (i) => state.tasks.find((t) => belongs(t, i) && t.status === 'running')
const progress = (t) =>
  !t || t.status !== 'running'
    ? ''
    : `<div class="progress"><div class="track">${t.progress == null ? '<div class="pulse"></div>' : '<div style="width:' + t.progress + '%"></div>'}</div>${t.progress == null ? '' : Math.floor(t.progress) + '%'}</div>`
const events = (list) =>
  list
    .map(({ agent, type, text, time, actor }) => {
      const [icon, c] = {
        done: [CircleCheck, '#58dfa1'],
        code: [FileCode2, colors[agent]],
        start: [Play, colors[agent]],
        error: [TriangleAlert, '#ff9477'],
        queue: [Clock3, '#b9bdc9'],
      }[type]
      return `<div class="event" style="--color:${c}"><span class="glyph">${ic(icon)}</span><p><b>${esc(actor || names[agent])}</b> ${esc(text)}</p><time>${new Date(time).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time></div>`
    })
    .join('') || '<p class="sub">Aguardando atividade dos agentes.</p>'
function refresh() {
  followDelegation()
  const working = names.map((_, i) => {
    const t = active(i)
    const row = document.querySelectorAll('.agent')[i]
    const title = state.meeting?.names?.[i] || robotName(i)
    if (row.dataset.roles !== String(roleOffice())) {
      row.dataset.roles = String(roleOffice())
      row.querySelector('.logo').outerHTML = robotLogo(i)
    }
    row.querySelector('b').textContent = title
    labels[i].childNodes[1].nodeValue = title
    const cl = (t || attending(i)) && !paused ? 'busy' : 'idle'
    labels[i].firstChild.className = 'dot ' + cl
    const status = row.querySelector('.status')
    status.className = 'status ' + cl
    status.innerHTML =
      '<span class="dot"></span>' +
      (paused
        ? 'Pausado'
        : t?.delegated
          ? 'Delegada'
          : attending(i)
            ? 'Reunião'
            : t
              ? 'Ativo'
              : state.tasks.some((t) => belongs(t, i) && t.status === 'waiting')
                ? 'Aguardando'
                : live
                  ? roleOffice()
                    ? state.roster?.agents.length
                      ? 'Configurado'
                      : 'Sem equipe'
                    : 'Inativo'
                  : 'Livre')
    row.querySelector('.sub').textContent = activityLabel(i, t)
    const prog = row.querySelector('.prog')
    if (attending(i)) {
      prog.innerHTML = ''
      return !!t
    }
    if (t && prog.firstChild && t.progress != null) {
      prog.querySelector('.track div').style.width = t.progress + '%'
      prog.firstChild.lastChild.nodeValue = Math.floor(t.progress) + '%'
    } else if (!t || !prog.firstChild) prog.innerHTML = progress(t)
    return !!t
  })
  const speaker = displayTeam()
  scene?.animate(
    paused ? 0 : live ? 1 : speed,
    working,
    names.map((_, i) => i).filter(attending),
    speaker,
  )
  if (modalPage === 'setup') renderSignals()
  if (modalPage === 'tasks') renderTasks()
  if (modalPage === 'round') renderRound()
  if (modalPage === 'bot') renderDetail()
}
function show(title, body, page = '') {
  modalPage = page
  modal.classList.toggle('setup', page === 'setup')
  modal.classList.toggle('workflow', page === 'harness')
  modal.innerHTML = '<h2>' + title + btn(X, 'Fechar', 'close') + '</h2>' + body
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
}
modal.onclose = () => {
  modalPage = ''
}
modal.onclick = (e) => {
  if (
    e.target === modal &&
    !(
      e.clientX >= modal.offsetLeft &&
      e.clientX <= modal.offsetLeft + modal.offsetWidth &&
      e.clientY >= modal.offsetTop &&
      e.clientY <= modal.offsetTop + modal.offsetHeight
    )
  )
    modal.close()
}
function optionList(i) {
  return names
    .map((n, id) => `<option value="${id}" ${id === i ? 'selected' : ''}>${n}</option>`)
    .join('')
}
const statusLabel = {
  running: 'Em andamento',
  done: 'Concluída',
  waiting: 'Aguardando',
  queued: 'Na fila',
  error: 'Falhou',
  cancel: 'Interrompida',
  stale: 'Sem sinal',
}
function taskCard(t) {
  return `<div class="task" style="--color:${colors[t.agent]}"><div class="liner"><b>${esc(t.actor || names[t.agent])}</b><span class="status ${t.status === 'error' ? 'err' : ['queued', 'stale', 'cancel', 'waiting'].includes(t.status) ? 'idle' : 'busy'}">${statusLabel[t.status]}</span></div><p>${esc(t.title)}</p>${t.delegated ? '<small>De ' + names[t.source] + ' · ' + modeLabel[t.mode] + '</small>' : ''}${t.playbook ? `<div class="taskMeta">${esc(t.playbook)} · ${esc(t.provider || roles[t.role] || t.role)} · etapa ${t.stage}${t.audit ? ' · ' + esc(t.audit) : ''}</div><div class="skillPills">${t.skills.map((id) => '<span>' + esc(id) + '</span>').join('')}</div>` : ''}${t.result ? '<p class="answer">' + esc(t.result) + '</p>' : ''}${progress(t)}</div>`
}
let selected = 0,
  filter = 'all'
function renderDetail() {
  const t = active(selected)
  const queued = state.tasks.filter((j) => belongs(j, selected) && j.status === 'queued')
  $('#detail').innerHTML =
    (t
      ? running(selected).map(taskCard).join('')
      : '<p>' + (live ? 'Sem execução ativa.' : 'Livre para uma nova tarefa.') + '</p>') +
    (queued.length ? '<p>' + queued.length + ' na fila</p>' : '') +
    '<h3>Atividade recente</h3>' +
    events(state.log.filter((l) => belongs(l, selected)).slice(0, 3))
}
function details(i) {
  selected = i
  show(
    robotLogo(i) + robotName(i),
    '<div id="detail"></div><div class="actions"><button class="primary" data-act="assign">' +
      (live ? ic(Radio) + 'Integrações' : ic(Plus) + 'Nova tarefa') +
      '</button><button class="outline" data-act="locate">' +
      ic(Scan) +
      'Ver estação</button></div>',
    'bot',
  )
  renderDetail()
}
function renderTasks() {
  const list = state.tasks.filter(
    (t) => filter === 'all' || (filter === 'delegated' && t.delegated) || filter === t.status,
  )
  $('#tasks').innerHTML = list.map(taskCard).join('') || '<p>Nenhuma tarefa nesta lista.</p>'
}
function renderRound() {
  const box = $('#roundTasks')
  const steps = state.tasks.filter((t) => t.parent === box.dataset.job).reverse()
  const running = steps.find((t) => t.status === 'running')
  const error = steps.find((t) => t.status === 'error')
  $('#roundStatus').textContent = !connected
    ? 'Aguardando conexão com o Orca…'
    : running
      ? 'Em andamento · ' + (running.actor || running.title)
      : error
        ? error.result || 'A rodada falhou. Confira as etapas abaixo.'
        : !steps.length
          ? 'Pedido recebido. Aguardando as etapas no Orca…'
          : steps.some((t) => t.status === 'cancel')
            ? 'Rodada interrompida.'
            : steps.every((t) => t.status === 'done')
              ? 'Rodada concluída.'
              : 'Preparando a próxima etapa…'
  box.innerHTML = steps.map(taskCard).join('')
}
function followRound(id) {
  if (!live) setMode(true)
  feedMode = 'chat'
  renderFeed()
  show(
    ic(Workflow) + 'Harness · pstack',
    '<p id="roundStatus" role="status"></p><div class="actions"><button class="outline" data-act="close">Ver escritório</button><button class="outline" data-act="harness">Voltar ao fluxo</button></div><div id="roundTasks" data-job="' +
      esc(id) +
      '"></div>',
    'round',
  )
  renderRound()
}
function tasks() {
  show(
    ic(ListTodo) + 'Tarefas',
    `<div class="filters">${['Todas', 'Ativas', 'Na fila', 'Concluídas', 'Delegadas'].map((s, i) => `<button data-act="filter${i}" class="${!i ? 'on' : ''}">${s}</button>`).join('')}</div><div id="tasks"></div>`,
    'tasks',
  )
  filter = 'all'
  renderTasks()
}
function newTask(i) {
  if (live) return setup()
  show(
    ic(Plus) + 'Nova tarefa',
    `<p>Na simulação, pedidos ao Codex, Claude ou Cursor convocam a equipe automaticamente.</p><form><label for="assignee">Agente</label><select id="assignee">${optionList(i)}</select><label for="prompt">Descrição da tarefa</label><textarea id="prompt" maxlength="140" placeholder="Ex. Revisar a página de login" rows="3" required></textarea><div class="actions"><button class="primary">${ic(Send)}Criar tarefa</button><button data-act="close" type="button" class="outline">Cancelar</button></div></form>`,
  )
  $('#prompt').focus()
  $('form').onsubmit = (e) => {
    e.preventDefault()
    const p = $('#prompt').value.trim()
    if (!p) return $('#prompt').focus()
    const id = +$('#assignee').value
    const queue = sim.create(id, p)
    if (id < 3) {
      sim.request(id, p)
      paused = false
      controls()
    }
    modal.close()
    refresh()
    if (id < 3) return
    toast(
      queue ? 'Tarefa adicionada à fila de ' + names[id] : 'Tarefa atribuída a ' + names[id],
    )
  }
}
function renderSignals() {
  const el = $('#signals')
  if (!el) return
  const detection = $('#chatDetection')
  if (detection && live) detection.textContent = state.roster?.detection || ''
  const server = $('#serverInfo')
  if (server) {
    const localServer = state.service
    server.textContent = !live
      ? 'Volte ao modo Ao vivo para ver o servidor.'
      : localServer?.port
        ? (localServer.managed
            ? 'Servidor iniciado pelo Orca'
            : 'Servidor existente conectado') +
          ' · 127.0.0.1:' +
          localServer.port
        : state.nativeOnly
          ? 'Falha ao iniciar. Confira a permissão de escrita na pasta ai-factory. Tentaremos de novo automaticamente.'
          : 'Conectando ao servidor local…'
  }
  $('#automationInfo').textContent = state.nativeOnly
    ? 'Orca conectado · serviço local ausente'
    : live && state.automation
      ? 'Delegação · ' +
        (state.automation.harness ? 'pstack' : modeLabel[state.automation.mode])
      : 'Delegação automática'
  el.innerHTML = names
    .slice(0, 3)
    .map((name, i) => {
      const seen = live && connected && state.seen?.[i]
      const remoteChat =
        live && connected && state.roster?.chatProviders?.includes(name.toLowerCase())
      const session =
        live &&
        connected &&
        state.tasks.find((t) => t.native && t.agent === i && t.status !== 'done')
      const text = session
        ? session.status === 'waiting'
          ? 'Orca aguarda resposta'
          : 'Ativo no Orca'
        : remoteChat
          ? 'Chat remoto detectado'
          : state.nativeOnly
            ? 'Sem serviço local'
            : !local
              ? 'Hook local'
              : !live
                ? 'Simulação'
                : !connected
                  ? 'Sem conexão'
                  : !seen
                    ? 'Aguardando evento'
                    : state.tasks.some((t) => t.agent === i && t.auto && t.status === 'running')
                      ? 'Trabalhando'
                      : 'Último sinal às ' + new Date(seen).toLocaleTimeString('pt-BR')
      return `<div class="signal">${logo(i)}<b>${['Codex', 'Claude Code', 'Cursor Agent'][i]}</b><span class="status ${seen || session || remoteChat ? 'busy' : 'idle'}"><span class="dot"></span>${text}</span></div>`
    })
    .join('')
}
let chosenProject, chosenTarget
async function loadTeam(workspace) {
  const box = $('#nativeTeam')
  if (!box) return
  chosenProject = undefined
  try {
    box.textContent = 'Buscando provedores do Orca…'
    const info = await bridge.request('office.team', workspace ? { workspace } : {}, {
      timeoutMs: 16000,
    })
    if (box !== $('#nativeTeam')) return
    chosenProject = info.workspace
    chosenTarget = { hostId: info.hostId, path: info.path }
    const picker = info.projects?.length
      ? `<label>Projeto do Orca<select id="projectChoice">${info.workspace ? '' : '<option value="">Escolha um projeto</option>'}${info.projects.map((p) => `<option value="${esc(p.id)}" ${p.id === info.workspace ? 'selected' : ''}>${esc(p.name)} · ${p.hostId === 'local' ? 'Local' : 'Remoto'} · ${esc(p.path)}</option>`).join('')}</select></label>`
      : ''
    const refresh = '<button class="outline" data-act="refreshTeam">Atualizar lista</button>'
    if (info.error) {
      box.innerHTML = picker + '<p>' + esc(info.error) + '</p>' + refresh
      return
    }
    const remote = info.hostId && info.hostId !== 'local'
    const viaOrca = info.hostId === 'orca'
    $('#hookLocation').textContent = info.hooksMachine
      ? 'Instalação dos hooks · ' + info.hooksMachine
      : ''
    $('#hookHelp').textContent = remote
      ? 'Os hooks deste computador só detectam pedidos locais. A detecção dos chats remotos usa a conexão do Orca.'
      : 'Para detectar pedidos locais, instale os hooks de Codex, Claude Code e Cursor. Isso atualiza as configurações dos três aplicativos e requer Node.js 22.12+.'
    const selected = info.selected.length ? info.selected : info.agents.slice(0, 2)
    const opts = (i) =>
      info.agents
        .map(
          (id) =>
            `<option value="${esc(id)}" ${id === selected[i] ? 'selected' : ''}>${esc(id)}</option>`,
        )
        .join('')
    box.innerHTML =
      picker +
      `<div class="teamTitle"><b>${esc(info.name)}</b><span>${info.selected.length ? 'Ativa' : 'Inativa'}</span></div>` +
      (info.execution
        ? `<p class="projectPath"><b>Execução</b> · ${esc(info.execution)}</p>`
        : '') +
      (info.path
        ? `<p class="projectPath">${viaOrca ? 'Via Orca' : remote ? 'Remoto' : 'Local'} · ${esc(info.path)}</p>`
        : '') +
      (viaOrca
        ? '<p>Projeto em foco no Orca. Sem acesso à pasta local, use Harness → Fluxo ou Reunir equipe. Os hooks locais não iniciam rodadas neste projeto.</p>'
        : remote
          ? (info.hostId.startsWith('runtime:')
              ? '<p>O CLI do Orca abre as sessões no servidor pareado. Evite incluir segredos nos pedidos.</p>'
              : '<p>Os hooks locais e a inspeção automática do Git não alcançam este projeto.</p>') +
            (info.canWatch
              ? ''
              : '<p>Para detectar chats, abra o projeto remoto e confira se o CLI do Orca reconhece a pasta e o servidor.</p>')
          : '') +
      (info.discoveryFailed
        ? '<p>Não foi possível listar os provedores instalados neste projeto. Abra o provedor no projeto e atualize a lista.</p>'
        : '') +
      (info.agents.length === 0
        ? '<p>Nenhum provedor encontrado. Inicie uma sessão do Orca neste projeto.</p>' +
          refresh
        : `
      <p>Escolha os provedores para cada função. Um único provedor pode executar o pstack em sessões separadas.</p>
      <div class="teamRoles"><label>Coordenação<select id="leadAgent">${opts(0)}</select></label><label>poteto-agent<select id="workerAgent"><option value="">Usar coordenação</option>${opts(1)}</select></label></div>
      <label>comment-sicko e verificação<select id="reviewAgent"><option value="">Usar coordenação</option>${opts(2)}</select></label>
      <label class="teamEdit"><input type="checkbox" id="useStack" ${info.harness ? 'checked' : ''}/> Harness pstack</label>
      <label class="teamEdit"><input type="checkbox" id="allowEdit" ${info.edit ? 'checked' : ''}/> Permitir edições pedidas pelo usuário</label>
      ${
        info.canWatch
          ? `<label class="teamEdit"><input type="checkbox" id="watchChats" ${info.watch ? 'checked' : ''}/> Detectar e delegar pedidos dos chats remotos</label>
      <p>Com o pstack ativo e este projeto em foco, o plugin consulta as mensagens recentes dos chats pelo CLI do Orca a cada 5 segundos. Novos pedidos vão para a equipe, mesmo com o painel fechado. Veja a aba Delegadas em Tarefas.</p>
      <p id="chatDetection" role="status"></p>`
          : ''
      }
      <p>A equipe recebe os pedidos deste projeto. O pstack abre de 2 a 7 sessões por rodada, usando as cotas do Orca. Com o harness desligado, o fluxo simples abre 3 sessões.</p>
      <div class="actions"><button class="primary" data-act="saveTeam">${info.selected.length ? 'Salvar equipe' : 'Ativar neste projeto'}</button>${info.selected.length ? '<button class="outline" data-act="disableTeam">Desativar equipe</button>' : ''}</div>
      <p id="teamResult" role="status"></p>${refresh} <button class="outline" data-act="harness">Abrir fluxo</button>`)
    renderSignals()
  } catch {
    box.innerHTML =
      '<p>Confira as permissões de leitura de projetos e agentes no Orca.</p><button class="outline" data-act="refreshTeam">Tentar novamente</button>'
  }
}
async function saveTeam(disable = false) {
  const msg = $('#teamResult')
  const harness = $('#useStack').checked
  const watch = !disable && !!$('#watchChats')?.checked
  if (watch && !harness) {
    msg.textContent = 'Ative o Harness pstack para delegar os pedidos dos chats remotos.'
    return
  }
  const agents = disable ? [] : [$('#leadAgent').value]
  if (!disable && $('#workerAgent').value) agents.push($('#workerAgent').value)
  if (!disable && agents.length === 1 && (!harness || $('#reviewAgent').value)) {
    msg.textContent =
      'Escolha um segundo provedor para usar revisão independente ou o fluxo simples.'
    return
  }
  if (!disable && $('#reviewAgent').value) agents.push($('#reviewAgent').value)
  if (!disable && agents.length !== new Set(agents).size) {
    msg.textContent = 'Escolha agentes diferentes para cada função.'
    return
  }
  msg.textContent = 'Salvando…'
  try {
    await bridge.request(
      'office.saveTeam',
      {
        workspace: chosenProject,
        ...(watch ? { ...chosenTarget, watch } : {}),
        agents,
        edit: $('#allowEdit').checked,
        harness,
      },
      { timeoutMs: 24000 },
    )
    if (live && state.automation && !disable) {
      state.automation.mode = 'orca'
      state.automation.harness = harness
      refresh()
    }
    if (!msg.isConnected) return
    await loadTeam(chosenProject)
    if ($('#teamResult'))
      $('#teamResult').textContent = disable
        ? 'Equipe desativada neste projeto.'
        : watch
          ? 'Equipe salva. Aguarde a indicação de detecção ativa antes do próximo pedido.'
          : 'Equipe salva. Teste em Harness → Fluxo ou Reunir equipe.'
  } catch {
    msg.textContent =
      'Confira o projeto ativo e as permissões. Reabra Integrações e tente novamente.'
  }
}

function orcaSetup() {
  show(
    ic(Radio) + 'Integrações',
    `
    <h3>Agentes do Orca</h3>
    <div id="nativeTeam">Buscando agentes do projeto…</div>
    <h3>Início automático</h3>
    <p id="serverInfo" role="status"></p>
    <p>O serviço é iniciado ao abrir o Orca, mesmo com este painel fechado.</p>
    <h3 id="automationInfo"></h3>
    <h3>Atividade dos provedores</h3>
    <div id="signals"></div>
    ${!live ? '<div class="actions"><button class="outline" data-act="watch">Ir para Ao vivo</button></div>' : ''}
    <h3>Detecção de pedidos</h3>
    <p id="hookLocation" class="projectPath"></p>
    <p id="hookHelp">Os hooks detectam pedidos nos projetos locais de Codex, Claude Code e Cursor. A instalação atualiza os três aplicativos e requer Node.js 22.12+.</p>
    <p>Se a configuração for um link simbólico, o instalador faz uma cópia de segurança e atualiza o arquivo de destino. O link é mantido.</p>
    <div class="actions"><button class="primary" data-act="installHooks">Instalar hooks</button><button class="outline" data-act="removeHooks">Remover hooks</button></div>
    <p id="hookResult" role="status"></p>
    <details><summary>Como funciona a delegação</summary><p>O harness escolhe o playbook e cria sessões para cada etapa. O poteto-agent executa a subtarefa, o comment-sicko revisa comentários em mudanças de código e o revisor confere as evidências. O plugin lê as respostas das sessões que abriu. Em um servidor pareado, inicia o Codex em um chat pelo CLI do Orca. Evite segredos nos pedidos, pois o texto pode aparecer na lista de processos durante a abertura. Com a detecção remota habilitada, também consulta os chats do projeto em foco. Sem edição, os agentes recebem instruções de somente leitura. As permissões efetivas são as configuradas no Orca. Parar a delegação impede as próximas etapas. Confira tarefas em curso nas abas do Orca.</p></details>`,
    'setup',
  )
  renderSignals()
  $('#nativeTeam').onchange = (e) => {
    if (e.target.id === 'projectChoice') loadTeam(e.target.value)
  }
  loadTeam()
}
async function updateHooks(action) {
  const result = $('#hookResult')
  if (!bridge || !result) return
  const buttons = modal.querySelectorAll('button[data-act$="Hooks"]')
  buttons.forEach((b) => (b.disabled = true))
  result.style.color = ''
  result.textContent = 'Atualizando configurações…'
  try {
    const response = await bridge.request('office.hooks', { action })
    result.textContent = response.success ?? response.text
    result.style.color = '#b1f866'
    for (const message of response.failures || []) {
      const line = document.createElement('span')
      line.className = 'err'
      line.textContent = (result.textContent ? '\n' : '') + message
      result.append(line)
    }
  } catch {
    result.style.color = '#ff9477'
    result.textContent = 'Não foi possível acessar o plugin. Confira se ele está habilitado.'
  } finally {
    buttons.forEach((b) => (b.disabled = false))
  }
}
function setup() {
  if (bridge) return orcaSetup()
  const address = local && !bridge ? location.origin : 'http://127.0.0.1:3000'
  show(
    ic(Radio) + 'Detecção automática',
    `
 <h3 id="automationInfo"></h3><p>Cada pedido inicia uma rodada. Por padrão, regras locais sugerem um plano e uma verificação sem compartilhar seu texto.</p>
 <div id="signals"></div>
 ${!local ? '<p><b>Orca Desktop · Harness pstack.</b> Extraia o ZIP e adicione a pasta <b>plugin-orca</b> em Settings → Plugins → Development folders… O servidor inicia com o Orca. No plugin, abra Integrações, escolha um ou mais provedores e instale os hooks. Nenhuma chave de API adicional é necessária. Os passos abaixo são para uso sem o Orca.</p>' : ''}
 <h3>Configuração única no computador</h3>
 <ol><li>${local ? 'Se ainda não ativou, pare o servidor e execute' : 'Baixe e extraia o projeto. Com Node.js 22.12+, execute'} na pasta do AI Factory
 <pre id="command">npm run ativar</pre></li>
 <li>Reabra os aplicativos e autorize os hooks do AI Factory. No Codex CLI, revise-os em <b>/hooks</b>.</li>
 <li>Abra <b>${esc(address)}</b> em modo <b>Ao vivo</b>. Nas próximas vezes, use <b>npm start</b> para iniciar o painel.</li></ol>
 <p>O instalador atualiza os arquivos de hooks do usuário. Use <b>npm run desativar</b> para remover os hooks. </p>
 <div class="actions">${!local ? `<a class="button" href="/ai-factory.zip" download>${ic(Download)}Baixar projeto</a>` : !live ? '<button class="outline" data-act="watch">Ir para Ao vivo</button>' : ''}<button class="primary" data-act="copy">${ic(Copy)}Copiar comando</button></div>
 <details><summary>Delegar a modelos reais</summary><p>Copie <b>team.example.json</b> para <b>team.local.json</b>. Configure ao menos dois modelos e use <b>"automatic": true</b>. Reinicie o painel. Os modelos receberão o texto dos próximos pedidos, o que pode gerar custos. As respostas aparecem no escritório. Use <b>"automatic": false</b> para desligar a delegação.</p></details>
 <details><summary>Compatibilidade e Gemini</summary><p>Requer versões com hooks locais. A prévia na nuvem não vê seu computador. No modo Simulação, use Nova tarefa com Codex, Claude ou Cursor para experimentar. Chats no navegador não emitem esses eventos. O Gemini continua disponível pelo comando manual descrito no README.</p></details>`,
    'setup',
  )
  renderSignals()
}
let stream
function setMode(isLive) {
  if (isLive === live) return
  stream?.close()
  live = isLive
  paused = false
  connected = false
  state = live ? { tasks: [], log: [] } : sim
  feedMode = live ? 'activity' : 'chat'
  lastMessage = null
  lastLog = null
  renderFeed()
  document.querySelectorAll('.prog').forEach((p) => (p.innerHTML = ''))
  controls()
  refresh()
  if (!live) return
  if (!local) toast('Para detectar os seus agentes, abra Integrações e instale o painel local.')
  const source = (stream = officeStream())
  source.onmessage = (e) => {
    if (!live || stream !== source) return
    state = JSON.parse(e.data)
    const first = !connected
    connected = true
    if (first) controls()
    refresh()
  }
  source.onerror = () => {
    if (!live || stream !== source) return
    connected = false
    state = { tasks: [], log: state.log }
    controls()
    refresh()
  }
}
function closeMenu() {
  const dropdown = $('.dropdown')
  if (!dropdown) return
  dropdown.previousElementSibling.setAttribute('aria-expanded', 'false')
  dropdown.remove()
}
function menu(id, rows) {
  $('#' + id + ' > button').setAttribute('aria-expanded', 'true')
  $('#' + id).insertAdjacentHTML(
    'beforeend',
    '<div class="dropdown">' +
      rows
        .map(
          ([label, icon, action, sel]) =>
            `<button data-act="${action}" class="${sel ? 'chosen' : ''}">${icon ? ic(icon) : ''}${label}${sel ? ic(Check) : ''}</button>`,
        )
        .join('') +
      '</div>',
  )
}
const commands = {
  home: () => focusAt(-1),
  plus: () => scene?.zoomBy(1.15),
  minus: () => scene?.zoomBy(1 / 1.15),
  pause: () => {
    paused = !paused
    controls()
    refresh()
  },
  speed: () => {
    speed = speed === 4 ? 1 : speed * 2
    controls()
    refresh()
  },
  full: () => {
    document.body.classList.toggle('immersive')
    controls()
  },
  floor: () =>
    menu('floors', [
      ['1º · Engenharia', Layers, 'level0', floor === 0],
      ['2º · Estratégia', Layers, 'level1', floor === 1],
    ]),
  level0: () => changeFloor(0),
  level1: () => changeFloor(1),
  chat: () => {
    feedMode = 'chat'
    renderFeed()
  },
  activity: () => {
    feedMode = 'activity'
    renderFeed()
  },
  messages: () => {
    feedMode = 'chat'
    commands.log()
    renderFeed()
  },
  meet,
  tryMeet: () => {
    setMode(false)
    meet()
  },
  camera: () =>
    menu('cameras', [
      ['Visão geral', Box, 'home', view < 0],
      ...names.map((name, i) => [robotName(i), Bot, 'view' + i, i === view]),
    ]),
  mode: () =>
    menu('mode', [
      ['Simulação', Gamepad2, 'demo', !live],
      ['Ao vivo', Radio, 'live', live],
    ]),
  live: () => setMode(true),
  watch: () => {
    modal.close()
    setMode(true)
  },
  demo: () => setMode(false),
  tasks,
  delegated: () => {
    tasks()
    $('[data-act="filter4"]').click()
  },
  harness: () =>
    openHarness({
      show,
      title: ic(Workflow) + 'Harness · pstack',
      bridge,
      escape: esc,
      onStart: followRound,
    }),
  connect: () => setup(),
  saveTeam: () => saveTeam(),
  disableTeam: () => saveTeam(true),
  refreshTeam: () => loadTeam(chosenProject),
  installHooks: () => updateHooks('install'),
  removeHooks: () => updateHooks('remove'),
  new: () => newTask(0),
  assign: () => newTask(selected),
  locate: () => {
    modal.close()
    navigateToBot(selected)
  },
  close: () => modal.close(),
  log: () => {
    show(
      ic(History) + (feedMode === 'chat' ? 'Conversas da equipe' : 'Histórico de atividade'),
      '<div id="history"></div>',
      'log',
    )
    renderFeed()
  },
  copy: async () => {
    try {
      await navigator.clipboard.writeText($('#command').textContent)
      $('[data-act=copy]').textContent = 'Copiado!'
    } catch {
      const range = document.createRange()
      range.selectNodeContents($('#command'))
      getSelection().removeAllRanges()
      getSelection().addRange(range)
    }
  },
}
document.addEventListener('click', (e) => {
  const button = e.target.closest('[data-act]')
  const open = $('.dropdown'),
    same = open && button?.parentElement === open.parentElement
  closeMenu()
  if (!button || same) return
  const a = button.dataset.act
  if (commands[a]) return commands[a]()
  const i = +a.at(-1)
  if (a.startsWith('bot')) details(i)
  if (a.startsWith('view')) navigateToBot(i)
  if (a.startsWith('filter')) {
    filter = ['all', 'running', 'queued', 'done', 'delegated'][i]
    $('.filters .on').classList.remove('on')
    button.classList.add('on')
    renderTasks()
  }
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !modal.open) {
    if ($('.dropdown')) closeMenu()
    else if (document.body.classList.contains('immersive')) commands.full()
    else focusAt(-1)
  }
})
controls()
refresh()
setInterval(() => {
  if (!live && !paused) {
    sim.tick(speed * 0.5)
    refresh()
  }
}, 500)
if (local) setMode(true)
setInterval(() => {
  if (live && state.messages?.length) refresh()
}, 1500)
