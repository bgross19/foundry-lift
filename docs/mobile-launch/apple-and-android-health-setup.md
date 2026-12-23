# Apple Watch (HealthKit + WorkoutKit) & Android Health Connect Setup

Apple Watch and Android Wear OS watches do **not** offer web/cloud OAuth APIs — health data stays encrypted on the user's phone. Foundry includes native Capacitor bridge plugins ready to drop into the iOS Xcode and Android Studio projects once generated with `npx cap add ios` / `npx cap add android`.

---

## 1. iOS & Apple Watch (`FoundryWorkoutKitPlugin.swift`)

Source file: [`native-plugins/ios/FoundryWorkoutKitPlugin.swift`](../../native-plugins/ios/FoundryWorkoutKitPlugin.swift)

1. Generate/sync the Capacitor iOS project:
   ```bash
   npm run build:mobile
   npx cap add ios
   npx cap sync ios
   ```
2. Copy `native-plugins/ios/FoundryWorkoutKitPlugin.swift` into `ios/App/App/` and add it to the `App` target in Xcode (`npx cap open ios`).
3. In Xcode **Signing & Capabilities**, add **HealthKit** (and set deployment target to **iOS 17.0+** so `WorkoutKit` compiles cleanly).
4. In `ios/App/App/Info.plist`, add usage descriptions:
   - `NSHealthShareUsageDescription`: `"Foundry reads HRV, resting heart rate, and sleep duration from Apple Health to display daily recovery alongside muscle readiness."`
   - `NSHealthUpdateUsageDescription`: `"Foundry saves your completed strength, mobility, and physical therapy workouts to Apple Health so they count toward your Activity rings."`
5. Register `FoundryHealthBridgePlugin` and `FoundryWorkoutKitPlugin` in your Capacitor `CAPBridgeViewController` (or Capacitor's auto-registered Swift `@objc` plugin package).

Once bundled:
- **Settings → Watches & Recovery Wearables** unlocks the native Apple Health toggle.
- Finishing a lift/PT/mobility session automatically logs it to Apple HealthKit (closing Exercise & Move rings).
- **Plan → Planned Runs** displays a 1-tap **Apple Watch** button that schedules structured intervals directly into Apple's native watchOS **Workout** app via `WorkoutKit`.

---

## 2. Android & Wear OS (`FoundryHealthConnectPlugin.kt`)

Source file: [`native-plugins/android/FoundryHealthConnectPlugin.kt`](../../native-plugins/android/FoundryHealthConnectPlugin.kt)

1. Generate/sync the Capacitor Android project:
   ```bash
   npm run build:mobile
   npx cap add android
   npx cap sync android
   ```
2. Copy `native-plugins/android/FoundryHealthConnectPlugin.kt` into `android/app/src/main/java/com/foundrylift/app/`.
3. Add the Health Connect dependency to `android/app/build.gradle`:
   ```groovy
   implementation "androidx.health.connect:connect-client:1.1.0-alpha11"
   ```
4. Declare Health Connect permissions in `android/app/src/main/AndroidManifest.xml` (`WRITE_EXERCISE`, `READ_SLEEP`), enable the Kotlin Android Gradle plugin so `.kt` files compile, add the Health Connect permission rationale intent filter (`androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE`), and register `FoundryHealthConnectPlugin.class` in `MainActivity.java`.
