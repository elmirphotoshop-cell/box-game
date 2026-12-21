/* Собирает веб-часть игры для приложения: копирует index.html, lib/ и assets/ из корня репозитория в mobile/www */
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..', '..'), out = path.resolve(__dirname, '..', 'www');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const f of ['index.html', 'lib', 'assets']) fs.cpSync(path.join(root, f), path.join(out, f), { recursive: true });
const n = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((a, e) => a + (e.isDirectory() ? n(path.join(d, e.name)) : 1), 0);
console.log('www готов:', n(out), 'файлов');
