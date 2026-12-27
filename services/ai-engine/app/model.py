"""Resolution-time model: gradient boosting on category and severity, always reported next to a plain baseline."""

import numpy as np
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.metrics import mean_absolute_error
from sklearn.pipeline import Pipeline, make_pipeline
from sklearn.preprocessing import OrdinalEncoder

MIN_ROWS = 50


def build() -> Pipeline:
    return make_pipeline(
        OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1),
        # Absolute error resists the long tail of complaints that stall for weeks.
        HistGradientBoostingRegressor(
            loss="absolute_error", max_iter=120, max_leaf_nodes=8, min_samples_leaf=8,
            learning_rate=0.06, categorical_features=[0, 1], random_state=0,
        ),
    )


def train_and_predict(features: list[tuple[str, str]], hours: list[float], queries: list[tuple[str, str]]) -> dict:
    """History must be in time order: the last 20% is held out, so the test never peeks into the future."""
    if len(features) < MIN_ROWS:
        raise ValueError(f"need at least {MIN_ROWS} resolved complaints")
    x, y = np.array(features, dtype=object), np.array(hours, dtype=float)
    cut = int(len(y) * 0.8)
    held_out = build().fit(x[:cut], y[:cut]).predict(x[cut:])
    baseline = np.full(len(y) - cut, np.median(y[:cut]))
    final = build().fit(x, y)
    predictions = final.predict(np.array(queries, dtype=object)) if queries else []
    return {
        "model": "Gradient-boosted trees on category and severity",
        "evaluation": {
            "method": "Time-ordered 80/20 holdout",
            "trainSize": cut,
            "testSize": len(y) - cut,
            "maeHours": round(float(mean_absolute_error(y[cut:], held_out)), 1),
            "baselineMaeHours": round(float(mean_absolute_error(y[cut:], baseline)), 1),
            "baseline": "Overall median",
        },
        "predictions": [round(max(0.0, float(p)), 1) for p in predictions],
    }
