import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync, rmSync, cpSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'
import { extract, nativeTeam } from './plugin-orca/native.mjs'

async function fixture(t, harness = false, edit = false, remote = false) {
  const dir = mkdtempSync(join(tmpdir(), 'native orca-'))
  const path = join(dir, 'projeto')
  mkdirSync(path)
  cpSync(new URL('./plugin-orca/', import.meta.url), join(dir, 'plugin-orca'), {
    recursive: true,
  })
  const worker = await import(pathToFileURL(join(dir, 'plugin-orca', 'worker.mjs')))
  const calls = {},
    launches = [],
    outputs = new Map()
  let stored, notify
  const host = {
    has: () => true,
    async call(method, input) {
      switch (method) {
        case 'statusBar.update':
          return { ok: true }
        case 'storage.get':
          return { value: stored }
        case 'storage.set':
          stored = structuredClone(input.value)
          return { ok: true }
        case 'workspace.readContext':
          return { workspaceId: 'work1' }
        case 'workspace.list':
          return {
            workspaces: [
              {
                id: 'standup',
                path: join(dir, '.orca', 'bots', 'daily-standup-notes'),
                name: 'Standup',
                hostId: 'local',
              },
              remote
                ? {
                    id: 'work1',
                    path: '/home/projects/ai-factory',
                    project: 'ai-factory',
                    name: 'main',
                    hostId: remote === 'paired' ? 'runtime:cloud' : 'ssh:cloud',
                  }
                : { id: 'work1', path, name: 'Teste', hostId: 'local' },
            ],
          }
        case 'agents.list':
          return {
            agents: [
              { agent: 'claude', state: 'done' },
              { agent: 'codex', state: 'done' },
            ],
          }
        case 'agent.launch': {
          const terminalId = 'owned' + launches.length
          launches.push({ ...input, terminalId })
          return { terminalId }
        }
        case 'terminal.read': {
          assert.match(input.terminalId, /^owned/)
          return { lines: outputs.get(input.terminalId) || [] }
        }
        default:
          throw Error('Método inesperado ' + method)
      }
    },
  }
  const orca = {
    events: {
      on(event, fn) {
        notify = fn
        return { dispose() {} }
      },
    },
    host,
    panels: {
      handle(name, fn) {
        calls[name] = fn
      },
    },
  }
  const start = () => worker.default(orca)
  t.after(async () => {
    await worker.deactivate()
    rmSync(dir, { recursive: true, force: true })
  })
  await start()
  // No real Orca CLI or account in tests.
  const homeKey = process.platform === 'win32' ? 'USERPROFILE' : 'HOME'
  const home = process.env[homeKey]
  process.env[homeKey] = dir
  const original = process.env.PATH
  process.env.PATH = ''
  t.after(() => {
    process.env.PATH = original
    process.env[homeKey] = home
  })
  const info = await calls['office.team']()
  assert.deepEqual(info.agents, ['claude', 'codex'])
  await calls['office.saveTeam']({
    workspace: info.workspace,
    agents: info.agents,
    harness,
    edit,
  })
  await worker.deactivate()
  await start()
  assert.deepEqual((await calls['office.team']()).selected, info.agents)
  const state = () => calls['office.state']()
  const emit = (provider, event, extra = {}) =>
    new Promise((resolve, reject) => {
      const child = execFile(
        process.execPath,
        [
          join(dir, 'plugin-orca/runtime/factory-event.mjs'),
          '--ai-factory-v1',
          provider,
          event,
        ],
        (err, out) => (err ? reject(err) : resolve(JSON.parse(out))),
      )
      child.stdin.end(
        JSON.stringify({
          session_id: 'source',
          conversation_id: 'source',
          turn_id: 'turn',
          cwd: path,
          ...extra,
        }),
      )
    })
  async function waitFor(check) {
    for (let i = 0; i < 220; i++) {
      const s = await state()
      if (check(s)) return s
      await sleep(25)
    }
    assert.fail('A equipe não respondeu')
  }
  function marked(index, answer) {
    const { prompt } = launches[index]
    const id = prompt.match(/AFBEGIN([a-f0-9]{16})/)[1]
    assert.equal(extract(prompt, id), undefined)
    return 'AFBEGIN' + id + ' ' + answer + ' AFEND' + id
  }
  return { path, dir, launches, outputs, notify, calls, state, emit, waitFor, marked }
}
test('Dois agentes do Orca delegam, executam e revisam sem API, inclusive após reiniciar', async (t) => {
  const { path, dir, launches, outputs, notify, calls, state, emit, waitFor, marked } =
    await fixture(t)
  const prompt = 'Teste o login'
  await emit('cursor', 'beforeSubmitPrompt', { prompt, cwd: dir, turn_id: 'another' })
  assert.equal(launches.length, 0)
  await emit('cursor', 'beforeSubmitPrompt', {
    prompt,
    cwd: undefined,
    workspace_roots: [path],
  })
  await waitFor(() => launches.length === 1)
  await emit('cursor', 'beforeSubmitPrompt', { prompt })
  await emit('claude', 'UserPromptSubmit', { prompt: launches[0].prompt, session_id: 'helper' })
  assert.equal(launches.length, 1)
  assert.match(launches[0].prompt, /Teste o login/)
  await emit('claude', 'Stop', {
    session_id: 'helper',
    last_assistant_message: marked(0, 'Verifique o login sem senha'),
  })
  await waitFor(() => launches.length === 2)
  assert.match(launches[1].prompt, /Verifique o login sem senha/)
  assert.match(launches[1].prompt, /Somente leitura/)
  outputs.set('owned1', [launches[1].prompt, marked(1, 'Senha ausente retorna 400')])
  notify({ terminalId: 'owned1', state: 'done' })
  await waitFor(() => launches.length === 3)
  assert.match(launches[2].prompt, /Senha ausente retorna 400/)
  assert.deepEqual(
    launches.map((l) => l.agent),
    ['claude', 'codex', 'claude'],
  )
  assert.ok(launches.every((l) => l.workspaceId === 'work1' && l.prompt.length <= 4096))
  await emit('claude', 'Stop', {
    session_id: 'review',
    last_assistant_message: marked(2, 'Validação concluída'),
  })
  const end = await waitFor((s) => s.messages.length === 3)
  assert.equal(end.messages[0].text, 'Validação concluída')
  assert.equal(end.tasks.filter((t) => t.delegated && t.status === 'done').length, 3)
  assert.doesNotMatch(JSON.stringify(end), /AFBEGIN|Teste o login/)
  const reply = await emit('cursor', 'postToolUse')
  assert.match(reply.additional_context, /Validação concluída/)
  assert.deepEqual(await emit('cursor', 'postToolUse'), {})
  assert.equal((await state()).automation.mode, 'orca')
  await calls['office.saveTeam']({ workspace: 'work1', agents: [] })
  assert.deepEqual(JSON.parse(readFileSync(join(dir, '.factory-session'))).routing.projects, [])
})
test('Orca recusa equipe inválida e interrompe as próximas etapas sem escrever no terminal', async (t) => {
  const { calls, launches, waitFor, outputs, marked } = await fixture(t)
  await assert.rejects(
    calls['office.saveTeam']({ workspace: 'work1', agents: ['codex', 'codex'] }),
  )
  await assert.rejects(
    calls['office.saveTeam']({ workspace: 'outro', agents: ['claude', 'codex'] }),
  )
  await assert.rejects(
    calls['office.meeting']({ action: 'start', goal: 'Revisar API', workspace: 'outro' }),
  )
  await calls['office.meeting']({ action: 'start', goal: 'Revisar API', workspace: 'work1' })
  const s = await waitFor((state) => launches.length === 1 && state.meeting?.id)
  await calls['office.meeting']({ action: 'finish', id: s.meeting.id })
  outputs.set('owned0', [marked(0, 'Resposta tardia')])
  const end = await waitFor((s) => !s.meeting)
  assert.equal(launches.length, 1)
  assert.equal(end.messages.length, 0)
})
test('Descoberta consulta o host do projeto e separa o mesmo caminho em máquinas diferentes', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'native local-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  let hostId = 'local'
  const api = nativeTeam(
    {
      host: {
        has: () => true,
        async call(method) {
          if (method === 'workspace.readContext') return { workspaceId: 'w' }
          if (method === 'workspace.list')
            return { workspaces: [{ path: dir, hostId, id: 'w' }] }
          if (method === 'agents.list') return { agents: [{ agent: 'codex' }] }
        },
      },
    },
    async () => ['codex', 'opencode', 'grok'],
  )
  assert.deepEqual((await api.choices()).agents, ['codex', 'opencode', 'grok'])
  hostId = 'ssh:teste'
  const remote = await api.choices()
  assert.equal(remote.hostId, 'ssh:teste')
  assert.equal(remote.workspace, 'w')
  await api.save({ workspace: 'w', agents: ['codex'] })
  assert.deepEqual(api.paths, [])
  await assert.rejects(api.resolve(dir))
  hostId = 'local'
  assert.deepEqual((await api.choices()).selected, [])
  await assert.rejects(api.manual('teste', 'w'))
})
test('O hook roteia /poteto-mode para o harness e o Orca entrega por evento', async (t) => {
  const { emit, state, waitFor, launches, outputs, notify, marked } = await fixture(
    t,
    true,
    true,
  )
  await emit('codex', 'UserPromptSubmit', { prompt: '/help assunto', turn_id: 't0' })
  assert.equal(launches.length, 0)
  await emit('codex', 'UserPromptSubmit', { prompt: '/poteto-mode Corrija o erro de login' })
  for (let i = 0; i < 4; i++) {
    const s = await waitFor(() => launches.length === i + 1)
    assert.equal(s.meeting.flow, 'Correção')
    const req = launches[i]
    assert.match(req.prompt, /^Read .*worker.md before anything else/)
    assert.match(req.prompt, /bug-fix.md/)
    if (i === 1) assert.match(req.prompt, /poteto-agent.md/)
    if (i === 2) assert.match(req.prompt, /comment-sicko.md/)
    assert.equal(req.prompt.includes('Somente leitura'), i !== 1)
    const value = marked(i, 'OK | Resposta ' + i + ' | login.test.ts, cenário 1 passou')
    outputs.set(req.terminalId, [req.prompt, value])
    notify({ state: 'done', terminalId: req.terminalId })
  }
  const s = await waitFor((s) => s.messages.length === 4)
  assert.equal(s.tasks.filter((t) => t.delegated && t.status === 'done').length, 4)
  assert.ok(s.tasks.some((t) => t.role === 'comments'))
  assert.ok(s.tasks.some((t) => t.playbook === 'bug-fix'))
  assert.match((await state()).messages[0].text, /Resposta 3/)
})

