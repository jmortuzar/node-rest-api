const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');

let mongod;
let mongoUri;
let server;
let baseUrl;
let adminToken;
let adminId;
let categoriaId;
let productoId;
let imagenNombre;
const archivosGenerados = [];
const ID_INEXISTENTE = '000000000000000000000000';

const formConArchivo = (nombre = 'prueba.jpg', contenido = fs.readFileSync(path.resolve(__dirname, '../server/assets/no-image.jpg'))) => {
    const form = new FormData();
    form.append('archivo', new Blob([contenido], { type: 'image/jpeg' }), nombre);
    return form;
};

test.before(async () => {
    if (process.env.TEST_MONGO_URL) {
        // Reutiliza un mongod ya iniciado (p. ej. durante mutation testing) con una base aislada por ejecución
        const base = process.env.TEST_MONGO_URL.replace(/\/+$/, '');
        const dbName = `test_${process.pid}_${Date.now()}`;
        mongoUri = `${base}/${dbName}`;
    } else {
        mongod = await MongoMemoryServer.create();
        mongoUri = mongod.getUri();
    }
    await mongoose.connect(mongoUri);

    const app = require('../server/server');
    server = app.listen(0);
    await new Promise(resolve => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const Usuario = require('../server/models/usuario');
    const admin = await Usuario.create({
        nombre: 'Admin',
        email: 'admin@test.com',
        password: await bcrypt.hash('123456', 10),
        role: 'ADMIN_ROLE'
    });
    adminId = admin._id.toString();
});

test.after(async () => {
    [...archivosGenerados, ...(imagenNombre ? [imagenNombre] : [])].forEach(nombre => {
        ['productos', 'usuarios'].forEach(tipo => {
            fs.rmSync(path.resolve(__dirname, '../uploads', tipo, nombre), { force: true });
        });
    });
    server.close();
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    if (mongod) {
        await mongod.stop();
    }
});

test('sirve la página principal', async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /Node REST API/);
});

test('rechaza login con credenciales inválidas', async () => {
    const res = await fetch(`${baseUrl}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin@test.com', password: 'mala' })
    });
    assert.equal(res.status, 400);
});

test('inicia sesión y obtiene token', async () => {
    const res = await fetch(`${baseUrl}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin@test.com', password: '123456' })
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.ok(body.token);
    assert.equal(body.usuario.password, undefined);
    adminToken = body.token;
});

test('protege rutas sin token', async () => {
    const res = await fetch(`${baseUrl}/usuario`);
    assert.equal(res.status, 401);
});

test('crea y lista usuarios', async () => {
    const res = await fetch(`${baseUrl}/usuario`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({ nombre: 'Usuario Test', email: 'user@test.com', password: 'abcdef', role: 'USER_ROLE' })
    });
    assert.equal(res.status, 200);
    const { usuario } = await res.json();
    assert.equal(usuario.email, 'user@test.com');

    const lista = await fetch(`${baseUrl}/usuario`, { headers: { token: adminToken } });
    assert.equal(lista.status, 200);
    const body = await lista.json();
    assert.ok(body.usuarios.some(u => u.email === 'user@test.com'));
});

test('gestiona categorías', async () => {
    const crear = await fetch(`${baseUrl}/categoria`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({ descripcion: 'Tecnología', idUsuario: adminId })
    });
    assert.equal(crear.status, 200);
    const { categoria } = await crear.json();
    categoriaId = categoria._id;

    const listar = await fetch(`${baseUrl}/categoria`, { headers: { token: adminToken } });
    const body = await listar.json();
    assert.equal(body.ok, true);
    assert.ok(body.categorias.some(c => c.descripcion === 'Tecnología'));

    const editar = await fetch(`${baseUrl}/categoria`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({ id: categoriaId, descripcion: 'Tecnología y Software' })
    });
    assert.equal(editar.status, 200);
    const editada = await editar.json();
    assert.equal(editada.categoria.descripcion, 'Tecnología y Software');
});

