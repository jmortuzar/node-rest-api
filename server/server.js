require('./config/config');
const express = require('express');
const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');

const app = express();
app.disable('x-powered-by');

app.use(express.urlencoded({ extended: false }));
app.use(express.json());

// Configuración global de rutas
app.use(require('./routes/index'));

// Habilitar carpeta public
app.use(express.static(path.resolve(__dirname, '../public')));

// Asegurar que existan las carpetas de uploads
['productos', 'usuarios'].forEach(tipo => {
    fs.mkdirSync(path.resolve(__dirname, '../uploads', tipo), { recursive: true });
});

module.exports = app;

if (require.main === module) {
    mongoose.connect(process.env.MONGO_URL)
        .then(() => {
            console.log('Base de datos ONLINE');
            app.listen(process.env.PORT, () => console.log('Escuchando puerto: ', process.env.PORT));
        })
        .catch(err => {
            console.error('Error conectando a la base de datos:', err.message);
            process.exit(1);
        });
}
