// ФАЙЛ: data/widgetsManifest.js
/* ФАЙЛ: data/widgetsManifest.js — v11 (ticker: дефолтная лента — все новости пака)
*
* ГРАНИЦЫ ЧИСЕЛ. Предел объявлен здесь, backend/config/schema.js применяет
* его в normalize(), виджеты и дашборды читают те же значения.
*
* НОВОЕ В v11:
*  • ticker.messages по умолчанию содержит ВСЮ стандартную ленту пака
*    (STANDARD_FEED из дашборда строки) — семь новостей вместо одной.
*    Сброс виджета и первый запуск дают полную ротацию.
*  • Контролы speed/interval остаются в манифесте ради нормализации и
*    чат-команд, но интерфейсы их скрывают (DEPRECATED_FIELDS.ticker).
*
* СОХРАНЕНО ИЗ v10: emotes.mode — vortex, snake, blackhole, auto.
* СОХРАНЕНО ИЗ v9: alerts / shoutout / tts / particles выведены из пака.
*/
import { MediaLibrary } from '../widgets/media/media-db.js';
import { STANDARD_FEED } from '../widgets/ticker/dashboard/constants.js';

const libraryOptions = Object.keys(MediaLibrary).map(key => ({
  label: `[ID: ${key}] ${MediaLibrary[key].title}`,
  value: key
}));

const chatSkinOptions = [
  { label: 'Стекло', value: 'glass' },
  { label: 'Неон', value: 'neon' },
  { label: 'Аврора', value: 'aurora' },
  { label: 'Контур', value: 'outline' },
  { label: 'Стикер', value: 'sticker' },
  { label: 'Терминал', value: 'terminal' },
  { label: 'Минимал', value: 'minimal' }
];

const defaultPlaylist = [
  "https://youtu.be/I9Bjf_VmQxo?si=0ry7L1jbyp1m5S61",
  "https://youtu.be/kErWhzq5gTc?si=_fZ0ZuAMo6FMXO8L",
  "https://youtu.be/PACCO-0XnDU?si=Z5uH-Q5K5qC4ndfx",
  "https://youtu.be/T24rF_x0TmQ?si=CBm8MBs9tWZKnnDY",
  "https://youtu.be/hQC_eLX1n6g?si=FE5ZwnLWWAGiNbaP",
  "https://youtu.be/XlAul6spLkA?si=KcpGDjI_OAfbNeU_",
  "https://youtu.be/u61fUWCKAG4?si=Tx4tOlFXobQGlRPw",
  "https://youtu.be/S2ujotDMluo?si=iiKjA3qc9I8j5O-l",
  "https://youtu.be/GTm_-Ceb7KA?si=3wbO_2SQAmHbJgBg",
  "https://youtu.be/6D_TvwBCXx0?si=FisbszAteTv-HMQ4",
  "https://youtu.be/g3G1-z-W1vo?si=XM3Y7pgrm0VnArfU",
  "https://youtu.be/OJXi5BvR_DU?si=W6klHWV8c6PVup8L",
  "https://youtu.be/mNG9g1yUs0Y?si=FJo6XxI_eKB2zE50",
  "https://youtu.be/zzhBsV6FzQo?si=ThuZnY5cOBBFr6cL",
  "https://youtu.be/JUXM2jCxTqY?si=2-MHXtJ12Ylbipns",
  "https://youtu.be/EheOV-WBntw?si=iy09Cu4onsFqA8cG",
  "https://youtu.be/APIXKzYgImM?si=PO8IWHBBmn6SPADQ",
  "https://youtu.be/IUuhdIFllok?si=SU25AV3FpTgx4m1m",
  "https://youtu.be/knlw6kFP_RU?si=h6SS2T8h9t5j7r8z",
  "https://youtu.be/Qp3b-RXtz4w?si=yF8JV1O4zAgVhGjm",
  "https://youtu.be/6Ro7NubzE9A?si=pB7Ruo49_VN3ZfgI",
  "https://youtu.be/ulHcNwK1q_U?si=qJBmDjpGapQ6y7k2",
  "https://youtu.be/BFfRR171G7w?si=mCDXUbI_ject4_22",
  "https://youtu.be/9Zj0JOHJR-s?si=t3JXLfC9p9m1mg1w",
  "https://youtu.be/dnNSvR2wNSo?si=REpEeKa-WS7eDmW2",
  "https://youtu.be/_8JdKz76ZHk?si=Rp0lGjNuA211TimY",
  "https://youtu.be/1Wkkjboe48c?si=eBF5XWoKPC9Kb1bP",
  "https://youtu.be/EP_htfxJXfo?si=vMD0XBiA39gpi0Xm",
  "https://youtu.be/R4ci67fvLDM?si=kuL0tSsN0ZygYQZP"
].join('\n');

