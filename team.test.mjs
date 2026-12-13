import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'node:http'
import { conference } from './team.mjs'
import { monitor } from './server.mjs'
import { simulation } from './src/sim.js'

test('Reunião simulada pausa, delega e libera a equipe', () => {
  const sim = simulation()
  sim.gather('Criar um mapa')
  const count = sim.messages.length
  sim.tick(0)
  assert.equal(sim.messages.length, count)
  for (let k = 0; k < 67; k++) sim.tick(0.5)
  assert.equal(sim.meeting, null)
  assert.equal(sim.messages.length, count + 7)
  const assigned = sim.tasks.filter((t) => t.title.endsWith('Criar um mapa'))
  assert.equal(assigned.length, 6)
  assert.equal(new Set(assigned.map((t) => t.agent)).size, 6)
  sim.gather('Cancelar')
  sim.finish()
  sim.tick(10)
  assert.equal(
    sim.tasks.some((t) => t.title.endsWith('Cancelar')),
    false,
  )
})

test('Modelos recebem as falas anteriores sem receber credenciais de outros participantes', async (t) => {
  const calls = []
  const provider = createServer(async (req, res) => {
    let raw = ''
    for await (const buf of req) raw += buf
    calls.push({ data: JSON.parse(raw), auth: req.headers.authorization })
    res.end(JSON.stringify({ choices: [{ message: { content: 'resposta ' + calls.length } }] }))
  })
  await new Promise((resolve) => provider.listen(0, '127.0.0.1', resolve))
  t.after(() => provider.close())
  const url = 'http://127.0.0.1:' + provider.address().port
  const config = { openbot: { url, model: 'um', key: 'privada' }, grok: { url, model: 'dois' } }
  let finish
  const done = new Promise((resolve) => (finish = resolve))
  const team = conference(
    config,
    () => {
      if (!team.snapshot().meeting) finish()
    },
    5,
  )
  assert.equal(team.update({ action: 'start', goal: 'Teste' }), 204)
  assert.equal(team.update({ action: 'start', goal: 'Outra' }), 409)
  await done
  assert.deepEqual(
    calls.map((c) => c.data.model),
    ['um', 'dois', 'um'],
  )
  assert.equal(calls[0].auth, 'Bearer privada')
  assert.equal(calls[1].auth, undefined)
  assert.match(calls[1].data.messages.at(-1).content, /OpenBot: resposta 1/)
  assert.match(calls[2].data.messages.at(-1).content, /Grok Bot: resposta 2/)
  assert.equal(team.snapshot().messages.length, 3)
  assert.doesNotMatch(JSON.stringify(team.snapshot()), /privada/)
})

test('Restringe reuniões ao painel local e exige participantes', async (t) => {
  const server = createServer(monitor('test'))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const origin = 'http://127.0.0.1:' + server.address().port
  const request = (from) =>
    fetch(origin + '/api/meeting', {
      method: 'POST',
      headers: { Origin: from, 'X-AI-Factory': 'meeting' },
      body: JSON.stringify({ action: 'start', goal: 'teste' }),
    })
  assert.equal((await request('https://example.org')).status, 403)
  assert.equal((await request(origin)).status, 409)
})
