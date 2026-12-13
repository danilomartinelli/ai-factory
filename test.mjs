import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { monitor } from './server.mjs'
import { simulation } from './src/sim.js'

test('A fila começa em ordem e não altera o progresso quando pausada', () => {
  const s = simulation()
  s.create(0, 'primeiro')
  s.create(0, 'segundo')
  s.tick(0)
  assert.equal(s.tasks.find((t) => t.title === 'primeiro').status, 'queued')
  s.tick(44)
  assert.equal(s.tasks.find((t) => t.title === 'primeiro').status, 'running')
  assert.equal(s.tasks.find((t) => t.title === 'segundo').status, 'queued')
  s.tick(120)
  assert.equal(s.tasks.find((t) => t.title === 'segundo').status, 'running')
})

test('Eventos autenticados, transições e validação dos provedores', async (t) => {
  const server = createServer(monitor('test'))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  async function post(event, extra = {}, secret = 'test') {
    return (
      await fetch(base + '/api/events', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + secret },
        body: JSON.stringify({ id: '1', event, ...extra }),
      })
    ).status
  }
  const start = { title: 'Teste', provider: 'codex' }
  assert.equal(await post('start', start, 'bad'), 403)
  assert.equal(await post('start', { ...start, provider: 'bad' }), 400)
  assert.equal(await post('start', start), 204)
  assert.equal(await post('start', { ...start, id: '2' }), 409)
  assert.equal(await post('heartbeat'), 204)
  assert.equal(await post('tool'), 204)
  assert.equal(await post('done'), 204)
  assert.equal(await post('message'), 404)
  assert.equal(await post('start', { ...start, id: '2' }), 204)
  assert.equal(await post('error', { id: '2' }), 204)
  const { tasks, log } = await fetch(base + '/api/state').then((r) => r.json())
  assert.deepEqual(
    tasks.map((t) => t.status),
    ['error', 'done'],
  )
  assert.deepEqual(
    log.map((e) => e.type),
    ['error', 'start', 'done', 'code', 'start'],
  )
  assert.equal((await fetch(base + '/.factory-session')).status, 404)
})
