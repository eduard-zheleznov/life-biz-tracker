from fastapi import FastAPI, APIRouter, HTTPException, Depends, status, Request, BackgroundTasks
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional
import uuid
from datetime import datetime, timezone, timedelta
import jwt
import bcrypt
import httpx
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from contextlib import asynccontextmanager

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# JWT settings
JWT_SECRET = os.environ.get('JWT_SECRET', 'super-secret-key-change-in-production')
JWT_ALGORITHM = "HS256"
JWT_EXPIRATION_DAYS = 365  # Long session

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
    # Startup
    scheduler.add_job(send_daily_notifications, 'cron', hour=9, minute=0)
    scheduler.start()
    logger.info("Scheduler started")
    yield
    # Shutdown
    scheduler.shutdown()
    client.close()

app = FastAPI(lifespan=lifespan)
api_router = APIRouter(prefix="/api")


# ============ MODELS ============

class UserCreate(BaseModel):
    username: str
    password: str

class UserLogin(BaseModel):
    username: str
    password: str

class UserResponse(BaseModel):
    id: str
    username: str
    telegram_chat_id: Optional[str] = None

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
    unit: Optional[str] = ""
    yearly_goal: float = 0
    quick_steps: List[float] = [0.1, 0.5, 1]
    order: int = 0

class IndicatorUpdate(BaseModel):
    name: Optional[str] = None
    note: Optional[str] = None
    unit: Optional[str] = None
    yearly_goal: Optional[float] = None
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
    quick_steps: List[float]
    accumulated_value: float
    order: int
    user_id: str
    # Calculated fields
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
    items: List[dict]  # [{id: str, order: int}]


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


# ============ CALCULATION HELPERS ============

def get_days_passed() -> int:
    now = datetime.now(timezone.utc)
    start_of_year = datetime(now.year, 1, 1, tzinfo=timezone.utc)
    return (now - start_of_year).days + 1

def get_days_in_year() -> int:
    now = datetime.now(timezone.utc)
    return 366 if (now.year % 4 == 0 and (now.year % 100 != 0 or now.year % 400 == 0)) else 365

def calculate_indicator_stats(indicator: dict) -> dict:
    B = indicator.get("accumulated_value", 0)
    D = indicator.get("yearly_goal", 0)
    days_passed = get_days_passed()
    days_in_year = get_days_in_year()
    
    # Progress ratio F = (B/D) / (days_passed/days_in_year)
    if D == 0 or days_passed == 0:
        F = 0
    else:
        F = (B / D) / (days_passed / days_in_year)
    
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
    Y = round((days_passed / days_in_year) * 100)
    progress_text = f"{X}% из {Y}%"
    
    # Daily rate calculation with improved logic for ahead scenarios
    days_remaining = days_in_year - days_passed
    if days_remaining > 0 and D > 0:
        base = (D - B) / days_remaining
        if F >= 1.2:
            # 20%+ ahead - no need to do anything today
            daily_rate = 0
        elif F >= 1.1:
            # 10-20% ahead - reduce by 50%
            daily_rate = max(0, base * 0.5)
        elif F >= 1.0:
            # 0-10% ahead - reduce by 25%
            daily_rate = max(0, base * 0.75)
        elif F >= 0.9:
            # Slightly behind - normal rate
            daily_rate = max(0, base)
        elif F >= 0.7:
            # Behind - increase by 20%
            daily_rate = base * 1.2
        else:
            # Significantly behind - increase by 50%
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
        "telegram_chat_id": None,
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
        
        # Create default indicators for each sphere (3 per sphere)
        for j in range(3):
            indicator = {
                "id": str(uuid.uuid4()),
                "name": f"Показатель {j+1}",
                "sphere_id": sphere_id,
                "note": "",
                "unit": "шт",
                "yearly_goal": 100,
                "quick_steps": [0.1, 0.5, 1, 5],
                "accumulated_value": 0,
                "order": j,
                "user_id": user_id
            }
            await db.indicators.insert_one(indicator)
    
    token = create_token(user_id)
    return {"token": token, "user": {"id": user_id, "username": data.username}}

