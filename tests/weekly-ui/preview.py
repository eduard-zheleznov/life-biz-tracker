"""Isolated demo: real app routes, fake clock and in-memory synthetic data only."""
import os
import sys
from pathlib import Path
from datetime import date, datetime, timedelta, timezone
from contextlib import asynccontextmanager

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
# Never contact a real database or use production credentials.
os.environ.update(MONGO_URL="mongodb://127.0.0.1:1", DB_NAME="weekly_preview_in_memory",
                  JWT_SECRET="local-preview-synthetic-key-only-20270101", TELEGRAM_BOT_TOKEN="")
import server
import onlyday
from mongomock_motor import AsyncMongoMockClient
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

server.client.close()
server.db = AsyncMongoMockClient()["weekly_preview"]
ZONE = timezone(timedelta(hours=-5))

class DemoClock(datetime):
    @classmethod
    def now(cls, tz=None):
        return datetime(2027,1,17,12,tzinfo=ZONE).astimezone(tz or ZONE)

onlyday.datetime = DemoClock

async def seed():
    account = await server.register(server.UserCreate(username="demo",password="weekly-demo-2027"))
    uid = account["user"]["id"]
    tracker = (await server.db.spheres.find_one({"user_id":uid,"name":"Здоровье"}))["id"]
    gold = await server.create_indicator(server.IndicatorCreate(
        name="Привычки 1+2", sphere_id=tracker, decision_priorities=[1,2], yearly_goal=49),
        {"id":uid})
    async def run(d, action, **kwargs):
        instant=datetime(2027,1,d,6,tzinfo=ZONE)
        state,_=await onlyday.process(server.db,uid,instant=instant)
        state,_=await onlyday.process(server.db,uid,onlyday.Action(revision=state["revision"],action=action,**kwargs),instant=instant)
        return state
    state = await run(1,"sphere",name="Здоровье",tracker_id=tracker)
    local = state["spheres"][0]["id"]
    state = await run(1,"save",decision=onlyday.Decision(name="Кардиотренировки",weekly_quota=3,weight=True,priority=1,local_sphere=local))
    cardio=state["catalog"][-1]["id"]
    state = await run(1,"save",decision=onlyday.Decision(name="Силовые тренировки",weekly_quota=2,priority=2,local_sphere=local))
    strength=state["catalog"][-1]["id"]
    state = await run(1,"save",decision=onlyday.Decision(name="Прогулка на свежем воздухе",priority=3,local_sphere=local,weekdays=[]))
    ordinary=state["catalog"][-1]["id"]
    await run(4,"start")
    plan={4:[],5:[cardio],6:[strength],7:[cardio],8:[strength],9:[],10:[cardio,ordinary],
          11:[cardio],12:[strength],13:[],14:[cardio],15:[strength],16:[],17:[cardio]}
    for d,items in plan.items():
        await run(d,"confirm",day=date(2027,1,d),ids=items)
        for item in items:
            if d!=17:
                await run(d,"mark",day=date(2027,1,d),target=item)
    await server.register(server.UserCreate(username="demo2",password="weekly-demo-2027"))

@asynccontextmanager
async def lifespan(app):
    await seed()
    yield

app=FastAPI(lifespan=lifespan)
app.include_router(server.api_router)
app.mount("/",StaticFiles(directory=ROOT/"frontend"/"build-onlyday",html=True),name="onlyday")
