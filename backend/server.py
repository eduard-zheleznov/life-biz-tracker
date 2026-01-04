from fastapi import FastAPI, APIRouter, HTTPException, Depends, status, Request, BackgroundTasks
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Literal
import uuid
from datetime import datetime, timezone, timedelta
import jwt
import bcrypt
import httpx
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from contextlib import asynccontextmanager
import calendar

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# JWT settings
JWT_SECRET = os.environ.get('JWT_SECRET', 'super-secret-key-change-in-production')
JWT_ALGORITHM = "HS256"
JWT_EXPIRATION_DAYS = 365

# Telegram settings
TELEGRAM_TOKEN = os.environ.get('TELEGRAM_BOT_TOKEN', '')

# Security
security = HTTPBearer()

# Configure logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# Scheduler for notifications
scheduler = AsyncIOScheduler()

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup - add multiple notification jobs
    scheduler.add_job(check_and_send_notifications, 'cron', hour=9, minute=0, id='notify_9')
    scheduler.add_job(check_and_send_notifications, 'cron', hour=14, minute=0, id='notify_14')
    scheduler.add_job(check_and_send_notifications, 'cron', hour=20, minute=0, id='notify_20')
    scheduler.start()
    logger.info("Scheduler started")
    yield
    scheduler.shutdown()
    client.close()

app = FastAPI(lifespan=lifespan)
api_router = APIRouter(prefix="/api")


# ============ MODELS ============

class UserCreate(BaseModel):
    username: str
    password: str
    password_hint: Optional[str] = ""

class UserLogin(BaseModel):
    username: str
    password: str

class PasswordReset(BaseModel):
    username: str
    new_password: str
    password_hint: Optional[str] = ""

class UserResponse(BaseModel):
    id: str
    username: str
    telegram_chat_id: Optional[str] = None
    notification_settings: Optional[dict] = None
    seen_instructions: bool = False

class NotificationSettingsUpdate(BaseModel):
    enabled: bool = True
    times: List[str] = ["09:00"]  # List of times like ["09:00", "14:00", "20:00"]
    statuses: List[str] = ["red"]  # List of statuses: ["red", "yellow", "blue"]

class SphereCreate(BaseModel):
    name: str
    order: int = 0

class SphereUpdate(BaseModel):
    name: Optional[str] = None
    order: Optional[int] = None
    is_collapsed: Optional[bool] = None

class SphereResponse(BaseModel):
    id: str
    name: str
    order: int
    is_collapsed: bool = False
    user_id: str

class IndicatorCreate(BaseModel):
    name: str
    sphere_id: str
    note: Optional[str] = ""
    unit: Optional[str] = "Штуки"
    yearly_goal: float = 0
    goal_period: str = "year"  # year, quarter, month, week, or number of days
    goal_period_days: Optional[int] = None  # Custom days if goal_period is "custom"
    quick_steps: List[float] = [0.1, 0.5, 1, 5, 10]
    order: int = 0

class IndicatorUpdate(BaseModel):
    name: Optional[str] = None
    note: Optional[str] = None
    unit: Optional[str] = None
    yearly_goal: Optional[float] = None
    goal_period: Optional[str] = None
    goal_period_days: Optional[int] = None
    quick_steps: Optional[List[float]] = None
    accumulated_value: Optional[float] = None
    order: Optional[int] = None

class IndicatorResponse(BaseModel):
    id: str
    name: str
    sphere_id: str
    note: str
    unit: str
    yearly_goal: float
    goal_period: str = "year"
    goal_period_days: Optional[int] = None
    quick_steps: List[float]
    accumulated_value: float
    order: int
    user_id: str
    progress_ratio: float = 0
    status: str = "green"
    progress_text: str = "0% из 0%"
    daily_rate: float = 0

class QuickAddRequest(BaseModel):
    value: float

class ReflectionCreate(BaseModel):
    indicator_id: str
    text: str
    decision_made: bool = False

class ReflectionUpdate(BaseModel):
    text: Optional[str] = None
    decision_made: Optional[bool] = None

