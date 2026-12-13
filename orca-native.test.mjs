import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync, rmSync, cpSync, readFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'
import { extract, nativeTeam } from './plugin-orca/native.mjs'

async function fixture(t, harness = false, edit = false) {
  const dir = mkdtempSync(join(tmpdir(), 'native orca-'))
  const path = join(dir, 'projeto')
  mkdirSync(path)
  cpSync(new URL('./plugin-orca/', import.meta.url), join(dir, 'plugin-orca'), { recursive: true })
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
          return { workspaces: [{ id: 'work1', path, name: 'Teste', hostId: 'local' }] }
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
  await calls['office.saveTeam']({ workspace: info.workspace, agents: info.agents, harness, edit })
  await worker.deactivate()
  await start()
  assert.deepEqual((await calls['office.team']()).selected, info.agents)
  const state = () => calls['office.state']()
  const emit = (provider, event, extra = {}) =>
    new Promise((resolve, reject) => {
      const child = execFile(
        process.execPath,
        [join(dir, 'plugin-orca/runtime/factory-event.mjs'), '--ai-factory-v1', provider, event],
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
  await emit('cursor', 'beforeSubmitPrompt', { prompt, cwd: undefined, workspace_roots: [path] })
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
  await assert.rejects(calls['office.saveTeam']({ workspace: 'work1', agents: ['codex', 'codex'] }))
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
test('Descoberta reúne agentes instalados e ativos, sem duplicação nem projetos remotos', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'native local-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  let hostId = 'local'
  const api = nativeTeam(
    {
      host: {
        has: () => true,
        async call(method) {
          if (method === 'workspace.readContext') return { workspaceId: 'w' }
          if (method === 'workspace.list') return { workspaces: [{ path: dir, hostId, id: 'w' }] }
          if (method === 'agents.list') return { agents: [{ agent: 'codex' }] }
        },
      },
    },
    async () => ['codex', 'opencode', 'grok'],
  )
  assert.deepEqual((await api.choices()).agents, ['codex', 'opencode', 'grok'])
  hostId = 'ssh:teste'
  assert.match((await api.choices()).error, /local/)
})
test('O hook roteia /poteto-mode para o harness e o Orca entrega por evento', async (t) => {
  const { emit, state, waitFor, launches, outputs, notify, marked } = await fixture(t, true, true)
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

test('Painel sem foco seleciona apenas projetos locais e revalida a seleção', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'projetos-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const workspaces = ['um', 'dois', 'remoto'].map((id) => {
    const path = join(dir, id)
    mkdirSync(path)
    return { id, path, name: id, hostId: id === 'remoto' ? 'ssh:teste' : null }
  })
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
    ['um', 'dois'],
  )
  assert.equal(info.workspace, undefined)
  const team = { workspace: 'dois', agents: ['codex'] }
  await assert.rejects(api.save({ ...team, workspace: 'remoto' }))
  await assert.rejects(api.save({ ...team, harness: false }))
  await api.save(team)
  assert.equal((await api.choices()).workspace, 'dois')
  assert.deepEqual(await api.roster(), { agents: ['Codex'], harness: true })
  api.submit = (goal, path) => path
  assert.equal(await api.manual('teste', 'dois'), workspaces[1].path)
  focused = { workspaceId: 'um' }
  await assert.rejects(api.manual('teste', 'dois'))
  await assert.rejects(api.save(team))
  focused = null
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
