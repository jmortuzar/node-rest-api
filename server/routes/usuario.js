const express = require('express');
const _ = require('underscore');
const bcrypt = require('bcrypt');
const Usuario = require('../models/usuario');
const { verificaToken, verificaAdminRole } = require('../middlewares/autenticacion');

const app = express();

app.get('/usuario', verificaToken, async (req, res) => {
    const desde = Number(req.query.desde) || 0;
    const limite = Number(req.query.limite) || 5;

    try {
        const usuarios = await Usuario.find({ estado: true }, 'nombre email')
            .skip(desde)
            .limit(limite);

        return res.json({
            ok: true,
            usuarios,
            cuantos: usuarios.length
        });
    } catch (err) {
        return res.status(400).json({
            ok: false,
            err
        });
    }
});

app.post('/usuario', [verificaToken, verificaAdminRole], async (req, res) => {
    const persona = req.body;

    const usuario = new Usuario({
        nombre: persona.nombre,
        email: persona.email,
        password: await bcrypt.hash(persona.password, 10),
        role: persona.role
    });

    try {
        const usuarioDB = await usuario.save();
        return res.json({
            ok: true,
            usuario: usuarioDB
        });
    } catch (err) {
        return res.status(400).json({
            ok: false,
            err
        });
    }
});

app.put('/usuario/:id', [verificaToken, verificaAdminRole], async (req, res) => {
    const id = req.params.id;
    const body = _.pick(req.body, ['nombre', 'email', 'img', 'role', 'estado']);

    try {
        const usuarioDB = await Usuario.findByIdAndUpdate(id, body, { returnDocument: 'after', runValidators: true });

        if (!usuarioDB) {
            return res.status(400).json({
                ok: false,
                err: 'Usuario no existe'
            });
        }

        return res.json({
            ok: true,
            usuario: usuarioDB
        });
    } catch (err) {
        return res.status(400).json({
            ok: false,
            err
        });
    }
});

app.delete('/usuario/:id', [verificaToken, verificaAdminRole], async (req, res) => {
    const id = req.params.id;

    try {
        const usuarioDB = await Usuario.findByIdAndUpdate(id, { estado: false }, { returnDocument: 'after', runValidators: true });

        if (!usuarioDB) {
            return res.status(400).json({
                ok: false,
                err: 'Usuario no existe'
            });
        }

        return res.json({
            ok: true,
            usuario: usuarioDB
        });
    } catch (err) {
        return res.status(400).json({
            ok: false,
            err
        });
    }
});

module.exports = app;