test('Painel sem foco exclui bots da lista e revalida a seleção', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'projetos-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const workspaces = ['um', 'dois', 'remoto'].map((id) => {
    const path = join(dir, id)
    mkdirSync(path)
    return { id, path, name: id, hostId: id === 'remoto' ? 'ssh:teste' : null }
  })
  const bot = join(dir, '.orca', 'bots', 'daily-standup-notes')
  mkdirSync(bot, { recursive: true })
  workspaces.unshift({ id: 'bot', path: bot, name: 'Standup', hostId: 'local' })
  let focused, stored
  const host = {
    has: () => true,
    async call(method, input) {
      if (method === 'workspace.readContext') return focused
      if (method === 'workspace.list') return { workspaces }
      if (method === 'storage.set') stored = input.value
      if (method === 'storage.get') return { value: stored }
      if (method === 'agents.list') {
        assert.equal(input.workspaceId, 'dois')
        return { agents: [{ agent: 'codex' }] }
      }
    },
  }
  const create = () => nativeTeam({ host }, async () => [])
  const api = create()
  const info = await api.choices()
  assert.deepEqual(
    info.projects.map((p) => p.id),
    ['um', 'dois', 'remoto'],
  )
  assert.equal(info.workspace, undefined)
  const team = { workspace: 'dois', agents: ['codex'] }
  await assert.rejects(api.save({ ...team, workspace: 'bot' }))
  await assert.rejects(api.save({ ...team, harness: false }))
  await api.save(team)
  assert.equal((await api.choices()).workspace, 'dois')
  assert.deepEqual(await api.roster(), { agents: ['Codex'], harness: true })
  api.submit = (goal, path) => path
  assert.equal(await api.manual('teste', 'dois'), join(dir, 'dois'))
  focused = { workspaceId: 'um' }
  await assert.rejects(api.manual('teste', 'dois'))
  await assert.rejects(api.save(team))
  focused = { workspaceId: 'bot', displayName: 'Standup' }
  const missing = await api.choices()
  assert.equal(missing.workspace, undefined)
  assert.match(missing.error, /bot/)
  focused = null
  workspaces.shift()
  workspaces.shift()
  workspaces.pop()
  const restarted = create()
  await restarted.init()
  assert.deepEqual((await restarted.choices()).selected, ['codex'])
})

