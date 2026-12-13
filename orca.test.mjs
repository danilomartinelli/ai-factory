import test from 'node:test'
import assert from 'node:assert/strict'
import { registerPanel } from './plugin-orca/worker.mjs'
function setup() {
  const calls = {}
  const agents = ['codex', 'claude-code', 'cursor', 'unknown'].map((agent, i) => ({
    agent,
    title: 'privado',
    task: { title: 'privado' },
    state: i === 2 ? 'waiting' : 'working',
    stateStartedAt: 1234,
  }))
  registerPanel(
    {
      panels: {
        handle(name, handler) {
          calls[name] = handler
        },
      },
      host: {
        async call(method) {
          assert.equal(method, 'agents.list')
          return { agents }
        },
      },
    },
    { base: 'http://127.0.0.1:3000' },
  )
  return calls
}
test('Orca sem servidor exibe atividade sem divulgar os títulos', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw Error('offline')
  })
  const x = await setup()['office.state']()
  assert.equal(x.nativeOnly, true)
  assert.deepEqual(
    x.tasks.map((j) => j.status),
    ['running', 'running', 'waiting'],
  )
  assert.doesNotMatch(JSON.stringify(x), /privado/)
})
test('Orca prioriza o serviço, elimina duplicata e só admite ações de reunião', async (t) => {
  const calls = setup()
  const state = {
    factory: 1,
    tasks: [{ agent: 0, status: 'running', title: 'Sessão local' }],
    messages: [],
    log: [],
  }
  const base = 'http://127.0.0.1:3000'
  let posts = 0
  t.mock.method(globalThis, 'fetch', async (url, opt) => {
    assert.equal(opt.redirect, 'error')
    if (url === base + '/api/state') return Response.json(state)
    assert.equal(url, base + '/api/meeting')
    assert.equal(opt.headers.origin, base)
    assert.deepEqual(JSON.parse(opt.body), { action: 'start', goal: 'Teste' })
    posts++
    return new Response(null, { status: 204 })
  })
  const x = await calls['office.state']()
  assert.equal(x.tasks[0].title, 'Sessão local')
  assert.equal(x.tasks.length, 3)
  assert.equal(await calls['office.meeting']({ action: 'start', goal: 'Teste' }), true)
  await assert.rejects(calls['office.meeting']({ action: 'outra' }))
  assert.equal(posts, 1)
})