class ReflectionResponse(BaseModel):
    id: str
    indicator_id: str
    text: str
    decision_made: bool
    created_at: str
    user_id: str

class TelegramConnectRequest(BaseModel):
    chat_id: str

class ReorderRequest(BaseModel):
    items: List[dict]


# ============ AUTH HELPERS ============

def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()

def verify_password(password: str, hashed: str) -> bool:
    return bcrypt.checkpw(password.encode(), hashed.encode())

def create_token(user_id: str) -> str:
    exp = datetime.now(timezone.utc) + timedelta(days=JWT_EXPIRATION_DAYS)
    return jwt.encode({"user_id": user_id, "exp": exp}, JWT_SECRET, algorithm=JWT_ALGORITHM)

async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)):
    try:
        payload = jwt.decode(credentials.credentials, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        user_id = payload.get("user_id")
        user = await db.users.find_one({"id": user_id}, {"_id": 0})
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
        return user
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")


# ============ PERIOD CALCULATION HELPERS ============

def get_period_info(goal_period: str, goal_period_days: Optional[int] = None):
    """Calculate days passed and total days for a given period"""
    now = datetime.now(timezone.utc)
    
    if goal_period == "year":
        start_of_year = datetime(now.year, 1, 1, tzinfo=timezone.utc)
        days_passed = (now - start_of_year).days + 1
        days_total = 366 if calendar.isleap(now.year) else 365
    elif goal_period == "quarter":
        quarter = (now.month - 1) // 3
        quarter_start_month = quarter * 3 + 1
        start_of_quarter = datetime(now.year, quarter_start_month, 1, tzinfo=timezone.utc)
        if quarter == 3:
            end_of_quarter = datetime(now.year + 1, 1, 1, tzinfo=timezone.utc)
        else:
            end_of_quarter = datetime(now.year, quarter_start_month + 3, 1, tzinfo=timezone.utc)
        days_passed = (now - start_of_quarter).days + 1
        days_total = (end_of_quarter - start_of_quarter).days
    elif goal_period == "month":
        start_of_month = datetime(now.year, now.month, 1, tzinfo=timezone.utc)
        days_passed = now.day
        days_total = calendar.monthrange(now.year, now.month)[1]
    elif goal_period == "week":
        days_passed = now.weekday() + 1
        days_total = 7
    elif goal_period == "custom" and goal_period_days:
        # Custom period - assume started from beginning of year for simplicity
        start_of_year = datetime(now.year, 1, 1, tzinfo=timezone.utc)
        days_from_year_start = (now - start_of_year).days + 1
        days_passed = days_from_year_start % goal_period_days
        if days_passed == 0:
            days_passed = goal_period_days
        days_total = goal_period_days
    else:
        # Default to year
        start_of_year = datetime(now.year, 1, 1, tzinfo=timezone.utc)
        days_passed = (now - start_of_year).days + 1
        days_total = 366 if calendar.isleap(now.year) else 365
    
    return days_passed, days_total

def get_days_passed() -> int:
    now = datetime.now(timezone.utc)
    start_of_year = datetime(now.year, 1, 1, tzinfo=timezone.utc)
    return (now - start_of_year).days + 1

def get_days_in_year() -> int:
    now = datetime.now(timezone.utc)
    return 366 if calendar.isleap(now.year) else 365

def calculate_indicator_stats(indicator: dict) -> dict:
    B = indicator.get("accumulated_value", 0)
    D = indicator.get("yearly_goal", 0)
    goal_period = indicator.get("goal_period", "year")
    goal_period_days = indicator.get("goal_period_days")
    
    days_passed, days_total = get_period_info(goal_period, goal_period_days)
    
    # Progress ratio F = (B/D) / (days_passed/days_total)
    if D == 0 or days_passed == 0:
        F = 0
    else:
        F = (B / D) / (days_passed / days_total)
    
    # Status based on F
    if F >= 1.2:
        status = "blue"
    elif F >= 1.0:
        status = "green"
    elif F >= 0.8:
        status = "yellow"
    else:
        status = "red"
    
    # Progress text "X% из Y%"
    if D > 0:
        X = round((B / D) * 100)
    else:
        X = 0
    Y = round((days_passed / days_total) * 100)
    progress_text = f"{X}% из {Y}%"
    
    # Daily rate calculation with improved logic
    days_remaining = days_total - days_passed
    if days_remaining > 0 and D > 0:
        base = (D - B) / days_remaining
        if F >= 1.2:
            daily_rate = 0
        elif F >= 1.1:
            daily_rate = max(0, base * 0.5)
        elif F >= 1.0:
            daily_rate = max(0, base * 0.75)
        elif F >= 0.9:
            daily_rate = max(0, base)
        elif F >= 0.7:
            daily_rate = base * 1.2
        else:
            daily_rate = base * 1.5
        daily_rate = round(daily_rate, 1)
    else:
        daily_rate = 0
    
    return {
        **indicator,
        "progress_ratio": round(F, 3),
        "status": status,
        "progress_text": progress_text,
        "daily_rate": daily_rate
    }


# ============ AUTH ROUTES ============

@api_router.post("/auth/register", response_model=dict)
async def register(data: UserCreate):
    existing = await db.users.find_one({"username": data.username})
    if existing:
        raise HTTPException(status_code=400, detail="Username already exists")
    
    user_id = str(uuid.uuid4())
    user = {
        "id": user_id,
        "username": data.username,
        "password_hash": hash_password(data.password),
        "password_hint": data.password_hint or "",
        "telegram_chat_id": None,
        "notification_settings": {
            "enabled": True,
            "times": ["09:00"],
            "statuses": ["red"]
        },
        "seen_instructions": False,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.users.insert_one(user)
    
    # Create default spheres
    default_spheres = ["Сфера 1", "Сфера 2", "Сфера 3"]
    for i, name in enumerate(default_spheres):
        sphere_id = str(uuid.uuid4())
        sphere = {
            "id": sphere_id,
            "name": name,
            "order": i,
            "is_collapsed": False,
            "user_id": user_id
        }
        await db.spheres.insert_one(sphere)
        
        for j in range(3):
            indicator = {
                "id": str(uuid.uuid4()),
                "name": f"Показатель {j+1}",
                "sphere_id": sphere_id,
                "note": "",
                "unit": "Штуки",
                "yearly_goal": 100,
                "goal_period": "year",
                "goal_period_days": None,
                "quick_steps": [0.1, 0.5, 1, 5, 10],
                "accumulated_value": 0,
                "order": j,
                "user_id": user_id
            }
            await db.indicators.insert_one(indicator)
    
    token = create_token(user_id)
    return {"token": token, "user": {"id": user_id, "username": data.username, "seen_instructions": False}}

@api_router.post("/auth/login", response_model=dict)
async def login(data: UserLogin):
    user = await db.users.find_one({"username": data.username})
    if not user or not verify_password(data.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    
    token = create_token(user["id"])
    return {
        "token": token, 
        "user": {
            "id": user["id"], 
            "username": user["username"], 
            "telegram_chat_id": user.get("telegram_chat_id"),
            "notification_settings": user.get("notification_settings"),
            "seen_instructions": user.get("seen_instructions", False)
        }
    }

@api_router.get("/auth/me", response_model=UserResponse)
async def get_me(user: dict = Depends(get_current_user)):
    return {
        "id": user["id"], 
        "username": user["username"], 
        "telegram_chat_id": user.get("telegram_chat_id"),
        "notification_settings": user.get("notification_settings"),
        "seen_instructions": user.get("seen_instructions", False)
    }

@api_router.get("/auth/password-hint/{username}")
async def get_password_hint(username: str):
    user = await db.users.find_one({"username": username})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return {"hint": user.get("password_hint", "")}

@api_router.post("/auth/reset-password")
async def reset_password(data: PasswordReset):
    user = await db.users.find_one({"username": data.username})
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    await db.users.update_one(
        {"username": data.username},
        {"$set": {
            "password_hash": hash_password(data.new_password),
            "password_hint": data.password_hint or ""
        }}
    )
    return {"message": "Password reset successful"}

@api_router.post("/auth/mark-instructions-seen")
async def mark_instructions_seen(user: dict = Depends(get_current_user)):
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {"seen_instructions": True}}
    )
    return {"message": "Instructions marked as seen"}


# ============ NOTIFICATION SETTINGS ============

@api_router.put("/notification-settings")
async def update_notification_settings(data: NotificationSettingsUpdate, user: dict = Depends(get_current_user)):
    settings = {
        "enabled": data.enabled,
        "times": data.times,
        "statuses": data.statuses
    }
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {"notification_settings": settings}}
    )
    return {"message": "Settings updated", "notification_settings": settings}

