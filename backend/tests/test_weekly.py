import unittest
from datetime import date, datetime, timedelta, timezone
from copy import deepcopy
from unittest.mock import patch
from mongomock_motor import AsyncMongoMockClient
from onlyday import Action, Decision, empty, apply, advance, enrich, process, view, local_now
import weekly

MON = date(2027, 1, 4)
TRACKER = "health"
IND = {"id": "gold", "sphere_id": TRACKER, "decision_priorities": [1, 2],
       "goal_period": "year", "accumulated_value": 4}
SYNTH_NOW = datetime(2027, 1, 1, 6)
Z = timezone(timedelta(hours=-5))


def action(state, kind, now=SYNTH_NOW, **kwargs):
    apply(state, Action(action=kind, revision=state["revision"], **kwargs), now, {TRACKER})


def demo():
    s = empty("owner")
    action(s, "sphere", name="Здоровье", tracker_id=TRACKER)
    local = s["spheres"][0]["id"]
    action(s, "save", decision=Decision(name="Кардио", priority=1, local_sphere=local, weekly_quota=3))
    action(s, "save", decision=Decision(name="Силовые", priority=2, local_sphere=local, weekly_quota=2))
    action(s, "save", decision=Decision(name="Обычное", priority=1, local_sphere=local))
    return s, [i["id"] for i in s["catalog"]]


def day(day, ids):
    return {"date": day.isoformat(), "mode": "manual", "paused": [], "spent": 0, "items": [
        {"id": key, "status": "done", "sphere": TRACKER, "priority": 1, "weight": False}
        for key in ids]}


def completions(ids, full=True):
    a,b,c = ids
    return [day(MON + timedelta(days=n), x) for n,x in
            [(0, []), (1, [a]), (2, [b]), (3, [a]), (5, [b]), (6, [a,c] if full else [c])]]


