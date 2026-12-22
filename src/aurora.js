// Datos base y utilidades de la tienda
export const STORAGE_KEY = 'aurora-books'
export const SESSION_KEY = 'aurora-session'
export const ORDERS_KEY = 'aurora-orders'
export const PAGE_SIZE = 6

// Clave de carrito por usuario para que cada cliente tenga su carrito aislado
export function cartKeyFor(username) {
  return `aurora-cart-${username}`
}

// Cuentas de demostración (solo frontend; no es autenticación segura para producción)
export const DEMO_ACCOUNTS = [
  { username: 'admin', password: 'admin', role: 'administrador', label: 'Administrador' },
  { username: 'usuario', password: 'usuario', role: 'cliente', label: 'Cliente' },
]

export const seedBooks = [
  {
    id: 1,
    title: 'La casa de los mangos',
    author: 'Elena Ferrer',
    category: 'Novela',
    description: 'Una saga familiar luminosa sobre memoria, raíces y los hogares que inventamos.',
    price: 18.9,
    stock: 12,
    palette: ['#d8c3a5', '#8a5a44'],
    createdAt: '2025-01-10',
  },
  {
    id: 2,
    title: 'Cartas al amanecer',
    author: 'Marco Vidal',
    category: 'Poesía',
    description: 'Versos breves que celebran lo cotidiano con una voz íntima y serena.',
    price: 14.5,
    stock: 8,
    palette: ['#e7d7c3', '#b07a5a'],
    createdAt: '2025-02-14',
  },
  {
    id: 3,
    title: 'El arte de mirar despacio',
    author: 'Lucía Montes',
    category: 'Ensayo',
    description: 'Reflexiones sobre atención, cultura y la belleza de lo que pasa inadvertido.',
    price: 21.0,
    stock: 5,
    palette: ['#cbb89d', '#6f5b4b'],
    createdAt: '2025-03-03',
  },
  {
    id: 4,
    title: 'El jardín de las preguntas',
    author: 'Sofía Ríos',
    category: 'Infantil',
    description: 'Un cuento ilustrado que invita a los más pequeños a imaginar sin límites.',
    price: 16.0,
    stock: 15,
    palette: ['#ead9c8', '#a06a54'],
    createdAt: '2025-04-22',
  },
  {
    id: 5,
    title: 'Niebla en la orilla',
    author: 'Tomás Herrera',
    category: 'Clásicos',
    description: 'Un relato atemporal sobre la duda, el mar y las decisiones que nos definen.',
    price: 17.5,
    stock: 6,
    palette: ['#d6c6b2', '#7a5c48'],
    createdAt: '2024-11-08',
  },
  {
    id: 6,
    title: 'Oficio de contar',
    author: 'Inés Calderón',
    category: 'Ensayo',
    description: 'Un recorrido cercano por la escritura como práctica, refugio y oficio.',
    price: 19.9,
    stock: 9,
    palette: ['#efe3d3', '#94624f'],
    createdAt: '2025-05-18',
  },
  {
    id: 7,
    title: 'La brújula y el bosque',
    author: 'Andrés Salvat',
    category: 'Aventura',
    description: 'Una expedición inesperada que convierte un mapa antiguo en una promesa de amistad.',
    price: 22.5,
    stock: 7,
    palette: ['#d7c6aa', '#6e7a5a'],
    createdAt: '2025-06-02',
  },
  {
    id: 8,
    title: 'Cocina de estación',
    author: 'Valeria Ponce',
    category: 'Cocina',
    description: 'Recetas sencillas con productos de temporada para celebrar la mesa de cada día.',
    price: 24.0,
    stock: 11,
    palette: ['#ecdcc8', '#b07b5d'],
    createdAt: '2025-06-20',
  },
  {
    id: 9,
    title: 'Pequeña historia del tiempo',
    author: 'Julián Ortega',
    category: 'Ciencia',
    description: 'Una introducción clara y curiosa a las grandes preguntas sobre el universo.',
    price: 20.0,
    stock: 4,
    palette: ['#d2d7cf', '#6c7a86'],
    createdAt: '2025-07-05',
  },
]

export function makeId() {
  return Date.now() + Math.floor(Math.random() * 1000)
}

export function coverStyle(palette = ['#d8c3a5', '#8a5a44']) {
  const [a, b] = palette
  return {
    background: `linear-gradient(160deg, ${a} 0%, ${b} 100%)`,
  }
}

// Paletas para libros nuevos
export function pickPalette(index = 0) {
  const palettes = [
    ['#d8c3a5', '#8a5a44'],
    ['#e7d7c3', '#b07a5a'],
    ['#cbb89d', '#6f5b4b'],
    ['#ead9c8', '#a06a54'],
    ['#d6c6b2', '#7a5c48'],
    ['#efe3d3', '#94624f'],
    ['#d7c6aa', '#6e7a5a'],
    ['#d2d7cf', '#6c7a86'],
  ]
  return palettes[index % palettes.length]
}

export function formatPrice(value) {
  const amount = new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value) || 0)
  return `${amount} Bs`
}

// Normaliza un libro cargado para evitar datos incompletos
export function normalizeBook(book, index = 0) {
  const price = Number(book.price)
  const stock = Number(book.stock)
  return {
    id: typeof book.id === 'number' ? book.id : makeId(),
    title: String(book.title || '').trim(),
    author: String(book.author || '').trim(),
    category: String(book.category || 'Sin categoría').trim() || 'Sin categoría',
    description: String(book.description || '').trim(),
    // Imagen en Data URL (base64) guardada localmente; cadena vacía si no hay
    image: typeof book.image === 'string' ? book.image : '',
    price: Number.isFinite(price) && price >= 0 ? price : 0,
    stock: Number.isFinite(stock) && stock >= 0 ? Math.floor(stock) : 0,
    palette: Array.isArray(book.palette) && book.palette.length >= 2 ? book.palette : pickPalette(index),
    createdAt: book.createdAt || new Date().toISOString().slice(0, 10),
  }
}

// Carga libros desde localStorage con fallback a los datos iniciales
export function loadBooks() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return seedBooks.map((b, i) => normalizeBook(b, i))
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return seedBooks.map((b, i) => normalizeBook(b, i))
    return parsed.map((b, i) => normalizeBook(b, i))
  } catch {
    return seedBooks.map((b, i) => normalizeBook(b, i))
  }
}

export function saveBooks(books) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(books))
}

// Pedidos (demo local): se guardan completos para que el historial sea estable
export function loadOrders() {
  try {
    const raw = window.localStorage.getItem(ORDERS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveOrders(orders) {
  window.localStorage.setItem(ORDERS_KEY, JSON.stringify(orders))
}

// Carrito por cliente (aislado por usuario)
export function loadCart(username) {
  if (!username) return []
  try {
    const raw = window.localStorage.getItem(cartKeyFor(username))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .map((item) => ({
        bookId: item?.bookId,
        quantity: Math.max(1, Math.floor(Number(item?.quantity) || 1)),
      }))
      .filter((item) => item.bookId != null)
  } catch {
    return []
  }
}

export function saveCart(username, items) {
  if (!username) return
  window.localStorage.setItem(cartKeyFor(username), JSON.stringify(items))
}