@api_router.get("/notification-settings")
async def get_notification_settings(user: dict = Depends(get_current_user)):
    return user.get("notification_settings", {"enabled": True, "times": ["09:00"], "statuses": ["red"]})


# ============ SPHERES ROUTES ============

@api_router.get("/spheres", response_model=List[SphereResponse])
async def get_spheres(user: dict = Depends(get_current_user)):
    spheres = await db.spheres.find({"user_id": user["id"]}, {"_id": 0}).sort("order", 1).to_list(100)
    return spheres

@api_router.post("/spheres", response_model=SphereResponse)
async def create_sphere(data: SphereCreate, user: dict = Depends(get_current_user)):
    sphere_id = str(uuid.uuid4())
    sphere = {
        "id": sphere_id,
        "name": data.name,
        "order": data.order,
        "is_collapsed": False,
        "user_id": user["id"]
    }
    await db.spheres.insert_one(sphere)
    return sphere

@api_router.put("/spheres/{sphere_id}", response_model=SphereResponse)
async def update_sphere(sphere_id: str, data: SphereUpdate, user: dict = Depends(get_current_user)):
    update_data = {k: v for k, v in data.model_dump().items() if v is not None}
    if not update_data:
        raise HTTPException(status_code=400, detail="No data to update")
    
    result = await db.spheres.update_one(
        {"id": sphere_id, "user_id": user["id"]},
        {"$set": update_data}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Sphere not found")
    
    sphere = await db.spheres.find_one({"id": sphere_id}, {"_id": 0})
    return sphere

@api_router.delete("/spheres/{sphere_id}")
async def delete_sphere(sphere_id: str, user: dict = Depends(get_current_user)):
    result = await db.spheres.delete_one({"id": sphere_id, "user_id": user["id"]})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Sphere not found")
    
    await db.indicators.delete_many({"sphere_id": sphere_id})
    await db.reflections.delete_many({"sphere_id": sphere_id})
    
    return {"message": "Sphere deleted"}

@api_router.post("/spheres/reorder")
async def reorder_spheres(data: ReorderRequest, user: dict = Depends(get_current_user)):
    for item in data.items:
        await db.spheres.update_one(
            {"id": item["id"], "user_id": user["id"]},
            {"$set": {"order": item["order"]}}
        )
    return {"message": "Reordered"}


# ============ INDICATORS ROUTES ============

@api_router.get("/indicators", response_model=List[IndicatorResponse])
async def get_indicators(user: dict = Depends(get_current_user)):
    indicators = await db.indicators.find({"user_id": user["id"]}, {"_id": 0}).sort("order", 1).to_list(1000)
    return [calculate_indicator_stats(ind) for ind in indicators]

@api_router.get("/indicators/{indicator_id}", response_model=IndicatorResponse)
async def get_indicator(indicator_id: str, user: dict = Depends(get_current_user)):
    indicator = await db.indicators.find_one({"id": indicator_id, "user_id": user["id"]}, {"_id": 0})
    if not indicator:
        raise HTTPException(status_code=404, detail="Indicator not found")
    return calculate_indicator_stats(indicator)

@api_router.post("/indicators", response_model=IndicatorResponse)
async def create_indicator(data: IndicatorCreate, user: dict = Depends(get_current_user)):
    sphere = await db.spheres.find_one({"id": data.sphere_id, "user_id": user["id"]})
    if not sphere:
        raise HTTPException(status_code=404, detail="Sphere not found")
    
    indicator_id = str(uuid.uuid4())
    indicator = {
        "id": indicator_id,
        "name": data.name,
        "sphere_id": data.sphere_id,
        "note": data.note or "",
        "unit": data.unit or "Штуки",
        "yearly_goal": data.yearly_goal,
        "goal_period": data.goal_period,
        "goal_period_days": data.goal_period_days,
        "quick_steps": data.quick_steps,
        "accumulated_value": 0,
        "order": data.order,
        "user_id": user["id"]
    }
    await db.indicators.insert_one(indicator)
    return calculate_indicator_stats(indicator)

@api_router.put("/indicators/{indicator_id}", response_model=IndicatorResponse)
async def update_indicator(indicator_id: str, data: IndicatorUpdate, user: dict = Depends(get_current_user)):
    update_data = {k: v for k, v in data.model_dump().items() if v is not None}
    if not update_data:
        raise HTTPException(status_code=400, detail="No data to update")
    
    result = await db.indicators.update_one(
        {"id": indicator_id, "user_id": user["id"]},
        {"$set": update_data}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Indicator not found")
    
    indicator = await db.indicators.find_one({"id": indicator_id}, {"_id": 0})
    return calculate_indicator_stats(indicator)

@api_router.post("/indicators/{indicator_id}/quick-add", response_model=IndicatorResponse)
async def quick_add(indicator_id: str, data: QuickAddRequest, user: dict = Depends(get_current_user)):
    indicator = await db.indicators.find_one({"id": indicator_id, "user_id": user["id"]})
    if not indicator:
        raise HTTPException(status_code=404, detail="Indicator not found")
    
    new_value = indicator.get("accumulated_value", 0) + data.value
    await db.indicators.update_one(
        {"id": indicator_id},
        {"$set": {"accumulated_value": new_value}}
    )
    
    indicator["accumulated_value"] = new_value
    return calculate_indicator_stats(indicator)

@api_router.delete("/indicators/{indicator_id}")
async def delete_indicator(indicator_id: str, user: dict = Depends(get_current_user)):
    result = await db.indicators.delete_one({"id": indicator_id, "user_id": user["id"]})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Indicator not found")
    
    await db.reflections.delete_many({"indicator_id": indicator_id})
    
    return {"message": "Indicator deleted"}

@api_router.post("/indicators/reorder")
async def reorder_indicators(data: ReorderRequest, user: dict = Depends(get_current_user)):
    for item in data.items:
        await db.indicators.update_one(
            {"id": item["id"], "user_id": user["id"]},
            {"$set": {"order": item["order"]}}
        )
    return {"message": "Reordered"}


# ============ REFLECTIONS ROUTES ============

@api_router.get("/reflections", response_model=List[ReflectionResponse])
async def get_reflections(indicator_id: Optional[str] = None, user: dict = Depends(get_current_user)):
    query = {"user_id": user["id"]}
    if indicator_id:
        query["indicator_id"] = indicator_id
    reflections = await db.reflections.find(query, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return reflections

@api_router.post("/reflections", response_model=ReflectionResponse)
async def create_reflection(data: ReflectionCreate, user: dict = Depends(get_current_user)):
    indicator = await db.indicators.find_one({"id": data.indicator_id, "user_id": user["id"]})
    if not indicator:
        raise HTTPException(status_code=404, detail="Indicator not found")
    
    reflection_id = str(uuid.uuid4())
    reflection = {
        "id": reflection_id,
        "indicator_id": data.indicator_id,
        "text": data.text,
        "decision_made": data.decision_made,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "user_id": user["id"]
    }
    await db.reflections.insert_one(reflection)
    return reflection

@api_router.put("/reflections/{reflection_id}", response_model=ReflectionResponse)
async def update_reflection(reflection_id: str, data: ReflectionUpdate, user: dict = Depends(get_current_user)):
    update_data = {k: v for k, v in data.model_dump().items() if v is not None}
    if not update_data:
        raise HTTPException(status_code=400, detail="No data to update")
    
    result = await db.reflections.update_one(
        {"id": reflection_id, "user_id": user["id"]},
        {"$set": update_data}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Reflection not found")
    
    reflection = await db.reflections.find_one({"id": reflection_id}, {"_id": 0})
    return reflection

@api_router.delete("/reflections/{reflection_id}")
async def delete_reflection(reflection_id: str, user: dict = Depends(get_current_user)):
    result = await db.reflections.delete_one({"id": reflection_id, "user_id": user["id"]})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Reflection not found")
    return {"message": "Reflection deleted"}


# ============ TELEGRAM ROUTES ============

@api_router.post("/telegram/connect")
async def connect_telegram(data: TelegramConnectRequest, user: dict = Depends(get_current_user)):
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {"telegram_chat_id": data.chat_id}}
    )
    return {"message": "Telegram connected", "chat_id": data.chat_id}

@api_router.delete("/telegram/disconnect")
async def disconnect_telegram(user: dict = Depends(get_current_user)):
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {"telegram_chat_id": None}}
    )
    return {"message": "Telegram disconnected"}

