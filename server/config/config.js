const fs = require('fs');
const path = require('path');

// Carga variables desde .env si existe (no sobreescribe las ya definidas en el entorno)
const envFile = path.resolve(__dirname, '../../.env');
if (fs.existsSync(envFile)) {
    process.loadEnvFile(envFile);
}

// Puerto
process.env.PORT = process.env.PORT || 3000;

// Entorno
process.env.NODE_ENV = process.env.NODE_ENV || 'dev';

// Base de datos
process.env.MONGO_URL = process.env.MONGO_URL || 'mongodb://127.0.0.1:27017/cafe';

// Vencimiento token (30 días, en segundos según jsonwebtoken)
process.env.CADUCIDAD_TOKEN = Number(process.env.CADUCIDAD_TOKEN) || 60 * 60 * 24 * 30;

// SEED para firmar tokens
if (!process.env.SEED) {
    if (process.env.NODE_ENV === 'production') {
        throw new Error('La variable de entorno SEED es obligatoria en producción');
    }
    process.env.SEED = 'este-es-el-seed-desarrollo';
}

// Client ID de Google (opcional)
process.env.CLIENT_ID = process.env.CLIENT_ID || '';
