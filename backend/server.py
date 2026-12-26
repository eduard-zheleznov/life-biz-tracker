from fastapi import FastAPI, APIRouter, HTTPException, Depends, status, Request, BackgroundTasks
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, field_validator
from typing import List, Optional, Dict, Any, Literal
import uuid
from datetime import date, datetime, timezone, timedelta
import jwt
import bcrypt
import httpx
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from contextlib import asynccontextmanager
import calendar
import onlyday
from html import escape
import re
import json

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
cors_origins = [origin.strip() for origin in os.environ.get('CORS_ORIGINS', 'http://localhost:3000').split(',') if origin.strip()]
allow_all_cors_origins = '*' in cors_origins

# Security
security = HTTPBearer()

# Configure logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)
logging.getLogger("httpx").setLevel(logging.WARNING)

# Scheduler for notifications and auto-save
scheduler = AsyncIOScheduler()

# Default business spheres
DEFAULT_BUSINESS_SPHERES = [
    "Маркетинг",
    "Продажи",
    "Исполнение / продукт",
    "Поиск людей",
    "Делегирование, управление",
    "Финансы, бухгалтерия",
    "Стратегическое планирование"
]

DEFAULT_LIFE_SPHERES = ["Здоровье", "Отношения", "Карьера"]


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup - add notification jobs
    scheduler.add_job(check_and_send_notifications, 'cron', minute=0, timezone="UTC", id="notify")
    scheduler.add_job(check_onlyday, 'cron', second=0, timezone="UTC", id="onlyday", max_instances=1)
    # Auto-save history every 30 minutes
    scheduler.add_job(auto_save_history, 'interval', minutes=30, id='auto_save')
    scheduler.start()
    logger.info("Scheduler started")
    yield
    scheduler.shutdown()
    client.close()

app = FastAPI(lifespan=lifespan)
api_router = APIRouter(prefix="/api")


# ============ PYDANTIC MODELS ============

# Auth Models
class UserCreate(BaseModel):
    username: str
    password: str
    password_hint: Optional[str] = ""
    workspaces: List[str] = ["life"]  # life, business or both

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
    seen_instructions_life: bool = False
    seen_instructions_business: bool = False
    workspaces: List[str] = ["life"]

class NotificationSettingsUpdate(BaseModel):
    enabled: bool = True
    times: List[str] = ["09:00"]  # Can be any time like "08:15", "21:30"
    statuses: List[str] = ["red"]
    notify_green: bool = False  # Also notify for "in norm" status
    reminder_enabled: bool = False  # Remind if indicator not filled
    reminder_hours: int = 24  # Hours without update to trigger reminder

# Business Models
class BusinessCreate(BaseModel):
    name: str

class BusinessUpdate(BaseModel):
    name: Optional[str] = None

class BusinessResponse(BaseModel):
    id: str
    name: str
    owner_id: str
    created_at: str

# Business Member/Role Models
class BusinessMemberAdd(BaseModel):
    username: str
    permissions: Dict[str, List[str]] = {}  # {indicator_id: ["view", "edit_value", "edit_settings"]}

class BusinessMemberUpdate(BaseModel):
    permissions: Dict[str, List[str]]

class BusinessMemberResponse(BaseModel):
    id: str
    user_id: str
    username: str
    business_id: str
    permissions: Dict[str, List[str]]
    role: str  # owner, member

# Sphere Models
class SphereCreate(BaseModel):
    name: str
    order: int = 0
    workspace: str = "life"  # life or business
    business_id: Optional[str] = None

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
    workspace: str = "life"
    business_id: Optional[str] = None

# Indicator Models (with formula support)
class GoalDates(BaseModel):
    start_date: Optional[date] = None

    @field_validator("start_date")
    @classmethod
    def validate_start(cls, value):
        if value and value.year == 9999:
            raise ValueError("Дата начала должна быть раньше 9999 года")
        return value


class IndicatorCreate(GoalDates):
    decision_priorities: list[Literal[1, 2, 3]] = Field(default_factory=list, max_length=3)
    name: str
    sphere_id: str
    note: Optional[str] = ""
    unit: Optional[str] = "Штуки"
    yearly_goal: float = 0
    goal_period: str = "year"
    goal_period_days: Optional[int] = Field(default=None, gt=0)
    quick_steps: List[float] = [0.1, 0.5, 1, 5, 10]
    order: int = 0
    # Formula support
    input_type: str = "manual"  # manual or formula
    formula: Optional[str] = None  # e.g., "{ind_id_1} / {ind_id_2} * 100"
    formula_indicators: List[str] = []  # list of indicator IDs used in formula
    # For business: reference value comparison
    reference_value: Optional[float] = None
    reference_type: Optional[str] = None  # "higher_better" or "lower_better"
    # Reminder settings
    reminder_enabled: bool = False
    reminder_hours: int = 24  # Hours without update to trigger reminder