@api_router.post("/telegram/webhook")
async def telegram_webhook(request: Request):
    try:
        data = await request.json()
        message = data.get("message", {})
        chat_id = str(message.get("chat", {}).get("id", ""))
        text = message.get("text", "")
        
        if text == "/start":
            await send_telegram_message(
                chat_id,
                f"Привет! Ваш Chat ID: {chat_id}\n\nСкопируйте этот ID и вставьте его в настройках трекера для подключения уведомлений."
            )
        
        return {"ok": True}
    except Exception as e:
        logger.error(f"Telegram webhook error: {e}")
        return {"ok": False}

@api_router.post("/telegram/test")
async def test_telegram(user: dict = Depends(get_current_user)):
    chat_id = user.get("telegram_chat_id")
    if not chat_id:
        raise HTTPException(status_code=400, detail="Telegram not connected")
    
    await send_telegram_message(chat_id, "✅ Тестовое уведомление от Трекера сфер жизни!")
    return {"message": "Test notification sent"}


# ============ NOTIFICATION HELPERS ============

async def send_telegram_message(chat_id: str, text: str):
    if not TELEGRAM_TOKEN:
        logger.warning("Telegram token not configured")
        return False
    
    try:
        url = f"https://api.telegram.org/bot{TELEGRAM_TOKEN}/sendMessage"
        async with httpx.AsyncClient() as client:
            response = await client.post(url, json={
                "chat_id": chat_id,
                "text": text,
                "parse_mode": "HTML"
            })
            return response.status_code == 200
    except Exception as e:
        logger.error(f"Failed to send Telegram message: {e}")
        return False

