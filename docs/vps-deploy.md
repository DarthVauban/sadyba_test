# Деплой на тестовий VPS

Workflow **VPS demo** перевіряє сайт після пушу в `main` і розгортає його на VPS через SSH, коли в GitHub задано адресу сервера. Його також можна запустити вручну з вкладки **Actions**. Доступні два режими запуску на VPS. У режимі `docker` сервер використовує Docker Engine і Compose v2 або новіший із підтримкою `up --wait`. У режимі `native` GitHub Actions збирає Next.js у Docker і передає готовий застосунок для запуску через Node.js і systemd.

## Налаштування GitHub

У **Settings → Secrets and variables → Actions** задайте змінні репозиторію.

| Змінна | Значення |
| --- | --- |
| `VPS_HOST` | IP або технічне ім’я VPS |
| `VPS_USER` | SSH-користувач, який запускає застосунок |
| `VPS_SSH_PORT` | SSH-порт, типово `22` |
| `VPS_RUNTIME` | `docker` за замовчуванням або `native` для запуску через systemd |

У тому самому розділі задайте секрети репозиторію.

| Секрет | Значення |
| --- | --- |
| `VPS_SSH_KEY` | Приватний ключ GitHub Actions. Відповідний публічний ключ має бути в `authorized_keys` користувача деплою |
| `VPS_KNOWN_HOSTS` | Запис `known_hosts` із попередньо перевіреним публічним ключем VPS |

## Конфігурація VPS з Docker

Створіть файл `~/.local/share/sadyba-test/.env` у домашній директорії користувача деплою і задайте йому права `600`. Підставте технічну адресу та згенеруйте окремі значення для секретів.

```dotenv
APP_PORT=3001
SITE_URL=http://demo.example:3001
DEMO_HTTP=1
POSTGRES_PASSWORD=
ADMIN_LOGIN=vlasnyk
ADMIN_PASSWORD=
TELEGRAM_TOKEN_KEY=
```

Для `POSTGRES_PASSWORD` і `TELEGRAM_TOKEN_KEY` можна використати два окремі результати `openssl rand -hex 32`. Зберігайте ключ Telegram між деплоями. Власник може прив’язати окремого тестового бота через «Налаштування» в адмінці. Якщо VPS має HTTPS, задайте його у `SITE_URL` і вимкніть `DEMO_HTTP`. У відкритому HTTP-демо використовуйте тестові контакти та окремий пароль.

За потреби відкрийте TCP-порт `APP_PORT` у мережевих правилах VPS. Після успішного деплою сайт доступний за `SITE_URL`, адмінка за `/admin`. Деплой застосовує нові SQL-міграції й запускає сайт з того самого коміту. PostgreSQL доступний у приватній мережі Compose і зберігає заявки в томі `sadyba-test_booking-data` між деплоями.

## Конфігурація VPS з systemd

Режим `native` використовує Node.js 24 і локальний PostgreSQL 17. Для користувача деплою увімкніть `loginctl enable-linger`. Його служба `sadyba-web.service` запускає `node server.js` у `~/.local/share/sadyba-test/current/app` і читає `~/.local/share/sadyba-test/.env` з `DATABASE_URL`, `ADMIN_LOGIN`, `ADMIN_PASSWORD`, `TELEGRAM_TOKEN_KEY`, `SITE_URL`, `TELEGRAM_POLLING=1`, `HOSTNAME=127.0.0.1` і `PORT=3001`. HTTPS-проксі передає запити до цього локального порту.

Задайте права `600` для `.env` і `.pgpass`. Для міграцій `.pgpass` має давати користувачу `sadyba` доступ до однойменної бази на `127.0.0.1:5432`. Під час переїзду перенесіть разом із базою той самий `TELEGRAM_TOKEN_KEY`. Запускайте лише один процес читання команд Telegram для поточного бота.