test('gestiona productos', async () => {
    const crear = await fetch(`${baseUrl}/productos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({
            nombre: 'Mouse Inalámbrico',
            precioUni: 15000,
            descripcion: 'Mouse de prueba',
            categoria: categoriaId,
            usuario: adminId
        })
    });
    assert.equal(crear.status, 200);
    const { producto } = await crear.json();
    productoId = producto._id;

    const buscar = await fetch(`${baseUrl}/productos/buscar/mouse`, { headers: { token: adminToken } });
    const encontrados = await buscar.json();
    assert.equal(encontrados.productos.length, 1);

    const actualizar = await fetch(`${baseUrl}/productos/${productoId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({ precioUni: 12000 })
    });
    assert.equal(actualizar.status, 200);
    const actualizado = await actualizar.json();
    assert.equal(actualizado.producto.precioUni, 12000);
});

test('sube una imagen y la sirve con token', async () => {
    const tipo = 'image/jpeg';
    const contenido = fs.readFileSync(path.resolve(__dirname, '../server/assets/no-image.jpg'));
    const form = new FormData();
    form.append('archivo', new Blob([contenido], { type: tipo }), 'prueba.jpg');

    const subir = await fetch(`${baseUrl}/upload/productos/${productoId}`, {
        method: 'PUT',
        headers: { token: adminToken },
        body: form
    });
    assert.equal(subir.status, 200);
    const body = await subir.json();
    assert.equal(body.ok, true);
    imagenNombre = body.img;

    const imagen = await fetch(`${baseUrl}/imagen/productos/${imagenNombre}?token=${adminToken}`);
    assert.equal(imagen.status, 200);

    const fallback = await fetch(`${baseUrl}/imagen/productos/no-existe.jpg?token=${adminToken}`);
    assert.equal(fallback.status, 200);
});

test('desactiva producto y elimina categoría', async () => {
    const borrarProducto = await fetch(`${baseUrl}/productos/${productoId}`, {
        method: 'DELETE',
        headers: { token: adminToken }
    });
    assert.equal(borrarProducto.status, 200);
    const bodyProducto = await borrarProducto.json();
    assert.equal(bodyProducto.producto.disponible, false);

    const borrarCategoria = await fetch(`${baseUrl}/categoria`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({ id: categoriaId })
    });
    assert.equal(borrarCategoria.status, 200);
    const bodyCategoria = await borrarCategoria.json();
    assert.equal(bodyCategoria.ok, true);
});

