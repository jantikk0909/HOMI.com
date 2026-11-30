"""Experimental link-activity indicator. It does not locate or identify people."""
from collections import deque
import statistics


class LinkActivity:
    def __init__(self):
        self.points = deque(maxlen=9)
        self.active = False
        self.high = 0
        self.low = 0

    def reset(self):
        self.points.clear()
        self.active = False
        self.high = self.low = 0

    def update(self, at, value, baseline=None, calibrating=False):
        if value is None:
            self.reset()
            return self.result("no_signal")
        if self.points and at - self.points[-1][0] > 2.5:
            self.reset()
        self.points.append((at, value))
        if calibrating:
            self.active = False
            self.high = self.low = 0
            return self.result("calibrating")
        if not baseline:
            self.active = False
            self.high = self.low = 0
            return self.result("uncalibrated")
        threshold = max(1.5, baseline.get("step_mean", 0) * 2.5)
        if len(self.points) < 7:
            return self.result("warming_up", threshold=threshold)
        values = [v for _, v in self.points]
        feature = statistics.mean(abs(b-a) for a, b in zip(values, values[1:]))
        self.high = self.high + 1 if feature > threshold else 0
        self.low = self.low + 1 if feature < threshold * .65 else 0
        if not self.active and self.high >= 3:
            self.active = True
        if self.active and self.low >= 3:
            self.active = False
        return self.result("active" if self.active else "quiet", feature, threshold)

    def result(self, state, feature=None, threshold=None):
        return {"state": state, "feature_db": round(feature, 3) if feature is not None else None,
                "threshold_db": round(threshold, 3) if threshold is not None else None,
                "level": round(min(1, feature / (threshold * 2)), 3) if feature is not None and threshold else 0,
                "window_samples": len(self.points), "experimental": True}