test('Um provedor executa todas as funções do pstack em sessões distintas sem hooks', async (t) => {
  const { calls, waitFor, launches, outputs, notify, marked } = await fixture(t, true)
  await calls['office.saveTeam']({ workspace: 'work1', agents: ['codex'], edit: true })
  await calls['office.meeting']({
    action: 'start',
    goal: 'Corrija o erro de login',
    workspace: 'work1',
  })
  const roles = ['Coordenação', 'poteto-agent', 'comment-sicko', 'Verificação']
  for (const [i, role] of roles.entries()) {
    const state = await waitFor((s) => launches.length === i + 1 && s.meeting?.speaker === i)
    const { agent, terminalId } = launches[i]
    assert.equal(agent, 'codex')
    assert.equal(state.meeting.names[state.meeting.speaker], role)
    assert.equal(state.tasks.find((task) => task.status === 'running').actor, role)
    outputs.set(terminalId, [marked(i, 'OK | Entrega | Teste de login passou')])
    notify({ terminalId, state: 'done' })
  }
  const state = await waitFor((s) => s.messages.length === 4)
  assert.deepEqual(state.messages.map((m) => m.actor).reverse(), roles)
  assert.equal(state.messages[0].target, 'Solicitante')
  assert.equal(state.messages[2].target, 'comment-sicko')
})