test('errores de autenticación y roles', async () => {
    const google = await fetch(`${baseUrl}/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idtoken: 'invalido' })
    });
    assert.equal(google.status, 501);

    const loginInexistente = await fetch(`${baseUrl}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'nadie@test.com', password: '123456' })
    });
    assert.equal(loginInexistente.status, 400);

    const tokenInvalido = await fetch(`${baseUrl}/usuario`, { headers: { token: 'token-invalido' } });
    assert.equal(tokenInvalido.status, 401);

    const loginUser = await fetch(`${baseUrl}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'user@test.com', password: 'abcdef' })
    });
    const { token: userToken } = await loginUser.json();

    const categoriaNoAdmin = await fetch(`${baseUrl}/categoria`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', token: userToken },
        body: JSON.stringify({ descripcion: 'No permitida', idUsuario: adminId })
    });
    assert.equal(categoriaNoAdmin.status, 401);
    const bodyNoAdmin = await categoriaNoAdmin.json();
    assert.equal(bodyNoAdmin.err.message, 'No autorizado');

    const imagenSinToken = await fetch(`${baseUrl}/imagen/productos/x.jpg`);
    assert.equal(imagenSinToken.status, 401);
});

test('usuarios: actualización, desactivación y errores', async () => {
    const crear = await fetch(`${baseUrl}/usuario`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({ nombre: 'Editable', email: 'editable@test.com', password: 'abcdef', role: 'USER_ROLE' })
    });
    const { usuario } = await crear.json();

    const editar = await fetch(`${baseUrl}/usuario/${usuario._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({ nombre: 'Editado', role: 'ADMIN_ROLE' })
    });
    assert.equal(editar.status, 200);
    const editado = await editar.json();
    assert.equal(editado.usuario.nombre, 'Editado');
    assert.equal(editado.usuario.role, 'ADMIN_ROLE');

    const noExiste = await fetch(`${baseUrl}/usuario/${ID_INEXISTENTE}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({ nombre: 'Nadie' })
    });
    assert.equal(noExiste.status, 400);
    assert.equal((await noExiste.json()).err, 'Usuario no existe');

    const duplicado = await fetch(`${baseUrl}/usuario`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({ nombre: 'Duplicado', email: 'editable@test.com', password: 'abcdef', role: 'USER_ROLE' })
    });
    assert.equal(duplicado.status, 400);

    const paginado = await fetch(`${baseUrl}/usuario?desde=0&limite=1`, { headers: { token: adminToken } });
    const bodyPaginado = await paginado.json();
    assert.equal(bodyPaginado.usuarios.length, 1);
    assert.equal(bodyPaginado.cuantos, 1);

    const desactivar = await fetch(`${baseUrl}/usuario/${usuario._id}`, {
        method: 'DELETE',
        headers: { token: adminToken }
    });
    assert.equal(desactivar.status, 200);
    assert.equal((await desactivar.json()).usuario.estado, false);

    const borrarNoExiste = await fetch(`${baseUrl}/usuario/${ID_INEXISTENTE}`, {
        method: 'DELETE',
        headers: { token: adminToken }
    });
    assert.equal(borrarNoExiste.status, 400);
    assert.equal((await borrarNoExiste.json()).err, 'Usuario no existe');
});

test('categorías: detalle y errores', async () => {
    const crear = await fetch(`${baseUrl}/categoria`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({ descripcion: 'Categoría Temporal', idUsuario: adminId })
    });
    const { categoria } = await crear.json();

    const detalle = await fetch(`${baseUrl}/categoria/${categoria._id}`, { headers: { token: adminToken } });
    assert.equal(detalle.status, 200);
    assert.equal((await detalle.json()).categoria.descripcion, 'Categoría Temporal');

    const noExiste = await fetch(`${baseUrl}/categoria/${ID_INEXISTENTE}`, { headers: { token: adminToken } });
    assert.equal(noExiste.status, 404);

    const idInvalido = await fetch(`${baseUrl}/categoria/abc`, { headers: { token: adminToken } });
    assert.equal(idInvalido.status, 400);

    const duplicada = await fetch(`${baseUrl}/categoria`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({ descripcion: 'Categoría Temporal', idUsuario: adminId })
    });
    assert.equal(duplicada.status, 500);

    const editarSinId = await fetch(`${baseUrl}/categoria`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({ descripcion: 'Algo' })
    });
    assert.equal(editarSinId.status, 404);

    const editarNoExiste = await fetch(`${baseUrl}/categoria`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({ id: ID_INEXISTENTE, descripcion: 'Algo' })
    });
    assert.equal(editarNoExiste.status, 500);

    const borrarSinId = await fetch(`${baseUrl}/categoria`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({})
    });
    assert.equal(borrarSinId.status, 404);

    const borrarNoExiste = await fetch(`${baseUrl}/categoria`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({ id: ID_INEXISTENTE })
    });
    assert.equal(borrarNoExiste.status, 500);

    const borrar = await fetch(`${baseUrl}/categoria`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({ id: categoria._id })
    });
    assert.equal(borrar.status, 200);
    assert.equal((await borrar.json()).message, 'Categoria Borrada');
});

test('productos: detalle, búsqueda y errores', async () => {
    const crearCategoria = await fetch(`${baseUrl}/categoria`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({ descripcion: 'Categoría Productos', idUsuario: adminId })
    });
    const { categoria } = await crearCategoria.json();

    const crear = await fetch(`${baseUrl}/productos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({
            nombre: 'Teclado Mecánico',
            precioUni: 45000,
            categoria: categoria._id,
            usuario: adminId
        })
    });
    const { producto } = await crear.json();

    const detalle = await fetch(`${baseUrl}/productos/${producto._id}`, { headers: { token: adminToken } });
    assert.equal(detalle.status, 200);
    assert.equal((await detalle.json()).producto.nombre, 'Teclado Mecánico');

    const inexistente = await fetch(`${baseUrl}/productos/${ID_INEXISTENTE}`, { headers: { token: adminToken } });
    assert.equal(inexistente.status, 200);
    assert.equal((await inexistente.json()).producto, null);

    const listado = await fetch(`${baseUrl}/productos?desde=0&limite=10`, { headers: { token: adminToken } });
    const bodyListado = await listado.json();
    assert.ok(bodyListado.productos.some(p => p.nombre === 'Teclado Mecánico'));

    const busquedaEspecial = await fetch(`${baseUrl}/productos/buscar/(`, { headers: { token: adminToken } });
    assert.equal(busquedaEspecial.status, 200);

    const usuarioInexistente = await fetch(`${baseUrl}/productos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({ nombre: 'X', precioUni: 1, categoria: categoria._id, usuario: ID_INEXISTENTE })
    });
    assert.equal(usuarioInexistente.status, 500);
    assert.equal((await usuarioInexistente.json()).err.message, 'No existe el usuario');

    const usuarioInvalido = await fetch(`${baseUrl}/productos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({ nombre: 'X', precioUni: 1, categoria: categoria._id, usuario: 'abc' })
    });
    assert.equal(usuarioInvalido.status, 500);
    assert.equal((await usuarioInvalido.json()).message, 'Error al obtener usuario');

    const categoriaInexistente = await fetch(`${baseUrl}/productos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({ nombre: 'X', precioUni: 1, categoria: ID_INEXISTENTE, usuario: adminId })
    });
    assert.equal(categoriaInexistente.status, 500);
    assert.equal((await categoriaInexistente.json()).err.message, 'No existe la categoria');

    const actualizarNoExiste = await fetch(`${baseUrl}/productos/${ID_INEXISTENTE}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({ nombre: 'Otro' })
    });
    assert.equal(actualizarNoExiste.status, 200);
    assert.equal((await actualizarNoExiste.json()).producto, null);

    const borrarNoExiste = await fetch(`${baseUrl}/productos/${ID_INEXISTENTE}`, {
        method: 'DELETE',
        headers: { token: adminToken }
    });
    assert.equal(borrarNoExiste.status, 200);
    assert.equal((await borrarNoExiste.json()).producto, null);

    await fetch(`${baseUrl}/productos/${producto._id}`, { method: 'DELETE', headers: { token: adminToken } });
    await fetch(`${baseUrl}/categoria`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({ id: categoria._id })
    });
});

