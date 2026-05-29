const express = require('express');
const bodyParser = require('body-parser');
const crypto = require('crypto');
const { Rcon } = require('rcon-client');
const path = require('path');

const app = express();
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// Раздаем статичные файлы (наш HTML сайт) из папки public
app.use(express.static(path.join(__dirname, 'public')));

// ==========================================
// НАСТРОЙКИ (ЗАМЕНИ НА СВОИ!)
// ==========================================
const ANYPAY_PROJECT_ID = "12345"; // Твой ID проекта в AnyPay
const ANYPAY_SECRET_KEY = "твой_секретный_ключ_из_anypay"; // Секретный ключ AnyPay

const GMOD_IP = "127.0.0.1"; // IP твоего GMod сервера
const GMOD_PORT = 27015;     // Порт сервера
const GMOD_RCON = "твой_rcon_пароль"; // RCON пароль (настраивается в server.cfg)
// ==========================================

// База данных "в памяти" для хранения связи ID платежа -> SteamID и Товар
// (Для серьезного проекта лучше использовать базу данных SQLite/MySQL)
const pendingPayments = {};

// Генератор MD5 хэша (нужен для AnyPay)
function getMD5(str) {
    return crypto.createHash('md5').update(str).digest('hex');
}

// Эндпоинт 1: Игрок нажимает "Купить" на сайте
app.post('/api/buy', (req, res) => {
    const { steamid, amount } = req.body;
    const payAmount = parseInt(amount);

    if (!steamid || isNaN(payAmount) || payAmount < 10) {
        return res.status(400).json({ error: "Неверные данные!" });
    }

    const pay_id = Math.floor(Math.random() * 1000000000); // Генерируем номер заказа

    // Запоминаем, кто и что покупает
    pendingPayments[pay_id] = { steamid, action: "rubles", amount: payAmount };

    // Формируем подпись для AnyPay: project_id:amount:pay_id:currency:desc:secret_key
    const currency = "RUB";
    const desc = `Пополнение баланса на ${payAmount} руб.`;
    const signString = `${ANYPAY_PROJECT_ID}:${payAmount}:${pay_id}:${currency}:${desc}:${ANYPAY_SECRET_KEY}`;
    const sign = getMD5(signString);

    // Формируем ссылку на оплату
    const paymentUrl = `https://anypay.io/merchant?merchant_id=${ANYPAY_PROJECT_ID}&amount=${payAmount}&pay_id=${pay_id}&currency=${currency}&desc=${encodeURIComponent(desc)}&sign=${sign}`;

    // Отправляем ссылку обратно браузеру
    res.json({ url: paymentUrl });
});

// Эндпоинт 2: Вебхук (AnyPay пришлет сюда скрытый запрос после успешной оплаты)
app.post('/api/webhook', async (req, res) => {
    // AnyPay отправляет данные как form-data (urlencoded)
    const { merchant_id, amount, pay_id, currency, status, sign } = req.body;

    // Проверяем статус (AnyPay шлет status = 'paid', когда оплачено)
    if (status !== 'paid') return res.send("OK");

    // Проверяем подпись AnyPay, чтобы хакеры не могли накрутить донат
    // Формат для вебхука: currency:amount:pay_id:merchant_id:status:secret_key
    const checkSignString = `${currency}:${amount}:${pay_id}:${merchant_id}:${status}:${ANYPAY_SECRET_KEY}`;
    const validSign = getMD5(checkSignString);

    if (sign !== validSign) {
        console.error("Ошибка: Неверная подпись AnyPay!");
        return res.status(400).send("Bad Sign");
    }

    const payment = pendingPayments[pay_id];
    if (payment) {
        console.log(`[УСПЕХ] Оплата прошла! Выдаем ${payment.action} игроку ${payment.steamid}`);
        
        // Подключаемся к GMod через RCON и выдаем товар!
        try {
            const rcon = await Rcon.connect({ host: GMOD_IP, port: GMOD_PORT, password: GMOD_RCON });
            
            // Используем ту самую команду из твоего sv_yookassa_rcon.lua
            await rcon.send(`zcity_yookassa_reward ${payment.steamid} ${payment.action} ${payment.amount}`);
            await rcon.end();
            console.log("RCON команда успешно отправлена на сервер!");
        } catch (err) {
            console.error("Ошибка RCON (сервер выключен?):", err);
        }

        delete pendingPayments[pay_id]; // Удаляем из памяти
    }

    // ОБЯЗАТЕЛЬНО отвечаем AnyPay словом "OK", иначе он будет слать запрос снова и снова
    res.send("OK");
});

// Запускаем сервер
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Сервер автодоната запущен на порту ${PORT}!`);
});