class IndicatorUpdate(GoalDates):
    decision_priorities: Optional[list[Literal[1, 2, 3]]] = Field(default=None, max_length=3)
    name: Optional[str] = None
    note: Optional[str] = None
    unit: Optional[str] = None
    yearly_goal: Optional[float] = None
    goal_period: Optional[str] = None
    goal_period_days: Optional[int] = Field(default=None, gt=0)
    quick_steps: Optional[List[float]] = None
    accumulated_value: Optional[float] = None
    order: Optional[int] = None
    input_type: Optional[str] = None
    formula: Optional[str] = None
    formula_indicators: Optional[List[str]] = None
    reference_value: Optional[float] = None
    reference_type: Optional[str] = None
    reminder_enabled: Optional[bool] = None
    reminder_hours: Optional[int] = None

class IndicatorResponse(BaseModel):
    decision_priorities: list[int] = []
    automatic_value: int = 0
    id: str
    name: str
    sphere_id: str
    note: str
    unit: str
    yearly_goal: float
    goal_period: str = "year"
    goal_period_days: Optional[int] = None
    start_date: Optional[date] = None
    quick_steps: List[float]
    accumulated_value: float
    order: int
    user_id: str
    progress_ratio: float = 0
    status: str = "green"
    progress_text: str = "0% из 0%"
    daily_rate: float = 0
    input_type: str = "manual"
    formula: Optional[str] = None
    formula_indicators: List[str] = []
    reference_value: Optional[float] = None
    reference_type: Optional[str] = None
    business_id: Optional[str] = None

class QuickAddRequest(BaseModel):
    value: float

# Reflection Models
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

# History Models
class HistoryResponse(BaseModel):
    id: str
    user_id: str
    workspace: str
    business_id: Optional[str] = None
    snapshot: dict
    created_at: str
    auto_save: bool = True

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

def get_period_info(goal_period: str, goal_period_days: Optional[int] = None,
                    start_date: Optional[str] = None, today: Optional[date] = None):
    """Calendar goals end at the next boundary. Custom goals run from their start."""
    today = today or datetime.now(timezone.utc).date()
    start = date.fromisoformat(start_date) if start_date else None
    if goal_period == "custom" and goal_period_days:
        if start:
            return max(0, min((today - start).days + 1, goal_period_days)), goal_period_days
        elapsed = (today - date(today.year, 1, 1)).days
        return elapsed % goal_period_days + 1, goal_period_days

    anchor = start or today
    if goal_period == "week":
        first = anchor - timedelta(days=anchor.weekday())
        end = first + timedelta(days=7)
    elif goal_period in ("month", "quarter"):
        months = 1 if goal_period == "month" else 3
        month = (anchor.month - 1) // months * months + 1
        first = date(anchor.year, month, 1)
        end = date(anchor.year + 1, 1, 1) if month + months > 12 else date(anchor.year, month + months, 1)
    else:
        first = date(anchor.year, 1, 1)
        end = date(anchor.year + 1, 1, 1)
    first = start or first
    return max(0, (min(today, end - timedelta(days=1)) - first).days + 1), (end - first).days


def get_display_period_info(period: str):
    """Get period number and total for display (e.g., Week 1 of 52)"""
    now = datetime.now(timezone.utc)
    
    if period == "day":
        # Day X of 365
        start_of_year = datetime(now.year, 1, 1, tzinfo=timezone.utc)
        day_num = (now - start_of_year).days + 1
        days_total = 366 if calendar.isleap(now.year) else 365
        return day_num, days_total
    elif period == "week":
        # Week X of 52
        week_num = now.isocalendar()[1]
        return week_num, 52
    elif period == "month":
        # Month X of 12
        return now.month, 12
    elif period == "quarter":
        # Quarter X of 4
        quarter = (now.month - 1) // 3 + 1
        return quarter, 4
    else:
        # Default to day
        start_of_year = datetime(now.year, 1, 1, tzinfo=timezone.utc)
        day_num = (now - start_of_year).days + 1
        days_total = 366 if calendar.isleap(now.year) else 365
        return day_num, days_total

def get_days_passed() -> int:
    now = datetime.now(timezone.utc)
    start_of_year = datetime(now.year, 1, 1, tzinfo=timezone.utc)
    return (now - start_of_year).days + 1

def get_days_in_year() -> int:
    now = datetime.now(timezone.utc)
    return 366 if calendar.isleap(now.year) else 365


# ============ FORMULA CALCULATION ============

async def calculate_formula_value(formula: str, formula_indicators: List[str], user_id: str, business_id: Optional[str] = None) -> float:
    """Calculate indicator value based on formula"""
    if not formula or not formula_indicators:
        return 0
    
    # Get all referenced indicators
    indicators = await db.indicators.find(
        {"id": {"$in": formula_indicators}, "user_id": user_id},
        {"_id": 0}
    ).to_list(100)
    
    # Build value map
    value_map = {ind["id"]: ind.get("accumulated_value", 0) for ind in indicators}
    
    # Replace placeholders with values
    calculated_formula = formula
    for ind_id, value in value_map.items():
        calculated_formula = calculated_formula.replace(f"{{{ind_id}}}", str(value))
    
    # Safely evaluate the formula
    try:
        # Only allow basic math operations
        allowed_chars = set("0123456789.+-*/() ")
        if all(c in allowed_chars for c in calculated_formula):
            result = eval(calculated_formula)
            return round(float(result), 2) if result is not None else 0
    except Exception as e:
        logger.error(f"Formula calculation error: {e}")
    
    return 0


