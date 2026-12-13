/**
 * Zero-dependency MCP JSON-RPC 2.0 over stdio transport.
 * Strictly outputs JSON-RPC lines on stdout; diagnostics go to stderr.
 */
export class McpStdioServer {
  constructor({ name, version, tools }) {
    this.name = name
    this.version = version
    this.tools = new Map(tools.map((t) => [t.name, t]))
    this.buffer = ''
  }

  send(obj) {
    process.stdout.write(`${JSON.stringify(obj)}\n`)
  }

  sendResult(id, result) {
    this.send({ jsonrpc: '2.0', id, result })
  }

  sendError(id, code, message, data) {
    this.send({
      jsonrpc: '2.0',
      id: id ?? null,
      error: { code, message, ...(data !== undefined ? { data } : {}) },
    })
  }

  async handleMessage(msg) {
    if (!msg || typeof msg !== 'object') return
    const { id, method, params } = msg
    if (typeof method !== 'string') return

    // Notifications have no id
    if (id === undefined) return

    try {
      if (method === 'initialize') {
        const clientProto = typeof params?.protocolVersion === 'string' ? params.protocolVersion : '2024-11-05'
        this.sendResult(id, {
          protocolVersion: clientProto,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: {
            name: this.name,
            version: this.version,
          },
        })
        return
      }

      if (method === 'ping') {
        this.sendResult(id, {})
        return
      }

      if (method === 'tools/list') {
        const list = [...this.tools.values()].map((t) => ({
          name: t.name,
          description: t.description,
          inputSchema: t.inputSchema,
        }))
        this.sendResult(id, { tools: list })
        return
      }

      if (method === 'tools/call') {
        const toolName = params?.name
        const tool = this.tools.get(toolName)
        if (!tool) {
          this.sendError(id, -32602, `Unknown tool: ${String(toolName)}`)
          return
        }
        try {
          const text = await tool.execute(params?.arguments ?? {})
          this.sendResult(id, {
            content: [{ type: 'text', text: String(text ?? '') }],
            isError: false,
          })
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err)
          this.sendResult(id, {
            content: [{ type: 'text', text: `Error: ${message}` }],
            isError: true,
          })
        }
        return
      }

      this.sendError(id, -32601, `Method not found: ${method}`)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.sendError(id, -32603, message)
    }
  }

  start() {
    process.stdin.setEncoding('utf8')
    process.stdin.on('data', (chunk) => {
      this.buffer += chunk
      let idx
      while ((idx = this.buffer.indexOf('\n')) !== -1) {
        const line = this.buffer.slice(0, idx).replace(/\r$/, '')
        this.buffer = this.buffer.slice(idx + 1)
        if (!line.trim()) continue
        try {
          const msg = JSON.parse(line)
          void this.handleMessage(msg)
        } catch (err) {
          process.stderr.write(`[agy-voice] invalid JSON-RPC line: ${String(err)}\n`)
        }
      }
    })
    process.stdin.resume()
  }
}