test('O projeto SSH em foco aceita a equipe pelo painel e fica fora dos hooks locais', async (t) => {
  const { calls, state, emit, launches, waitFor, outputs, marked, notify, dir } = await fixture(
    t,
    true,
    false,
    true,
  )
  const info = await calls['office.team']()
  assert.equal(info.workspace, 'work1')
  assert.equal(info.name, 'ai-factory · main')
  assert.equal(info.hostId, 'ssh:cloud')
  assert.equal(info.projects, undefined)
  const { routing } = JSON.parse(readFileSync(join(dir, '.factory-session')))
  assert.deepEqual(routing.projects, [])
  assert.equal(routing.native, true)
  await emit('cursor', 'beforeSubmitPrompt', { prompt: 'Corrija o login' })
  assert.equal((await state()).meeting, null)
  assert.equal(launches.length, 0)
  await calls['office.meeting']({
    action: 'start',
    workspace: info.workspace,
    goal: 'Como funciona o login?',
  })
  for (let i = 0; i < 3; i++) {
    await waitFor(() => launches.length === i + 1)
    const { prompt, workspaceId, terminalId } = launches[i]
    assert.equal(workspaceId, 'work1')
    assert.match(prompt, /plugin-orca\/pstack/)
    assert.ok(!prompt.includes(dir))
    outputs.set(terminalId, [marked(i, 'OK | Resultado | login.ts função validate')])
    notify({ terminalId, state: 'done' })
  }
  const end = await waitFor((s) => s.messages.length === 3)
  assert.ok(
    end.tasks
      .filter((t) => t.delegated)
      .every((t) => t.audit === 'Git remoto não inspecionado'),
  )
})

test('Projeto em foco fora da lista mantém o ID durante escolha, ativação e execução', async () => {
  const id = 'identity:wt2:runtime:123'
  let focus = id
  let rows = [{ id: 'outra', name: 'main', project: 'outra', path: tmpdir(), hostId: 'local' }]
  let found
  const api = nativeTeam(
    {
      host: {
        has: () => true,
        async call(method, input) {
          if (method === 'workspace.readContext')
            return { workspaceId: focus, displayName: 'main' }
          if (method === 'workspace.list') return { workspaces: rows }
          if (method === 'agents.list') return { agents: [{ agent: 'codex' }] }
          if (method === 'storage.set') return { ok: true }
          throw Error(method)
        },
      },
    },
    async () => [],
    async (requested) => {
      assert.equal(requested, id)
      return found
    },
  )
  const info = await api.choices()
  assert.equal(info.workspace, id)
  assert.equal(info.hostId, 'orca')
  assert.equal(info.path, '')
  assert.deepEqual(info.agents, ['codex'])
  await api.save({ workspace: id, agents: ['codex'] })
  assert.deepEqual(api.paths, [])
  api.submit = (_, cwd, team) => api.resolve(cwd, team)
  assert.equal((await api.manual('teste', id)).team.id, id)
  await assert.rejects(api.resolve(tmpdir()))
  focus = 'outra'
  await assert.rejects(api.manual('teste', id))
  focus = id
  found = {
    id,
    name: 'main',
    project: 'ai-factory',
    path: '/home/projects/ai-factory',
    hostId: 'runtime:cloud',
  }
  assert.equal((await api.choices()).name, 'ai-factory · main')
  rows = [{ ...found, hostId: 'local', path: join(tmpdir(), 'inacessivel-' + Date.now()) }]
  const detached = await api.choices()
  assert.equal(detached.workspace, id)
  assert.equal(detached.hostId, 'orca')
  assert.equal(detached.name, 'ai-factory · main')
  rows = []
  found = { id, name: 'main', project: 'ai-factory', hostId: 'local', path: tmpdir() }
  await api.save({ workspace: id, agents: ['codex'] })
  assert.equal((await api.resolve(tmpdir())).team.id, id)
  found = null
  await assert.rejects(api.resolve(tmpdir()))
})

