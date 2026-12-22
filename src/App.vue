<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { DEMO_ACCOUNTS, ORDERS_KEY, PAGE_SIZE, SESSION_KEY, cartKeyFor, coverStyle, formatPrice, loadBooks, loadCart, loadOrders, makeId, pickPalette, saveBooks, saveCart, saveOrders } from './aurora.js'
import { SYSTEM_PROMPT, fetchModels, sendChat } from './ollama.js'

// Estado principal (cargado desde localStorage)
const books = ref(loadBooks())
const search = ref('')
const activeCategory = ref('Todas')
const sortBy = ref('featured')
const visibleCount = ref(PAGE_SIZE)

// Límites de imagen (localStorage tiene capacidad limitada)
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
const MAX_IMAGE_SIZE = 500 * 1024 // 500 KB

// Tema guardado
const savedTheme = window.localStorage.getItem('aurora-theme')
const theme = ref(savedTheme === 'dark' ? 'dark' : 'light')
document.documentElement.dataset.theme = theme.value

// UI
const showBookModal = ref(false)
const showDeleteModal = ref(false)
const showChat = ref(false)
const showCookies = ref(!window.localStorage.getItem('aurora-cookies'))
const showScrollTop = ref(false)
const editingId = ref(null)
const pendingDelete = ref(null)
const notice = ref({ show: false, message: '' })
const formError = ref('')

// Sesión (simulación frontend): se conserva en localStorage, sin backend
const currentUser = ref(null)
const showLoginModal = ref(false)
const loginError = ref('')
const loginForm = reactive({ username: '', password: '' })

// Carrito y pedidos (demo frontend, persistidos en localStorage)
const cartItems = ref([]) // [{ bookId, quantity }] asociado al cliente activo
const orders = ref(loadOrders())
const showCart = ref(false)
const showHistory = ref(false)
const historyTab = ref('compras') // 'compras' | 'ventas'
const checkoutConfirm = ref(false)
const checkoutError = ref('')

// Chat (Ollama local)
const models = ref([])
const selectedModel = ref('')
const chatMessages = ref([])
const chatInput = ref('')
const chatLoading = ref(false)
const chatStatus = ref('Conecta con Ollama para empezar.')
const modelsLoading = ref(false)
const modelError = ref('')
const chatMessagesElement = ref(null)
let activeChatController = null

// Referencia al input de archivo para poder limpiarlo al fallar la validación
const imageInput = ref(null)

// Roles derivados de la sesión (controlan la UI; no es seguridad real)
const isAdmin = computed(() => currentUser.value?.role === 'administrador')
const isClient = computed(() => currentUser.value?.role === 'cliente')

// --- Carrito (solo cliente) ---
// Enlaza items del carrito con el libro actual para mostrar datos y validar stock en vivo
const cartLines = computed(() => {
  return cartItems.value
    .map((item) => {
      const book = books.value.find((b) => b.id === item.bookId)
      if (!book) return null
      const quantity = Math.max(1, Math.floor(Number(item.quantity) || 1))
      const maxQty = Math.max(0, Math.floor(Number(book.stock) || 0))
      const clampedQty = Math.min(quantity, maxQty)
      const lineTotal = book.price * clampedQty
      return {
        bookId: book.id,
        book,
        quantity: clampedQty,
        maxQty,
        lineTotal,
        // Se usa para avisar si el stock cambió desde que se añadió
        exceedsStock: quantity > maxQty || maxQty === 0,
      }
    })
    .filter(Boolean)
})

const cartCount = computed(() => cartLines.value.reduce((sum, l) => sum + l.quantity, 0))
const cartTotal = computed(() => cartLines.value.reduce((sum, l) => sum + l.lineTotal, 0))
const cartHasIssues = computed(() => cartLines.value.some((l) => l.exceedsStock || l.maxQty === 0))

// Historiales (derivados de pedidos guardados)
const myOrders = computed(() => {
  if (!currentUser.value) return []
  return orders.value.filter((o) => o.customer === currentUser.value.username)
})
const visibleOrders = computed(() => {
  // Admin puede ver todas las ventas; el cliente solo las suyas
  if (isAdmin.value) return historyTab.value === 'ventas' ? orders.value : myOrders.value
  return myOrders.value
})

function loadSession() {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    // Solo se aceptan cuentas conocidas para evitar estados inválidos
    const match = DEMO_ACCOUNTS.find((a) => a.username === parsed?.username && a.role === parsed?.role)
    return match ? { username: match.username, role: match.role, label: match.label } : null
  } catch {
    return null
  }
}

function persistSession(user) {
  if (user) {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify({ username: user.username, role: user.role }))
  } else {
    window.localStorage.removeItem(SESSION_KEY)
  }
}

function formatDate(value) {
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('es-VE', { dateStyle: 'medium', timeStyle: 'short' })
}

// Carga el carrito del cliente activo; otros usuarios no ven este carrito
function syncCartForUser(user) {
  if (user?.role === 'cliente') {
    cartItems.value = loadCart(user.username)
  } else {
    cartItems.value = []
  }
  checkoutConfirm.value = false
  checkoutError.value = ''
}

function openHistory(tab = 'compras') {
  // Solo muestra historiales a usuarios con sesión y según su rol
  if (!currentUser.value) return
  historyTab.value = isAdmin.value ? 'ventas' : 'compras'
  if (isAdmin.value && (tab === 'ventas' || tab === 'compras')) historyTab.value = tab
  showHistory.value = true
}

function closeHistory() {
  showHistory.value = false
}

function openCart() {
  if (!isClient.value) return
  checkoutConfirm.value = false
  checkoutError.value = ''
  showCart.value = true
}

function closeCart() {
  showCart.value = false
  checkoutConfirm.value = false
  checkoutError.value = ''
}

function addToCart(book) {
  // El carrito es solo para clientes con sesión iniciada
  if (!currentUser.value) {
    showToast('Inicia sesión como cliente para comprar.')
    openLoginModal()
    return
  }
  if (!isClient.value) {
    showToast('El carrito está disponible para clientes.')
    return
  }
  const stock = Math.max(0, Math.floor(Number(book.stock) || 0))
  if (stock <= 0) {
    showToast('Este libro está agotado.')
    return
  }
  const existing = cartItems.value.find((i) => i.bookId === book.id)
  const currentQty = existing ? existing.quantity : 0
  if (currentQty >= stock) {
    showToast('No puedes añadir más unidades que el stock disponible.')
    return
  }
  if (existing) {
    existing.quantity = currentQty + 1
  } else {
    cartItems.value.push({ bookId: book.id, quantity: 1 })
  }
  showToast(`“${book.title}” se añadió al carrito.`)
}

function updateCartQty(bookId, nextQty) {
  const item = cartItems.value.find((i) => i.bookId === bookId)
  const book = books.value.find((b) => b.id === bookId)
  if (!item || !book) return
  const maxQty = Math.max(0, Math.floor(Number(book.stock) || 0))
  // Cantidad acotada entre 1 y el stock disponible
  const qty = Math.min(Math.max(1, Math.floor(Number(nextQty) || 1)), Math.max(1, maxQty))
  if (maxQty === 0) {
    // Si ya no hay stock, se mantiene pero se avisará al confirmar
    item.quantity = 1
    return
  }
  item.quantity = qty
}

function incrementCart(bookId) {
  const item = cartItems.value.find((i) => i.bookId === bookId)
  if (!item) return
  updateCartQty(bookId, item.quantity + 1)
}

function decrementCart(bookId) {
  const item = cartItems.value.find((i) => i.bookId === bookId)
  if (!item) return
  if (item.quantity <= 1) {
    removeFromCart(bookId)
    return
  }
  updateCartQty(bookId, item.quantity - 1)
}

function removeFromCart(bookId) {
  cartItems.value = cartItems.value.filter((i) => i.bookId !== bookId)
  checkoutError.value = ''
}

function clearCart() {
  cartItems.value = []
  checkoutConfirm.value = false
  checkoutError.value = ''
}

