const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const Usuario = require('../models/usuario');

const app = express();

const firmarToken = usuario => jwt.sign({ usuario }, process.env.SEED, { expiresIn: process.env.CADUCIDAD_TOKEN });

app.post('/login', async (req, res) => {
    const { email, password } = req.body;

    try {
        const usuarioDB = await Usuario.findOne({ email });

        if (!usuarioDB || !(await bcrypt.compare(password || '', usuarioDB.password))) {
            return res.status(400).json({
                ok: false,
                err: {
                    message: 'Usuario o contraseña incorrectos'
                }
            });
        }

        return res.json({
            ok: true,
            usuario: usuarioDB,
            token: firmarToken(usuarioDB)
        });
    } catch (err) {
        return res.status(500).json({
            ok: false,
            err
        });
    }
});

app.post('/google', async (req, res) => {
    if (!process.env.CLIENT_ID) {
        return res.status(501).json({
            ok: false,
            err: {
                message: 'Login con Google no configurado (falta CLIENT_ID)'
            }
        });
    }

    const idtoken = req.body.idtoken;

    let response;

    try {
        const client = new OAuth2Client(process.env.CLIENT_ID);
        const ticket = await client.verifyIdToken({
            idToken: idtoken,
            audience: process.env.CLIENT_ID
        });

        const payload = ticket.getPayload();

        response = {
            nombre: payload.name,
            email: payload.email,
            img: payload.picture,
            google: true
        };
    } catch (err) {
        return res.status(403).json({
            ok: false,
            err
        });
    }

    try {
        let usuarioDB = await Usuario.findOne({ email: response.email });

        if (usuarioDB) {
            if (!usuarioDB.google) {
                return res.status(500).json({
                    ok: false,
                    err: {
                        message: 'Debe usar usuario normal'
                    }
                });
            }

            return res.json({
                ok: true,
                usuario: usuarioDB,
                token: firmarToken(usuarioDB)
            });
        }

        const usuario = new Usuario({
            nombre: response.nombre,
            email: response.email,
            img: response.img,
            google: true,
            password: await bcrypt.hash(crypto.randomUUID(), 10)
        });

        usuarioDB = await usuario.save();

        return res.json({
            ok: true,
            usuario: usuarioDB,
            token: firmarToken(usuarioDB)
        });
    } catch (err) {
        return res.status(500).json({
            ok: false,
            err
        });
    }
});

module.exports = app;