@api_router.post("/auth/login", response_model=dict)
async def login(data: UserLogin):
    user = await db.users.find_one({"username": data.username})
    if not user or not verify_password(data.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    
    token = create_token(user["id"])
    return {"token": token, "user": {"id": user["id"], "username": user["username"], "telegram_chat_id": user.get("telegram_chat_id")}}

@api_router.get("/auth/me", response_model=UserResponse)
async def get_me(user: dict = Depends(get_current_user)):
    return {"id": user["id"], "username": user["username"], "telegram_chat_id": user.get("telegram_chat_id")}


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
    
    # Delete all indicators in this sphere
    await db.indicators.delete_many({"sphere_id": sphere_id})
    # Delete all reflections for those indicators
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
    # Verify sphere exists
    sphere = await db.spheres.find_one({"id": data.sphere_id, "user_id": user["id"]})
    if not sphere:
        raise HTTPException(status_code=404, detail="Sphere not found")
    
    indicator_id = str(uuid.uuid4())
    indicator = {
        "id": indicator_id,
        "name": data.name,
        "sphere_id": data.sphere_id,
        "note": data.note or "",
        "unit": data.unit or "",
        "yearly_goal": data.yearly_goal,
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
    
    # Delete all reflections for this indicator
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
    # Verify indicator exists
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
    """Handle incoming Telegram messages"""
    try:
        data = await request.json()
        message = data.get("message", {})
        chat_id = str(message.get("chat", {}).get("id", ""))
        text = message.get("text", "")
        
        if text == "/start":
            # Send welcome message with instructions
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
    """Send test notification"""
    chat_id = user.get("telegram_chat_id")
    if not chat_id:
        raise HTTPException(status_code=400, detail="Telegram not connected")
    
    await send_telegram_message(chat_id, "Тестовое уведомление от Life Sphere Tracker!")
    return {"message": "Test notification sent"}


# ============ NOTIFICATION HELPERS ============

async def send_telegram_message(chat_id: str, text: str):
    """Send message via Telegram Bot API"""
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

async def send_daily_notifications():
    """Check for red indicators and send notifications"""
    logger.info("Running daily notification check...")
    
    # Get all users with Telegram connected
    users = await db.users.find({"telegram_chat_id": {"$ne": None}}, {"_id": 0}).to_list(1000)
    
    for user in users:
        # Get user's indicators
        indicators = await db.indicators.find({"user_id": user["id"]}, {"_id": 0}).to_list(1000)
        
        # Calculate stats and find red ones
        red_indicators = []
        for ind in indicators:
            stats = calculate_indicator_stats(ind)
            if stats["status"] == "red":
                red_indicators.append(stats)
        
        if red_indicators:
            # Get sphere names for context
            sphere_ids = list(set(ind["sphere_id"] for ind in red_indicators))
            spheres = await db.spheres.find({"id": {"$in": sphere_ids}}, {"_id": 0}).to_list(100)
            sphere_map = {s["id"]: s["name"] for s in spheres}
            
            # Build message
            message = "🔴 <b>Красные показатели в трекере</b>\n\n"
            message += "Сделай рефлексию, прими меры!\n\n"
            
            for ind in red_indicators:
                sphere_name = sphere_map.get(ind["sphere_id"], "")
                message += f"• <b>{ind['name']}</b> ({sphere_name})\n"
                message += f"  {ind['progress_text']}\n\n"
            
            await send_telegram_message(user["telegram_chat_id"], message)
            logger.info(f"Sent notification to user {user['id']}")


# ============ STATS ROUTE ============

@api_router.get("/stats")
async def get_stats(user: dict = Depends(get_current_user)):
    """Get overall statistics"""
    indicators = await db.indicators.find({"user_id": user["id"]}, {"_id": 0}).to_list(1000)
    
    stats_list = [calculate_indicator_stats(ind) for ind in indicators]
    
    total = len(stats_list)
    green = sum(1 for s in stats_list if s["status"] == "green")
    yellow = sum(1 for s in stats_list if s["status"] == "yellow")
    red = sum(1 for s in stats_list if s["status"] == "red")
    blue = sum(1 for s in stats_list if s["status"] == "blue")
    
    # Calculate average progress
    avg_progress = sum(s["progress_ratio"] for s in stats_list) / total if total > 0 else 0
    
    return {
        "total": total,
        "green": green,
        "yellow": yellow,
        "red": red,
        "blue": blue,
        "average_progress": round(avg_progress, 2),
        "days_passed": get_days_passed(),
        "days_in_year": get_days_in_year()
    }


# Root endpoint
@api_router.get("/")
async def root():
    return {"message": "Life Sphere Tracker API", "status": "ok"}

# Include router and configure CORS
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)