async def check_and_send_notifications():
    """Check for indicators matching user's notification settings and send notifications"""
    logger.info("Running notification check...")
    
    current_hour = datetime.now(timezone.utc).hour
    current_time = f"{current_hour:02d}:00"
    
    users = await db.users.find({"telegram_chat_id": {"$ne": None}}, {"_id": 0}).to_list(1000)
    
    for user in users:
        settings = user.get("notification_settings", {"enabled": True, "times": ["09:00"], "statuses": ["red"]})
        
        if not settings.get("enabled", True):
            continue
            
        # Check if current time matches any notification time
        notify_times = settings.get("times", ["09:00"])
        if current_time not in notify_times:
            continue
        
        # Get statuses to notify about
        notify_statuses = settings.get("statuses", ["red"])
        
        # Get user's indicators
        indicators = await db.indicators.find({"user_id": user["id"]}, {"_id": 0}).to_list(1000)
        
        # Calculate stats and find matching indicators
        matching_indicators = {}
        for ind in indicators:
            stats = calculate_indicator_stats(ind)
            if stats["status"] in notify_statuses:
                if stats["status"] not in matching_indicators:
                    matching_indicators[stats["status"]] = []
                matching_indicators[stats["status"]].append(stats)
        
        if matching_indicators:
            # Get sphere names for context
            all_sphere_ids = set()
            for status_inds in matching_indicators.values():
                for ind in status_inds:
                    all_sphere_ids.add(ind["sphere_id"])
            
            spheres = await db.spheres.find({"id": {"$in": list(all_sphere_ids)}}, {"_id": 0}).to_list(100)
            sphere_map = {s["id"]: s["name"] for s in spheres}
            
            # Build message
            status_emoji = {"red": "🔴", "yellow": "🟡", "blue": "🔵"}
            status_names = {"red": "Критично", "yellow": "Внимание", "blue": "Выше нормы"}
            
            message = "<b>📊 Уведомление от Трекера</b>\n\n"
            
            for status, inds in matching_indicators.items():
                emoji = status_emoji.get(status, "⚪")
                name = status_names.get(status, status)
                message += f"{emoji} <b>{name}</b> ({len(inds)}):\n"
                for ind in inds[:5]:  # Limit to 5 per status
                    sphere_name = sphere_map.get(ind["sphere_id"], "")
                    message += f"  • {ind['name']} ({sphere_name})\n"
                    message += f"    {ind['progress_text']}\n"
                if len(inds) > 5:
                    message += f"  ... и ещё {len(inds) - 5}\n"
                message += "\n"
            
            message += "Сделай рефлексию, прими меры! 💪"
            
            await send_telegram_message(user["telegram_chat_id"], message)
            logger.info(f"Sent notification to user {user['id']}")


