# Life Sphere Tracker - PRD

## Оригинальное ТЗ
Веб-сервис "Трекер показателей по сферам жизни" (Web mobile-first) для личного использования. Позволяет:
- Настроить сферы жизни и показатели внутри них
- Задать годовые цели по каждому показателю
- Ежедневно быстро увеличивать накопленные значения "с начала года"
- Автоматически считать "успеваю/отстаю/опережаю" по логике светофора
- Вести рефлексию и решения по показателям
- Получать уведомления если есть красные показатели

## User Persona
- Один пользователь для личного трекинга
- Использует в основном с мобильного телефона
- Хочет быстро добавлять прогресс одним кликом
- Нуждается в визуальной индикации статуса показателей

## Core Requirements (Static)
### Обязательные функции:
1. ✅ Авторизация (JWT + логин/пароль)
2. ✅ Управление сферами (CRUD, сворачивание)
3. ✅ Управление показателями (CRUD, цель, единицы, шаги прибавления)
4. ✅ Быстрый ввод (+0.1, +0.5, +1 кнопки)
5. ✅ Ручной ввод значения
6. ✅ Расчет светофора (🟢 100-120%, 🟡 80-100%, 🔴 <80%, 🔵 >120%)
7. ✅ Расчет "сколько в день нужно"
8. ✅ Рефлексия и решения
9. ✅ Telegram уведомления (интеграция готова, нужен токен бота)

## Что реализовано (03.01.2026)

### Backend (FastAPI + MongoDB)
- `/api/auth/register` - регистрация с созданием шаблонных сфер
- `/api/auth/login` - авторизация с JWT (365 дней)
- `/api/auth/me` - текущий пользователь
- `/api/spheres` - CRUD сфер
- `/api/indicators` - CRUD показателей
- `/api/indicators/{id}/quick-add` - быстрое прибавление
- `/api/reflections` - CRUD рефлексий
- `/api/telegram/connect|disconnect|test` - Telegram интеграция
- `/api/stats` - статистика по светофору
- APScheduler для ежедневных уведомлений (9:00)

### Frontend (React + Tailwind + Shadcn)
- Страница входа/регистрации
- Дашборд с сферами и показателями
- Кнопки быстрого прибавления
- Панель рефлексии (Sheet)
- Страница настроек
- Mobile-first дизайн

### Формулы расчета
```
F = (B/D) / (days_passed/days_in_year)
Светофор:
- 🟢 green: 1.0 ≤ F ≤ 1.2
- 🟡 yellow: 0.8 ≤ F < 1.0
- 🔴 red: F < 0.8
- 🔵 blue: F > 1.2
```

## Prioritized Backlog

### P0 (Critical - Done)
- [x] Auth system
- [x] Spheres & Indicators CRUD
- [x] Quick add functionality
- [x] Traffic light calculation
- [x] Reflection system
- [x] Mobile-first UI

### P1 (Important - Ready)
- [ ] Telegram Bot Token configuration (требуется от пользователя)
- [ ] Drag & Drop reorder spheres/indicators

### P2 (Nice to have)
- [ ] Email уведомления
- [ ] Export данных
- [ ] Dark mode
- [ ] PWA/Service Worker для offline

## Next Tasks List
1. Подключить Telegram бота (пользователю нужно создать бота через @BotFather и вставить токен)
2. Добавить drag-and-drop для сортировки сфер и показателей
3. Добавить email уведомления (SendGrid/Resend)
4. Добавить голосовой ввод рефлексии

## Tech Stack
- Backend: FastAPI, Motor (async MongoDB), PyJWT, bcrypt, APScheduler, httpx
- Frontend: React 19, React Router 7, Tailwind CSS, Shadcn/UI, Axios, Sonner
- Database: MongoDB
