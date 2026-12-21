import http from 'node:http'

/**
 * Puente local entre la web y Ollama.
 * Solo reenvía:
 * - GET /api/tags
 * - POST /api/chat
 * Todo lo demás responde 404.
 */
const PORT = Number(process.env.PORT || 11435)
const OLLAMA_HOST = process.env.OLLAMA_HOST || '127.0.0.1'
const OLLAMA_PORT = Number(process.env.OLLAMA_PORT || 11434)

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
}

function sendJson(res, status, payload) {
  setCors(res)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(payload))
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', (chunk) => {
      data += chunk
      // Límite simple para evitar cuerpos excesivos
      if (data.length > 2 * 1024 * 1024) {
        reject(new Error('Cuerpo demasiado grande'))
        req.destroy()
      }
    })
    req.on('end', () => resolve(data))
    req.on('error', reject)
  })
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`)
  const path = url.pathname
  const method = (req.method || 'GET').toUpperCase()

  // Preflight CORS
  if (method === 'OPTIONS') {
    setCors(res)
    res.writeHead(204)
    return res.end()
  }

  const isTags = method === 'GET' && path === '/api/tags'
  const isChat = method === 'POST' && path === '/api/chat'

  if (!isTags && !isChat) {
    return sendJson(res, 404, { error: 'Ruta no permitida. Solo /api/tags y /api/chat.' })
  }

  try {
    const body = isChat ? await readBody(req) : undefined

    const options = {
      hostname: OLLAMA_HOST,
      port: OLLAMA_PORT,
      path,
      method,
      headers: isChat
        ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body || '') }
        : {},
    }

    let proxyRes
    let clientDisconnected = false
    const proxyReq = http.request(options, (response) => {
      proxyRes = response
      response.on('error', () => {
        if (!clientDisconnected && !res.destroyed && !res.writableEnded) {
          res.destroy()
        }
      })
      if (clientDisconnected) {
        proxyRes.destroy()
        return
      }

      setCors(res)
      res.writeHead(response.statusCode || 502, {
        'Content-Type': response.headers['content-type'] || 'application/json; charset=utf-8',
      })
      response.pipe(res)
    })

    // Propaga el cierre del cliente a la petición reenviada a Ollama
    const abortForwardedRequest = () => {
      if (clientDisconnected) return
      clientDisconnected = true
      proxyReq.destroy()
      proxyRes?.destroy()
    }

    req.once('aborted', abortForwardedRequest)
    res.once('close', () => {
      if (!res.writableEnded) abortForwardedRequest()
    })

    proxyReq.on('error', () => {
      if (clientDisconnected || res.destroyed || res.writableEnded) return
      if (res.headersSent) {
        res.destroy()
      } else {
        sendJson(res, 502, { error: 'No se pudo conectar con Ollama en 127.0.0.1:11434.' })
      }
    })

    if (req.aborted || res.destroyed) abortForwardedRequest()
    if (!clientDisconnected) {
      if (isChat) proxyReq.write(body || '')
      proxyReq.end()
    }
  } catch (err) {
    if (!req.aborted && !res.destroyed) {
      sendJson(res, 500, { error: err.message || 'Error interno en el puente.' })
    }
  }
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Ollama proxy escuchando en http://127.0.0.1:${PORT}`)
})