test(
  'A identidade do servidor pareado distingue o VPS do Mac mesmo com caminho coincidente',
  { skip: process.platform === 'win32' },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'orca-paired-'))
    t.after(() => rmSync(dir, { force: true, recursive: true }))
    let id = 'identity:wt2:runtime%3Avps-123:instance-42'
    const original = process.env.PATH
    t.after(() => {
      process.env.PATH = original
    })
    const cli = join(dir, 'orca')
    writeFileSync(
      cli,
      `#!${process.execPath}
const args=process.argv.slice(2)
const op=args.slice(0,2).join(' ')
if (op === 'host list') {
  console.log(JSON.stringify({hosts:[{kind:'environment',id:'vps-123',name:'Meu VPS'}]}))
} else if (op === 'worktree list' && args[args.indexOf('--environment')+1]==='vps-123') {
  console.log(JSON.stringify({worktrees:[{identity:{key:'wt2:local:instance-42'},hostId:'local',path:${JSON.stringify(dir)},displayName:'main'}]}))
} else {
  if(args[args.indexOf('--environment')+1]!=='vps-123' || args[args.indexOf('--worktree')+1]!=='identity:wt2:local:instance-42') process.exit(1)
  console.log(JSON.stringify(op==='worktree show' ? {worktree:{identity:{key:'wt2:local:instance-42'},hostId:'local',path:${JSON.stringify(dir)},displayName:'main'}} : {agents:[{id:'codex'}]}))
}
`,
      { mode: 0o700 },
    )
    process.env.PATH = dir
    let stored
    const api = nativeTeam({
      host: {
        has: () => true,
        async call(method, params) {
          if (method === 'workspace.readContext')
            return { workspaceId: id, displayName: 'main' }
          if (method === 'workspace.list') return { workspaces: [] }
          if (method === 'agents.list') return { agents: [] }
          if (method === 'storage.set') stored = params.value
        },
      },
    })
    const info = await api.choices()
    assert.equal(info.execution, 'Servidor Orca · Meu VPS')
    assert.equal(info.hostId, 'runtime:vps-123')
    assert.equal(info.path, dir)
    assert.deepEqual(info.agents, ['codex'])
    await api.save({ workspace: id, agents: info.agents })
    assert.deepEqual(api.paths, [])
    assert.equal(stored[0].id, id)
    await assert.rejects(api.resolve(dir))
    id = 'identity:wt2:local:instance-42'
    const paired = await api.choices()
    assert.equal(paired.canWatch, true)
    assert.equal(paired.hostId, 'runtime:vps-123')
    assert.deepEqual(paired.agents, ['codex'])
    id = 'identity:wt2:local:another'
    assert.equal((await api.choices()).canWatch, false)
  },
)

test('Fluxo executa uma vez sem equipe, sem hooks, sem edição e sem alterar a configuração', async (t) => {
  const { calls, launches, outputs, marked, notify, waitFor, dir } = await fixture(
    t,
    true,
    false,
    true,
  )
  await calls['office.saveTeam']({ workspace: 'work1', agents: [] })
  const { workspace, path, hostId } = await calls['office.team']()
  const request = {
    workspace,
    path,
    hostId,
    agents: ['codex'],
    once: true,
    edit: false,
    goal: 'Reunir equipe',
  }
  for (const change of [
    { hostId: 'local' },
    { workspace: 'other' },
    { path: '' },
    { edit: true },
    { agents: ['other'] },
    { once: false },
  ])
    assert.ok((await calls['office.flow']({ ...request, ...change })).error)
  assert.equal(launches.length, 0)
  const { id } = await calls['office.flow'](request)
  assert.ok(id)
  assert.match((await calls['office.flow'](request)).error, /em andamento/)
  for (let i = 0; i < 3; i++) {
    await waitFor((s) => s.tasks.some((t) => t.parent === id) && launches.length === i + 1)
    const { prompt, agent, workspaceId, terminalId } = launches[i]
    assert.equal(agent, 'codex')
    assert.equal(workspaceId, workspace)
    assert.match(prompt, /Somente leitura/)
    assert.match(prompt, /Reunir equipe/)
    outputs.set(terminalId, [marked(i, 'OK | Leitura | src/main.js openHarness')])
    notify({ terminalId, state: 'done' })
  }
  await waitFor((s) => s.messages.length === 3)
  assert.deepEqual((await calls['office.team']()).selected, [])
  assert.equal(JSON.parse(readFileSync(join(dir, '.factory-session'))).routing.native, false)
})