class WeeklyTests(unittest.TestCase):
    def test_boundary_and_unconfigured(self):
        s,_ = demo()
        self.assertEqual(weekly.groups_for(s, MON-timedelta(days=7)), [])
        self.assertEqual(weekly.weekly_view(s, {}, date(2027,1,1))["year_weeks"], 52)
        self.assertEqual(weekly.weekly_view(s, {}, date(2027,1,1))["current"]["groups"], [])
        self.assertEqual(weekly.weekly_view(s, {}, date(2027,1,1))["next_start"], "2027-01-04")
        self.assertEqual(weekly.weekly_view(s, {}, date(2027,1,1))["year"], 2027)
        self.assertEqual(len(s["weekly_plans"]), 1)

    def test_success_pause_and_no_double(self):
        s,ids = demo()
        days = weekly.merged_days(completions(ids), s)
        result = weekly.result_for_week(s, days, MON, MON+timedelta(days=6))
        self.assertEqual(result["groups"][0]["status"], "met")
        self.assertEqual({i["id"]: i["done"] for i in result["groups"][0]["items"]}, {ids[0]:3,ids[1]:2})
        self.assertEqual(weekly.automatic_count(s, days, IND, date(2027,1,1),date(2028,1,1), MON+timedelta(days=7),annual=True), 2)
        self.assertEqual(weekly.automatic_count(s, days, {**IND, "decision_priorities":[1]}, date(2027,1,1),date(2028,1,1), MON+timedelta(days=7),annual=True), 2)

    def test_incomplete_then_closed(self):
        s,ids = demo()
        days = weekly.merged_days(completions(ids, False), s)
        self.assertEqual(weekly.result_for_week(s, days, MON, MON+timedelta(days=6))["groups"][0]["status"], "pending")
        self.assertEqual(weekly.result_for_week(s, days, MON, MON+timedelta(days=7))["groups"][0]["status"], "missed")
        self.assertEqual(weekly.automatic_count(s,days,IND,date(2027,1,1),date(2028,1,1),MON+timedelta(days=7),annual=True),1)

    def test_sunday_current_and_archive_retry(self):
        s,ids = demo()
        history = completions(ids)
        sunday = history.pop()
        s["current"] = sunday
        day8 = MON + timedelta(days=7)
        initial = weekly.weekly_view(s, weekly.merged_days(history, s), sunday_date := MON+timedelta(days=6))
        self.assertEqual(initial["annual"][0]["success"], 0)
        prior = weekly.weekly_view(s, weekly.merged_days(history,s), day8)["history"][0]
        self.assertEqual(prior["groups"][0]["status"], "met")
        self.assertFalse(prior["closed"])
        s["pending"] = [deepcopy(sunday)]
        s["current"] = day(day8, [])
        history.append(sunday)
        merged = weekly.merged_days(history,s)
        self.assertEqual(len(merged),7)
        self.assertEqual(weekly.weekly_view(s,merged,day8)["annual"][0]["success"],1)
        self.assertTrue(weekly.weekly_view(s,merged,day8)["history"][0]["closed"])

    def test_edit_archive_link_is_historical(self):
        s,ids = demo()
        days = weekly.merged_days(completions(ids),s)
        before = weekly.result_for_week(s,days,MON,MON+timedelta(days=6))
        now = datetime(2027,1,6,6)
        edit = {**s["catalog"][0],"weekly_quota":7}
        action(s,"save", now, decision=edit)
        action(s,"archive", now, ids=[ids[1]])
        action(s,"editSphere", now, target=s["spheres"][0]["id"], name="Локально", tracker_id="")
        self.assertEqual(before, weekly.result_for_week(s,days,MON,MON+timedelta(days=6)))
        nxt = weekly.groups_for(s, MON+timedelta(days=7))
        self.assertEqual(nxt[0]["tracker_id"],"")
        self.assertEqual(nxt[0]["items"][0]["quota"],7)
        self.assertEqual(len(nxt[0]["items"]),1)

    def test_disable_all_produces_no_plan(self):
        s,ids = demo()
        action(s, "archive", datetime(2027,1,6,6), ids=ids[:2])
        self.assertEqual(weekly.groups_for(s,MON+timedelta(days=7)),[])
        self.assertNotEqual(weekly.groups_for(s,MON),[])

    def test_old_client_edit_preserves_quota(self):
        s,ids = demo()
        d={k:v for k,v in s["catalog"][0].items() if k!="weekly_quota"}
        d["name"]="Новое название"
        action(s,"save",decision=d)
        self.assertEqual(s["catalog"][0]["weekly_quota"],3)

    def test_legacy_ordinary_before_activation(self):
        s, ids=demo()
        d=day(date(2027,1,2), ids[:2])
        days=weekly.merged_days([d],s)
        self.assertEqual(weekly.automatic_count(s,days,IND,date(2027,1,1),date(2028,1,1),date(2027,1,2),annual=True),2)

    def test_iso_year_at_end(self):
        s,ids=demo()
        week=date(2027,12,27)
        self.assertEqual(week.isocalendar().year,2027)
        self.assertEqual(weekly.week_iso_year(2028),date(2028,1,3))
        days=weekly.merged_days([day(week+timedelta(days=i),[ids[0]]+([ids[1]] if i>=5 else [])) for i in [0,5,6]],s)
        self.assertEqual(weekly.automatic_count(s,days,IND,date(2027,1,1),date(2028,1,1),date(2028,1,3),annual=True),1)
        self.assertEqual(weekly.automatic_count(s,days,IND,date(2028,1,1),date(2029,1,1),date(2028,1,2),annual=True),0)

    def test_no_tracking_neutral_but_paused_week_missed(self):
        s,ids=demo()
        self.assertEqual(weekly.result_for_week(s,{},MON,MON+timedelta(days=7))["groups"][0]["status"],"untracked")
        paused=weekly.merged_days([day(MON,[])],s)
        self.assertEqual(weekly.result_for_week(s,paused,MON,MON+timedelta(days=7))["groups"][0]["status"],"missed")

    def test_two_local_spheres_same_tracker_and_duplicate_item(self):
        s,ids=demo()
        action(s,"sphere",name="Спорт",tracker_id=TRACKER)
        action(s,"save",decision={**s["catalog"][1],"local_sphere":s["spheres"][-1]["id"]})
        days=weekly.merged_days(completions(ids),s)
        duplicate=days["2027-01-05"]["items"][0]
        days["2027-01-05"]["items"].append(duplicate)
        result=weekly.result_for_week(s,days,MON,MON+timedelta(days=7))
        self.assertEqual(len(result["groups"]),1)
        self.assertEqual(next(i for i in result["groups"][0]["items"] if i["id"]==ids[0])["done"],3)
        self.assertEqual(weekly.automatic_count(s,days,IND,date(2027,1,1),date(2028,1,1),MON+timedelta(days=7),annual=True),2)

    def test_local_monday_boundary(self):
        s,_=demo()
        instant=datetime(2027,1,4,3,59,tzinfo=timezone.utc)
        self.assertEqual(weekly.monday(local_now(s,instant).date()),date(2026,12,28))
        instant=datetime(2027,1,4,5,0,tzinfo=timezone.utc)
        self.assertEqual(weekly.monday(local_now(s,instant).date()),MON)

    def test_daily_rest_keeps_firmness(self):
        s,ids=demo()
        s.update(days=100,circles=4)
        start=datetime(2027,1,4,6)
        action(s,"start",start)
        action(s,"confirm",start,day=MON,ids=[])
        action(s,"pause",start,ids=ids[:2],until=MON)
        advance(s,start+timedelta(days=1,hours=2))
        self.assertEqual((s["days"],s["circles"]),(100,4))
        self.assertEqual(s["pending"][0]["mode"],"rest")
        self.assertEqual(weekly.groups_for(s,MON)[0]["items"][0]["quota"] in (2,3), True)


