# Node REST API

API REST en Node.js y Express para gestionar usuarios, categorías y productos, con autenticación JWT, roles (`ADMIN_ROLE` / `USER_ROLE`), carga de imágenes y login con Google (opcional).

Proyecto personal de práctica y referencia: originalmente un ejercicio de curso, actualizado a versiones vigentes de Node.js, Express y Mongoose, con tests de integración sobre una base MongoDB en memoria.

## Stack

- **Runtime:** Node.js 20+ (probado con Node 25)
- **Framework:** Express 5
- **Base de datos:** MongoDB con Mongoose 9
- **Autenticación:** JWT (`jsonwebtoken`) y bcrypt para contraseñas
- **Otros:** `express-fileupload` para imágenes, `google-auth-library` para login con Google

## Requisitos

- Node.js 20 o superior
- MongoDB local, Docker o MongoDB Atlas

## Instalación y ejecución

```bash
npm install
cp .env.example .env
# Edita .env con tu MONGO_URL y SEED
npm start
```

El servidor queda en `http://localhost:3000` (configurable con `PORT`). Para desarrollo con reinicio automático:

```bash
npm run dev
```

### Variables de entorno

| Variable | Descripción | Default |
| --- | --- | --- |
| `PORT` | Puerto HTTP | `3000` |
| `NODE_ENV` | `dev` o `production` | `dev` |
| `MONGO_URL` | Cadena de conexión MongoDB | `mongodb://127.0.0.1:27017/cafe` |
| `SEED` | Secreto para firmar JWT (obligatorio en producción) | valor de desarrollo |
| `CADUCIDAD_TOKEN` | Vigencia del token en segundos | `2592000` (30 días) |
| `CLIENT_ID` | Client ID de Google para `/google` | vacío |

## Tests

```bash
npm test
```

Levanta una instancia de MongoDB en memoria, inicia la app y recorre el flujo completo: login, creación de usuario, categorías, productos, búsqueda, subida de imagen, borrado lógico y casos de error.

### Mutation testing

```bash
npm run test:mutation
```

Usa [StrykerJS](https://stryker-mutator.io/) con el runner TAP de `node --test` para mutar las rutas, middlewares y modelos (`server/routes`, `server/middlewares`, `server/models`).

- `scripts/with-memory-mongo.js` levanta **un solo** MongoDB en memoria para toda la corrida y lo comparte con cada ejecución de tests (cada ejecución usa una base aislada por nombre).
- El reporte HTML queda en `reports/mutation/mutation.html` y el JSON en `reports/mutation/mutation.json` (ignorados por git).
- La opción `incremental` está activa: si no se borra `reports/stryker-incremental.json`, las siguientes corridas reutilizan resultados.

## Endpoints

### Autenticación

| Método | Ruta | Descripción |
| --- | --- | --- |
| `POST` | `/login` | Login con `email` y `password`. Devuelve `usuario` y `token`. |
| `POST` | `/google` | Login con `idtoken` de Google (requiere `CLIENT_ID`). |

Las rutas protegidas esperan el token en el header `token` (no `Authorization`).

### Usuarios

| Método | Ruta | Auth | Descripción |
| --- | --- | --- | --- |
| `GET` | `/usuario?desde=0&limite=5` | Token | Lista usuarios activos |
| `POST` | `/usuario` | Admin | Crea usuario |
| `PUT` | `/usuario/:id` | Admin | Actualiza `nombre`, `email`, `img`, `role`, `estado` |
| `DELETE` | `/usuario/:id` | Admin | Desactiva usuario (`estado: false`) |

### Categorías

| Método | Ruta | Auth | Descripción |
| --- | --- | --- | --- |
| `GET` | `/categoria` | Token | Lista categorías activas |
| `GET` | `/categoria/:id` | Token | Obtiene una categoría |
| `POST` | `/categoria` | Admin | Crea categoría (`descripcion`, `idUsuario`) |
| `PUT` | `/categoria` | Admin | Actualiza categoría (`id`, `descripcion`, `estado`) |
| `DELETE` | `/categoria` | Admin | Elimina categoría (`id`) |

### Productos

| Método | Ruta | Auth | Descripción |
| --- | --- | --- | --- |
| `GET` | `/productos?desde=0&limite=5` | Token | Lista productos disponibles paginados |
| `GET` | `/productos/:id` | Token | Obtiene un producto |
| `GET` | `/productos/buscar/:termino` | Token | Busca productos por nombre |
| `POST` | `/productos` | Token | Crea producto |
| `PUT` | `/productos/:id` | Token | Actualiza producto |
| `DELETE` | `/productos/:id` | Token | Desactiva producto (`disponible: false`) |

### Imágenes

| Método | Ruta | Auth | Descripción |
| --- | --- | --- | --- |
| `PUT` | `/upload/:tipo/:id` | — | Sube archivo `archivo` para `productos` o `usuarios` (jpg, jpeg, png, gif) |
| `GET` | `/imagen/:tipo/:img?token=...` | Token por query | Sirve la imagen o una imagen por defecto si no existe |

## Ejemplo rápido

```bash
# Login (con un usuario ADMIN_ROLE creado en la base)
curl -X POST http://localhost:3000/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@ejemplo.com","password":"123456"}'

# Listar productos usando el token recibido
curl http://localhost:3000/productos -H "token: <TOKEN>"
```

## Estructura

```
server/
  config/        configuración y variables de entorno
  middlewares/   verificación de token y rol admin
  models/        esquemas Mongoose (Usuario, Categoria, Producto)
  routes/        endpoints REST
  server.js      app de Express y arranque del servidor
test/
  app.test.js    pruebas de integración
public/          página estática
uploads/         imágenes subidas (ignoradas por git; se crean al iniciar)
```

## Notas

- En producción define `SEED` y `CLIENT_ID` por variables de entorno; no uses los valores de desarrollo.
- La subida de imágenes (`/upload`) no está protegida por token, igual que en la versión original del proyecto.
