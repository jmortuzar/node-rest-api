const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');

let mongod;
let server;
let baseUrl;
let adminToken;
let adminId;
let categoriaId;
let productoId;
let imagenNombre;

test.before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());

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
    if (imagenNombre) {
        fs.rmSync(path.resolve(__dirname, '../uploads/productos', imagenNombre), { force: true });
    }
    server.close();
    await mongoose.disconnect();
    await mongod.stop();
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
