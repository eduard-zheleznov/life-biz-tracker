import unittest
from datetime import datetime, timedelta
from onlyday import Action, Decision, advance, apply, empty, reminders, closing_preview


class OnlydayTests(unittest.TestCase):
    def setUp(self):
        self.s = empty("test", 619, 5, 0)
        self.start = datetime(2027, 1, 1, 6)
        for i in range(4):
            self.run_action("save", decision=Decision(name=str(i), weight=i == 0))
        self.ids = [i["id"] for i in self.s["catalog"]]
        self.run_action("start")
        self.run_action("confirm", ids=self.ids, day=self.start.date())

    def run_action(self, kind, now=None, **kwargs):
        apply(self.s, Action(action=kind, revision=0, **kwargs), now or self.start, set())

    def mark(self, ids):
        for key in ids:
            self.run_action("mark", day=self.start.date(), target=key)

    def test_automatic(self):
        self.mark(self.ids)
        advance(self.s, self.start + timedelta(days=1, hours=1, minutes=59))
        self.assertEqual(self.s["days"], 619)
        advance(self.s, self.start + timedelta(days=1, hours=2))
        self.assertEqual((self.s["days"], self.s["circles"]), (620, 6))
        self.assertEqual(self.s["current"]["mode"], "auto")
        self.assertEqual(len(self.s["current"]["items"]), 4)

    def test_incomplete(self):
        self.mark(self.ids[:2])
        advance(self.s, self.start + timedelta(days=1, hours=2))
        self.assertEqual((self.s["days"], self.s["circles"]), (619, 2))
        self.assertEqual(self.s["current"]["mode"], "missed")
        self.assertEqual(self.s["current"]["items"], [])

    def test_limit(self):
        self.s["days"] = 95
        self.run_action("confirm", self.start + timedelta(days=1), ids=self.ids,
                        day=(self.start + timedelta(days=1)).date())
        self.assertEqual((self.s["days"], self.s["circles"]), (0, 0))

    def test_trial(self):
        self.s["trial_end"] = "2027-01-05"
        advance(self.s, self.start + timedelta(days=4, hours=2))
        self.assertEqual((self.s["days"], self.s["circles"]), (619, 5))
        advance(self.s, self.start + timedelta(days=5, hours=2))
        self.assertEqual(self.s["circles"], 4)

    def test_pause(self):
        self.mark(self.ids)
        self.run_action("pause", ids=self.ids, until=self.start.date() + timedelta(days=7))
        advance(self.s, self.start + timedelta(days=7, hours=2))
        self.assertEqual((self.s["days"], self.s["circles"]), (620, 6))
        self.assertEqual(self.s["current"]["mode"], "rest")
        advance(self.s, self.start + timedelta(days=8, hours=2))
        self.assertEqual(self.s["current"]["mode"], "auto")

    def test_no_weight(self):
        self.s["current"]["items"][0]["weight"] = False
        self.mark(self.ids)
        advance(self.s, self.start + timedelta(days=1, hours=2))
        self.assertEqual(self.s["days"], 619)

    def test_reminders(self):
        self.s["settings"]["reminders"] = [120, 60, 30]
        for n in (120, 60, 30):
            now = self.start + timedelta(days=1, hours=2, minutes=-n)
            self.assertEqual(reminders(self.s, now), [n])


    def test_refusal_charged_once(self):
        self.run_action("refuse", day=self.start.date(), target=self.ids[0])
        self.assertEqual(self.s["circles"], 4)
        self.mark(self.ids[1:])
        self.run_action("confirm", self.start + timedelta(days=1), ids=self.ids,
                        day=(self.start + timedelta(days=1)).date())
        self.assertEqual(self.s["circles"], 4)

    def test_five_days_after_late_start(self):
        self.s.update(current=None, trial=5)
        self.run_action("start", self.start + timedelta(hours=6))
        self.assertEqual(self.s["trial_end"], "2027-01-06")

    def test_insufficient_balance(self):
        self.s["circles"] = 2
        self.run_action("confirm", self.start + timedelta(days=1), ids=self.ids,
                        day=(self.start + timedelta(days=1)).date())
        self.assertEqual((self.s["days"], self.s["circles"]), (0, 0))

    def test_local_sphere_and_optional_link(self):
        self.s.pop("spheres")
        self.run_action("sphere", name="Мои привычки")
        local = self.s["spheres"][0]["id"]
        self.run_action("folder", name="Утро")
        self.run_action("save", decision=Decision(
            name="Одна строка\nВторая строка", local_sphere=local, priority=2,
            folder=self.s["folders"][0]["id"]))
        key = self.s["catalog"][-1]["id"]
        self.run_action("add", ids=[key], day=self.start.date())
        snapshot = self.s["current"]["items"][-1]
        self.assertEqual(snapshot["name"], "Одна строка\nВторая строка")
        self.assertEqual(snapshot["sphere"], "")
        apply(self.s, Action(action="editSphere", revision=0, target=local, name="Мои привычки",
                             tracker_id="tracker"), self.start, {"tracker"})
        self.assertEqual(snapshot["sphere"], "")
        self.run_action("confirm", self.start + timedelta(days=1), ids=[key],
                        day=(self.start + timedelta(days=1)).date())
        self.assertEqual(self.s["current"]["items"][0]["sphere"], "tracker")
        self.assertEqual(self.s["current"]["items"][0]["priority"], 2)

    def test_legacy_link(self):
        self.s["catalog"][0].update(sphere="legacy", priority=1)
        self.run_action("confirm", self.start + timedelta(days=1), ids=self.ids,
                        day=(self.start + timedelta(days=1)).date())
        self.assertEqual(self.s["current"]["items"][0]["sphere"], "legacy")


    def test_preview_matches_close_without_mutation(self):
        from copy import deepcopy
        self.mark(self.ids)
        before = deepcopy(self.s)
        preview = closing_preview(self.s)
        self.assertEqual(self.s, before)
        self.assertTrue(preview["earned_circle"])
        self.assertEqual((preview["days"], preview["circles"]), (620, 6))
        self.run_action("confirm", self.start + timedelta(days=1), ids=self.ids,
                        day=(self.start + timedelta(days=1)).date())
        self.assertEqual(self.s["pending"][0], {k: v for k, v in preview.items() if k != "additional_spend"})

    def test_preview_only_charges_remaining_misses(self):
        self.run_action("refuse", day=self.start.date(), target=self.ids[0])
        self.mark(self.ids[2:])
        self.assertEqual(closing_preview(self.s)["additional_spend"], 1)
        self.assertEqual(self.s["circles"], 4)
        self.s["trial_end"] = "2027-01-01"
        self.assertEqual(closing_preview(self.s)["additional_spend"], 0)
        self.s["trial_end"] = ""
        self.s["days"] = 95
        self.assertTrue(closing_preview(self.s)["reset"])
        self.assertEqual(self.s["days"], 95)
