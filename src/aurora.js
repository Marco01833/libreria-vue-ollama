// Datos base de la tienda
export const categories = [
  'Todas',
  'Novela',
  'Poesía',
  'Ensayo',
  'Infantil',
  'Clásicos',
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