test('upload: validaciones, reemplazo de imagen y errores', async () => {
    const sinArchivo = await fetch(`${baseUrl}/upload/productos/${productoId}`, {
        method: 'PUT',
        headers: { token: adminToken }
    });
    assert.equal(sinArchivo.status, 400);
    assert.equal((await sinArchivo.json()).err.message, 'No se ha seleccionado ningún archivo');

    const tipoInvalido = await fetch(`${baseUrl}/upload/invalido/${productoId}`, {
        method: 'PUT',
        headers: { token: adminToken },
        body: formConArchivo()
    });
    assert.equal(tipoInvalido.status, 400);
    assert.match((await tipoInvalido.json()).err.message, /Tipo no válido/);

    const extensionInvalida = await fetch(`${baseUrl}/upload/productos/${productoId}`, {
        method: 'PUT',
        headers: { token: adminToken },
        body: formConArchivo('archivo.txt')
    });
    assert.equal(extensionInvalida.status, 400);
    assert.match((await extensionInvalida.json()).err.message, /Extension no válida/);

    const productoNoExiste = await fetch(`${baseUrl}/upload/productos/${ID_INEXISTENTE}`, {
        method: 'PUT',
        headers: { token: adminToken },
        body: formConArchivo()
    });
    assert.equal(productoNoExiste.status, 400);
    assert.equal((await productoNoExiste.json()).err.message, 'Producto no existe');

    const productoIdInvalido = await fetch(`${baseUrl}/upload/productos/abc`, {
        method: 'PUT',
        headers: { token: adminToken },
        body: formConArchivo()
    });
    assert.equal(productoIdInvalido.status, 500);

    const primera = await fetch(`${baseUrl}/upload/productos/${productoId}`, {
        method: 'PUT',
        headers: { token: adminToken },
        body: formConArchivo()
    });
    const primeraBody = await primera.json();
    archivosGenerados.push(primeraBody.img);

    const segunda = await fetch(`${baseUrl}/upload/productos/${productoId}`, {
        method: 'PUT',
        headers: { token: adminToken },
        body: formConArchivo()
    });
    const segundaBody = await segunda.json();
    archivosGenerados.push(segundaBody.img);
    assert.notEqual(primeraBody.img, segundaBody.img);
    assert.equal(fs.existsSync(path.resolve(__dirname, '../uploads/productos', primeraBody.img)), false);

    const crearUsuario = await fetch(`${baseUrl}/usuario`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', token: adminToken },
        body: JSON.stringify({ nombre: 'Con Foto', email: 'foto@test.com', password: 'abcdef', role: 'USER_ROLE' })
    });
    const { usuario } = await crearUsuario.json();

    const subirUsuario = await fetch(`${baseUrl}/upload/usuarios/${usuario._id}`, {
        method: 'PUT',
        headers: { token: adminToken },
        body: formConArchivo()
    });
    assert.equal(subirUsuario.status, 200);
    const usuarioBody = await subirUsuario.json();
    archivosGenerados.push(usuarioBody.img);
    assert.equal(usuarioBody.usuario.img, usuarioBody.img);

    const subirUsuario2 = await fetch(`${baseUrl}/upload/usuarios/${usuario._id}`, {
        method: 'PUT',
        headers: { token: adminToken },
        body: formConArchivo()
    });
    const usuarioBody2 = await subirUsuario2.json();
    archivosGenerados.push(usuarioBody2.img);
    assert.notEqual(usuarioBody.img, usuarioBody2.img);
    assert.equal(fs.existsSync(path.resolve(__dirname, '../uploads/usuarios', usuarioBody.img)), false);

    const imagenUsuario = await fetch(`${baseUrl}/imagen/usuarios/${usuarioBody2.img}?token=${adminToken}`);
    assert.equal(imagenUsuario.status, 200);

    const usuarioNoExiste = await fetch(`${baseUrl}/upload/usuarios/${ID_INEXISTENTE}`, {
        method: 'PUT',
        headers: { token: adminToken },
        body: formConArchivo()
    });
    assert.equal(usuarioNoExiste.status, 400);
    assert.equal((await usuarioNoExiste.json()).err.message, 'Usuario no existe');

    const usuarioIdInvalido = await fetch(`${baseUrl}/upload/usuarios/abc`, {
        method: 'PUT',
        headers: { token: adminToken },
        body: formConArchivo()
    });
    assert.equal(usuarioIdInvalido.status, 500);
});

