const { spawn } = require('node:child_process');
const { MongoMemoryServer } = require('mongodb-memory-server');

(async () => {
    const [comando, ...args] = process.argv.slice(2);
    if (!comando) {
        console.error('Uso: node scripts/with-memory-mongo.js <comando> [args...]');
        process.exit(1);
    }

    const mongod = await MongoMemoryServer.create();

    const child = spawn(comando, args, {
        stdio: 'inherit',
        env: { ...process.env, TEST_MONGO_URL: mongod.getUri() }
    });

    let deteniendo = false;
    const terminar = async codigo => {
        if (deteniendo) return;
        deteniendo = true;
        await mongod.stop();
        process.exit(codigo);
    };

    child.on('exit', (codigo, senal) => terminar(codigo ?? (senal ? 1 : 0)));
    child.on('error', err => {
        console.error(err);
        terminar(1);
    });
    ['SIGINT', 'SIGTERM'].forEach(senal => process.on(senal, () => child.kill(senal)));
})().catch(err => {
    console.error(err);
    process.exit(1);
});
