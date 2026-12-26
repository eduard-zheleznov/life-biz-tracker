# Production Deployment

В проекте есть два готовых варианта развёртывания:

- `compose.yaml` для Docker-сценария
- `deploy/caddy/Caddyfile.host` + `deploy/systemd/life-biz-tracker-backend.service` для лёгкого host-based сценария

Для небольшого VPS на `1 GB RAM` лучший вариант обычно host-based.

## Docker-сценарий

Один HTTPS-домен, где:

- `web` раздаёт React PWA и принимает TLS
- `backend` обслуживает FastAPI API
- `mongo` хранит данные приложения

## Что уже настроено

- `compose.yaml` поднимает весь стек в Docker
- `deploy/Caddyfile` автоматически получает TLS-сертификат и проксирует `/api/*`
- фронтенд использует same-origin API, поэтому отдельный публичный backend URL не нужен
- PWA рассчитано на домен `147.45.157.76.sslip.io` по умолчанию
- внешний порт `80` не используется, чтобы не конфликтовать с уже работающими сервисами на сервере; приложение публикуется сразу на `443`

## Быстрый запуск

1. Создать `.env` из `.env.example`
2. Задать сильный `JWT_SECRET`
3. Запустить:

```bash
docker compose up -d --build
```

## После запуска

- сайт: `https://147.45.157.76.sslip.io`
- API health: `https://147.45.157.76.sslip.io/api/health`

## Примечания

- Для installable PWA нужен HTTPS. Поэтому используется домен `sslip.io`, который уже указывает на IP сервера.
- Если появится собственный домен, достаточно заменить `APP_DOMAIN` и перезапустить стек.
- Для VPS с малым объёмом памяти можно использовать host-based шаблоны из `deploy/systemd` и `deploy/caddy`.