test('Fluxo confere a equipe, o projeto e a permissão exibida antes de iniciar', async (t) => {
  const { calls, launches, waitFor } = await fixture(t, true, true)
  const { workspace, path, hostId, selected } = await calls['office.team']()
  const request = {
    workspace,
    path,
    hostId,
    agents: selected,
    once: false,
    edit: true,
    goal: 'Teste o login',
  }
  assert.ok((await calls['office.flow']({ ...request, edit: false })).error)
  assert.ok((await calls['office.flow']({ ...request, agents: ['codex'] })).error)
  assert.ok(
    (await calls['office.flow']({ ...request, agents: ['codex'], once: true, edit: false }))
      .error,
  )
  assert.equal(launches.length, 0)
  const { id } = await calls['office.flow'](request)
  await waitFor((s) => s.meeting?.id === id && launches.length === 1)
  await calls['office.meeting']({ action: 'finish', id })
})

test(
  'Chats remotos pelo CLI pareado isolam projeto, host, terminais e pedidos antigos',
  { skip: process.platform === 'win32' },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'cli-chat-'))
    const original = process.env.PATH
    t.after(() => {
      process.env.PATH = original
      rmSync(dir, { recursive: true, force: true })
    })
    const id = 'identity:wt2:runtime%3Avps-123:instance-42'
    const path = '/home/projects/ai-factory'
    const hostId = 'runtime:vps-123'
    let focus = id,
      stored
    const cli = join(dir, 'orca')
    const source = join(dir, 'data')
    const log = join(dir, 'log')
    writeFileSync(log, '')
    writeFileSync(
      cli,
      `#!${process.execPath}
const fs=require('fs')
const args=process.argv.slice(2)
const op=args.slice(0,2).join(' ')
const {time,text}=JSON.parse(fs.readFileSync(${JSON.stringify(source)}))
const chat={agent:'codex',orcaSessionId:'chat-1',updatedAt:time,state:'working',kind:'chat',hostId:'local',worktreeId:'work1'}
let result
if(op==='host list') result={hosts:[]}
else {
 if(args[args.indexOf('--environment')+1]!=='vps-123') process.exit(1)
 if(op!=='agent read' && args[args.indexOf('--worktree')+1]!=='identity:wt2:local:instance-42') process.exit(1)
 if(op==='agent installed') result={agents:[{id:'codex'}]}
 if(op==='worktree show') result={worktree:{id:'work1',identity:{key:'wt2:local:instance-42'},hostId:'local',path:${JSON.stringify(path)}}}
 if(op==='agent list') result={agents:[chat,{...chat,kind:'terminal',orcaSessionId:'own'},{...chat,worktreeId:'another',orcaSessionId:'foreign'},{...chat,hostId:'ssh:other',orcaSessionId:'wrong'}]}
 if(op==='agent read') {
  fs.appendFileSync(${JSON.stringify(log)},args[2]+'\\n')
  result={...chat,entries:[{kind:'message',role:'user',text},{kind:'message',role:'assistant',text:'outra mensagem'}]}
 }
}
console.log(JSON.stringify({result}))
`,
      { mode: 0o700 },
    )
    process.env.PATH = dir
    const api = nativeTeam({
      host: {
        has: () => true,
        async call(method, params) {
          if (method === 'workspace.readContext') return { workspaceId: focus }
          if (method === 'workspace.list') return { workspaces: [{ id, path, hostId }] }
          if (method === 'agents.list') return { agents: [] }
          if (method === 'storage.set') stored = params.value
        },
      },
    })
    t.after(() => api.close())
    const requests = []
    const update = (time, text) => writeFileSync(source, JSON.stringify({ time, text }))
    update(1, 'pedido anterior')
    const config = { workspace: id, path, hostId, agents: ['codex'], harness: true }
    await api.save(config)
    api.submit = (prompt, cwd, team) => requests.push([prompt, cwd, team.id])
    await api.checkChats()
    assert.equal(readFileSync(log, 'utf8'), '')
    await assert.rejects(api.save({ ...config, watch: true, path: 'outra' }))
    await api.save({ ...config, watch: true })
    for (let i = 0; i < 150 && !(await api.roster()).detection.includes('ativa'); i++)
      await sleep(20)
    assert.match((await api.roster()).detection, /ativa · 1 chat/)
    assert.deepEqual(requests, [])
    for (const [i, prompt] of [
      'pedido novo',
      'pedido novo',
      '[AI Factory] perfil',
      '/help',
      '/pstack:architect api',
    ].entries()) {
      update(i + 2, prompt)
      await api.checkChats()
    }
    assert.deepEqual(requests, [
      ['pedido novo', path, id],
      ['/pstack:architect api', path, id],
    ])
    assert.doesNotMatch(
      JSON.stringify([stored, await api.roster()]),
      /pedido novo|chat-1|architect/,
    )
    assert.ok(
      readFileSync(log, 'utf8')
        .trim()
        .split('\n')
        .every((x) => x === 'chat-1'),
    )
    focus = 'other'
    await api.checkChats()
    update(20, 'fora do projeto')
    focus = id
    await api.checkChats()
    await api.save(config)
    update(21, 'desativado')
    await api.checkChats()
    assert.equal(requests.length, 2)
  },
)