class Fixed(datetime):
    @classmethod
    def now(cls,tz=None):
        return datetime(2027,1,11,8,tzinfo=Z).astimezone(tz or Z)


class WeeklyDbTests(unittest.IsolatedAsyncioTestCase):
    async def test_enrich_real_query_account_scope_and_repeat(self):
        db=AsyncMongoMockClient()["weekly_tests"]
        s,ids=demo()
        history=completions(ids)
        s["current"]=day(MON+timedelta(days=7),[])
        s["pending"]=[history[-1],history[-2]]
        await db.onlyday.insert_one(s)
        for d in history[:-1]:
            await db.onlyday_history.insert_one({**d,"user_id":"owner"})
        await db.onlyday_history.insert_one({**day(MON,ids), "user_id":"unrelated"})
        await db.onlyday.insert_one(empty("another"))
        with patch("onlyday.datetime", Fixed):
            for _ in range(2):
                indicator=deepcopy(IND)
                await enrich(db,"owner",[indicator])
                self.assertEqual(indicator["automatic_value"],2)
                self.assertEqual(indicator["accumulated_value"],6)
            other=deepcopy(IND)
            await enrich(db,"another",[other])
            self.assertEqual(other.get("automatic_value",0),0)
            self.assertEqual(other["accumulated_value"],4)
        self.assertEqual((await db.onlyday.find_one({"_id":"owner"}))["weekly_plans"],s["weekly_plans"])

    async def test_process_persistence_and_stale_revision(self):
        db=AsyncMongoMockClient()["weekly_tests"]
        await db.spheres.insert_one({"id":TRACKER,"user_id":"owner","workspace":"life","name":"Health","order":1})
        state, _=await process(db,"owner",instant=datetime(2027,1,1,11,tzinfo=timezone.utc))
        state,_=await process(db,"owner",Action(action="save",revision=state["revision"],decision=Decision(name="A",sphere=TRACKER,priority=1,weekly_quota=3)),instant=datetime(2027,1,1,11,tzinfo=timezone.utc))
        self.assertEqual(state["weekly_plans"][0]["from"],"2027-01-04")
        with self.assertRaises(Exception) as ex:
            await process(db,"owner",Action(action="save",revision=0,decision=Decision(name="B")),instant=datetime(2027,1,1,11,tzinfo=timezone.utc))
        self.assertEqual(ex.exception.status_code,409)
        self.assertEqual(len((await db.onlyday.find_one({"_id":"owner"}))["catalog"]),1)

if __name__=="__main__":
    unittest.main()