# ============ STATS ROUTE ============

@api_router.get("/stats")
async def get_stats(user: dict = Depends(get_current_user), period: str = "day"):
    indicators = await db.indicators.find({"user_id": user["id"]}, {"_id": 0}).to_list(1000)
    
    stats_list = [calculate_indicator_stats(ind) for ind in indicators]
    
    total = len(stats_list)
    green = sum(1 for s in stats_list if s["status"] == "green")
    yellow = sum(1 for s in stats_list if s["status"] == "yellow")
    red = sum(1 for s in stats_list if s["status"] == "red")
    blue = sum(1 for s in stats_list if s["status"] == "blue")
    
    avg_progress = sum(s["progress_ratio"] for s in stats_list) / total if total > 0 else 0
    
    # Calculate period info based on selected period
    now = datetime.now(timezone.utc)
    if period == "week":
        period_passed = now.weekday() + 1
        period_total = 7
    elif period == "month":
        period_passed = now.day
        period_total = calendar.monthrange(now.year, now.month)[1]
    elif period == "quarter":
        quarter = (now.month - 1) // 3
        quarter_start_month = quarter * 3 + 1
        start_of_quarter = datetime(now.year, quarter_start_month, 1, tzinfo=timezone.utc)
        if quarter == 3:
            end_of_quarter = datetime(now.year + 1, 1, 1, tzinfo=timezone.utc)
        else:
            end_of_quarter = datetime(now.year, quarter_start_month + 3, 1, tzinfo=timezone.utc)
        period_passed = (now - start_of_quarter).days + 1
        period_total = (end_of_quarter - start_of_quarter).days
    else:  # day (year view)
        period_passed = get_days_passed()
        period_total = get_days_in_year()
    
    return {
        "total": total,
        "green": green,
        "yellow": yellow,
        "red": red,
        "blue": blue,
        "average_progress": round(avg_progress, 2),
        "period_passed": period_passed,
        "period_total": period_total,
        "period": period
    }


# Root endpoint
@api_router.get("/")
async def root():
    return {"message": "Трекер сфер жизни API", "status": "ok"}

# Include router and configure CORS
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)