function goToCheckout() {
  checkoutError.value = ''
  if (!cartLines.value.length) {
    checkoutError.value = 'Tu carrito está vacío.'
    return
  }
  // Revalida stock antes de mostrar el resumen final
  const issue = cartLines.value.find((l) => l.maxQty === 0 || l.quantity > l.maxQty)
  if (issue) {
    checkoutError.value = `No hay stock suficiente para “${issue.book.title}”. Ajusta la cantidad.`
    return
  }
  checkoutConfirm.value = true
}

function confirmPurchase() {
  if (!isClient.value || !currentUser.value) return
  if (!cartLines.value.length) {
    checkoutError.value = 'Tu carrito está vacío.'
    return
  }
  // Validación final contra el stock actual (evita confirmar si cambió)
  for (const line of cartLines.value) {
    const book = books.value.find((b) => b.id === line.bookId)
    const stock = Math.max(0, Math.floor(Number(book?.stock) || 0))
    if (!book || stock < line.quantity) {
      checkoutError.value = `Stock insuficiente para “${line.book?.title || 'un libro'}”. Revisa tu carrito.`
      checkoutConfirm.value = false
      return
    }
  }

  // Construye el pedido con copia de datos para que el historial no cambie si se edita el libro
  const order = {
    id: makeId(),
    createdAt: new Date().toISOString(),
    customer: currentUser.value.username,
    customerLabel: currentUser.value.label,
    items: cartLines.value.map((l) => ({
      bookId: l.bookId,
      title: l.book.title,
      price: Number(l.book.price) || 0,
      image: l.book.image || '',
      quantity: l.quantity,
      lineTotal: l.lineTotal,
    })),
    total: cartTotal.value,
  }

  // Descuenta stock real del catálogo
  for (const line of cartLines.value) {
    const book = books.value.find((b) => b.id === line.bookId)
    if (book) {
      book.stock = Math.max(0, Math.floor(Number(book.stock) || 0) - line.quantity)
    }
  }

  orders.value.unshift(order)
  saveOrders(orders.value)
  clearCart()
  showCart.value = false
  showToast('Compra simulada confirmada. Gracias por tu pedido.')
}

// Formulario
const form = reactive({
  title: '',
  author: '',
  category: '',
  customCategory: '',
  description: '',
  price: '',
  stock: '',
  // Imagen local (Data URL) y nombre para la vista previa
  image: '',
  imageName: '',
})

// Categorías únicas derivadas del catálogo
const categoryOptions = computed(() => {
  const unique = new Map()
  books.value.forEach((book) => {
    const category = String(book.category || '').trim()
    if (category) {
      const key = category.toLocaleLowerCase('es')
      if (!unique.has(key)) unique.set(key, category)
    }
  })
  return Array.from(unique.values()).sort((a, b) => a.localeCompare(b, 'es'))
})
const filterCategories = computed(() => ['Todas', ...categoryOptions.value])

// Estadísticas del hero
const stats = computed(() => {
  const totalTitles = books.value.length
  const totalStock = books.value.reduce((sum, b) => sum + Number(b.stock || 0), 0)
  return [
    { label: 'Títulos', value: totalTitles },
    { label: 'Ejemplares', value: totalStock },
    { label: 'Categorías', value: categoryOptions.value.length },
  ]
})

// Filtra por título/autor/categoría y ordena
const filteredBooks = computed(() => {
  const q = search.value.trim().toLowerCase()
  let list = books.value.filter((b) => {
    const matchCategory = activeCategory.value === 'Todas' || b.category === activeCategory.value
    const haystack = `${b.title} ${b.author} ${b.category}`.toLowerCase()
    const matchQuery = !q || haystack.includes(q)
    return matchCategory && matchQuery
  })

  switch (sortBy.value) {
    case 'price-asc':
      list = [...list].sort((a, b) => a.price - b.price)
      break
    case 'price-desc':
      list = [...list].sort((a, b) => b.price - a.price)
      break
    case 'title':
      list = [...list].sort((a, b) => a.title.localeCompare(b.title, 'es'))
      break
    case 'author':
      list = [...list].sort((a, b) => a.author.localeCompare(b.author, 'es'))
      break
    case 'date':
      // Más recientes primero
      list = [...list].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      break
    default:
      // destacados: más recientes primero
      list = [...list].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      break
  }
  return list
})

// Paginación visible (cargar más)
const visibleBooks = computed(() => filteredBooks.value.slice(0, visibleCount.value))
const hasMore = computed(() => filteredBooks.value.length > visibleCount.value)
const remainingCount = computed(() => Math.max(filteredBooks.value.length - visibleCount.value, 0))

const catalogCountLabel = computed(() => {
  const n = filteredBooks.value.length
  return n === 1 ? '1 libro' : `${n} libros`
})

const emptyCatalog = computed(() => filteredBooks.value.length === 0)

const modalTitle = computed(() => (editingId.value ? 'Editar libro' : 'Agregar libro'))

