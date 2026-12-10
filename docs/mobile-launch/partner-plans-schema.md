# Foundry Partner Running Plan Schema (`foundry-plan/v1`)

Foundry supports importing external multi-week running plans from partner coaches, running clubs, and **TempoHQ** via an open, versioned JSON format (`foundry-plan/v1`) directly inside **Run → Plans → Partner JSON**.

---

## Key Design Benefits for Partners & Athletes
1. **Partner Attribution Preserved:** Every plan displays the partner's `name`, `tagline`, `badgeLabel`, `websiteUrl`, and optional `license` both before import and in the athlete's Active Race Block banner.
2. **Automatic Unit Scaling (`mi` / `km`):** Partners can author road segments in `"mi"` or `"km"`; Foundry automatically converts road distances to the athlete's preferred unit while preserving exact meter-based track repeats (e.g. `400m`, `800m`, `1000m`).
3. **Live Pace Zone Binding:** Use `"target": { "type": "pace_zone", "paceZone": "easy" | "marathon" | "threshold" | "interval" | "repetition" }` so each athlete's imported workouts automatically display their personal pace ranges and export matching Garmin `.fit` / Training API targets.

---

## Schema Reference (`FoundryRunPlanV1`)

```json
{
  "schemaVersion": "foundry-plan/v1",
  "id": "partner-coach-5k-kickstart",
  "name": "Partner Coach 4-Week 5K Kickstart",
  "distance": "5k",
  "level": "base",
  "weeksCount": 4,
  "daysPerWeek": 3,
  "peakWeeklyMiles": 12,
  "summary": "Compact 4-week 5K kickstart.",
  "tags": ["Partner Coach", "3 Days/Wk"],
  "provider": {
    "id": "midwest-distance",
    "name": "Midwest Distance Collective",
    "tagline": "Community road & track plans",
    "badgeLabel": "Partner Coach",
    "websiteUrl": "https://foundrylift.com/",
    "license": "Free for Foundry athletes"
  },
  "weeks": [
    {
      "weekNumber": 1,
      "phase": "Base",
      "focusNote": "Easy aerobic build",
      "days": [
        {
          "dayOfWeek": 1,
          "title": "Easy 2.5 mi",
          "runCategory": "easy",
          "priority": "easy",
          "notes": "Conversational effort.",
          "steps": [
            {
              "kind": "step",
              "id": "s1",
              "label": "Easy Aerobic",
              "intensity": "active",
              "durationType": "distance",
              "durationValue": 2.5,
              "durationUnit": "mi",
              "target": { "type": "pace_zone", "paceZone": "easy" }
            }
          ]
        }
      ]
    }
  ]
}
```

### Field Notes
- `distance`: `"5k" | "10k" | "half" | "marathon"`
- `level`: `"base" | "performance"`
- `weeks[].phase`: `"Base" | "Build" | "Cutback" | "Peak" | "Taper" | "Race Week"`
- `days[].dayOfWeek`: integer `0` (Monday) through `6` (Sunday)
- `days[].runCategory`: `"easy" | "recovery" | "workout" | "tempo" | "long_run" | "race"`
- `days[].priority`: `"easy" | "key" | "long_run" | "race"` (include one `"race"` event in the final week so Race-Date anchoring places it directly on the athlete's chosen Race Day!)
- `steps[]`: supports `"kind": "step"` (`durationType`: `"distance" | "time" | "open"`) and `"kind": "repeat"` (`repeatCount` + nested `steps`).