def calculate_indicator_stats(indicator: dict) -> dict:
    """Calculate indicator statistics including status"""
    B = indicator.get("accumulated_value", 0)
    D = indicator.get("yearly_goal", 0)
    goal_period = indicator.get("goal_period", "year")
    goal_period_days = indicator.get("goal_period_days")
    reference_value = indicator.get("reference_value")
    reference_type = indicator.get("reference_type")
    
    start_date = indicator.get("start_date")
    days_passed, days_total = get_period_info(goal_period, goal_period_days, start_date)
    if not days_passed:
        return {
            **indicator,
            "status": "pending",
            "progress_ratio": 0,
            "progress_text": f"Старт {date.fromisoformat(start_date):%d.%m.%Y}",
            "daily_rate": 0,
        }
    
    # For reference-based indicators (business)
    if reference_value is not None and reference_type:
        if reference_type == "lower_better":
            # Lower is better (e.g., cost per lead)
            if B <= reference_value * 0.8:
                status = "blue"
                F = 1.3
            elif B <= reference_value:
                status = "green"
                F = 1.0
            elif B <= reference_value * 1.2:
                status = "yellow"
                F = 0.9
            else:
                status = "red"
                F = 0.7
        else:
            # Higher is better (e.g., conversion rate)
            if B >= reference_value * 1.2:
                status = "blue"
                F = 1.3
            elif B >= reference_value:
                status = "green"
                F = 1.0
            elif B >= reference_value * 0.8:
                status = "yellow"
                F = 0.9
            else:
                status = "red"
                F = 0.7
        
        progress_text = f"{B} vs {reference_value}"
        daily_rate = 0
    else:
        # Standard goal-based calculation
        if D == 0 or days_passed == 0:
            F = 0
        else:
            F = (B / D) / (days_passed / days_total)
        
        if F >= 1.2:
            status = "blue"
        elif F >= 1.0:
            status = "green"
        elif F >= 0.8:
            status = "yellow"
        else:
            status = "red"
        
        if D > 0:
            X = round((B / D) * 100)
        else:
            X = 0
        Y = round((days_passed / days_total) * 100)
        progress_text = f"{X}% из {Y}%"
        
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


# ============ HISTORY HELPERS ============

async def save_history_snapshot(user_id: str, workspace: str, business_id: Optional[str] = None, auto_save: bool = True):
    """Save a snapshot of current data for history"""
    query = {"user_id": user_id}
    if workspace == "business" and business_id:
        query["business_id"] = business_id
    else:
        query["business_id"] = None
    
    spheres = await db.spheres.find(query, {"_id": 0}).to_list(100)
    
    sphere_ids = [s["id"] for s in spheres]
    indicators = await db.indicators.find(
        {"sphere_id": {"$in": sphere_ids}, "user_id": user_id},
        {"_id": 0}
    ).to_list(1000)
    
    snapshot = {
        "spheres": spheres,
        "indicators": indicators
    }
    
    history_entry = {
        "id": str(uuid.uuid4()),
        "user_id": user_id,
        "workspace": workspace,
        "business_id": business_id,
        "snapshot": snapshot,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "auto_save": auto_save
    }
    
    await db.history.insert_one(history_entry)
    
    # Keep only last 100 history entries per user/workspace
    count = await db.history.count_documents(query)
    if count > 100:
        oldest = await db.history.find(query).sort("created_at", 1).limit(count - 100).to_list(count - 100)
        oldest_ids = [h["id"] for h in oldest]
        await db.history.delete_many({"id": {"$in": oldest_ids}})
    
    return history_entry["id"]

async def auto_save_history():
    """Auto-save history for all users every 30 minutes"""
    users = await db.users.find({}, {"_id": 0, "id": 1, "workspaces": 1}).to_list(10000)
    
    for user in users:
        user_id = user["id"]
        workspaces = user.get("workspaces", ["life"])
        
        if "life" in workspaces:
            await save_history_snapshot(user_id, "life", None, True)
        
        if "business" in workspaces:
            businesses = await db.businesses.find({"owner_id": user_id}, {"_id": 0, "id": 1}).to_list(100)
            for biz in businesses:
                await save_history_snapshot(user_id, "business", biz["id"], True)
    
    logger.info("Auto-save history completed")


# ============ AUTH ROUTES ============

