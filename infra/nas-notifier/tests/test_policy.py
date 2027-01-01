import unittest
from datetime import datetime

from notifier.config import ConfigError
from notifier.policy import NotificationPolicy


class NotificationPolicyTests(unittest.TestCase):
    def test_missing_policy_keeps_existing_behavior(self) -> None:
        policy = NotificationPolicy()
        self.assertTrue(policy.allows(datetime(2026, 1, 1, 2)))
        policy.validate_scheduled_time("08:00")

    def test_china_holiday_is_silent(self) -> None:
        policy = self.workday_policy()
        self.assertFalse(policy.allows(datetime(2026, 1, 1, 10)))

    def test_adjusted_weekend_workday_is_allowed(self) -> None:
        policy = self.workday_policy()
        self.assertTrue(policy.allows(datetime(2026, 1, 4, 10)))

    def test_china_workdays_2027(self) -> None:
        policy = self.workday_policy()
        for day, allowed in (
            (datetime(2027, 1, 1, 10), False),   # 元旦
            (datetime(2027, 1, 4, 10), True),    # 普通工作日
            (datetime(2027, 1, 10, 10), False),  # 普通周日
            (datetime(2027, 1, 31, 10), True),   # 春节调休，周日上班
            (datetime(2027, 2, 8, 10), False),   # 春节假期，周一休息
        ):
            with self.subTest(day=day):
                self.assertEqual(policy.allows(day), allowed)

    def test_time_ranges_include_start_and_exclude_end(self) -> None:
        policy = self.workday_policy()
        self.assertTrue(policy.allows(datetime(2026, 1, 4, 9)))
        self.assertFalse(policy.allows(datetime(2026, 1, 4, 12)))
        self.assertTrue(policy.allows(datetime(2026, 1, 4, 13)))
        self.assertFalse(policy.allows(datetime(2026, 1, 4, 18)))

    def test_scheduled_time_must_be_inside_a_range(self) -> None:
        policy = self.workday_policy()
        policy.validate_scheduled_time("09:00")
        with self.assertRaisesRegex(ConfigError, "不在"):
            policy.validate_scheduled_time("08:00")

    def test_invalid_calendar_is_rejected(self) -> None:
        with self.assertRaisesRegex(ConfigError, "calendar"):
            NotificationPolicy({"enabled": True, "calendar": "unknown"})

    @staticmethod
    def workday_policy() -> NotificationPolicy:
        return NotificationPolicy(
            {
                "enabled": True,
                "calendar": "china_workdays",
                "time_ranges": [
                    {"start": "09:00", "end": "12:00"},
                    {"start": "13:00", "end": "18:00"},
                ],
            }
        )


if __name__ == "__main__":
    unittest.main()