test('Monitor de chat não repete pedidos após reconectar ou durante o desligamento', async () => {
  const { chatMonitor } = await import('./plugin-orca/remote.mjs')
  const team = {}
  const prompts = []
  let available = true,
    busy = false,
    time = 1,
    text = 'anterior',
    id = '1',
    shortened = false
  const monitor = chatMonitor({
    commands: [],
    async list() {
      if (!available) throw Error()
      return [{ orcaSessionId: id, agent: 'codex', updatedAt: time++, state: 'working' }]
    },
    async read() {
      return {
        kind: 'chat',
        agent: 'codex',
        orcaSessionId: id,
        entries: [{ kind: 'message', role: 'user', text, shortened }],
      }
    },
    async submit(_, prompt) {
      if (busy) return false
      prompts.push(prompt)
      return true
    },
  })
  await monitor.scan(team)
  id = '2'
  text = 'primeiro pedido do chat novo'
  await monitor.scan(team)
  busy = true
  text = 'nova rodada'
  await monitor.scan(team)
  assert.match(monitor.status(team).detection, /ocupada/)
  busy = false
  await monitor.scan(team)
  available = false
  await monitor.scan(team)
  assert.match(monitor.status(team).detection, /reconectar/)
  available = true
  text = 'durante falha'
  await monitor.scan(team)
  shortened = true
  text = 'texto abreviado'
  await monitor.scan(team)
  assert.match(monitor.status(team).detection, /abreviado/)
  shortened = false
  text = 'após reconexão'
  await monitor.scan(team)
  assert.doesNotMatch(monitor.status(team).detection, /abreviado/)
  text = 'desativado'
  const pending = monitor.scan(team)
  monitor.reset()
  await pending
  assert.deepEqual(prompts, ['primeiro pedido do chat novo', 'após reconexão'])
})