@api_router.post("/auth/register", response_model=dict)
async def register(data: UserCreate):
    existing = await db.users.find_one({"username": data.username})
    if existing:
        raise HTTPException(status_code=400, detail="Username already exists")
    
    user_id = str(uuid.uuid4())
    workspaces = data.workspaces if data.workspaces else ["life"]
    
    user = {
        "id": user_id,
        "username": data.username,
        "password_hash": hash_password(data.password),
        "password_hint": data.password_hint or "",
        "telegram_chat_id": None,
        "notification_settings": {
            "enabled": True,
            "times": ["09:00"],
            "statuses": ["red"],
            "notify_green": False,
            "reminder_enabled": False,
            "reminder_hours": 24
        },
        "seen_instructions_life": False,
        "seen_instructions_business": False,
        "workspaces": workspaces,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.users.insert_one(user)
    
    # Create default spheres based on workspace
    if "life" in workspaces:
        for i, name in enumerate(DEFAULT_LIFE_SPHERES):
            sphere_id = str(uuid.uuid4())
            sphere = {
                "id": sphere_id,
                "name": name,
                "order": i,
                "is_collapsed": False,
                "user_id": user_id,
                "workspace": "life",
                "business_id": None
            }
            await db.spheres.insert_one(sphere)
            
            # Create sample indicators
            for j in range(2):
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
                    "user_id": user_id,
                    "input_type": "manual",
                    "formula": None,
                    "formula_indicators": [],
                    "reference_value": None,
                    "reference_type": None,
                    "business_id": None,
                    "reminder_enabled": False,
                    "reminder_hours": 24,
                    "last_updated": datetime.now(timezone.utc).isoformat()
                }
                await db.indicators.insert_one(indicator)
    
    token = create_token(user_id)
    return {
        "token": token, 
        "user": {
            "id": user_id, 
            "username": data.username, 
            "seen_instructions_life": False,
            "seen_instructions_business": False,
            "workspaces": workspaces
        }
    }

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
            "seen_instructions": user.get("seen_instructions", False),
            "workspaces": user.get("workspaces", ["life"])
        }
    }

@api_router.get("/auth/me", response_model=UserResponse)
async def get_me(user: dict = Depends(get_current_user)):
    return {
        "id": user["id"], 
        "username": user["username"],
        "telegram_chat_id": user.get("telegram_chat_id"),
        "notification_settings": user.get("notification_settings"),
        "seen_instructions": user.get("seen_instructions", False),
        "workspaces": user.get("workspaces", ["life"])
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
            "password_hint": data.password_hint or user.get("password_hint", "")
        }}
    )
    return {"message": "Password updated"}

@api_router.post("/auth/mark-instructions-seen")
async def mark_instructions_seen(workspace: str = "life", user: dict = Depends(get_current_user)):
    field = "seen_instructions_business" if workspace == "business" else "seen_instructions_life"
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {field: True}}
    )
    return {"message": f"Instructions marked as seen for {workspace}"}

@api_router.post("/auth/add-workspace")
async def add_workspace(workspace: str, user: dict = Depends(get_current_user)):
    if workspace not in ["life", "business"]:
        raise HTTPException(status_code=400, detail="Invalid workspace")
    
    current_workspaces = user.get("workspaces", ["life"])
    if workspace in current_workspaces:
        return {"message": "Workspace already exists", "workspaces": current_workspaces}
    
    current_workspaces.append(workspace)
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {"workspaces": current_workspaces}}
    )
    
    # Create default spheres for new workspace
    if workspace == "life":
        for i, name in enumerate(DEFAULT_LIFE_SPHERES):
            sphere_id = str(uuid.uuid4())
            sphere = {
                "id": sphere_id,
                "name": name,
                "order": i,
                "is_collapsed": False,
                "user_id": user["id"],
                "workspace": "life",
                "business_id": None
            }
            await db.spheres.insert_one(sphere)
    
    return {"message": "Workspace added", "workspaces": current_workspaces}


# ============ BUSINESS ROUTES ============

@api_router.get("/businesses", response_model=List[BusinessResponse])
async def get_businesses(user: dict = Depends(get_current_user)):
    # Get businesses where user is owner or member
    owned = await db.businesses.find({"owner_id": user["id"]}, {"_id": 0}).to_list(100)
    
    member_entries = await db.business_members.find({"user_id": user["id"]}, {"_id": 0}).to_list(100)
    member_biz_ids = [m["business_id"] for m in member_entries]
    member_businesses = await db.businesses.find({"id": {"$in": member_biz_ids}}, {"_id": 0}).to_list(100)
    
    all_businesses = owned + member_businesses
    # Remove duplicates
    seen = set()
    unique = []
    for b in all_businesses:
        if b["id"] not in seen:
            seen.add(b["id"])
            unique.append(b)
    
    return unique

