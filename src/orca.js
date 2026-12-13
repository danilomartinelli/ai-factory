// The same Three.js interface runs either as a web page or inside Orca.
export const bridge = window.orca?.plugin
export function officeStream() {
  if (!bridge) return new EventSource('/api/stream')
  let closed = false,
    timer,
    last
  const stream = {
    close() {
      closed = true
      clearTimeout(timer)
    },
  }
  async function poll() {
    try {
      const output = await bridge.request('office.state', {}, { timeoutMs: 4500 })
      if (closed) return
      const data = JSON.stringify(output)
      if (data !== last) stream.onmessage({ data })
      last = data
    } catch {
      last = undefined
      if (!closed) stream.onerror()
    } finally {
      if (!closed) timer = setTimeout(poll, 850)
    }
  }
  timer = setTimeout(poll, 0)
  return stream
}