test(
  'Pedido no VPS coordena três chats pelo mesmo ambiente sem abrir terminal no Mac',
  { skip: process.platform === 'win32' },
  async (t) => {
    const { dir, calls, launches, waitFor } = await fixture(t, true, false, 'paired')
    const log = join(dir, 'sessions.json')
    writeFileSync(log, '[]')
    writeFileSync(
      join(dir, 'orca'),
      `#!${process.execPath}
const fs=require('fs')
const log=${JSON.stringify(log)}
const sessions=JSON.parse(fs.readFileSync(log))
const args=process.argv.slice(2)
const op=args.slice(0,2).join(' ')
const val=k=>args[args.indexOf(k)+1]
let result
if(op==='host list') result={hosts:[]}
else {
 if(val('--environment')!=='cloud' || !args.includes('--json')) process.exit(1)
 if(op!=='agent read' && val('--worktree')!=='id:work1') process.exit(2)
 if(op==='agent installed') result={agents:[{id:'codex'}]}
 if(op==='worktree show') result={worktree:{id:'work1',hostId:'local',path:'/home/projects/ai-factory'}}
 if(op==='agent launch') {
   if(val('--agent')!=='codex'||val('--surface')!=='chat') process.exit(3)
   const sessionId = 'owned-'+sessions.length
   sessions.push({sessionId,prompt:val('--prompt')})
   fs.writeFileSync(log,JSON.stringify(sessions))
   result={worktreeId:'work1',outcome:{kind:'structured',sessionId,handle:'structured-agent-session-'+sessionId},prompt:{outcome:'journaled'}}
 }
 if(op==='agent read') {
   const s=sessions.find(x=>x.sessionId===args[2])
   if(!s)process.exit(4)
   const id=s.prompt.match(/AFBEGIN([0-9a-f]{16})/)[1]
   const message=x=>'AFBEGIN'+id+' OK | '+x+' | arquivo src/app.ts AFEND'+id
   result={orcaSessionId:s.sessionId,agent:'codex',kind:'chat',state:'done',entries:[{kind:'message',role:'user',text:message('ignorar')},{kind:'message',role:'assistant',text:message('etapa '+s.sessionId)}]}
 }
}
console.log(JSON.stringify({result}))
`,
      { mode: 0o700 },
    )
    process.env.PATH = dir
    await calls['office.saveTeam']({ workspace: 'work1', agents: ['codex'], harness: true })
    const goal = '$grill-with-docs Planejar integração de pagamento'
    await calls['office.meeting']({ action: 'start', workspace: 'work1', goal })
    const end = await waitFor(
      (s) => s.messages.length === 3 || s.tasks.some((t) => t.status === 'error'),
    )
    assert.equal(launches.length, 0)
    assert.equal(
      end.tasks.filter((t) => t.status === 'done').length,
      3,
      JSON.stringify(end.messages),
    )
    assert.match(end.messages[0].text, /etapa owned-2/)
    const sessions = JSON.parse(readFileSync(log))
    assert.equal(sessions.length, 3)
    assert.ok(sessions.every((x) => x.prompt.includes(goal)))
    assert.match(sessions[1].prompt, /etapa owned-0/)
    assert.doesNotMatch(JSON.stringify(end.messages), /ignorar|AFBEGIN/)
  },
)

test('O servidor não repete o lançamento incerto, oculta o pedido e valida cada resposta', async () => {
  const { pairedSession } = await import('./plugin-orca/remote.mjs')
  const id = '000012341234abcd'
  const answer = 'AFBEGIN' + id + ' resposta AFEND' + id
  const controller = new AbortController()
  const args = {
    agent: { id: 'codex', name: 'Codex' },
    prompt: 'pedido privado',
    id,
    stop: controller.signal,
    extract,
    ownedChats: new Set(),
    verify: async () => ({ environment: 'server', worktree: 'id:w', worktreeId: 'w' }),
  }
  let launches = 0
  await assert.rejects(
    pairedSession({
      ...args,
      query: async () => {
        launches++
        throw Object.assign(Error('pedido privado'), {
          stdout: JSON.stringify({
            error: { code: 'permission_denied', message: 'pedido privado' },
          }),
        })
      },
    }),
    (error) => /permission_denied/.test(error.office) && !error.office.includes('privado'),
  )
  assert.equal(launches, 1)
  const run = (outcome, response, extra = {}) =>
    pairedSession({
      ...args,
      query: async (command, _, env) => {
        assert.equal(env, 'server')
        if (command[1] === 'launch') return { outcome, worktreeId: 'w', ...extra }
        return response
      },
    })
  const chat = { kind: 'structured', sessionId: 'mine' }
  await assert.rejects(run(chat, null, { worktreeId: 'other' }), /projeto diferente/)
  await assert.rejects(
    run(chat, null, { prompt: { outcome: 'not-delivered' } }),
    /não entregou/,
  )
  await assert.rejects(
    run(chat, {
      kind: 'chat',
      agent: 'codex',
      orcaSessionId: 'other',
      entries: [{ role: 'assistant', kind: 'message', text: answer }],
    }),
    /identidade/,
  )
  assert.ok(args.ownedChats.has('mine'))
  assert.equal(
    await run(
      { kind: 'terminal', handle: 'term_1' },
      { terminal: { handle: 'term_1', tail: [answer] } },
    ),
    'resposta',
  )
  controller.abort()
  await assert.rejects(run(chat, null), { name: 'AbortError' })
})
