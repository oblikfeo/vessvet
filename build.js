// Сборка для Timeweb Cloud: копирует статичный сайт из site/ в out/. Зависимостей нет.
const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, 'site');
const out = path.join(__dirname, 'out');

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(src, out, { recursive: true });
console.log('Готово: site/ -> out/');
