// Only the selected request fields may leave the hook. Never forward raw hook JSON.
import { createHmac } from 'node:crypto'
import { request } from 'node:http'
import { readFileSync, realpathSync } from 'node:fs'
import { relative, isAbsolute, sep } from 'node:path'
const [, , marker, provider, name] = process.argv
const ack = provider === 'cursor' && name === 'beforeSubmitPrompt' ? { continue: true } : {}
const events = {
  UserPromptSubmit: 'start',
  beforeSubmitPrompt: 'start',
  PreToolUse: 'tool',
  postToolUse: 'tool',
  Stop: 'done',
  stop: 'done',
  StopFailure: 'error',
  Interrupt: 'cancel',
  SessionEnd: 'cancel',
  sessionEnd: 'cancel',
}
function category(tool) {
  if (typeof tool !== 'string') return 'tool'
  if (/^(Bash|Shell|PowerShell|shell_command|exec_command|run_terminal_cmd)$/i.test(tool))
    return 'terminal'
  if (/^(Edit|Write|MultiEdit|apply_patch|StrReplace|edit_file|write_file)$/i.test(tool))
    return 'edit'
  if (/^(Read|Grep|Glob|LS|read_file|codebase_search|list_dir|search)$/i.test(tool)) return 'read'
  return 'tool'
}
function topic(prompt) {
  const s = prompt
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
  if (/bug|corrig|erro|falh|consert|fix/.test(s)) return 'fix'
  if (/test|cobertura|coverage/.test(s)) return 'test'
  if (/\bapi\b|endpoint|backend|webhook/.test(s)) return 'api'
  if (/layout|pagina|tela|botao|design|painel|dashboard|frontend|interface|\bui\b/.test(s))
    return 'ui'
  if (/banco|sql|schema|migra|database/.test(s)) return 'data'
  if (/document|readme|manual|guia/.test(s)) return 'docs'
  return 'general'
}
async function forward(input) {
  if (
    marker !== '--ai-factory-v1' ||
    !Object.hasOwn(events, name) ||
    process.env.AI_FACTORY_MANUAL === '1' ||
    input.agent_id ||
    input.is_subagent ||
    input.parent_conversation_id
  )
    return
  const session =
    provider === 'cursor' ? input.conversation_id || input.session_id : input.session_id
  if (typeof session !== 'string' || !session.length) return
  const { port, secret, routing } = JSON.parse(
    readFileSync(new URL('../../.factory-session', import.meta.url), 'utf8'),
  )
  let event = events[name]
  if (event === 'tool') event = category(input.tool_name)
  if (name === 'stop' && input.status === 'error') event = 'error'
  if (name === 'stop' && input.status === 'aborted') event = 'cancel'
  const hash = (v) =>
    createHmac('sha256', secret)
      .update(provider + '|' + v)
      .digest('hex')
      .slice(0, 24)
  const turn = input.turn_id || input.prompt_id || input.generation_id
  const data = {
    provider,
    session: hash(session),
    turn: typeof turn === 'string' ? hash(turn) : '',
    event,
  }
  const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : ''
  const native = routing?.native ?? !!routing?.projects?.length
  if (native && event === 'done' && typeof input.last_assistant_message === 'string') {
    const answer = input.last_assistant_message.slice(-5000)
    const block = answer.match(/AFBEGIN([a-f0-9]{16})[\s\S]{1,4800}?AFEND\1/)
    if (block) {
      data.replyId = block[1]
      data.answer = block[0]
    }
  }
  if (
    routing &&
    (native || routing.mode !== 'off') &&
    event === 'start' &&
    prompt &&
    (!prompt.startsWith('/') ||
      (native &&
        routing.commands?.includes(
          prompt.match(/^\/(?:pstack:)?([a-z0-9-]+)(?:\s|$)/i)?.[1]?.toLowerCase(),
        ))) &&
    !prompt.includes('[AI Factory]') &&
    !/AFBEGIN[a-f0-9]{16}/.test(prompt)
  ) {
    data.topic = topic(prompt)
    data.requestId = hash(
      JSON.stringify([session, data.turn || [prompt, Math.floor(Date.now() / 2500)]]),
    )
    // Never forward prompt text to Orca outside a selected project.
    const cwd = input.cwd || (input.workspace_roots?.length === 1 ? input.workspace_roots[0] : null)
    if (native && typeof cwd === 'string' && isAbsolute(cwd)) {
      const dir = realpathSync(cwd)
      if (
        routing.projects.some((path) => {
          const diff = relative(path, dir)
          return !isAbsolute(diff) && diff !== '..' && !diff.startsWith('..' + sep)
        })
      ) {
        data.orca = true
        data.cwd = dir
        if (prompt.length <= 2100) data.prompt = prompt
      }
    }
    if (native && !data.orca) delete data.requestId
    if (!native && routing.mode === 'models' && prompt.length <= 12000) data.prompt = prompt
  }
  const codec = routing ? await import('./relay-codec.mjs') : null
  const body = codec ? codec.seal(secret, data) : JSON.stringify(data)
  const wait = data.prompt && provider !== 'cursor' ? routing.waitMs : 0
  const reply = await new Promise((resolve) => {
    const req = request(
      {
        hostname: '127.0.0.1',
        port,
        path: codec ? '/api/relay' : '/api/hooks',
        method: 'POST',
        agent: false,
        headers: codec
          ? { 'Content-Type': 'text/plain' }
          : { 'Content-Type': 'application/json', Authorization: 'Bearer ' + secret },
      },
      (res) => {
        let out = ''
        res.on('data', (chunk) => {
          if (out.length < 32000) out += chunk
        })
        res.on('end', () => resolve(res.statusCode === 200 ? out : null))
        res.on('error', () => resolve(null))
      },
    )
    const timer = setTimeout(() => {
      req.destroy()
      resolve(null)
    }, wait + 700)
    req.on('error', () => resolve(null))
    req.on('close', () => {
      clearTimeout(timer)
      resolve(null)
    })
    req.end(body)
  })
  if (!reply || !codec) return
  const { context } = codec.open(secret, reply, 'reply:' + body.slice(0, 16))
  if (!context) return
  if (name === 'postToolUse') ack.additional_context = context
  else if (name === 'UserPromptSubmit' || name === 'PreToolUse')
    ack.hookSpecificOutput = { hookEventName: name, additionalContext: context }
}
try {
  let data = '',
    oversize = false
  process.stdin.setEncoding('utf8')
  for await (const chunk of process.stdin) {
    if (data.length + chunk.length > 8 * 1024 * 1024) oversize = true
    if (!oversize) data += chunk
  }
  if (!oversize) await forward(JSON.parse(data))
} catch {
  // The application must keep working when the local monitor is offline.
}
process.stdout.write(JSON.stringify(ack) + '\n')