@api_router.post("/businesses", response_model=BusinessResponse)
async def create_business(data: BusinessCreate, user: dict = Depends(get_current_user)):
    # Ensure user has business workspace
    workspaces = user.get("workspaces", ["life"])
    if "business" not in workspaces:
        workspaces.append("business")
        await db.users.update_one({"id": user["id"]}, {"$set": {"workspaces": workspaces}})
    
    business_id = str(uuid.uuid4())
    business = {
        "id": business_id,
        "name": data.name,
        "owner_id": user["id"],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.businesses.insert_one(business)
    
    # Create default business spheres
    for i, name in enumerate(DEFAULT_BUSINESS_SPHERES):
        sphere_id = str(uuid.uuid4())
        sphere = {
            "id": sphere_id,
            "name": name,
            "order": i,
            "is_collapsed": False,
            "user_id": user["id"],
            "workspace": "business",
            "business_id": business_id
        }
        await db.spheres.insert_one(sphere)
    
    return business

@api_router.put("/businesses/{business_id}", response_model=BusinessResponse)
async def update_business(business_id: str, data: BusinessUpdate, user: dict = Depends(get_current_user)):
    business = await db.businesses.find_one({"id": business_id, "owner_id": user["id"]})
    if not business:
        raise HTTPException(status_code=404, detail="Business not found or access denied")
    
    update_data = {k: v for k, v in data.model_dump().items() if v is not None}
    if update_data:
        await db.businesses.update_one({"id": business_id}, {"$set": update_data})
    
    business = await db.businesses.find_one({"id": business_id}, {"_id": 0})
    return business

@api_router.delete("/businesses/{business_id}")
async def delete_business(business_id: str, user: dict = Depends(get_current_user)):
    business = await db.businesses.find_one({"id": business_id, "owner_id": user["id"]})
    if not business:
        raise HTTPException(status_code=404, detail="Business not found or access denied")
    
    # Delete all related data
    spheres = await db.spheres.find({"business_id": business_id}).to_list(100)
    sphere_ids = [s["id"] for s in spheres]
    
    await db.indicators.delete_many({"sphere_id": {"$in": sphere_ids}})
    await db.spheres.delete_many({"business_id": business_id})
    await db.business_members.delete_many({"business_id": business_id})
    await db.businesses.delete_one({"id": business_id})
    
    return {"message": "Business deleted"}


# ============ BUSINESS MEMBERS ROUTES ============

@api_router.get("/businesses/{business_id}/members", response_model=List[BusinessMemberResponse])
async def get_business_members(business_id: str, user: dict = Depends(get_current_user)):
    business = await db.businesses.find_one({"id": business_id})
    if not business:
        raise HTTPException(status_code=404, detail="Business not found")
    
    # Check access
    if business["owner_id"] != user["id"]:
        member = await db.business_members.find_one({"business_id": business_id, "user_id": user["id"]})
        if not member:
            raise HTTPException(status_code=403, detail="Access denied")
    
    # Get owner
    owner = await db.users.find_one({"id": business["owner_id"]}, {"_id": 0, "id": 1, "username": 1})
    members = [{
        "id": "owner",
        "user_id": owner["id"],
        "username": owner["username"],
        "business_id": business_id,
        "permissions": {},
        "role": "owner"
    }]
    
    # Get members
    member_entries = await db.business_members.find({"business_id": business_id}, {"_id": 0}).to_list(100)
    for m in member_entries:
        member_user = await db.users.find_one({"id": m["user_id"]}, {"_id": 0, "username": 1})
        if member_user:
            members.append({
                "id": m["id"],
                "user_id": m["user_id"],
                "username": member_user["username"],
                "business_id": business_id,
                "permissions": m.get("permissions", {}),
                "role": "member"
            })
    
    return members

@api_router.post("/businesses/{business_id}/members", response_model=BusinessMemberResponse)
async def add_business_member(business_id: str, data: BusinessMemberAdd, user: dict = Depends(get_current_user)):
    business = await db.businesses.find_one({"id": business_id, "owner_id": user["id"]})
    if not business:
        raise HTTPException(status_code=404, detail="Business not found or access denied")
    
    # Find user by username
    new_member = await db.users.find_one({"username": data.username})
    if not new_member:
        raise HTTPException(status_code=404, detail="User not found")
    
    # Check if already member
    existing = await db.business_members.find_one({"business_id": business_id, "user_id": new_member["id"]})
    if existing:
        raise HTTPException(status_code=400, detail="User is already a member")
    
    member_id = str(uuid.uuid4())
    member = {
        "id": member_id,
        "user_id": new_member["id"],
        "business_id": business_id,
        "permissions": data.permissions,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.business_members.insert_one(member)
    
    # Add business workspace to member if not present
    member_workspaces = new_member.get("workspaces", ["life"])
    if "business" not in member_workspaces:
        member_workspaces.append("business")
        await db.users.update_one({"id": new_member["id"]}, {"$set": {"workspaces": member_workspaces}})
    
    return {
        "id": member_id,
        "user_id": new_member["id"],
        "username": new_member["username"],
        "business_id": business_id,
        "permissions": data.permissions,
        "role": "member"
    }

@api_router.put("/businesses/{business_id}/members/{member_id}")
async def update_business_member(business_id: str, member_id: str, data: BusinessMemberUpdate, user: dict = Depends(get_current_user)):
    business = await db.businesses.find_one({"id": business_id, "owner_id": user["id"]})
    if not business:
        raise HTTPException(status_code=404, detail="Business not found or access denied")
    
    await db.business_members.update_one(
        {"id": member_id, "business_id": business_id},
        {"$set": {"permissions": data.permissions}}
    )
    return {"message": "Permissions updated"}

@api_router.delete("/businesses/{business_id}/members/{member_id}")
async def remove_business_member(business_id: str, member_id: str, user: dict = Depends(get_current_user)):
    business = await db.businesses.find_one({"id": business_id, "owner_id": user["id"]})
    if not business:
        raise HTTPException(status_code=404, detail="Business not found or access denied")
    
    await db.business_members.delete_one({"id": member_id, "business_id": business_id})
    return {"message": "Member removed"}


# ============ SPHERES ROUTES ============

@api_router.get("/spheres", response_model=List[SphereResponse])
async def get_spheres(workspace: str = "life", business_id: Optional[str] = None, user: dict = Depends(get_current_user)):
    query = {"user_id": user["id"], "workspace": workspace}
    if workspace == "business" and business_id:
        query["business_id"] = business_id
    elif workspace == "life":
        query["business_id"] = None
    
    spheres = await db.spheres.find(query, {"_id": 0}).sort("order", 1).to_list(100)
    return spheres

@api_router.post("/spheres", response_model=SphereResponse)
async def create_sphere(data: SphereCreate, user: dict = Depends(get_current_user)):
    sphere_id = str(uuid.uuid4())
    sphere = {
        "id": sphere_id,
        "name": data.name,
        "order": data.order,
        "is_collapsed": False,
        "user_id": user["id"],
        "workspace": data.workspace,
        "business_id": data.business_id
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
async def get_indicators(workspace: str = "life", business_id: Optional[str] = None, user: dict = Depends(get_current_user)):
    # Get spheres for this workspace
    sphere_query = {"user_id": user["id"], "workspace": workspace}
    if workspace == "business" and business_id:
        sphere_query["business_id"] = business_id
    elif workspace == "life":
        sphere_query["business_id"] = None
    
    spheres = await db.spheres.find(sphere_query, {"_id": 0, "id": 1}).to_list(100)
    sphere_ids = [s["id"] for s in spheres]
    
    indicators = await db.indicators.find(
        {"sphere_id": {"$in": sphere_ids}, "user_id": user["id"]},
        {"_id": 0}
    ).sort("order", 1).to_list(1000)
    
    # Calculate formula values for formula-based indicators
    for ind in indicators:
        if ind.get("input_type") == "formula" and ind.get("formula"):
            ind["accumulated_value"] = await calculate_formula_value(
                ind["formula"], 
                ind.get("formula_indicators", []),
                user["id"],
                business_id
            )
    
    await onlyday.enrich(db, user["id"], indicators)
    return [calculate_indicator_stats(ind) for ind in indicators]

@api_router.post("/indicators", response_model=IndicatorResponse)
async def create_indicator(data: IndicatorCreate, user: dict = Depends(get_current_user)):
    sphere = await db.spheres.find_one({"id": data.sphere_id, "user_id": user["id"]})
    if not sphere:
        raise HTTPException(status_code=404, detail="Sphere not found")
    
    if data.decision_priorities and sphere.get("workspace") != "life":
        raise HTTPException(400, "Pro Привычки доступны для сфер жизни")
    indicator_id = str(uuid.uuid4())
    indicator = {
        "decision_priorities": data.decision_priorities,
        "id": indicator_id,
        "name": data.name,
        "sphere_id": data.sphere_id,
        "note": data.note or "",
        "unit": data.unit or "Штуки",
        "yearly_goal": data.yearly_goal,
        "goal_period": data.goal_period,
        "goal_period_days": data.goal_period_days,
        "start_date": data.start_date.isoformat() if data.start_date else None,
        "quick_steps": data.quick_steps,
        "accumulated_value": 0,
        "order": data.order,
        "user_id": user["id"],
        "input_type": data.input_type,
        "formula": data.formula,
        "formula_indicators": data.formula_indicators,
        "reference_value": data.reference_value,
        "reference_type": data.reference_type,
        "business_id": sphere.get("business_id")
    }
    await db.indicators.insert_one(indicator)
    
    # Calculate formula value if needed
    if indicator["input_type"] == "formula" and indicator["formula"]:
        indicator["accumulated_value"] = await calculate_formula_value(
            indicator["formula"],
            indicator["formula_indicators"],
            user["id"],
            sphere.get("business_id")
        )
    
    await onlyday.enrich(db, user["id"], [indicator])
    return calculate_indicator_stats(indicator)

@api_router.put("/indicators/{indicator_id}", response_model=IndicatorResponse)
async def update_indicator(indicator_id: str, data: IndicatorUpdate, user: dict = Depends(get_current_user)):
    update_data = {k: v for k, v in data.model_dump().items() if v is not None}
    if data.decision_priorities:
        linked = await db.indicators.find_one({"id": indicator_id, "user_id": user["id"], "business_id": None})
        if not linked:
            raise HTTPException(400, "Pro Привычки доступны для сфер жизни")
    if "start_date" in data.model_fields_set:
        update_data["start_date"] = data.start_date.isoformat() if data.start_date else None
    if not update_data:
        raise HTTPException(status_code=400, detail="No data to update")
    
    result = await db.indicators.update_one(
        {"id": indicator_id, "user_id": user["id"]},
        {"$set": update_data}
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Indicator not found")
    
    indicator = await db.indicators.find_one({"id": indicator_id}, {"_id": 0})
    
    # Recalculate formula value if needed
    if indicator.get("input_type") == "formula" and indicator.get("formula"):
        indicator["accumulated_value"] = await calculate_formula_value(
            indicator["formula"],
            indicator.get("formula_indicators", []),
            user["id"],
            indicator.get("business_id")
        )
        await db.indicators.update_one(
            {"id": indicator_id},
            {"$set": {"accumulated_value": indicator["accumulated_value"]}}
        )
    
    await onlyday.enrich(db, user["id"], [indicator])
    return calculate_indicator_stats(indicator)

@api_router.post("/indicators/{indicator_id}/quick-add", response_model=IndicatorResponse)
async def quick_add(indicator_id: str, data: QuickAddRequest, user: dict = Depends(get_current_user)):
    indicator = await db.indicators.find_one({"id": indicator_id, "user_id": user["id"]})
    if not indicator:
        raise HTTPException(status_code=404, detail="Indicator not found")
    
    if calculate_indicator_stats(indicator)["status"] == "pending":
        raise HTTPException(status_code=409, detail="Период цели ещё не начался")

    # Don't allow quick-add for formula indicators
    if indicator.get("input_type") == "formula":
        raise HTTPException(status_code=400, detail="Cannot manually update formula-based indicator")
    
    from pymongo import ReturnDocument
    indicator = await db.indicators.find_one_and_update(
        {"id": indicator_id, "user_id": user["id"]},
        {"$inc": {"accumulated_value": data.value}}, return_document=ReturnDocument.AFTER
    )
    if not indicator:
        raise HTTPException(404, "Показатель удалён")
    await onlyday.enrich(db, user["id"], [indicator])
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

@api_router.post("/indicators/recalculate-formulas")
async def recalculate_formulas(workspace: str = "life", business_id: Optional[str] = None, user: dict = Depends(get_current_user)):
    """Recalculate all formula-based indicators"""
    sphere_query = {"user_id": user["id"], "workspace": workspace}
    if workspace == "business" and business_id:
        sphere_query["business_id"] = business_id
    
    spheres = await db.spheres.find(sphere_query, {"_id": 0, "id": 1}).to_list(100)
    sphere_ids = [s["id"] for s in spheres]
    
    formula_indicators = await db.indicators.find(
        {"sphere_id": {"$in": sphere_ids}, "user_id": user["id"], "input_type": "formula"},
        {"_id": 0}
    ).to_list(1000)
    
    for ind in formula_indicators:
        if ind.get("formula"):
            new_value = await calculate_formula_value(
                ind["formula"],
                ind.get("formula_indicators", []),
                user["id"],
                business_id
            )
            await db.indicators.update_one(
                {"id": ind["id"]},
                {"$set": {"accumulated_value": new_value}}
            )
    
    return {"message": f"Recalculated {len(formula_indicators)} indicators"}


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


# ============ NOTIFICATION SETTINGS ROUTES ============

@api_router.get("/notification-settings")
async def get_notification_settings(user: dict = Depends(get_current_user)):
    return user.get("notification_settings", {"enabled": True, "times": ["09:00"], "statuses": ["red"]})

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
    return settings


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
    
    if not TELEGRAM_TOKEN:
        raise HTTPException(status_code=503, detail="Бот Telegram не настроен на сервере")
    if not await send_telegram_message(chat_id, "✅ Тестовое уведомление от Pro Трекинг!"):
        raise HTTPException(status_code=502, detail="Telegram не принял сообщение. Проверьте Chat ID и запустите @Progress_Pro_bot.")
    return {"message": "Test notification sent"}


# ============ NOTIFICATION HELPERS ============

async def send_telegram_message(chat_id: str, text: str):
    if not TELEGRAM_TOKEN:
        logger.warning("Telegram token not configured")
        return False
    
    try:
        url = f"https://api.telegram.org/bot{TELEGRAM_TOKEN}/sendMessage"
        async with httpx.AsyncClient() as http_client:
            response = await http_client.post(url, json={
                "chat_id": chat_id,
                "text": text,
                "parse_mode": "HTML"
            })
            return response.status_code == 200 and response.json().get("ok") is True
    except Exception as e:
        logger.error("Telegram delivery error: %s", type(e).__name__)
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
        
        notify_times = settings.get("times", ["09:00"])
        if current_time not in notify_times:
            continue
        
        notify_statuses = settings.get("statuses", ["red"])
        
        indicators = await db.indicators.find({"user_id": user["id"]}, {"_id": 0}).to_list(1000)
        
        await onlyday.enrich(db, user["id"], indicators)
        matching_indicators = {}
        for ind in indicators:
            stats = calculate_indicator_stats(ind)
            if stats["status"] != "pending" and stats["status"] in notify_statuses:
                if stats["status"] not in matching_indicators:
                    matching_indicators[stats["status"]] = []
                matching_indicators[stats["status"]].append(stats)
        
        if matching_indicators:
            all_sphere_ids = set()
            for status_inds in matching_indicators.values():
                for ind in status_inds:
                    all_sphere_ids.add(ind["sphere_id"])
            
            spheres = await db.spheres.find({"id": {"$in": list(all_sphere_ids)}}, {"_id": 0}).to_list(100)
            sphere_map = {s["id"]: s["name"] for s in spheres}
            
            status_emoji = {"red": "🔴", "yellow": "🟡", "blue": "🔵"}
            status_names = {"red": "Критично", "yellow": "Внимание", "blue": "Выше нормы"}
            
            message = "<b>📊 Уведомление от Трекера</b>\n\n"
            
            for status, inds in matching_indicators.items():
                emoji = status_emoji.get(status, "⚪")
                name = status_names.get(status, status)
                message += f"{emoji} <b>{name}</b> ({len(inds)}):\n"
                for ind in inds[:5]:
                    sphere_name = sphere_map.get(ind["sphere_id"], "")
                    message += f"  • {escape(ind['name'])} ({escape(sphere_name)})\n"
                    message += f"    {ind['progress_text']}\n"
                if len(inds) > 5:
                    message += f"  ... и ещё {len(inds) - 5}\n"
                message += "\n"
            
            message += "Сделай рефлексию, прими меры! 💪"
            
            if not await send_telegram_message(user["telegram_chat_id"], message):
                logger.warning("Telegram notification delivery failed")


# ============ HISTORY ROUTES ============

@api_router.get("/history", response_model=List[HistoryResponse])
async def get_history(workspace: str = "life", business_id: Optional[str] = None, user: dict = Depends(get_current_user)):
    query = {"user_id": user["id"], "workspace": workspace}
    if workspace == "business" and business_id:
        query["business_id"] = business_id
    
    history = await db.history.find(query, {"_id": 0}).sort("created_at", -1).limit(50).to_list(50)
    return history

@api_router.post("/history/save")
async def manual_save_history(workspace: str = "life", business_id: Optional[str] = None, user: dict = Depends(get_current_user)):
    history_id = await save_history_snapshot(user["id"], workspace, business_id, False)
    return {"message": "History saved", "id": history_id}

@api_router.post("/history/{history_id}/restore")
async def restore_history(history_id: str, user: dict = Depends(get_current_user)):
    history = await db.history.find_one({"id": history_id, "user_id": user["id"]}, {"_id": 0})
    if not history:
        raise HTTPException(status_code=404, detail="History not found")
    
    snapshot = history["snapshot"]
    workspace = history["workspace"]
    business_id = history.get("business_id")
    
    # Save current state before restore
    await save_history_snapshot(user["id"], workspace, business_id, False)
    
    # Delete current spheres and indicators for this workspace
    if workspace == "business" and business_id:
        await db.spheres.delete_many({"user_id": user["id"], "business_id": business_id})
    else:
        await db.spheres.delete_many({"user_id": user["id"], "workspace": workspace, "business_id": None})
    
    # Restore spheres
    for sphere in snapshot.get("spheres", []):
        sphere["_id"] = None  # Remove old _id
        await db.spheres.insert_one(sphere)
    
    # Restore indicators
    sphere_ids = [s["id"] for s in snapshot.get("spheres", [])]
    await db.indicators.delete_many({"sphere_id": {"$in": sphere_ids}, "user_id": user["id"]})
    
    for indicator in snapshot.get("indicators", []):
        indicator["_id"] = None
        await db.indicators.insert_one(indicator)
    
    return {"message": "History restored"}


# ============ STATS ROUTE ============

@api_router.get("/stats")
async def get_stats(workspace: str = "life", business_id: Optional[str] = None, period: str = "day", user: dict = Depends(get_current_user)):
    # Get spheres for this workspace
    sphere_query = {"user_id": user["id"], "workspace": workspace}
    if workspace == "business" and business_id:
        sphere_query["business_id"] = business_id
    elif workspace == "life":
        sphere_query["business_id"] = None
    
    spheres = await db.spheres.find(sphere_query, {"_id": 0, "id": 1}).to_list(100)
    sphere_ids = [s["id"] for s in spheres]
    
    indicators = await db.indicators.find(
        {"sphere_id": {"$in": sphere_ids}, "user_id": user["id"]},
        {"_id": 0}
    ).to_list(1000)
    
    await onlyday.enrich(db, user["id"], indicators)
    stats_list = [calculate_indicator_stats(ind) for ind in indicators]
    
    pending = sum(1 for item in stats_list if item["status"] == "pending")
    stats_list = [item for item in stats_list if item["status"] != "pending"]
    total = len(stats_list)
    green = sum(1 for s in stats_list if s["status"] == "green")
    yellow = sum(1 for s in stats_list if s["status"] == "yellow")
    red = sum(1 for s in stats_list if s["status"] == "red")
    blue = sum(1 for s in stats_list if s["status"] == "blue")
    
    avg_progress = sum(s["progress_ratio"] for s in stats_list) / total if total > 0 else 0
    
    # Get display period info
    period_passed, period_total = get_display_period_info(period)
    
    return {
        "total": total,
        "pending": pending,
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
    return {"message": "Трекер API", "status": "ok"}


@api_router.get("/health")
async def health():
    return {
        "status": "ok",
        "service": "life-biz-tracker-api",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }

@api_router.get("/onlyday")
async def onlyday_get(user: dict = Depends(get_current_user)):
    return await onlyday.view(db, user["id"])


@api_router.post("/onlyday")
async def onlyday_update(action: onlyday.Action, user: dict = Depends(get_current_user)):
    return await onlyday.view(db, user["id"], action)


async def check_onlyday():
    async for account in db.onlyday.find({"current": {"$ne": None}}, {"_id": 1}):
        uid = account["_id"]
        user = await db.users.find_one({"id": uid}, {"telegram_chat_id": 1})
        if not user:
            continue

        async def notify(text):
            if user.get("telegram_chat_id"):
                await send_telegram_message(user["telegram_chat_id"], text)

        try:
            await onlyday.process(db, uid, notify=notify)
        except Exception:
            logger.exception("Onlyday daily check failed")


# Include router and configure CORS
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=not allow_all_cors_origins,
    allow_origins=cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)
