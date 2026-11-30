"""Artificial fixtures validate state transitions, not human-detection accuracy."""
import unittest
from activity import LinkActivity
from server import Lab


class ActivityTests(unittest.TestCase):
    def setUp(self):
        self.indicator = LinkActivity()
        self.t = 0
        self.baseline = {"step_mean": .3}

    def feed(self, values, baseline=True):
        state = None
        for value in values:
            state = self.indicator.update(self.t, value, self.baseline if baseline else None)
            self.t += 1
        return state

    def test_quiet_active_and_recovery(self):
        self.assertEqual(self.feed([-42] * 12)["state"], "quiet")
        self.assertEqual(self.feed([-40, -46] * 10)["state"], "active")
        self.assertEqual(self.feed([-43] * 20)["state"], "quiet")

    def test_no_inference_without_baseline(self):
        self.assertEqual(self.feed([-30, -70] * 12, baseline=False)["state"], "uncalibrated")

    def test_signal_loss_clears_activity(self):
        self.feed([-40, -46] * 10)
        state = self.indicator.update(self.t, None, self.baseline)
        self.assertEqual(state["state"], "no_signal")
        self.assertEqual(state["level"], 0)
        self.assertEqual(state["window_samples"], 0)

    def test_gap_requires_new_window(self):
        self.feed([-40, -46] * 10)
        state = self.indicator.update(self.t + 10, -43, self.baseline)
        self.assertEqual(state["state"], "warming_up")
        self.assertEqual(state["window_samples"], 1)

    def test_manual_labels_do_not_create_activity(self):
        class Probe:
            def read(self):
                return {"ok": True, "rssi_dbm": -42, "adapter_key": "fixture", "adapter": "TEST", "adapters": [], "message": "TEST"}
        lab = Lab(Probe())
        lab.tick()
        lab.action({"action": "calibrate"})
        for _ in range(30):
            lab.tick()
        lab.action({"action": "label", "label": "moving"})
        for _ in range(12):
            lab.tick()
        self.assertEqual(lab.snapshot()["activity"]["state"], "quiet")
        self.assertEqual(lab.snapshot()["label"], "moving")


if __name__ == "__main__":
    unittest.main(verbosity=2)
