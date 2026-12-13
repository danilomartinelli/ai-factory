import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, copyFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { settings } from './dispatch.mjs'
import { monitor } from './server.mjs'
import { simulation } from './src/sim.js'

async function listen(t, handle) {
  const s = createServer(handle)
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok))
  t.after(() => {
    s.closeAllConnections()
    s.close()
  })
  return s.address().port
}
async function fixture(t, config = {}, delay = 5) {
  const secret = randomBytes(32).toString('hex')
  const root = mkdtempSync(join(tmpdir(), 'factory-auto-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  for (const p of ['factory-event.mjs', 'relay-codec.mjs'])
    copyFileSync(new URL(p, import.meta.url), join(root, p))
  const port = await listen(t, monitor(secret, config, delay))
  const routing = settings(config)
  writeFileSync(join(root, '.factory-session'), JSON.stringify({ port, secret, routing }))
  const base = 'http://127.0.0.1:' + port
  function emit(provider, event, fields = {}) {
    return new Promise((resolve, reject) => {
      const child = execFile(
        process.execPath,
        [join(root, 'factory-event.mjs'), '--ai-factory-v1', provider, event],
        { timeout: 4000, env: { ...process.env, AI_FACTORY_MANUAL: '' } },
        (err, out) => {
          if (err) reject(err)
          else resolve(JSON.parse(out))
        },
      )
      child.stdin.end(
        JSON.stringify({
          session_id: 'private-session',
          conversation_id: 'private-conv',
          turn_id: 'turn1',
          tool_input: { command: 'private-command' },
          cwd: 'private-path',
          ...fields,
        }),
      )
    })
  }
  const state = async () => await fetch(base + '/api/state').then((r) => r.json())
  async function waitFor(predicate) {
    for (let i = 0; i < 150; i++) {
      const s = await state()
      if (predicate(s)) return s
      await sleep(20)
    }
    assert.fail('Não houve transição esperada.')
  }
  return { emit, state, waitFor, base }
}
async function provider(t, lag = 0) {
  const calls = []
  const port = await listen(t, async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    const body = JSON.parse(raw)
    calls.push(body)
    if (lag) await sleep(lag)
    const content =
      body.messages.length === 2
        ? JSON.stringify({ plano: 'Minha proposta', tarefas: { 'Grok Bot': 'Comparar alternativas' } })
        : body.model === 'worker'
          ? 'Resultado do especialista'
          : 'Conclusão analisada'
    res.end(JSON.stringify({ choices: [{ message: { content } }] }))
  })
  const url = 'http://127.0.0.1:' + port
  return {
    calls,
    config: {
      openbot: { url, model: 'lead' },
      grok: { url, model: 'worker' },
      automatic: true,
      waitMs: 1400,
    },
  }
}
test('Cada origem cria tarefas locais sem compartilhar o texto nem repetir o turno', async (t) => {
  const { calls, config } = await provider(t)
  delete config.automatic
  const { emit, waitFor, state } = await fixture(t, config)
  for (const p of ['codex', 'claude', 'cursor']) {
    const send = () =>
      emit(p, p === 'cursor' ? 'beforeSubmitPrompt' : 'UserPromptSubmit', {
        prompt: 'Crie uma tela private-text',
      })
    await send()
    await send()
  }
  const result = await waitFor((s) => !s.meeting)
  assert.equal(result.tasks.filter((t) => t.delegated).length, 6)
  assert.equal(result.messages.length, 9)
  assert.ok(
    result.tasks.filter((t) => t.delegated).every((t) => t.result && t.title.includes('interface')),
  )
  assert.doesNotMatch(JSON.stringify(result), /private-/)
  assert.equal(calls.length, 0)
  await emit('claude', 'PreToolUse', { tool_name: 'Edit' })
  await emit('codex', 'UserPromptSubmit', { agent_id: 'child', turn_id: 'turn2', prompt: 'Outra' })
  assert.equal((await state()).tasks.length, result.tasks.length)
})
test('Modelos executam as instruções delegadas, sintetizam e entregam uma única vez', async (t) => {
  const { calls, config } = await provider(t)
  const { emit, waitFor } = await fixture(t, config)
  for (const p of ['codex', 'claude', 'cursor']) {
    const question = 'Pedido ' + p
    const ack = await emit(p, p === 'cursor' ? 'beforeSubmitPrompt' : 'UserPromptSubmit', {
      prompt: question,
    })
    const s = await waitFor((s) => !s.meeting)
    if (p === 'cursor') {
      assert.deepEqual(ack, { continue: true })
      const extra = await emit(p, 'postToolUse')
      assert.match(extra.additional_context, /Conclusão analisada/)
    } else assert.match(ack.hookSpecificOutput.additionalContext, /Conclusão analisada/)
    assert.deepEqual(await emit(p, p === 'cursor' ? 'postToolUse' : 'PreToolUse'), {})
    assert.doesNotMatch(JSON.stringify(s), /Pedido |private-/)
    assert.equal(calls.at(-1).messages[1].content, question)
    assert.match(calls.at(-1).messages.at(-1).content, /Resultado do especialista/)
    assert.match(calls.at(-2).messages[0].content, /Comparar alternativas/)
    assert.equal(s.tasks[1].title, 'Comparar alternativas')
  }
  assert.equal(calls.length, 9)
  assert.doesNotMatch(JSON.stringify(calls), /private-/)
})
test('Turnos independentes entram na fila. Uma interrupção libera o próximo.', async (t) => {
  const { config } = await provider(t, 90)
  config.waitMs = 0
  const { emit, state, waitFor } = await fixture(t, config)
  await emit('codex', 'UserPromptSubmit', { prompt: 'Primeiro' })
  await emit('claude', 'UserPromptSubmit', { prompt: 'Segundo' })
  assert.equal((await state()).automation.queued, 1)
  await emit('codex', 'Interrupt')
  const s = await waitFor((s) => !s.meeting)
  assert.ok(s.tasks.some((t) => t.source === 0 && t.status === 'cancel'))
  assert.ok(s.tasks.filter((t) => t.source === 1).every((t) => t.status === 'done'))
  assert.match((await emit('claude', 'PreToolUse')).hookSpecificOutput.additionalContext, /Conclusão/)
})
test('Desligar delegação conserva apenas detecção', async (t) => {
  const { emit, state } = await fixture(t, { automatic: false })
  await emit('codex', 'UserPromptSubmit', { prompt: 'teste' })
  const s = await state()
  assert.equal(s.tasks.length, 1)
  assert.equal(s.meeting, null)
})
test('Simulação de pedido novo distribui tarefas sem convocação manual', () => {
  const s = simulation()
  s.request(2, 'Tela de perfil')
  for (let i = 0; i < 70; i++) s.tick(0.5)
  assert.equal(s.tasks.filter((t) => t.delegated && t.source === 2).length, 5)
  assert.equal(s.meeting, null)
})
