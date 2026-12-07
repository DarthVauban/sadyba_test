# Садиба «Бадьорий олень»

Односторінковий сайт садиби в Коростові з календарем доступності Бойківської хати, формою заявки та закритою адмінкою власника. Про нові заявки бот повідомляє підписників у Telegram.

## Локальний запуск у Docker

У цій папці виконайте команду нижче й відкрийте [стартову сторінку](http://127.0.0.1:3001/). Compose синхронізує зміни в `src` і `public`, а залежності встановлюються в контейнері.

```powershell
docker compose up --build --watch
```

За замовчуванням сайт доступний на порту `3001`. Для іншого порту задайте `APP_PORT` перед запуском. Наприклад, у PowerShell `$env:APP_PORT = '3002'`.

Compose запускає локальний PostgreSQL і застосовує міграції під час першого запуску бази. Подані заявки зберігаються в томі `booking-data` між перезапусками.

### Вхід до адмінки

Якщо файлу `.env` ще немає, створіть його на основі [`.env.example`](.env.example). У `.env` задайте один логін `ADMIN_LOGIN` і пароль `ADMIN_PASSWORD` для власника. Git ігнорує цей файл.

Якщо локальний том бази вже існує, запустіть сервіс `db` і застосуйте міграції нижче в папці проєкту. Ці команди можна виконати повторно.

```powershell
Get-Content -Raw db/migrations/002_admin_auth.sql | docker compose exec -T db psql -v ON_ERROR_STOP=1 -U sadyba -d sadyba
Get-Content -Raw db/migrations/003_booking_numbers.sql | docker compose exec -T db psql -v ON_ERROR_STOP=1 -U sadyba -d sadyba
Get-Content -Raw db/migrations/004_telegram_connections.sql | docker compose exec -T db psql -v ON_ERROR_STOP=1 -U sadyba -d sadyba
Get-Content -Raw db/migrations/005_notification_claims.sql | docker compose exec -T db psql -v ON_ERROR_STOP=1 -U sadyba -d sadyba
Get-Content -Raw db/migrations/006_booking_revision.sql | docker compose exec -T db psql -v ON_ERROR_STOP=1 -U sadyba -d sadyba
Get-Content -Raw db/migrations/007_telegram_menu.sql | docker compose exec -T db psql -v ON_ERROR_STOP=1 -U sadyba -d sadyba
Get-Content -Raw db/migrations/008_telegram_booking_list.sql | docker compose exec -T db psql -v ON_ERROR_STOP=1 -U sadyba -d sadyba
Get-Content -Raw db/migrations/009_booking_availability_revision.sql | docker compose exec -T db psql -v ON_ERROR_STOP=1 -U sadyba -d sadyba
Get-Content -Raw db/migrations/010_telegram_subscribers.sql | docker compose exec -T db psql -v ON_ERROR_STOP=1 -U sadyba -d sadyba
```

Запустіть оновлений застосунок командою `docker compose up -d --build web` і відкрийте [адмінку](http://127.0.0.1:3001/admin). Зміна `ADMIN_PASSWORD` набуде чинності після `docker compose up -d web`. Власник увійде повторно з новим паролем.

### Живе оновлення календаря

Після підтвердження або скасування бронювання відкритий лендинг оновлює зайняті ночі. Сервер передає відвідувачам лише номер версії доступності, після чого календар запитує актуальні дати. Для прямого й сесійного підключення PostgreSQL зміна надходить через сповіщення бази. Для транзакційного підключення діє періодична перевірка версії. [Режими підключення Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres)

### Сповіщення Telegram

У серверному оточенні задайте `TELEGRAM_TOKEN_KEY` зі значенням із 64 випадкових hex-символів і `SITE_URL` із публічною адресою сайту для посилань у сповіщеннях. Для локального Docker ключ задають у `.env`. Повторно використовуйте той самий ключ під час розгортань середовища, щоб сервер міг розшифровувати збережений токен.

У «Налаштуваннях» введіть токен від BotFather і натисніть «Підключити бота». Щоб підписатися, відкрийте звичайний чат із ботом і натисніть «Почати» або надішліть `/start`. Команда `/stop` вимикає сповіщення й доступ до заявок у цьому чаті. [Налаштування](http://127.0.0.1:3001/admin/settings) · [Документація Telegram](https://core.telegram.org/bots)

Кожен підписник отримує в приватному чаті контакти гостя, дати, кількість ночей, статус і посилання на заявку. Для нової заявки доступні «Підтвердити» та «Відхилити». Якщо надсилання не вдалося, його можна повторити в адмінці для чатів, які ще не отримали сповіщення.

Постійна кнопка «Всі заявки» відкриває нові заявки у прив’язаному чаті. Повторне натискання оновлює те саме повідомлення і повертає список на першу сторінку. Коли список готовий, бот видаляє текстове повідомлення «Всі заявки» з чату. Список показує найновіші заявки першими й має кнопки для переходу між сторінками. Після підтвердження або відхилення заявка зникає зі списку нових.

Власник може скасувати підтверджене бронювання в адмінці. У Telegram це доступно підписникам у розділі «Підтверджені». Після підтвердження скасування запис отримує статус «Скасована», а ночі звільняються в календарі.

Docker Compose запускає один процес читання команд і натискань кнопок через `TELEGRAM_POLLING=1`. Якщо сайт працює на Vercel, цей процес можна запустити в окремому Docker-контейнері з тим самим `DATABASE_URL`, `TELEGRAM_TOKEN_KEY` і `SITE_URL`. Для одного бота має працювати один процес читання. [Telegram Bot API](https://core.telegram.org/bots/api#getupdates)

Перевірка коду в запущеному контейнері

```powershell
docker compose exec web npm run lint
docker compose exec web npm run typecheck
```

Збірка й запуск образу зі зібраним застосунком

Перед запуском застосуйте [міграції PostgreSQL](db/migrations) і задайте `DATABASE_URL`. Для входу власника передайте `ADMIN_LOGIN` і `ADMIN_PASSWORD` через серверне оточення під час запуску.

```powershell
docker build --target production -t sadyba-booking:production .
docker run --rm --publish 127.0.0.1:3002:3000 --env DATABASE_URL --env ADMIN_LOGIN --env ADMIN_PASSWORD --env TELEGRAM_TOKEN_KEY --env SITE_URL --env TELEGRAM_POLLING=1 sadyba-booking:production
```

Зупинка контейнера розробки

```powershell
docker compose down
```

## Документація

- [Технологічний стек](docs/stack.md) описує компоненти застосунку, межі доступу й розгортання.
- [Вимоги до першої версії](docs/requirements.md) описують лендинг, бронювання, адмінку, сповіщення та критерії приймання.
- [Деплой на тестовий VPS](docs/vps-deploy.md) описує налаштування GitHub Actions, технічної адреси й бази даних.

## Дизайн і матеріали

- [Затверджений макет лендингу v4](badioryi-olen-landing-v4.png) є основою для композиції, текстів, типографіки та кольорів.
- [Світлий логотип](logos/08-olen-svitlyi-prozoryi.png) використовуємо в шапці та футері на хвойно-зеленому тлі `#162820`. У цих зонах знак оленя розміщено ліворуч від назви.
- [Плаский логотип для світлого тла](logos/07-plaskyi-olen.png) є додатковим файлом айдентики.
- Затверджені тексти й контент макета спираються на матеріали [старого сайту садиби](http://www.olen.com.ua/).

## Порядок реалізації

1. Створити каркас Next.js і зібрати секції лендингу за макетом v4.
2. Підготувати міграції PostgreSQL і серверні операції для доступності та заявок.
3. З’єднати календар і форму із сервером, перевірити вибір дат та обробку конфліктів.
4. Додати вхід власника, список заявок і сповіщення Telegram.
5. Перевірити сценарії приймання, мобільне відображення та розгортання.
