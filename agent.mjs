import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

const [provider, prompt, label] = process.argv.slice(2)
const commands = {
  codex: ['codex', 'exec', '--json', '--', prompt],
  claude: ['claude', '-p', '--output-format', 'stream-json', '--verbose', '--', prompt],
  cursor: [process.env.CURSOR_BIN || 'agent', '-p', '--output-format', 'stream-json', '--', prompt],
  gemini: ['gemini', '--output-format', 'stream-json', '-p', prompt],
}
if (!Object.hasOwn(commands, provider) || !prompt?.trim()) {
  console.error(
    'Uso: node agent.mjs codex|claude|cursor|gemini "Tarefa" ["Título opcional para o painel"]',
  )
  process.exit(1)
}
let config
try {
  config = JSON.parse(readFileSync(new URL('.factory-session', import.meta.url)))
} catch {
  console.error('Execute npm start na pasta do AI Factory primeiro.')
  process.exit(1)
}
const id = randomUUID()
async function post(event, meta = {}) {
  const r = await fetch('http://127.0.0.1:' + config.port + '/api/events', {
    method: 'POST',
    signal: AbortSignal.timeout(4000),
    headers: { Authorization: 'Bearer ' + config.secret, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, event, ...meta }),
  })
  if (r.status === 409) throw Error('Este agente já está em execução.')
  if (!r.ok) throw Error('HTTP ' + r.status)
}
try {
  await post('start', { provider, title: label?.trim().slice(0, 140) || 'Sessão ' + id.slice(0, 6) })
} catch (e) {
  console.error('Não foi possível registrar a tarefa. Confira se o painel está aberto.', e.message)
  process.exit(1)
}
// No command, output or prompt is sent to the dashboard. Only event categories.
let chain = Promise.resolve(),
  last = 0,
  failed = false
function notify(event) {
  chain = chain.then(() => post(event)).catch((e) => console.error('Falha de telemetria:', e.message))
}
const timer = setInterval(() => notify('heartbeat'), 10000)
const [command, ...args] = commands[provider]
const child = spawn(command, args, {
  stdio: ['ignore', 'pipe', 'inherit'],
  shell: false,
  env: { ...process.env, AI_FACTORY_MANUAL: '1' },
})
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal))
const lines = createInterface({ input: child.stdout })
lines.on('line', (line) => {
  process.stdout.write(line + '\n')
  let obj
  try {
    obj = JSON.parse(line)
  } catch {
    return
  }
  if (obj?.type === 'turn.failed' || obj?.is_error || obj?.status === 'error') failed = true
  if (Date.now() - last < 1400) return
  last = Date.now()
  const kind = obj?.item?.type || obj?.message?.content?.[0]?.type || obj?.type || ''
  if (/tool|command|file_change/.test(kind)) notify('tool')
  else if (/message|result|text/.test(kind)) notify('message')
  else notify('working')
})
child.on('error', (e) => {
  failed = true
  console.error('Verifique a instalação da CLI:', e.message)
})
child.on('close', async (code) => {
  clearInterval(timer)
  const ok = code === 0 && !failed
  notify(ok ? 'done' : 'error')
  await chain
  process.exitCode = ok ? 0 : code || 1
})
