-- =========================================================================
-- Обработчик успешных донатов (Связь Веб-сервера и GMod)
-- =========================================================================

-- Веб-сервер после успешной оплаты в AnyPay должен подключиться к RCON сервера
-- и отправить команду вида: zcity_yookassa_reward STEAM_0:0:12345678 rubles 100

concommand.Add("zcity_yookassa_reward", function(ply, cmd, args)
    -- ЗАЩИТА: Эта команда должна вызываться ТОЛЬКО через RCON.
    -- Если её попытается ввести игрок в консоль - блокируем!
    if IsValid(ply) then
        ply:ChatPrint("Отказано в доступе. Только веб-сервер может вызывать эту команду.")
        return
    end

    local steamid = args[1]
    local action = args[2] -- Должно быть "rubles"
    local amount = tonumber(args[3]) or 0 -- Сумма пополнения

    if not steamid or action ~= "rubles" or amount <= 0 then
        print("[YooKassa] Ошибка: Неверные аргументы от веб-сервера.")
        return
    end

    -- Сохраняем донат-рубли в базу данных GMod (PData)
    -- Это работает даже если игрок сейчас оффлайн!
    local currentRubles = tonumber(util.GetPData(steamid, "ZCity_DonateRubles", 0)) or 0
    util.SetPData(steamid, "ZCity_DonateRubles", currentRubles + amount)

    print("[Donate] Баланс игрока " .. steamid .. " пополнен на " .. amount .. " донат-рублей.")

    -- Если игрок сейчас на сервере - обновляем ему счетчик в реальном времени
    local target = player.GetBySteamID(steamid)
    if IsValid(target) then
        target:SetNWInt("ZCity_DonateRubles", currentRubles + amount)
        DarkRP.notify(target, 0, 5, "Ваш донат-счет пополнен на " .. amount .. " руб!")
        target:EmitSound("ambient/levels/labs/coinslot1.wav")
    end
end)

-- Загружаем донат-счет игрока, когда он заходит на сервер
hook.Add("PlayerInitialSpawn", "ZCity_LoadDonateRubles", function(ply)
    local steamid = ply:SteamID()
    local currentRubles = tonumber(util.GetPData(steamid, "ZCity_DonateRubles", 0)) or 0
    ply:SetNWInt("ZCity_DonateRubles", currentRubles)
end)