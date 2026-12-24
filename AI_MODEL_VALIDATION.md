# RakshaPath — AI Flood Model Audit & Validation

**Model:** `FloodModel` (`backend/raksh_path/core/flood_model.py`) — LightGBM Classifier + Regressor + Physics Runoff Baseline.

## Audit Findings
1. **Dataset Origin & Synthetic Proportion:** **100% synthetic** (`generate_training_data()`), calibrated to Prayagraj terrain ranges (`elevation_m` 75–96m, `base_river` 74.0m) with Gaussian noise (`std=0.04`).
2. **Real-World Observations:** None in training data; live observations are ingested separately via `OpenMeteoWeatherAdapter` / `OpenMeteoFloodAdapter`.
3. **Evaluation Methodology:** Random 75/25 `train_test_split` on synthetic samples — does not test geographic generalization across mountain/coastal basins or temporal out-of-time splits.
4. **Operational Policy:**
   - The LightGBM model is retained strictly in **ADVISORY / EXPERIMENTAL MODE**.
   - A machine learning prediction **never overrides** an official road closure or verified field observation.
   - Forecast rainfall is separated from confirmed ground observations.
