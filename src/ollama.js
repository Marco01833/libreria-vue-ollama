// Cliente mínimo para hablar con Ollama a través del proxy /ollama
export const OLLAMA_TAGS_URL = '/ollama/api/tags'
export const OLLAMA_CHAT_URL = '/ollama/api/chat'

// Mensaje de sistema para limitar el chat al contexto de la librería
export const SYSTEM_PROMPT =
  'Eres el asistente virtual de Librería Aurora, una librería acogedora. ' +
  'Ayudas a recomendar libros, orientar sobre géneros, autores y disponibilidad general del catálogo. ' +
  'Responde en español, con tono cálido, claro y breve. ' +
  'Si te piden algo ajeno a la librería o a la lectura, redirige amablemente la conversación a libros.'

// Carga los modelos instalados en Ollama
export async function fetchModels() {
  const res = await fetch(OLLAMA_TAGS_URL)
  if (!res.ok) {
    throw new Error('No se pudo obtener la lista de modelos.')
  }
  const data = await res.json()
  const models = Array.isArray(data.models) ? data.models : []
  return models.map((m) => m.name).filter(Boolean)
}

// Envía la conversación al modelo seleccionado (sin streaming)
export async function sendChat({ model, messages, signal }) {
  const res = await fetch(OLLAMA_CHAT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      model,
      messages,
      stream: false,
    }),
  })

  if (!res.ok) {
    // Intenta leer el mensaje de error del servidor
    let detail = ''
    try {
      const err = await res.json()
      detail = err?.error || ''
    } catch {
      /* sin cuerpo JSON */
    }
    const error = new Error(detail || 'El modelo no respondió correctamente.')
    error.status = res.status
    throw error
  }

  const data = await res.json()
  const content = data?.message?.content
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('El modelo no devolvió una respuesta.')
  }
  return content.trim()
}