test('modelos: valores por defecto y validaciones', async () => {
    const Usuario = require('../server/models/usuario');
    const Producto = require('../server/models/producto');
    const Categoria = require('../server/models/categoria');

    const usuario = new Usuario({ nombre: 'Modelo', email: 'modelo@test.com', password: 'secreta' });
    await usuario.validate();
    assert.equal(usuario.role, 'USER_ROLE');
    assert.equal(usuario.estado, true);
    assert.equal(usuario.google, false);
    assert.equal(usuario.toJSON().password, undefined);
    assert.equal(usuario.toJSON().nombre, 'Modelo');

    const usuarioInvalido = new Usuario({ role: 'OTRO_ROL' });
    await assert.rejects(usuarioInvalido.validate(), err => {
        const errores = err.errors;
        return Boolean(errores.nombre && errores.email && errores.password && errores.role);
    });

    const producto = new Producto({ nombre: 'Modelo', precioUni: 100, categoria: ID_INEXISTENTE });
    await producto.validate();
    assert.equal(producto.disponible, true);

    const productoInvalido = new Producto({});
    await assert.rejects(productoInvalido.validate(), err => {
        const errores = err.errors;
        return Boolean(errores.nombre && errores.precioUni && errores.categoria);
    });

    const categoriaInvalida = new Categoria({});
    await assert.rejects(categoriaInvalida.validate(), err => Boolean(err.errors.descripcion));
});
