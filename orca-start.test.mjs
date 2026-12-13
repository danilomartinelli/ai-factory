import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, cpSync, readFileSync, rmSync, existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import { startServer } from './server.mjs'
async function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'office orca-'))
  t.after(() => rmSync(dir, { force: true, recursive: true }))
  const root = pathToFileURL(dir + '/')
  cpSync(new URL('./plugin-orca/', import.meta.url), join(dir, 'plugin-orca'), { recursive: true })
  const calls = {},
    items = []
  const orca = {
    panels: {
      handle(name, fn) {
        calls[name] = fn
      },
    },
    host: {
      async call(method, input) {
        if (method === 'statusBar.update') {
          items.push(input)
          return { ok: true }
        }
        assert.equal(method, 'agents.list')
        return { agents: [] }
      },
    },
  }
  const worker = await import(new URL('plugin-orca/worker.mjs', root))
  const session = join(dir, '.factory-session')
  const getSession = () => JSON.parse(readFileSync(session, 'utf8'))
  return { worker, root, dir, calls, orca, items, session, getSession }
}
test('Orca liga o serviço antes de abrir o painel, recebe evento e libera a porta ao sair', async (t) => {
  const { worker, dir, calls, orca, items, session, getSession } = await fixture(t)
  const env = {
    HOME: dir,
    USERPROFILE: dir,
    CODEX_HOME: join(dir, '.codex'),
    CLAUDE_CONFIG_DIR: join(dir, '.claude'),
  }
  for (const [name, value] of Object.entries(env)) {
    const original = process.env[name]
    process.env[name] = value
    t.after(() => {
      if (original === undefined) delete process.env[name]
      else process.env[name] = original
    })
  }
  const manifest = JSON.parse(readFileSync(join(dir, 'plugin-orca/orca-plugin.json')))
  assert.ok(manifest.contributes.statusBarItems.length)
  const blocker = createServer((req, res) => res.end('Other'))
  await new Promise((resolve, reject) => {
    blocker.on('error', (e) => (e.code === 'EADDRINUSE' ? resolve() : reject(e)))
    blocker.listen(3000, '127.0.0.1', resolve)
  })
  try {
    await worker.default(orca)
    const { port, secret } = getSession()
    assert.notEqual(port, 3000)
    assert.equal(items.at(-1).tone, 'success')
    assert.ok(items.at(-1).text.includes(String(port)))
    await worker.default(orca)
    assert.equal(getSession().secret, secret)
    const base = 'http://127.0.0.1:' + port
    const home = await (await fetch(base)).text()
    assert.match(home, /AI Factory/)
    assert.doesNotMatch(home, new RegExp(secret))
    assert.equal((await fetch(base + '/.factory-session')).status, 404)
    const hooks = join(dir, '.codex/hooks.json')
    assert.equal(existsSync(hooks), false)
    assert.equal(calls['office.hooks']({ action: 'install' }).ok, true)
    const cmd = JSON.parse(readFileSync(hooks)).hooks.UserPromptSubmit[0].hooks[0].command
    assert.ok(cmd.includes('factory-event.mjs'))
    const relay = join(dir, 'plugin-orca/runtime/factory-event.mjs')
    assert.ok(cmd.includes(relay))
    await new Promise((resolve, reject) => {
      const child = execFile(
        process.execPath,
        [relay, '--ai-factory-v1', 'codex', 'UserPromptSubmit'],
        (err) => (err ? reject(err) : resolve()),
      )
      child.stdin.end(JSON.stringify({ session_id: 'one', prompt: 'Testar login', turn_id: 'ABC' }))
    })
    const state = await calls['office.state']()
    assert.equal(state.service.managed, true)
    assert.equal(state.meeting.automatic, true)
    assert.equal(state.meeting.source, 0)
    await calls['office.meeting']({ action: 'finish', id: state.meeting.id })
    assert.equal(calls['office.hooks']({ action: 'remove' }).ok, true)
    assert.doesNotMatch(readFileSync(hooks, 'utf8'), /factory-event/)
    await worker.deactivate()
    assert.equal(existsSync(session), false)
    await assert.rejects(fetch(base))
    writeFileSync(session, JSON.stringify({ port, secret }))
    await worker.default(orca)
    assert.notEqual(getSession().secret, secret)
    assert.ok((await calls['office.state']()).service.managed)
  } finally {
    await worker.deactivate()
    if (blocker.listening) blocker.close()
  }
})
test('Orca reutiliza o servidor independente sem encerrá-lo ou trocar a sessão', async (t) => {
  const { worker, root, orca, calls, getSession } = await fixture(t)
  const local = await startServer({ root, port: 0 })
  try {
    const { secret } = getSession()
    await worker.default(orca)
    const state = await calls['office.state']()
    assert.deepEqual(state.service, { port: local.port, managed: false })
    await worker.deactivate()
    assert.equal(getSession().secret, secret)
    assert.equal((await fetch('http://127.0.0.1:' + local.port + '/api/state')).status, 200)
  } finally {
    await worker.deactivate()
    await local.close()
  }
})

test('Arquivo inválido não bloqueia os outros hooks nem expõe conteúdo no painel', async (t) => {
  const { dir, worker, orca, calls } = await fixture(t)
  const config = join(dir, 'settings.json')
  const codex = join(dir, 'hooks.json')
  const cursor = join(dir, '.cursor', 'hooks.json')
  for (const key of ['HOME', 'USERPROFILE', 'CODEX_HOME', 'CLAUDE_CONFIG_DIR']) {
    const original = process.env[key]
    process.env[key] = dir
    t.after(() => {
      if (original === undefined) delete process.env[key]
      else process.env[key] = original
    })
  }
  writeFileSync(config, '{PRIVADO')
  writeFileSync(codex, '  ')
  await worker.default(orca)
  try {
    for (const action of ['install', 'remove']) {
      const result = calls['office.hooks']({ action })
      assert.equal(result.ok, false)
      assert.match(result.text, /Claude Code.*JSON inválido.*settings.json/)
      assert.doesNotMatch(result.text, /PRIVADO/)
      assert.equal(readFileSync(config, 'utf8'), '{PRIVADO')
      for (const file of [codex, cursor])
        assert.equal(readFileSync(file, 'utf8').includes('factory-event.mjs'), action === 'install')
    }
  } finally {
    await worker.deactivate()
  }
})
