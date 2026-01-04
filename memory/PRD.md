# Трекер показателей - PRD

## Оригинальное ТЗ
Веб-сервис для отслеживания показателей по двум направлениям:
1. **Трекер сфер жизни** - личный трекинг жизненных показателей
2. **Трекер бизнеса** - командный трекинг бизнес-метрик с формулами

## Архитектура

### Два кабинета (Workspaces)
- **Life Tracker**: Для личного использования, сферы жизни (Здоровье, Отношения, Карьера)
- **Business Tracker**: Для команд, несколько бизнесов, формулы, референсные значения

### Структура данных
```
User → Workspaces (life/business)
     ↓
Business (только для business workspace)
     ↓
Spheres (7 сфер по умолчанию для бизнеса)
     ↓
Indicators (ручной ввод или формула)
     ↓
History (автосохранение каждые 30 минут)
```

## Реализованные функции

### Итерация 5 (04.01.2026) - Бизнес-трекер 🎉

**Регистрация/Вход:**
- ✅ Выбор кабинетов при регистрации (life, business или оба)
- ✅ Анимация заголовка "Трекер сфер жизни" ↔ "Трекер бизнеса"
- ✅ Подсказка для восстановления пароля

**Бизнес-трекер:**
- ✅ Создание нескольких бизнесов
- ✅ Переключение между бизнесами (dropdown в header)
- ✅ 7 сфер по умолчанию: Маркетинг, Продажи, Исполнение/продукт, Поиск людей, Делегирование/управление, Финансы/бухгалтерия, Стратегическое планирование
- ✅ Вычисляемые показатели с формулами (например: Цена лида = Расходы / Лиды)
- ✅ Референсные значения с типом сравнения (больше=лучше, меньше=лучше)
- ✅ Добавление участников команды по логину
- ✅ Роли: Владелец / Участник

**История изменений:**
- ✅ Автосохранение каждые 30 минут (APScheduler)
- ✅ Ручное сохранение через кнопку
- ✅ Просмотр истории версий
- ✅ Восстановление из истории (с автоматическим сохранением текущего состояния)
- ✅ Хранение до 100 записей на workspace

**UI/UX:**
- ✅ Кнопка истории в header (иконка часов)
- ✅ Кнопка переключения на бизнес-трекер (иконка здания)
- ✅ Sheet для просмотра истории
- ✅ Иконка калькулятора для формульных показателей

### Итерация 4 - Улучшения по ТЗ:
- ✅ Кнопка "+" для ручного ввода числа всегда первая (синяя)
- ✅ Кнопки быстрого ввода БЕЗ символа "+"
- ✅ Адаптивное скрытие кнопок при длинных числах
- ✅ Настройки уведомлений Telegram: время и статусы
- ✅ Раздел "Поддержка" с контактами
- ✅ Модальное окно "Инструкция" с пульсирующей иконкой
- ✅ Переключение периодов: День/Неделя/Месяц/Квартал
- ✅ Гибкие периоды цели: год/квартал/месяц/неделя/свои дни
- ✅ Единицы измерения из списка или своё значение

## API Endpoints

### Auth
- `POST /api/auth/register` - с workspaces: ["life", "business"]
- `POST /api/auth/login`
- `GET /api/auth/me`
- `GET /api/auth/password-hint/{username}`
- `POST /api/auth/reset-password`
- `POST /api/auth/add-workspace`

### Businesses
- `GET /api/businesses` - все бизнесы пользователя
- `POST /api/businesses` - создание бизнеса
- `PUT /api/businesses/{id}` - обновление
- `DELETE /api/businesses/{id}` - удаление

### Business Members
- `GET /api/businesses/{id}/members` - участники
- `POST /api/businesses/{id}/members` - добавить участника
- `PUT /api/businesses/{id}/members/{member_id}` - обновить права
- `DELETE /api/businesses/{id}/members/{member_id}` - удалить

### Spheres
- `GET /api/spheres?workspace=life|business&business_id=...`
- `POST /api/spheres` - с workspace и business_id
- `PUT /api/spheres/{id}`
- `DELETE /api/spheres/{id}`

### Indicators
- `GET /api/indicators?workspace=life|business&business_id=...`
- `POST /api/indicators` - с input_type=manual|formula
- `PUT /api/indicators/{id}`
- `POST /api/indicators/{id}/quick-add`
- `DELETE /api/indicators/{id}`
- `POST /api/indicators/recalculate-formulas`

### History
- `GET /api/history?workspace=...&business_id=...`
- `POST /api/history/save?workspace=...&business_id=...`
- `POST /api/history/{id}/restore`

### Stats
- `GET /api/stats?workspace=...&period=day|week|month|quarter`

## Формулы показателей

```python
# Пример формулы для "Цена лида"
{
  "input_type": "formula",
  "formula": "{indicator_id_1} / {indicator_id_2}",
  "formula_indicators": ["indicator_id_1", "indicator_id_2"]
}

# Референсное значение для сравнения
{
  "reference_value": 500,
  "reference_type": "lower_better"  # Цена лида - чем меньше, тем лучше
}
```

## Расчёт статуса (светофор)

### Для целей (yearly_goal)
```
F = (accumulated / goal) / (days_passed / days_total)
🔵 blue:   F >= 1.2 (опережение)
🟢 green:  F >= 1.0 (в плане)
🟡 yellow: F >= 0.8 (небольшое отставание)
🔴 red:    F < 0.8  (критично)
```

### Для референсных значений
```
reference_type = "higher_better":
  - accumulated >= reference * 1.2 → blue
  - accumulated >= reference → green
  - accumulated >= reference * 0.8 → yellow
  - else → red

reference_type = "lower_better":
  - accumulated <= reference * 0.8 → blue
  - accumulated <= reference → green
  - accumulated <= reference * 1.2 → yellow
  - else → red
```

## Тестирование

- **Backend:** 22/23 тестов пройдено (96%)
- **Frontend:** 100% UI потоков работают
- **Тест файл:** `/app/tests/test_business_tracker.py`

## Prioritized Backlog

### P0 (Done)
- [x] Два кабинета: Life и Business
- [x] Бизнес-трекер с формулами
- [x] История изменений с автосохранением
- [x] Команды и роли

### P1 (Next)
- [ ] Права доступа для участников команды (view/edit_value/edit_settings на уровне показателей)
- [ ] Drag & Drop для сортировки сфер
- [ ] Улучшить UX ручного ввода (п.7 из ТЗ)

### P2 (Future)
- [ ] Уведомления для бизнес-трекера
- [ ] Export данных
- [ ] PWA/Service Worker
- [ ] Dark mode

## Tech Stack
- Backend: FastAPI, Motor, PyJWT, bcrypt, APScheduler, httpx
- Frontend: React 19, React Router 7, Tailwind CSS, Shadcn/UI
- Database: MongoDB
- Telegram Bot: @Progress_Pro_bot

## Credentials
- Test User: `bizuser` / `testpassword`
- API URL: `https://lifegoals-2.preview.emergentagent.com`
