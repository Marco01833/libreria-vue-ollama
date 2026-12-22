# Librería Aurora · Vue 3 + Ollama

Aplicación web para explorar y administrar un catálogo de libros, con un asistente conversacional conectado a modelos locales de Ollama. El proyecto combina una interfaz responsive, operaciones CRUD persistidas en el navegador y un puente local que evita exponer el servicio de Ollama directamente al frontend.

> Proyecto académico de Diseño Web II. La aplicación y sus integraciones se desarrollan con Vue 3, Vite, Ollama y un proxy Node.js.

## Contenido

- [Características](#características)
- [Tecnologías y arquitectura](#tecnologías-y-arquitectura)
- [Versiones descargables](#versiones-descargables)
- [Requisitos](#requisitos)
- [Instalación y ejecución local](#instalación-y-ejecución-local)
- [Modelo personalizado](#modelo-personalizado)
- [Acceso desde otros equipos](#acceso-desde-otros-equipos)
- [Despliegue con Nginx](#despliegue-con-nginx)
- [Evidencia visual](#evidencia-visual)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Solución de problemas](#solución-de-problemas)

## Características

### Catálogo

- Búsqueda por título, autor o categoría.
- Filtros por categoría y ordenamiento de resultados.
- Tarjetas editoriales con precio, descripción y disponibilidad.
- Alta, edición y eliminación de libros con validaciones y confirmación.
- Persistencia del inventario mediante `localStorage`.

### Asistente con Ollama

- Consulta los modelos instalados con `/api/tags`.
- Envía conversaciones al modelo elegido con `/api/chat`.
- Muestra estados de carga y errores de conexión.
- Permite detener una respuesta en curso.
- Conserva la conversación mientras la página está abierta.

### Interfaz

- Diseño adaptable a pantallas de escritorio y móviles.
- Tema claro y oscuro con preferencia guardada en el navegador.
- Aviso de cookies con preferencia persistente.

## Tecnologías y arquitectura

| Parte | Tecnología | Responsabilidad |
| --- | --- | --- |
| Interfaz | Vue 3, Vite | Catálogo, formularios y chat |
| Persistencia local | `localStorage` | Libros, tema y decisión de cookies |
| Cliente Ollama | Fetch API | Consulta de modelos y envío de chat |
| Puente local | Node.js (`ollama-proxy`) | Reenvío de rutas permitidas a Ollama |
| Proxy de desarrollo | Vite | `/ollama/*` hacia el puente local |
| Servidor web | Nginx | Entrega del build y proxy de Ollama en despliegue |

El navegador solicita `/ollama/api/tags` y `/ollama/api/chat`. El proxy Node.js reenvía esas rutas a Ollama en `127.0.0.1:11434` y escucha por defecto en `127.0.0.1:11435`.

## Versiones descargables

Cada enlace descarga el código fuente de la etiqueta indicada en formato ZIP. Después de descomprimirlo, entra en la carpeta extraída, instala las dependencias con `npm install` y ejecuta `npm run dev`. Las versiones desde `v0.3-ollama-chat` incluyen la integración con Ollama; para usar el chat también debes iniciar Ollama y el puente local, como se explica en la sección de instalación.

| Versión | Cambios principales | Descarga |
| --- | --- | --- |
| `v0.1-vue-inicial` | Proyecto inicial de Vue 3 y Vite. | [Descargar ZIP](https://github.com/Marco01833/libreria-vue-ollama/archive/refs/tags/v0.1-vue-inicial.zip) |
| `v0.1-diseno-aurora` | Diseño visual de Librería Aurora. | [Descargar ZIP](https://github.com/Marco01833/libreria-vue-ollama/archive/refs/tags/v0.1-diseno-aurora.zip) |
| `v0.1.5-correcion-tema` | Persistencia del tema y decisión de cookies. | [Descargar ZIP](https://github.com/Marco01833/libreria-vue-ollama/archive/refs/tags/v0.1.5-correcion-tema.zip) |
| `v0.2-validacion-filtros` | Validaciones, filtros y ordenamiento del catálogo. | [Descargar ZIP](https://github.com/Marco01833/libreria-vue-ollama/archive/refs/tags/v0.2-validacion-filtros.zip) |
| `v0.3-ollama-chat` | Chat con Ollama, selección de modelos y proxy local. | [Descargar ZIP](https://github.com/Marco01833/libreria-vue-ollama/archive/refs/tags/v0.3-ollama-chat.zip) |
| `v0.3.5-cancelar-ollama` | Cancelación de respuestas del chat. | [Descargar ZIP](https://github.com/Marco01833/libreria-vue-ollama/archive/refs/tags/v0.3.5-cancelar-ollama.zip) |
| `v0.4-modificacion-menor` | Ajuste menor para pruebas de acceso por IP. | [Descargar ZIP](https://github.com/Marco01833/libreria-vue-ollama/archive/refs/tags/v0.4-modificacion-menor.zip) |
| `v0.4-version-estable` | Etiqueta estable que apunta al mismo commit que `v0.5-version-estable`. | [Descargar ZIP](https://github.com/Marco01833/libreria-vue-ollama/archive/refs/tags/v0.4-version-estable.zip) |
| `v0.5-version-estable` | Versión estable del chat y control de cancelación. | [Descargar ZIP](https://github.com/Marco01833/libreria-vue-ollama/archive/refs/tags/v0.5-version-estable.zip) |
| `v0.5.5-chat` | Ajustes a las respuestas del chat y al contexto del catálogo. | [Descargar ZIP](https://github.com/Marco01833/libreria-vue-ollama/archive/refs/tags/v0.5.5-chat.zip) |
| `v0.6-imagenes` | Carga de imágenes para los libros. | [Descargar ZIP](https://github.com/Marco01833/libreria-vue-ollama/archive/refs/tags/v0.6-imagenes.zip) |
| `v0.7-sesion` | Inicio de sesión demostrativo y vistas por rol. | [Descargar ZIP](https://github.com/Marco01833/libreria-vue-ollama/archive/refs/tags/v0.7-sesion.zip) |
| `v0.7.5-historial-carrito` | Carrito, compra simulada, actualización de stock e historiales. | [Descargar ZIP](https://github.com/Marco01833/libreria-vue-ollama/archive/refs/tags/v0.7.5-historial-carrito.zip) |

Para descargar, por ejemplo, `v0.7.5-historial-carrito` desde una terminal:

```bash
curl -L -o libreria-vue-ollama-v0.7.5-historial-carrito.zip \
  https://github.com/Marco01833/libreria-vue-ollama/archive/refs/tags/v0.7.5-historial-carrito.zip
unzip libreria-vue-ollama-v0.7.5-historial-carrito.zip
cd libreria-vue-ollama-v0.7.5-historial-carrito
npm install
npm run dev
```

## Requisitos

- Node.js y npm.
- Ollama instalado y en ejecución.
- Al menos un modelo de chat instalado. Este proyecto incluye un `Modelfile` opcional para crear `asistente-ia:latest`.

## Instalación y ejecución local

Clona el repositorio e instala las dependencias:

```bash
git clone https://github.com/Marco01833/libreria-vue-ollama.git
cd libreria-vue-ollama
npm install
```

Descarga el modelo base usado por el Modelfile, si aún no está instalado:

```bash
ollama pull qwen2.5-coder:1.5b
```

Inicia Ollama si no está activo. En una terminal dedicada:

```bash
ollama serve
```

En otra terminal, inicia el puente:

```bash
node ollama-proxy/proxy.mjs
```

En una tercera terminal, inicia Vite:

```bash
npm run dev
```

Abre la URL local que muestre Vite, normalmente `http://localhost:5173/`. El chat carga los modelos disponibles desde Ollama; selecciona `asistente-ia:latest` si ya lo creaste.

## Modelo personalizado

El archivo está en `ollama-tunig/Modelfile`. Desde la raíz del repositorio, crea el modelo con:

```bash
ollama create asistente-ia -f ollama-tunig/Modelfile
ollama list
```

Ollama normalmente muestra el nombre como `asistente-ia:latest`. El Modelfile hereda de `qwen2.5-coder:1.5b`, configura parámetros de generación y limita las respuestas al contexto de Librería Aurora. El nombre del modelo no es una dependencia fija de la interfaz: el selector consulta Ollama y presenta los modelos instalados.

## Acceso desde otros equipos

Por defecto, Vite sirve el entorno de desarrollo de forma local. La línea `host: '0.0.0.0'` en `vite.config.js` está comentada.

Descoméntala dentro de `server` cuando necesites abrir Vite desde otro equipo de la misma red, una máquina virtual o un contenedor que deba alcanzar el servidor. `0.0.0.0` hace que Vite escuche en todas las interfaces de red disponibles; no es necesario para usar `localhost:5173` en el mismo equipo. En ese caso, abre la dirección IP de la máquina anfitriona y el puerto que indique Vite. Ten en cuenta la configuración del firewall y no expongas el servidor de desarrollo a redes no confiables.

## Despliegue con Nginx

Genera los archivos estáticos:

```bash
npm run build
```

El resultado queda en `dist/`. La configuración de ejemplo está en `deploy/nginx.conf`; sirve la aplicación como SPA y reenvía `/ollama/` al puente local en el puerto `11435`. Configura Nginx para servir el contenido de `dist` y publica el puerto web que uses (por ejemplo, `8080`). Mantén Ollama y `ollama-proxy` ejecutándose mientras uses el chat.

La configuración incluida usa `127.0.0.1:11435`, apropiado cuando Nginx y el puente comparten el mismo entorno de red. Si Nginx corre en un contenedor distinto, `127.0.0.1` apunta al propio contenedor; cambia el destino del proxy por un nombre o dirección que alcance el host o el contenedor del puente.

## Evidencia visual

### Interfaz de Librería Aurora

![Vista del frontend de Librería Aurora](libreria.png)

### Prueba del asistente con Ollama

![Conversación de prueba con el modelo local](prueba%20de%20chat.png)

## Estructura del proyecto

```text
.
├── deploy/nginx.conf       # Servir el build y reenviar /ollama
├── ollama-proxy/proxy.mjs  # Puente local hacia la API de Ollama
├── ollama-tunig/Modelfile  # Configuración del modelo personalizado
├── public/                 # Recursos públicos
├── src/
│   ├── App.vue             # Interfaz y estado de la aplicación
│   ├── aurora.js           # Catálogo, persistencia y utilidades
│   ├── main.js             # Punto de entrada de Vue
│   ├── ollama.js           # Cliente para modelos y chat
│   └── style.css           # Estilos de la tienda
├── index.html
└── vite.config.js
```

## Solución de problemas

- **No aparecen modelos:** comprueba `ollama list`, confirma que Ollama esté activo y usa el botón de recarga de modelos del chat.
- **Ollama no está disponible:** verifica el puente en el puerto `11435` y el servicio de Ollama en `11434`.
- **Funciona en Vite, pero no en Nginx:** comprueba que Nginx sirva `dist` y que su `proxy_pass` apunte al entorno donde escucha `ollama-proxy`.
- **No se puede abrir desde otro equipo:** habilita `host: '0.0.0.0'` en Vite y revisa la IP anfitriona, el puerto y el firewall.

## Licencia y uso

Proyecto académico. Los modelos se ejecutan mediante Ollama en el entorno configurado por cada usuario. Las respuestas generadas deben revisarse y no sustituyen la verificación de los datos del catálogo.