function scrollToCatalog() {
  document.getElementById('catalogo')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function openLoginModal() {
  loginForm.username = ''
  loginForm.password = ''
  loginError.value = ''
  showLoginModal.value = true
}

function closeLoginModal() {
  showLoginModal.value = false
  loginError.value = ''
}

// Valida contra cuentas de demostración (solo frontend)
function handleLogin() {
  const username = loginForm.username.trim().toLowerCase()
  const password = loginForm.password
  const account = DEMO_ACCOUNTS.find((a) => a.username === username && a.password === password)
  if (!account) {
    loginError.value = 'Usuario o contraseña incorrectos. Usa una cuenta de demostración.'
    return
  }
  currentUser.value = { username: account.username, role: account.role, label: account.label }
  persistSession(currentUser.value)
  syncCartForUser(currentUser.value)
  showLoginModal.value = false
  showToast(`Sesión iniciada como ${account.label}.`)
}

function logout() {
  // Al salir se oculta el carrito/historial; el carrito del cliente queda guardado por usuario
  currentUser.value = null
  persistSession(null)
  syncCartForUser(null)
  showBookModal.value = false
  showDeleteModal.value = false
  showCart.value = false
  showHistory.value = false
  pendingDelete.value = null
  showToast('Sesión cerrada.')
}

// Lee la imagen seleccionada, valida tipo/tamaño y la guarda como Data URL local
function handleImageChange(event) {
  const file = event.target.files?.[0]
  // Si el usuario cancela el selector, no se altera la imagen actual
  if (!file) return

  if (!IMAGE_TYPES.includes(file.type)) {
    formError.value = 'La imagen no es válida. Usa JPG, PNG, GIF o WEBP.'
    // Se descarta la selección inválida; se conserva la última imagen válida (si había)
    if (imageInput.value) imageInput.value.value = ''
    if (!form.image) form.imageName = ''
    return
  }

  if (file.size > MAX_IMAGE_SIZE) {
    const maxKb = Math.round(MAX_IMAGE_SIZE / 1024)
    formError.value = `La imagen es demasiado grande. El tamaño máximo es ${maxKb} KB.`
    if (imageInput.value) imageInput.value.value = ''
    if (!form.image) form.imageName = ''
    return
  }

  const reader = new FileReader()
  reader.onload = () => {
    form.image = String(reader.result || '')
    form.imageName = file.name
    // Limpia el error si la imagen previa era la causa
    if (formError.value.toLowerCase().includes('imagen')) formError.value = ''
  }
  reader.onerror = () => {
    formError.value = 'No se pudo leer la imagen seleccionada. Intenta con otro archivo.'
    if (imageInput.value) imageInput.value.value = ''
    // Conserva la imagen válida anterior si existía
  }
  reader.readAsDataURL(file)
}

// Quita la imagen seleccionada (obliga a elegir otra antes de guardar)
function removeImage() {
  form.image = ''
  form.imageName = ''
  if (imageInput.value) imageInput.value.value = ''
}

// Tema claro/oscuro
function toggleTheme() {
  theme.value = theme.value === 'light' ? 'dark' : 'light'
  document.documentElement.dataset.theme = theme.value
  window.localStorage.setItem('aurora-theme', theme.value)
}

function resetForm() {
  form.title = ''
  form.author = ''
  form.category = categoryOptions.value[0] || 'Novela'
  form.customCategory = ''
  form.description = ''
  form.price = ''
  form.stock = ''
  form.image = ''
  form.imageName = ''
  formError.value = ''
}

function openCreateModal() {
  // Acción reservada al administrador (la UI también la oculta)
  if (!isAdmin.value) return
  editingId.value = null
  resetForm()
  showBookModal.value = true
}

function openEditModal(book) {
  if (!isAdmin.value) return
  editingId.value = book.id
  form.title = book.title
  form.author = book.author
  form.category = book.category
  form.customCategory = ''
  form.description = book.description
  form.price = String(book.price)
  form.stock = String(book.stock)
  // Conserva la imagen existente y muestra un nombre orientativo
  form.image = book.image || ''
  form.imageName = book.image ? 'Imagen actual' : ''
  formError.value = ''
  showBookModal.value = true
}

function closeBookModal() {
  showBookModal.value = false
  formError.value = ''
}

function validateForm() {
  const title = form.title.trim()
  const author = form.author.trim()
  const priceText = String(form.price).trim()
  const stockText = String(form.stock).trim()

  if (!editingId.value && !title) return 'El título es obligatorio.'
  if (!editingId.value && !author) return 'El autor es obligatorio.'

  // La imagen es obligatoria: se exige al crear y no se permite dejar vacía al editar
  if (!form.image) return 'La imagen es obligatoria. Selecciona una imagen válida.'

  if (!editingId.value && !priceText) return 'El precio es obligatorio.'
  if (priceText) {
    const priceNum = Number(priceText)
    if (!Number.isFinite(priceNum)) return 'El precio debe ser un número válido.'
    if (priceNum < 0) return 'El precio no puede ser negativo.'
  }

  if (stockText) {
    const stockNum = Number(stockText)
    if (!Number.isFinite(stockNum)) return 'El stock debe ser un número válido.'
    if (stockNum < 0) return 'El stock no puede ser negativo.'
  }
  return ''
}

function saveBook() {
  // Solo el administrador puede crear/editar (respaldo a la UI)
  if (!isAdmin.value) return
  // Valida y conserva los valores anteriores al editar campos vacíos
  const error = validateForm()
  if (error) {
    formError.value = error
    return
  }

  let category = form.category === '__new__'
    ? form.customCategory.trim()
    : form.category.trim()

  if (category) {
    const canonical = categoryOptions.value.find(
      (option) => option.toLocaleLowerCase('es') === category.toLocaleLowerCase('es'),
    )
    if (canonical) category = canonical
  }

  const existing = editingId.value
    ? books.value.find((book) => book.id === editingId.value)
    : null
  const title = form.title.trim()
  const author = form.author.trim()
  const priceText = String(form.price).trim()
  const stockText = String(form.stock).trim()

  const payload = {
    title: existing ? (title || existing.title) : title,
    author: existing ? (author || existing.author) : author,
    category: category || (existing?.category || 'Sin categoría'),
    description: form.description.trim(),
    // Imagen local persistida (Data URL)
    image: form.image,
    price: existing
      ? (priceText ? Number(priceText) : existing.price)
      : Number(priceText),
    stock: existing
      ? (stockText ? Math.floor(Number(stockText)) : existing.stock)
      : (stockText ? Math.floor(Number(stockText)) : 0),
  }

  if (editingId.value) {
    const idx = books.value.findIndex((b) => b.id === editingId.value)
    if (idx !== -1) {
      books.value[idx] = { ...books.value[idx], ...payload }
      showToast('Libro actualizado correctamente.')
    }
  } else {
    books.value.unshift({
      id: makeId(),
      ...payload,
      palette: pickPalette(books.value.length),
      createdAt: new Date().toISOString().slice(0, 10),
    })
    showToast('Libro agregado al catálogo.')
  }

  // El catálogo y las categorías se actualizan por estado reactivo
  showBookModal.value = false
  resetForm()
}

function askDelete(book) {
  // Acción reservada al administrador
  if (!isAdmin.value) return
  pendingDelete.value = book
  showDeleteModal.value = true
}

function closeDeleteModal() {
  showDeleteModal.value = false
  pendingDelete.value = null
}

function confirmDelete() {
  // Solo el administrador puede eliminar (respaldo a la UI)
  if (!isAdmin.value) return
  if (!pendingDelete.value) return
  books.value = books.value.filter((b) => b.id !== pendingDelete.value.id)
  showToast('Libro eliminado.')
  closeDeleteModal()
}

function showToast(message) {
  notice.value = { show: true, message }
  window.clearTimeout(showToast._t)
  showToast._t = window.setTimeout(() => {
    notice.value.show = false
  }, 2600)
}

function handleScroll() {
  showScrollTop.value = window.scrollY > 500
}

function scrollTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function acceptCookies() {
  window.localStorage.setItem('aurora-cookies', 'accepted')
  showCookies.value = false
}

function rejectCookies() {
  window.localStorage.setItem('aurora-cookies', 'rejected')
  showCookies.value = false
}

function loadMore() {
  visibleCount.value += PAGE_SIZE
}

// Carga modelos instalados desde Ollama
async function loadModels() {
  modelsLoading.value = true
  modelError.value = ''
  try {
    const list = await fetchModels()
    models.value = list
    if (!list.length) {
      selectedModel.value = ''
      modelError.value = 'No hay modelos instalados en Ollama. Instala uno para comenzar.'
    } else if (!selectedModel.value || !list.includes(selectedModel.value)) {
      selectedModel.value = list[0]
    }
    chatStatus.value = list.length ? 'Conectado a Ollama.' : 'Ollama conectado, pero sin modelos.'
  } catch {
    models.value = []
    selectedModel.value = ''
    modelError.value = 'Ollama no está disponible. Asegúrate de iniciar el servicio y el puente local.'
    chatStatus.value = 'Sin conexión con Ollama.'
  } finally {
    modelsLoading.value = false
  }
}

// Reinicia la conversación (conserva modelo seleccionado)
function clearChat() {
  // Cancela primero para impedir que una respuesta anterior reaparezca
  activeChatController?.abort('conversation-reset')
  chatMessages.value = []
  chatInput.value = ''
  modelError.value = ''
  chatStatus.value = models.value.length ? 'Conversación reiniciada.' : chatStatus.value
}

// Desconecta la petición activa del modelo
function stopMessage() {
  activeChatController?.abort('user-stop')
}

function announceStoppedMessage(controller) {
  if (controller.signal.reason !== 'user-stop') return
  chatMessages.value.push({ role: 'assistant', content: 'Respuesta detenida.' })
  chatStatus.value = 'Respuesta detenida.'
}

// Envía un mensaje al modelo seleccionado
async function sendMessage() {
  const text = chatInput.value.trim()
  if (!text || chatLoading.value || activeChatController) return

  if (!selectedModel.value) {
    modelError.value = 'Selecciona un modelo antes de enviar un mensaje.'
    return
  }

  modelError.value = ''
  chatMessages.value.push({ role: 'user', content: text })
  chatInput.value = ''
  chatLoading.value = true
  chatStatus.value = 'Pensando...'
  const controller = new AbortController()
  activeChatController = controller

  // Prepara el historial para la API (system + conversación)
  const catalogContext = books.value.length
    ? books.value.map((book) => `- ${book.title} | autor: ${book.author} | categoría: ${book.category} | precio: ${formatPrice(book.price)} | stock: ${Number(book.stock) || 0}`).join('\n')
    : 'El catálogo está vacío.'
  const totalBooks = books.value.length
  const totalStock = books.value.reduce((sum, book) => sum + (Number(book.stock) || 0), 0)
  const catalogFacts = `TOTAL EXACTO DE LIBROS: ${totalBooks}. TOTAL EXACTO DE EJEMPLARES EN STOCK: ${totalStock}.`
  const systemContext = `${SYSTEM_PROMPT}\n\n${catalogFacts}\n\nCATÁLOGO ACTUAL DE LIBRERÍA AURORA:\n${catalogContext}\n\nToma las cifras exactas anteriores como fuente de verdad; no vuelvas a estimarlas ni uses números mencionados en respuestas anteriores. Para listar libros, usa solo estos registros, una sola vez cada uno, conservando su stock. No inventes ni completes títulos, autores, categorías, precios o cantidades. Si preguntan por un tema ajeno a libros, lectura o este catálogo, responde únicamente: «Solo puedo ayudar con libros y el catálogo de Librería Aurora». Si el dato solicitado no figura en el catálogo, indícalo claramente.`
  const payloadMessages = [
    { role: 'system', content: systemContext },
    ...chatMessages.value.map((m) => ({ role: m.role, content: m.content })),
  ]

  try {
    const reply = await sendChat({
      model: selectedModel.value,
      messages: payloadMessages,
      signal: controller.signal,
    })
    if (controller.signal.aborted) {
      announceStoppedMessage(controller)
      return
    }
    chatMessages.value.push({ role: 'assistant', content: reply })
    chatStatus.value = 'Conectado a Ollama.'
  } catch (err) {
    if (controller.signal.aborted || err?.name === 'AbortError') {
      announceStoppedMessage(controller)
      return
    }

    // Mensaje claro cuando el modelo no responde o falla la conexión
    const detail = err?.message || 'No se pudo obtener respuesta.'
    chatMessages.value.push({
      role: 'assistant',
      content: `No pude responder en este momento. ${detail}`,
      error: true,
    })
    chatStatus.value = 'Hubo un problema al consultar el modelo.'
    // Si falló por conexión, refresca el estado de modelos
    if (!err?.status) {
      modelError.value = 'Ollama no está disponible o el puente no responde.'
    } else {
      modelError.value = `El modelo seleccionado no respondió. ${detail}`
    }
  } finally {
    if (activeChatController === controller) {
      activeChatController = null
      chatLoading.value = false
    }
  }
}

// Usa una sugerencia como mensaje
function useSuggestion(text) {
  chatInput.value = text
  sendMessage()
}

// Mantiene visible el mensaje más reciente
watch(chatMessages, async () => {
  await nextTick()
  if (chatMessagesElement.value) {
    chatMessagesElement.value.scrollTop = chatMessagesElement.value.scrollHeight
  }
}, { deep: true })

// Reinicia la paginación cuando cambian búsqueda/filtro/orden
watch([search, activeCategory, sortBy], () => {
  visibleCount.value = PAGE_SIZE
})

// Si la categoría activa desaparece, vuelve a "Todas"
watch(categoryOptions, (options) => {
  if (activeCategory.value !== 'Todas' && !options.includes(activeCategory.value)) {
    activeCategory.value = 'Todas'
  }
})

// Persiste el catálogo en localStorage
watch(books, (value) => {
  saveBooks(value)
}, { deep: true })

// Persiste el carrito del cliente activo (aislado por usuario)
watch(cartItems, (value) => {
  if (currentUser.value?.role === 'cliente') {
    saveCart(currentUser.value.username, value)
  }
  // Si cambia el carrito, se obliga a revisar el resumen otra vez
  checkoutConfirm.value = false
}, { deep: true })

onMounted(() => {
  window.addEventListener('scroll', handleScroll, { passive: true })
  handleScroll()
  // Restaura sesión demo y su carrito asociado (si es cliente)
  currentUser.value = loadSession()
  syncCartForUser(currentUser.value)
  loadModels()
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', handleScroll)
  activeChatController?.abort('component-unmounted')
})

// Helpers para el template
const priceLabel = (value) => formatPrice(value)
const cover = (palette) => coverStyle(palette)
</script>

<template>
  <div class="app" :data-theme="theme">
    <!-- Encabezado -->
    <header class="site-header">
      <div class="container header-inner">
        <a class="brand" href="#" aria-label="Librería Aurora, inicio">
          <span class="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5">
              <path d="M12 4.5c-1.5-1.2-3.5-1.5-6-1.5v14c2.5 0 4.5.3 6 1.5m0-14c1.5-1.2 3.5-1.5 6-1.5v14c-2.5 0-4.5.3-6 1.5m0-14v14" />
            </svg>
          </span>
          <span class="brand-name">Librería <em>Aurora</em></span>
        </a>

        <div class="header-search">
          <label class="search-field" for="search-input">
            <span class="search-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5">
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" />
              </svg>
            </span>
            <input
              id="search-input"
              v-model="search"
              class="search-input"
              type="search"
              placeholder="Buscar por título, autor o categoría..."
              autocomplete="off"
            />
          </label>
        </div>

        <div class="header-actions">
          <button class="icon-btn" type="button" @click="toggleTheme" :aria-label="theme === 'light' ? 'Activar tema oscuro' : 'Activar tema claro'" :title="theme === 'light' ? 'Tema oscuro' : 'Tema claro'">
            <svg v-if="theme === 'light'" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
            </svg>
            <svg v-else viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2.5v2.5M12 19v2.5M4.2 4.2l1.8 1.8M18 18l1.8 1.8M2.5 12H5M19 12h2.5M4.2 19.8 6 18M18 6l1.8-1.8" />
            </svg>
          </button>

          <!-- Acceso: simulación frontend (sin backend). Se muestra rol y opciones por perfil -->
          <div v-if="currentUser" class="session-info" aria-label="Sesión iniciada">
            <span class="session-user">
              <span class="session-name">{{ currentUser.username }}</span>
              <span class="session-role">{{ currentUser.label }}</span>
            </span>
            <!-- Historiales por rol (datos locales de demostración) -->
            <button v-if="isAdmin" type="button" class="session-link-btn" @click="openHistory('ventas')">
              Historial de ventas
            </button>
            <button v-if="isClient" type="button" class="session-link-btn" @click="openHistory('compras')">
              Mis compras
            </button>
            <button type="button" class="btn-secondary btn-sm session-btn" @click="logout">Cerrar sesión</button>
          </div>
          <button v-else type="button" class="btn-secondary btn-sm session-btn" @click="openLoginModal">
            Iniciar sesión
          </button>

          <!-- Carrito visible para clientes -->
          <button
            v-if="isClient"
            type="button"
            class="cart-trigger"
            @click="openCart"
            :aria-label="`Abrir carrito, ${cartCount} artículos`"
            title="Ver carrito"
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <path d="M6 8V6a6 6 0 1 1 12 0v2" />
              <path d="M3 8h18l-1 13H4L3 8Z" />
            </svg>
            <span class="cart-trigger-label">Carrito</span>
            <span v-if="cartCount > 0" class="cart-badge" aria-hidden="true">{{ cartCount }}</span>
          </button>

          <!-- CRUD visible solo para administrador -->
          <button v-if="isAdmin" class="btn-primary" type="button" @click="openCreateModal">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            <span>Agregar libro</span>
          </button>
        </div>
      </div>
    </header>

    <main>
      <!-- Hero -->
      <section class="hero" aria-labelledby="hero-title">
        <div class="container hero-inner">
          <div class="hero-copy">
            <p class="eyebrow">
              <span class="eyebrow-line" aria-hidden="true"></span>
              Tu librería de barrio, en cualquier lugar
            </p>
            <h1 id="hero-title" class="hero-title">
              Historias que merecen
              <span class="hero-title-accent">un lugar en tu estantería.</span>
            </h1>
            <p class="hero-lead">
              Una selección cuidada de libros para leer despacio, regalar bonito y volver
              a las páginas que dejan huella. Descubre tu próxima lectura favorita.
            </p>
            <div class="hero-actions">
              <button class="btn-primary" type="button" @click="scrollToCatalog">
                Explorar catálogo
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                  <path d="M5 12h14m-6-5 5 5-5 5" />
                </svg>
              </button>
              <a class="btn-secondary" href="#sobre">
                Conocer la librería
              </a>
            </div>

            <div class="hero-stats" aria-label="Estadísticas de la librería">
              <div v-for="stat in stats" :key="stat.label" class="stat">
                <span class="stat-value">{{ stat.value }}</span>
                <span class="stat-label">{{ stat.label }}</span>
              </div>
            </div>
          </div>

          <div class="hero-visual" aria-hidden="true">
            <div class="hero-composition">
              <div class="hero-card hero-card-back"></div>
              <div class="hero-card hero-card-main">
                <div class="hero-book-cover">
                  <div class="hero-book-spine"></div>
                  <div class="hero-book-content">
                    <p class="hero-book-kicker">Edición selecta</p>
                    <p class="hero-book-title">El placer<br />de leer</p>
                    <p class="hero-book-author">Librería Aurora</p>
                    <div class="hero-book-ornament">
                      <span></span><span class="diamond"></span><span></span>
                    </div>
                  </div>
                </div>
              </div>
              <div class="hero-note">
                <p class="hero-note-quote">“Un libro es un sueño que sostienes en las manos.”</p>
                <p class="hero-note-author">— Neil Gaiman</p>
              </div>
              <div class="hero-badge">
                <span class="hero-badge-number">+{{ books.length }}</span>
                <span class="hero-badge-text">historias<br />esperándote</span>
              </div>
            </div>
          </div>
        </div>
        <div class="hero-scroll-hint" aria-hidden="true">
          <span>Desliza</span>
          <span class="scroll-line"></span>
        </div>
      </section>

      <!-- Catálogo -->
      <section class="catalog section" id="catalogo" aria-labelledby="catalog-title">
        <div class="container">
          <div class="section-heading">
            <div>
              <p class="eyebrow">
                <span class="eyebrow-line" aria-hidden="true"></span>
                Nuestra colección
              </p>
              <h2 id="catalog-title" class="section-title">Encuentra tu próxima lectura</h2>
              <p class="section-lead">Explora por categoría, busca por autor o título y arma una estantería a tu medida.</p>
            </div>
          </div>

          <div class="catalog-toolbar">
            <div class="filter-pills" role="group" aria-label="Filtrar por categoría">
              <button
                v-for="cat in filterCategories"
                :key="cat"
                type="button"
                class="pill"
                :class="{ 'is-active': activeCategory === cat }"
                :aria-pressed="activeCategory === cat"
                @click="activeCategory = cat"
              >
                {{ cat }}
              </button>
            </div>

            <div class="toolbar-right">
              <label class="sort-label" for="sort-select">
                <span>Ordenar por</span>
                <select id="sort-select" v-model="sortBy" class="sort-select">
                  <option value="featured">Destacados</option>
                  <option value="price-asc">Precio: menor a mayor</option>
                  <option value="price-desc">Precio: mayor a menor</option>
                  <option value="title">Título (A-Z)</option>
                  <option value="author">Autor (A-Z)</option>
                  <option value="date">Fecha (recientes)</option>
                </select>
              </label>
              <p class="catalog-count" aria-live="polite">
                <span class="catalog-count-dot" aria-hidden="true"></span>
                {{ catalogCountLabel }}
              </p>
            </div>
          </div>

          <!-- Grid de libros -->
          <div v-if="!emptyCatalog" class="book-grid">
            <article v-for="book in visibleBooks" :key="book.id" class="book-card">
              <div class="book-cover" :class="{ 'has-image': !!book.image }" :style="cover(book.palette)">
                <!-- Si hay imagen local, se muestra; si no, se conserva la portada generada -->
                <img
                  v-if="book.image"
                  :src="book.image"
                  :alt="`Portada de ${book.title}`"
                  class="book-cover-image"
                  loading="lazy"
                />
                <div class="book-cover-inner">
                  <p class="book-cover-category">{{ book.category }}</p>
                  <p class="book-cover-title">{{ book.title }}</p>
                  <p class="book-cover-author">{{ book.author }}</p>
                </div>
                <div class="book-cover-decor" aria-hidden="true">
                  <span></span><span></span><span></span>
                </div>
              </div>

              <div class="book-body">
                <div class="book-meta">
                  <span class="book-category-tag">{{ book.category }}</span>
                  <span class="book-stock" :class="{ 'is-low': book.stock > 0 && book.stock <= 5, 'is-out': book.stock === 0 }">
                    <span class="stock-dot" aria-hidden="true"></span>
                    <template v-if="book.stock === 0">Agotado</template>
                    <template v-else>{{ book.stock }} en stock</template>
                  </span>
                </div>
                <h3 class="book-title">{{ book.title }}</h3>
                <p class="book-author">{{ book.author }}</p>
                <p class="book-description">{{ book.description }}</p>

                <div class="book-footer">
                  <p class="book-price">
                    <span class="price-label">Precio</span>
                    <span class="price-value">{{ priceLabel(book.price) }}</span>
                  </p>
                  <div class="book-actions">
                    <!-- Compra simulada: disponible para clientes (pide login si no hay sesión) -->
                    <button
                      v-if="!isAdmin"
                      type="button"
                      class="btn-secondary btn-sm add-cart-btn"
                      :disabled="book.stock === 0"
                      @click="addToCart(book)"
                      :aria-label="`Añadir ${book.title} al carrito`"
                      :title="book.stock === 0 ? 'Sin stock' : 'Añadir al carrito'"
                    >
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                        <path d="M6 8V6a6 6 0 1 1 12 0v2" />
                        <path d="M3 8h18l-1 13H4L3 8Z" />
                      </svg>
                      <span>{{ book.stock === 0 ? 'Agotado' : 'Añadir' }}</span>
                    </button>

                    <template v-if="isAdmin">
                      <button class="icon-btn btn-edit" type="button" @click="openEditModal(book)" :aria-label="`Editar ${book.title}`" title="Editar">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                          <path d="M16.5 3.5 20.5 7.5 8 20H4v-4L16.5 3.5Z" />
                        </svg>
                      </button>
                      <button class="icon-btn btn-delete" type="button" @click="askDelete(book)" :aria-label="`Eliminar ${book.title}`" title="Eliminar">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                          <path d="M6 7h12l-1 13H7L6 7Zm3-3h6l1 3H8l1-3Z" />
                        </svg>
                      </button>
                    </template>
                  </div>
                </div>
              </div>
            </article>
          </div>

          <div v-if="hasMore" class="catalog-more">
            <button type="button" class="btn-secondary" @click="loadMore">
              Cargar más libros
              <span class="more-count">({{ remainingCount }})</span>
            </button>
          </div>

          <!-- Estado vacío -->
          <div v-if="emptyCatalog" class="empty-state">
            <div class="empty-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.2">
                <path d="M12 4.5c-1.5-1.2-3.5-1.5-6-1.5v14c2.5 0 4.5.3 6 1.5m0-14c1.5-1.2 3.5-1.5 6-1.5v14c-2.5 0-4.5.3-6 1.5m0-14v14" />
              </svg>
            </div>
            <h3 class="empty-title">No encontramos libros aquí</h3>
            <p class="empty-text">Prueba con otra categoría o ajusta tu búsqueda para descubrir más títulos.</p>
            <button class="btn-secondary" type="button" @click="search = ''; activeCategory = 'Todas'">Limpiar filtros</button>
          </div>
        </div>
      </section>

      <!-- Franja sobre la librería -->
      <section class="about section" id="sobre" aria-labelledby="about-title">
        <div class="container about-inner">
          <div class="about-copy">
            <p class="eyebrow">
              <span class="eyebrow-line" aria-hidden="true"></span>
              Sobre Aurora
            </p>
            <h2 id="about-title" class="section-title">Una librería pensada para lectores curiosos</h2>
            <p class="section-lead">
              Creemos que cada libro encuentra a su lector en el momento justo. Por eso cuidamos
              cada título de nuestro catálogo, desde novedades hasta clásicos que siempre vuelven.
            </p>
            <ul class="about-features">
              <li class="about-feature">
                <span class="feature-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="m5 12 4 4 10-9"/></svg>
                </span>
                <span>Selección curada con cariño</span>
              </li>
              <li class="about-feature">
                <span class="feature-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="m5 12 4 4 10-9"/></svg>
                </span>
                <span>Recomendaciones para cada gusto</span>
              </li>
              <li class="about-feature">
                <span class="feature-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="m5 12 4 4 10-9"/></svg>
                </span>
                <span>Un rincón cálido para descubrir</span>
              </li>
            </ul>
          </div>
          <div class="about-panel" aria-hidden="true">
            <div class="about-panel-inner">
              <p class="about-panel-kicker">Nuestra promesa</p>
              <p class="about-panel-quote">“Las librerías son puertas a mundos que aún no sabes que necesitas.”</p>
              <div class="about-panel-sign">
                <span class="sign-mark"></span>
                <span class="sign-text">El equipo de Aurora</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>

    <!-- Pie de página -->
    <footer class="site-footer">
      <div class="container footer-inner">
        <div class="footer-brand">
          <div class="brand brand-footer">
            <span class="brand-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5">
                <path d="M12 4.5c-1.5-1.2-3.5-1.5-6-1.5v14c2.5 0 4.5.3 6 1.5m0-14c1.5-1.2 3.5-1.5 6-1.5v14c-2.5 0-4.5.3-6 1.5m0-14v14" />
              </svg>
            </span>
            <span class="brand-name">Librería <em>Aurora</em></span>
          </div>
          <p class="footer-tagline">Historias que acompañan, inspiran y se quedan contigo.</p>
        </div>

        <div class="footer-cols">
          <div class="footer-col">
            <p class="footer-heading">Librería</p>
            <ul class="footer-links">
              <li><a href="#catalogo">Catálogo</a></li>
              <li><a href="#sobre">Sobre nosotros</a></li>
              <li v-if="isAdmin"><a href="#" @click.prevent="openCreateModal">Agregar un libro</a></li>
            </ul>
          </div>
          <div class="footer-col">
            <p class="footer-heading">Visítanos</p>
            <ul class="footer-links footer-contact">
              <li>Calle de los Lectores, 12</li>
              <li>28001 Madrid</li>
              <li><a href="mailto:hola@libreriaaurora.es">hola@libreriaaurora.es</a></li>
            </ul>
          </div>
          <div class="footer-col">
            <p class="footer-heading">Horario</p>
            <ul class="footer-links">
              <li>Lun — Vie: 10:00 – 20:00</li>
              <li>Sábados: 11:00 – 14:00</li>
              <li class="footer-muted">Domingos: cerrado</li>
            </ul>
          </div>
        </div>
      </div>
      <div class="container footer-bottom">
        <p class="footer-copy">© 2026 Librería Aurora. Hecho con calma para quienes aman leer.</p>
        <p class="footer-note">Precios en Bs · Envíos a toda España</p>
      </div>
    </footer>

    <!-- Modal: agregar / editar libro -->
    <div v-if="showBookModal" class="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="book-modal-title" @click.self="closeBookModal">
      <div class="modal">
        <div class="modal-header">
          <div>
            <p class="eyebrow eyebrow-sm">
              <span class="eyebrow-line" aria-hidden="true"></span>
              Catálogo
            </p>
            <h2 id="book-modal-title" class="modal-title">{{ modalTitle }}</h2>
          </div>
          <button class="icon-btn" type="button" @click="closeBookModal" aria-label="Cerrar modal">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        <form class="book-form" @submit.prevent="saveBook" novalidate>
          <p v-if="formError" class="form-error" role="alert">{{ formError }}</p>
          <div class="form-grid">
            <label class="field">
              <span class="field-label">Título {{ editingId ? '' : '*' }}</span>
              <input v-model="form.title" class="field-input" type="text" placeholder="Ej. La casa de los mangos" />
            </label>
            <label class="field">
              <span class="field-label">Autor {{ editingId ? '' : '*' }}</span>
              <input v-model="form.author" class="field-input" type="text" placeholder="Nombre del autor" />
            </label>
            <label class="field">
              <span class="field-label">Categoría</span>
              <select v-model="form.category" class="sort-select">
                <option v-for="cat in categoryOptions" :key="cat" :value="cat">{{ cat }}</option>
                <option value="__new__">Nueva categoría</option>
              </select>
            </label>
            <label v-if="form.category === '__new__'" class="field field-full">
              <span class="field-label">Nueva categoría</span>
              <input v-model="form.customCategory" class="field-input" type="text" placeholder="Ej. Historia" />
            </label>
            <div class="field-row">
              <label class="field">
                <span class="field-label">Precio (Bs) {{ editingId ? '' : '*' }}</span>
                <input v-model="form.price" class="field-input" type="number" min="0" step="0.01" placeholder="0.00" />
              </label>
              <label class="field">
                <span class="field-label">Stock</span>
                <input v-model="form.stock" class="field-input" type="number" min="0" step="1" placeholder="0" />
              </label>
            </div>
            <div class="field field-full">
              <span class="field-label" id="book-image-label">Imagen de portada *</span>
              <div class="image-picker">
                <div class="image-preview" :class="{ 'has-image': !!form.image }">
                  <img v-if="form.image" :src="form.image" alt="Vista previa de la portada" class="image-preview-img" />
                  <div v-else class="image-preview-placeholder">
                    <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true">
                      <rect x="3" y="4" width="18" height="16" rx="2" />
                      <circle cx="8.5" cy="9" r="1.2" />
                      <path d="m21 16-4.8-4.8a1 1 0 0 0-1.4 0L5 21" />
                    </svg>
                    <span>Sin imagen seleccionada</span>
                  </div>
                </div>
                <div class="image-picker-controls">
                  <input
                    ref="imageInput"
                    id="book-image"
                    class="image-file-input"
                    type="file"
                    accept="image/jpeg,image/png,image/gif,image/webp,.jpg,.jpeg,.png,.gif,.webp"
                    aria-labelledby="book-image-label"
                    @change="handleImageChange"
                  />
                  <p class="image-picker-hint">Formatos: JPG, PNG, GIF o WEBP. Tamaño máximo: 500 KB.</p>
                  <p v-if="form.imageName" class="image-picker-name" :title="form.imageName">
                    <span class="image-picker-name-label">Archivo:</span> {{ form.imageName }}
                  </p>
                  <button v-if="form.image" type="button" class="btn-secondary btn-sm image-remove-btn" @click="removeImage">
                    Quitar imagen
                  </button>
                </div>
              </div>
            </div>

            <label class="field field-full">
              <span class="field-label">Descripción</span>
              <textarea v-model="form.description" class="field-input field-textarea" rows="4" placeholder="Una breve descripción del libro..."></textarea>
            </label>
          </div>

          <div class="modal-actions">
            <button type="button" class="btn-secondary" @click="closeBookModal">Cancelar</button>
            <button type="submit" class="btn-primary">
              <span>{{ editingId ? 'Guardar cambios' : 'Agregar al catálogo' }}</span>
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- Modal: confirmar eliminación -->
    <div v-if="showDeleteModal" class="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="delete-modal-title" @click.self="closeDeleteModal">
      <div class="modal modal-sm">
        <div class="modal-header">
          <div>
            <p class="eyebrow eyebrow-sm">
              <span class="eyebrow-line" aria-hidden="true"></span>
              Confirmar acción
            </p>
            <h2 id="delete-modal-title" class="modal-title">Eliminar libro</h2>
          </div>
          <button class="icon-btn" type="button" @click="closeDeleteModal" aria-label="Cerrar">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <div class="modal-body">
          <p class="confirm-text">
            ¿Seguro que quieres eliminar
            <strong class="confirm-book">“{{ pendingDelete?.title }}”</strong>?
            Esta acción no se puede deshacer.
          </p>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn-secondary" @click="closeDeleteModal">Cancelar</button>
          <button type="button" class="btn-danger" @click="confirmDelete">Eliminar</button>
        </div>
      </div>
    </div>

    <!-- Modal: inicio de sesión (demostración, solo frontend) -->
    <div v-if="showLoginModal" class="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="login-modal-title" @click.self="closeLoginModal">
      <div class="modal modal-sm">
        <div class="modal-header">
          <div>
            <p class="eyebrow eyebrow-sm">
              <span class="eyebrow-line" aria-hidden="true"></span>
              Acceso
            </p>
            <h2 id="login-modal-title" class="modal-title">Iniciar sesión</h2>
          </div>
          <button class="icon-btn" type="button" @click="closeLoginModal" aria-label="Cerrar">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        <form class="book-form" @submit.prevent="handleLogin" novalidate>
          <p class="login-note">Acceso de demostración (solo interfaz). No es un inicio de sesión seguro.</p>
          <p v-if="loginError" class="form-error" role="alert">{{ loginError }}</p>
          <div class="form-grid form-grid-single">
            <label class="field field-full">
              <span class="field-label">Usuario</span>
              <input v-model="loginForm.username" class="field-input" type="text" autocomplete="username" placeholder="admin o usuario" />
            </label>
            <label class="field field-full">
              <span class="field-label">Contraseña</span>
              <input v-model="loginForm.password" class="field-input" type="password" autocomplete="current-password" placeholder="Tu contraseña" />
            </label>
          </div>
          <p class="login-demo-hint">Demo: <strong>admin/admin</strong> (administrador) · <strong>usuario/usuario</strong> (cliente)</p>
          <div class="modal-actions">
            <button type="button" class="btn-secondary" @click="closeLoginModal">Cancelar</button>
            <button type="submit" class="btn-primary">Entrar</button>
          </div>
        </form>
      </div>
    </div>

    <!-- Modal: carrito (solo cliente, demo local) -->
    <div v-if="showCart && isClient" class="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="cart-modal-title" @click.self="closeCart">
      <div class="modal modal-lg">
        <div class="modal-header">
          <div>
            <p class="eyebrow eyebrow-sm">
              <span class="eyebrow-line" aria-hidden="true"></span>
              Tu selección
            </p>
            <h2 id="cart-modal-title" class="modal-title">Carrito</h2>
          </div>
          <button class="icon-btn" type="button" @click="closeCart" aria-label="Cerrar">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        <div v-if="!cartLines.length" class="empty-state empty-state-inline">
          <div class="empty-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.2">
              <path d="M6 8V6a6 6 0 1 1 12 0v2" />
              <path d="M3 8h18l-1 13H4L3 8Z" />
            </svg>
          </div>
          <h3 class="empty-title">Tu carrito está vacío</h3>
          <p class="empty-text">Explora el catálogo y añade los libros que te interesen.</p>
          <button type="button" class="btn-secondary" @click="closeCart">Seguir explorando</button>
        </div>

        <div v-else class="cart-layout">
          <div class="cart-items" aria-label="Artículos en el carrito">
            <article v-for="line in cartLines" :key="line.bookId" class="cart-item">
              <div class="cart-item-media">
                <img v-if="line.book.image" :src="line.book.image" :alt="`Portada de ${line.book.title}`" class="cart-item-img" />
                <div v-else class="cart-item-fallback" :style="cover(line.book.palette)" aria-hidden="true">
                  <span>{{ line.book.title.slice(0, 1) }}</span>
                </div>
              </div>
              <div class="cart-item-body">
                <div class="cart-item-main">
                  <p class="cart-item-title">{{ line.book.title }}</p>
                  <p class="cart-item-meta">{{ line.book.author }} · {{ priceLabel(line.book.price) }}</p>
                  <p v-if="line.exceedsStock" class="cart-item-warning" role="status">
                    Stock insuficiente (disponible: {{ line.maxQty }}).
                  </p>
                </div>
                <div class="cart-item-controls">
                  <div class="qty-control" aria-label="Cantidad">
                    <button type="button" class="qty-btn" @click="decrementCart(line.bookId)" aria-label="Disminuir cantidad">−</button>
                    <input
                      class="qty-input"
                      type="number"
                      min="1"
                      :max="line.maxQty"
                      :value="line.quantity"
                      @change="updateCartQty(line.bookId, $event.target.value)"
                      :aria-label="`Cantidad para ${line.book.title}`"
                    />
                    <button type="button" class="qty-btn" @click="incrementCart(line.bookId)" :disabled="line.quantity >= line.maxQty" aria-label="Aumentar cantidad">+</button>
                  </div>
                  <p class="cart-item-subtotal">
                    <span class="cart-item-subtotal-label">Subtotal</span>
                    <span class="cart-item-subtotal-value">{{ priceLabel(line.lineTotal) }}</span>
                  </p>
                  <button type="button" class="cart-remove-btn" @click="removeFromCart(line.bookId)">Quitar</button>
                </div>
              </div>
            </article>
          </div>

          <div class="cart-summary">
            <div class="cart-summary-row">
              <span>Artículos</span>
              <span>{{ cartCount }}</span>
            </div>
            <div class="cart-summary-row cart-summary-total">
              <span>Total</span>
              <span>{{ priceLabel(cartTotal) }}</span>
            </div>

            <p v-if="checkoutError" class="form-error" role="alert">{{ checkoutError }}</p>

            <!-- Resumen claro antes de confirmar la compra simulada -->
            <div v-if="checkoutConfirm" class="checkout-confirm">
              <p class="checkout-confirm-title">Resumen del pedido</p>
              <ul class="checkout-confirm-list">
                <li v-for="line in cartLines" :key="`sum-${line.bookId}`" class="checkout-confirm-item">
                  <span>{{ line.quantity }} × {{ line.book.title }}</span>
                  <span>{{ priceLabel(line.lineTotal) }}</span>
                </li>
              </ul>
              <p class="checkout-confirm-note">Compra simulada: no se realiza ningún pago real.</p>
              <div class="modal-actions cart-actions">
                <button type="button" class="btn-secondary" @click="checkoutConfirm = false">Volver</button>
                <button type="button" class="btn-primary" @click="confirmPurchase">Confirmar compra</button>
              </div>
            </div>

            <div v-else class="modal-actions cart-actions">
              <button type="button" class="btn-secondary" @click="clearCart">Vaciar carrito</button>
              <button type="button" class="btn-primary" :disabled="cartHasIssues || !cartLines.length" @click="goToCheckout">
                Revisar pedido
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal: historial (cliente: sus compras / admin: ventas) -->
    <div v-if="showHistory && currentUser" class="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="history-modal-title" @click.self="closeHistory">
      <div class="modal modal-lg">
        <div class="modal-header">
          <div>
            <p class="eyebrow eyebrow-sm">
              <span class="eyebrow-line" aria-hidden="true"></span>
              {{ isAdmin ? 'Administración' : 'Tu cuenta' }}
            </p>
            <h2 id="history-modal-title" class="modal-title">{{ isAdmin ? 'Historial de ventas' : 'Mis compras' }}</h2>
          </div>
          <button class="icon-btn" type="button" @click="closeHistory" aria-label="Cerrar">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        <div v-if="isAdmin" class="history-tabs" role="tablist" aria-label="Tipo de historial">
          <button type="button" class="pill" :class="{ 'is-active': historyTab === 'ventas' }" role="tab" :aria-selected="historyTab === 'ventas'" @click="historyTab = 'ventas'">Ventas</button>
          <button type="button" class="pill" :class="{ 'is-active': historyTab === 'compras' }" role="tab" :aria-selected="historyTab === 'compras'" @click="historyTab = 'compras'">Mis compras</button>
        </div>

        <div v-if="!visibleOrders.length" class="empty-state empty-state-inline">
          <div class="empty-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.2">
              <path d="M7 3h7l5 5v13H7z" />
              <path d="M14 3v5h5M9 13h6M9 17h6" />
            </svg>
          </div>
          <h3 class="empty-title">{{ (isAdmin && historyTab === 'ventas') ? 'Aún no hay ventas registradas' : 'Aún no tienes compras' }}</h3>
          <p class="empty-text">
            {{ (isAdmin && historyTab === 'ventas') ? 'Cuando los clientes confirmen una compra simulada, aparecerá aquí.' : 'Cuando confirmes una compra simulada, podrás consultarla aquí.' }}
          </p>
        </div>

        <div v-else class="orders-list">
          <article v-for="order in visibleOrders" :key="order.id" class="order-card">
            <div class="order-header">
              <div>
                <p class="order-id">Pedido #{{ order.id }}</p>
                <p class="order-meta">
                  <span>{{ formatDate(order.createdAt) }}</span>
                  <span v-if="isAdmin && historyTab === 'ventas'" class="order-customer">· Cliente: {{ order.customer }}</span>
                </p>
              </div>
              <p class="order-total">{{ priceLabel(order.total) }}</p>
            </div>
            <ul class="order-items">
              <li v-for="(item, idx) in order.items" :key="`${order.id}-${idx}`" class="order-item">
                <div class="order-item-media">
                  <img v-if="item.image" :src="item.image" :alt="`Portada de ${item.title}`" class="order-item-img" />
                  <div v-else class="order-item-fallback" aria-hidden="true">{{ item.title.slice(0, 1) }}</div>
                </div>
                <div class="order-item-info">
                  <p class="order-item-title">{{ item.title }}</p>
                  <p class="order-item-meta">{{ item.quantity }} × {{ priceLabel(item.price) }}</p>
                </div>
                <p class="order-item-line">{{ priceLabel(item.lineTotal) }}</p>
              </li>
            </ul>
          </article>
        </div>
      </div>
    </div>

    <!-- Notificación -->
    <Transition name="toast">
      <div v-if="notice.show" class="toast" role="status" aria-live="polite">
        <span class="toast-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5">
            <path d="m5 12 4 4 10-9" />
          </svg>
        </span>
        <p class="toast-message">{{ notice.message }}</p>
      </div>
    </Transition>

    <!-- Botón volver arriba -->
    <Transition name="fade">
      <button v-if="showScrollTop" class="scroll-top" type="button" @click="scrollTop" aria-label="Volver arriba" title="Volver arriba">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
          <path d="M12 19V5m-6 6 6-6 6 6" />
        </svg>
      </button>
    </Transition>

    <!-- Chat del asistente (Ollama) -->
    <div class="chat-wrap">
      <Transition name="panel">
        <aside v-if="showChat" class="chat-panel" aria-labelledby="chat-title">
          <div class="chat-header">
            <div class="chat-header-info">
              <span class="chat-avatar" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5">
                  <path d="M12 4.5c-1.5-1.2-3.5-1.5-6-1.5v14c2.5 0 4.5.3 6 1.5m0-14c1.5-1.2 3.5-1.5 6-1.5v14c-2.5 0-4.5.3-6 1.5m0-14v14" />
                </svg>
              </span>
              <div>
                <p id="chat-title" class="chat-title">Asistente Aurora</p>
                <p class="chat-status" role="status" aria-live="polite" :aria-busy="chatLoading">
                  <span class="status-dot" :class="{ 'is-offline': !!modelError, 'is-loading': chatLoading || modelsLoading }" aria-hidden="true"></span>
                  {{ chatLoading ? 'Escribiendo...' : chatStatus }}
                </p>
              </div>
            </div>
            <button class="icon-btn chat-close" type="button" @click="showChat = false" aria-label="Cerrar chat">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>

          <div class="chat-toolbar">
            <label class="chat-model-label" for="model-select">Modelo</label>
            <div class="chat-model-row">
              <select id="model-select" v-model="selectedModel" class="chat-model-select" :disabled="modelsLoading || chatLoading || models.length === 0">
                <option v-if="models.length === 0" value="">Sin modelos</option>
                <option v-for="m in models" :key="m" :value="m">{{ m }}</option>
              </select>
              <button type="button" class="chat-tool-btn" @click="loadModels" :disabled="modelsLoading" title="Recargar modelos" aria-label="Recargar modelos">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                  <path d="M20 7v5h-5M4 17v-5h5" />
                  <path d="M20 12a8 8 0 0 0-13.66-5.66L4 9m0 3a8 8 0 0 0 13.66 5.66L20 15" />
                </svg>
              </button>
              <button type="button" class="chat-tool-btn" @click="clearChat" title="Limpiar conversación" aria-label="Limpiar conversación">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                  <path d="M4 7h16M9 7V5h6v2M7 7l1 12h8l1-12" />
                </svg>
              </button>
            </div>
            <p v-if="modelError" class="chat-alert" role="status">{{ modelError }}</p>
          </div>

          <div ref="chatMessagesElement" class="chat-messages" aria-label="Mensajes del chat" aria-live="polite">
            <div
              v-for="(msg, i) in chatMessages"
              :key="i"
              class="chat-message"
              :class="msg.role === 'user' ? 'is-user' : 'is-bot'"
            >
              <p class="chat-bubble" :class="{ 'is-error': msg.error }">{{ msg.content }}</p>
            </div>

            <div v-if="chatLoading" class="chat-message is-bot">
              <p class="chat-bubble chat-typing">
                <span></span><span></span><span></span>
              </p>
            </div>
          </div>

          <div class="chat-suggestions" aria-label="Sugerencias">
            <button type="button" class="suggestion-chip" @click="useSuggestion('Recomiéndame una novela para este fin de semana')">Recomiéndame una novela</button>
            <button type="button" class="suggestion-chip" @click="useSuggestion('Busco un libro para regalar a alguien especial')">Algo para regalar</button>
            <button type="button" class="suggestion-chip" @click="useSuggestion('¿Qué novedades me recomiendas?')">Novedades</button>
          </div>

          <form class="chat-input-row" @submit.prevent="sendMessage">
            <label class="sr-only" for="chat-input">Escribe un mensaje</label>
            <input
              id="chat-input"
              v-model="chatInput"
              class="chat-input"
              type="text"
              placeholder="Escribe tu mensaje..."
              autocomplete="off"
              :disabled="chatLoading"
            />
            <button v-if="chatLoading" class="chat-send chat-stop" type="button" aria-label="Detener respuesta" @click="stopMessage">
              Detener
            </button>
            <button v-else class="chat-send" type="submit" aria-label="Enviar mensaje" :disabled="!chatInput.trim()">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                <path d="M22 2 11 13M22 2 15 22l-4-9-9-4 20-7Z" />
              </svg>
            </button>
          </form>
        </aside>
      </Transition>

      <button class="chat-fab" type="button" @click="showChat = !showChat" :aria-label="showChat ? 'Cerrar asistente' : 'Abrir asistente'" :aria-expanded="showChat">
        <svg v-if="!showChat" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10Z" />
        </svg>
        <svg v-else viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
    </div>

    <!-- Aviso de cookies -->
    <Transition name="cookie">
      <div v-if="showCookies" class="cookie-banner" role="region" aria-label="Aviso de cookies">
        <div class="cookie-inner">
          <div class="cookie-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5">
              <circle cx="12" cy="12" r="8.5" />
              <circle cx="10" cy="10" r="1" fill="currentColor" stroke="none" />
              <circle cx="14.5" cy="8.5" r=".75" fill="currentColor" stroke="none" />
              <circle cx="13.5" cy="14" r="1" fill="currentColor" stroke="none" />
              <circle cx="8.5" cy="14.5" r=".75" fill="currentColor" stroke="none" />
            </svg>
          </div>
          <p class="cookie-text">
            Usamos cookies para mejorar tu experiencia y recordar tus preferencias.
            <a class="cookie-link" href="#" @click.prevent>Más información</a>
          </p>
          <div class="cookie-actions">
            <button type="button" class="btn-secondary btn-sm" @click="rejectCookies">Rechazar</button>
            <button type="button" class="btn-primary btn-sm" @click="acceptCookies">Aceptar</button>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>