export const widgetsManifest = [
  {
    id: "frame",
    category: "overlay",
    title: "Неоновая рамка веб-камеры",
    description: "Выберите цвета для градиента. Обновляется в реальном времени.",
    controls: [
      { key: "color1", label: "Главный цвет (Цвет 1)", type: "color", default: "#00ff66", cmd: "!color1" },
      { key: "color2", label: "Вторичный цвет (Цвет 2)", type: "color", default: "#ff007f", cmd: "!color2" },
      { key: "isVisible", label: "Включить рамку", type: "checkbox", default: true, cmd: "!frame" }
    ]
  },
  {
    id: "pet",
    category: "overlay",
    title: "🦊 Интерактивный Питомец",
    description: "Кибер-лиса на рамке. Реагирует на чат, музыку и смерти.",
    controls: [
      { key: "enabled", label: "Показывать питомца", type: "checkbox", default: true, cmd: "!peton" },
      { key: "sleepTimeout", label: "Засыпает через (секунд тишины)", type: "number", default: 120, min: 5, max: 3600, cmd: "!petsleep" },
      { key: "feedRewardName", label: "Награда за баллы (Кормление)", type: "text", default: "Покормить лису", cmd: "!petfeed" },
      { key: "vipUsers", label: "VIP зрители (Ники через запятую)", type: "textarea", default: "bagercaa, to_be_ang", cmd: "!petvip" },
      { key: "forbiddenWords", label: "Бан-ворды (через запятую)", type: "textarea", default: "даун, пидор, негр", cmd: "!petban" },
      { type: "button", label: "Тест: Напугать лису", action: "PET_EMOTION", payload: { emotion: "scared", duration: 4000 } }
    ]
  },
  {
    id: "blur",
    category: "overlay",
    title: "🔒 Приватный режим (Заглушка)",
    description: "Перекрывает экран на 100% непрозрачной неоновой сеткой. Лежит выше всех виджетов пака.",
    controls: [
      { key: "enabled", label: "Включить приватный режим", type: "checkbox", default: false, cmd: "!blur" },
      { key: "title", label: "Заголовок", type: "text", default: "ПРИВАТНЫЙ РЕЖИМ", cmd: "!blurtitle" },
      { key: "subtitle", label: "Подзаголовок", type: "text", default: "Экран временно скрыт", cmd: "!blursub" },
      { key: "accentColor", label: "Неоновый цвет", type: "color", default: "#ff007f", cmd: "!blurc" }
    ]
  },
  {
    id: "deaths",
    category: "overlay",
    title: "💀 Счетчик смертей",
    description: "Счётчик с комбо, тряской и звуком. Мастер-тумблер главный: скрытый счётчик не показывается сам.",
    controls: [
      { key: "enabled", label: "Отображать счетчик на экране", type: "checkbox", default: false, cmd: "!deathshow" },
      { key: "deathsCount", label: "Количество смертей", type: "number", default: 0, min: 0, max: 99999, cmd: "!deathset" },
      { key: "color", label: "Цвет счетчика", type: "color", default: "#ff0050", cmd: "!deathc" },
      { key: "comboColor", label: "Цвет комбо", type: "color", default: "#ff8c00" },
      { key: "label", label: "Подпись над цифрой", type: "text", default: "DEATHS" },
      { key: "fontSize", label: "Размер цифры (px)", type: "number", default: 64, min: 24, max: 140 },
      { key: "shakeIntensity", label: "Сила тряски (%)", type: "range", default: 100, min: 0, max: 100 },
      { key: "comboWindow", label: "Окно комбо (секунды)", type: "number", default: 8, min: 1, max: 60 },
      { key: "comboThreshold", label: "Порог комбо (смертей подряд)", type: "number", default: 2, min: 2, max: 20 },
      { key: "soundEnabled", label: "Звук смерти", type: "checkbox", default: true },
      { key: "soundVolume", label: "Громкость звука (%)", type: "range", default: 60, min: 0, max: 100 }
    ]
  },
  {
    id: "emotes",
    category: "overlay",
    title: "🚀 Летящие смайлы (Emotes)",
    description: "Смайлы из чата летят по экрану. Режимы: пузыри, фонтан, вихрь, змейка, чёрная дыра и авто-микс. Лимит и оформление — в «Оверлеи 2.0».",
    controls: [
      { key: "enabled", label: "Включить спавн смайлов", type: "checkbox", default: true, cmd: "!emoteson" },
      { key: "mode", label: "Режим анимации", type: "select", default: "bubble", cmd: "!emotesmode", options: [
        { label: "Пузыри (всплытие + хлопки)", value: "bubble" },
        { label: "Фонтан (взрыв + приземление)", value: "fountain" },
        { label: "Вихрь (торнадо)", value: "vortex" },
        { label: "Змейка (паровозик по волне)", value: "snake" },
        { label: "Чёрная дыра (стягивание)", value: "blackhole" },
        { label: "Авто-микс (случайный режим)", value: "auto" }
      ] },
      { key: "maxEmotes", label: "Макс. смайлов за раз", type: "number", default: 20, min: 1, max: 40, cmd: "!emotesmax" },
      { key: "size", label: "Размер смайлов (%)", type: "number", default: 100, min: 60, max: 200 },
      { key: "speed", label: "Скорость полёта (%)", type: "number", default: 100, min: 50, max: 200 },
      { key: "glow", label: "Свечение (%)", type: "range", default: 60, min: 0, max: 100 },
      { key: "blur", label: "Глубина резкости (%)", type: "range", default: 40, min: 0, max: 100 },
      { key: "sway", label: "Амплитуда качки (%)", type: "range", default: 60, min: 0, max: 100 },
      { type: "button", label: "Тест: Kappa ×6", action: "TEST_EMOTES", payload: { user: "Тест", target: "all", count: 6 } }
    ]
  },
  {
    id: "goal",
    category: "overlay",
    title: "🎯 Шкала цели (Фолловеры)",
    description: "Умный виджет прогресса с автоматическим парсингом Twitch. Мастер-тумблер, цель, подпись и цвет. Полная настройка — в «Оверлеи 2.0».",
    controls: [
      { key: "isActive", label: "Показывать шкалу", type: "checkbox", default: true, cmd: "!goalshow" },
      { key: "goalTarget", label: "Цель (Фолловеры)", type: "number", default: 200, min: 1, max: 1000000, cmd: "!goal" },
      { key: "goalTitle", label: "Текст цели", type: "text", default: "ФОЛЛОВЕРЫ:", cmd: "!goaltext" },
      { key: "goalColor", label: "Цвет цели", type: "color", default: "#00ff66", cmd: "!goalc" }
    ]
  },
  {
    id: "chat",
    category: "chat",
    title: "💬 Виджет Twitch Чата",
    description: "Крупный текст и ник, скины баблов, ответы и фильтры. Полная настройка — в «Оверлеи 2.0».",
    controls: [
      { key: "isActive", label: "Показывать чат на экране", type: "checkbox", default: true, cmd: "!chat" },
      { key: "skin", label: "Скин бабла", type: "select", default: "glass", options: chatSkinOptions, cmd: "!chatskin" },
      { key: "bgColor", label: "Цвет фона", type: "color", default: "#ffffff", cmd: "!chatbg" },
      { key: "bgOpacity", label: "Прозрачность фона (%)", type: "range", default: 95, min: 0, max: 100, cmd: "!chatop" },
      { key: "textColor", label: "Цвет текста", type: "color", default: "#2c2c2e", cmd: "!chatc" },
      { key: "nickSize", label: "Размер ника (px)", type: "number", default: 21, min: 12, max: 32, cmd: "!chatnick" },
      { key: "fontSize", label: "Размер текста (px)", type: "number", default: 26, min: 14, max: 40, cmd: "!chatsz" },
      { key: "messageLife", label: "Время жизни сообщения (сек, 0 — всегда)", type: "number", default: 0, min: 0, max: 300, cmd: "!chatlife" },
      { key: "maxMessages", label: "Максимум сообщений в кадре", type: "number", default: 8, min: 3, max: 60, cmd: "!chatmax" },
      { type: "button", label: "Тест: сообщение в чат", action: "CHAT_TEST", payload: { user: "Зритель", text: "Привет, стрим! Kappa", color: "#00e5ff" } }
    ]
  },
  {
    id: "player",
    category: "media",
    title: "📺 Умный Медиаплеер (YouTube)",
    description: "Запуск видео через чат-команды (!play / !sr) и фоновый плейлист.",
    controls: [
      { key: "accentColor", label: "Цвет акцентов", type: "color", default: "#ff4d85", cmd: "!playerc" },
      { type: "button", label: "⏭ Скипнуть трек", action: "PLAYER_SKIP", payload: {}, cmd: "!skip" },
      { type: "button", label: "⏹ Остановить плеер", action: "PLAYER_STOP", payload: {}, cmd: "!stop" },
      { key: "volume", label: "Громкость заказов зрителей (%)", type: "range", default: 30, min: 0, max: 100, cmd: "!vol" },
      { key: "playlistEnabled", label: "Включить фоновый плейлист", type: "checkbox", default: false, cmd: "!bgplay" },
      { key: "playlistUrls", label: "Ссылки для фона (каждая с новой строки)", type: "textarea", default: defaultPlaylist },
      { key: "playlistShuffle", label: "Случайный порядок (Shuffle)", type: "checkbox", default: true },
      { key: "bgVolume", label: "Громкость фоновой музыки (%)", type: "range", default: 15, min: 0, max: 100, cmd: "!bgvol" }
    ]
  },
  {
    id: "ticker",
    category: "overlay",
    title: "📰 Бегущая строка (Ticker)",
    description: "Новостная лента внизу экрана. Темп задаётся паком, лента редактируется в «Оверлеи 2.0».",
    controls: [
      { key: "isActive", label: "Включить строку", type: "checkbox", default: true, cmd: "!ticker" },
      { key: "speed", label: "Скорость (пиксели/сек)", type: "number", default: 120, min: 20, max: 600, cmd: "!tickerspd" },
      { key: "interval", label: "Интервал (сек)", type: "number", default: 60, min: 5, max: 600, cmd: "!tickerint" },
      { key: "messages", label: "Сообщения (каждое с новой строки)", type: "textarea", default: STANDARD_FEED.join('\n'), cmd: "!tickermsg" },
      { type: "button", label: "Тест: Срочная новость", action: "TICKER_CUSTOM", payload: { msg: "ВНИМАНИЕ! Вы пробили цель по лайкам!", badge: "АЛЕРТ", color: "#00ff66" } }
    ]
  },
  {
    id: "socials",
    category: "overlay",
    title: "🔄 Ротатор соцсетей",
    description: "Анимированный блок со ссылками на соцсети.",
    controls: [
      { key: "isActive", label: "Включить ротатор", type: "checkbox", default: true, cmd: "!socials" },
      { key: "interval", label: "Смена слайда (сек)", type: "number", default: 30, min: 3, max: 600, cmd: "!socialsint" },
      { key: "tgHandle", label: "Telegram", type: "text", default: "t.me/yourchannel", cmd: "!stg" },
      { key: "ttHandle", label: "TikTok", type: "text", default: "@your_tiktok", cmd: "!stt" },
      { key: "vkHandle", label: "ВКонтакте", type: "text", default: "vk.com/yourgroup", cmd: "!svk" }
    ]
  },
  {
    id: "media",
    category: "overlay",
    title: "🎮 Карточка активности",
    description: "Показывает, во что играем / что смотрим. Ссылка на YouTube перекрывает библиотеку.",
    controls: [
      { key: "isActive", label: "Показывать на экране", type: "checkbox", default: false, cmd: "!media" },
      { key: "libId", label: "Медиа из библиотеки", type: "select", default: "cs2", options: libraryOptions },
      { key: "ytLink", label: "Ссылка на YouTube (перекрывает библиотеку)", type: "text", default: "" },
      { key: "autoColor", label: "Авто-цвет из медиа", type: "checkbox", default: true },
      { key: "accentColor", label: "Свой цвет акцента", type: "color", default: "#ff4d85" },
      { key: "badgeText", label: "Своя подпись бейджа (пусто = авто)", type: "text", default: "" }
    ]
  },
  {
    id: "uptime",
    category: "overlay",
    title: "⏱️ Таймер трансляции",
    description: "Время в эфире (автоматически парсится с Twitch).",
    controls: [
      { key: "isActive", label: "Показывать таймер", type: "checkbox", default: true, cmd: "!uptime" },
      { key: "testMode", label: "Форсировать режим В ЭФИРЕ", type: "checkbox", default: false, cmd: "!uptimetest" },
      { key: "accentColor", label: "Цвет акцента", type: "color", default: "#ff0050", cmd: "!uptimec" }
    ]
  },
  {
    id: "startscreen",
    category: "scene",
    title: "☀️ Экран начала",
    description: "Оболочка сцены «Начало»: приветствие и колодец чата. Направляющие слоёв — в «Оверлеи 2.0».",
    controls: [
      { key: "text1", label: "Строка 1", type: "text", default: "Ало,", cmd: "!st1" },
      { key: "text2", label: "Строка 2", type: "text", default: "Здравствуйте,", cmd: "!st2" },
      { key: "text3", label: "Строка 3", type: "text", default: "Добрый вечер", cmd: "!st3" },
      { key: "timerMinutes", label: "Таймер (минут)", type: "number", default: 5, min: 0, max: 180, cmd: "!timer" },
      { key: "statusText", label: "Бейдж статуса", type: "text", default: "ОЖИДАНИЕ ТРАНСЛЯЦИИ" },
      { key: "footerText", label: "Подпись перед таймером", type: "text", default: "Заваривайте чаёк, скоро начинаем" },
      { key: "doneText", label: "Текст по окончании отсчёта", type: "text", default: "ПОГНАЛИ!" },
      { key: "chatTitle", label: "Заголовок колодца чата", type: "text", default: "Чат трансляции" },
      { key: "chatHint", label: "Подсказка внутри колодца", type: "text", default: "Здесь появится чат трансляции" },
      { key: "showChatPanel", label: "Показывать колодец чата", type: "checkbox", default: true },
      { key: "accentPink", label: "Акцент 1 (Розовый)", type: "color", default: "#ff007f", cmd: "!sc1" },
      { key: "accentGreen", label: "Акцент 2 (Зеленый)", type: "color", default: "#00ff66", cmd: "!sc2" },
      { type: "button", label: "Тест: перезапустить таймер", action: "STARTSCREEN_TIMER_RESTART", payload: { target: "all" } }
    ]
  },
  {
    id: "endscreen",
    category: "scene",
    title: "👋 Экран завершения",
    description: "Оболочка сцены «Конец»: финальный текст и колодец чата. Перенос строки безопасен, размер заголовка настраивается. Полная настройка — в «Оверлеи 2.0».",
    controls: [
      { key: "title", label: "Главный текст", type: "textarea", default: "Спасибо за просмотр!", cmd: "!endtitle" },
      { key: "subtitle", label: "Подзаголовок", type: "textarea", default: "Увидимся на следующем стриме 💜", cmd: "!endsub" },
      { key: "titleSize", label: "Размер заголовка (px)", type: "number", default: 85, min: 40, max: 120 },
      { key: "statusText", label: "Бейдж статуса", type: "text", default: "ТРАНСЛЯЦИЯ ЗАВЕРШЕНА" },
      { key: "chatTitle", label: "Заголовок колодца чата", type: "text", default: "Чат трансляции" },
      { key: "chatHint", label: "Подсказка внутри колодца", type: "text", default: "Спасибо, что были в чате 💜" },
      { key: "showChatPanel", label: "Показывать колодец чата", type: "checkbox", default: true },
      { key: "accentPink", label: "Акцент 1 (Розовый)", type: "color", default: "#ff007f", cmd: "!ec1" },
      { key: "accentGreen", label: "Акцент 2 (Зелёный)", type: "color", default: "#00ff66", cmd: "!ec2" },
      { type: "button", label: "Тест: проиграть появление", action: "ENDSCREEN_TEST", payload: { target: "all" } }
    ]
  }
];