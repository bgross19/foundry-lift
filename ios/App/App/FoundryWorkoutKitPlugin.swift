import Foundation
import Capacitor
import HealthKit
#if canImport(WorkoutKit)
import WorkoutKit
#endif

@objc(FoundryHealthBridgePlugin)
public class FoundryHealthBridgePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FoundryHealthBridgePlugin"
    public let jsName = "FoundryHealthBridge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAuthorization", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveWorkout", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "fetchLatestRecovery", returnType: CAPPluginReturnPromise)
    ]

    private let healthStore = HKHealthStore()

    @objc func isAvailable(_ call: CAPPluginCall) {
        call.resolve([
            "available": HKHealthStore.isHealthDataAvailable(),
            "platform": "ios"
        ])
    }

    @objc func requestAuthorization(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["granted": false])
            return
        }

        var readTypes: Set<HKObjectType> = [HKObjectType.workoutType()]
        if let hrv = HKObjectType.quantityType(forIdentifier: .heartRateVariabilitySDNN) {
            readTypes.insert(hrv)
        }
        if let rhr = HKObjectType.quantityType(forIdentifier: .restingHeartRate) {
            readTypes.insert(rhr)
        }
        if let sleep = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) {
            readTypes.insert(sleep)
        }

        var shareTypes: Set<HKSampleType> = [HKObjectType.workoutType()]
        if let energy = HKObjectType.quantityType(forIdentifier: .activeEnergyBurned) {
            shareTypes.insert(energy)
        }

        healthStore.requestAuthorization(toShare: shareTypes, read: readTypes) { success, error in
            if let error = error {
                call.reject("HealthKit authorization failed: \(error.localizedDescription)")
                return
            }
            call.resolve(["granted": success])
        }
    }

    @objc func saveWorkout(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["saved": false])
            return
        }

        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let fallbackIso = ISO8601DateFormatter()

        let startStr = call.getString("startedAt") ?? ""
        let endStr = call.getString("completedAt") ?? ""
        let startDate = iso.date(from: startStr) ?? fallbackIso.date(from: startStr) ?? Date()
        let endDate = iso.date(from: endStr) ?? fallbackIso.date(from: endStr) ?? startDate.addingTimeInterval(1800)

        let appleTypeStr = call.getString("appleActivityType") ?? "traditionalStrengthTraining"
        let activityType: HKWorkoutActivityType = {
            switch appleTypeStr {
            case "flexibility":
                return .flexibility
            case "functionalStrengthTraining":
                return .functionalStrengthTraining
            default:
                return .traditionalStrengthTraining
            }
        }()

        let kcal = Double(call.getInt("estimatedActiveKcal") ?? 180)
        let config = HKWorkoutConfiguration()
        config.activityType = activityType

        let builder = HKWorkoutBuilder(healthStore: healthStore, configuration: config, device: .local())
        builder.beginCollection(withStart: startDate) { started, beginErr in
            guard started, beginErr == nil else {
                call.resolve(["saved": false])
                return
            }
            if let energyType = HKQuantityType.quantityType(forIdentifier: .activeEnergyBurned) {
                let sample = HKCumulativeQuantitySample(
                    type: energyType,
                    quantity: HKQuantity(unit: .kilocalorie(), doubleValue: kcal),
                    start: startDate,
                    end: endDate
                )
                builder.add([sample]) { _, _ in }
            }
            builder.endCollection(withEnd: endDate) { _, _ in
                builder.finishWorkout { workout, finishErr in
                    call.resolve(["saved": workout != nil && finishErr == nil])
                }
            }
        }
    }

    @objc func fetchLatestRecovery(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve([:])
            return
        }
        let todayStr = DateFormatter.localizedString(from: Date(), dateStyle: .short, timeStyle: .none)
        let localDayFormatter = DateFormatter()
        localDayFormatter.calendar = Calendar(identifier: .gregorian)
        localDayFormatter.locale = Locale(identifier: "en_US_POSIX")
        localDayFormatter.timeZone = .current
        localDayFormatter.dateFormat = "yyyy-MM-dd"
        let isoDay = localDayFormatter.string(from: Date())
        var hrvMs: Double?
        var restingHr: Double?
        var sleepMinutes: Int?

        let group = DispatchGroup()

        if let hrvType = HKQuantityType.quantityType(forIdentifier: .heartRateVariabilitySDNN) {
            group.enter()
            let sort = NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: false)
            let q = HKSampleQuery(sampleType: hrvType, predicate: nil, limit: 1, sortDescriptors: [sort]) { _, results, _ in
                if let sample = results?.first as? HKQuantitySample {
                    hrvMs = round(sample.quantity.doubleValue(for: .secondUnit(with: .milli)))
                }
                group.leave()
            }
            healthStore.execute(q)
        }

        if let rhrType = HKQuantityType.quantityType(forIdentifier: .restingHeartRate) {
            group.enter()
            let sort = NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: false)
            let q = HKSampleQuery(sampleType: rhrType, predicate: nil, limit: 1, sortDescriptors: [sort]) { _, results, _ in
                if let sample = results?.first as? HKQuantitySample {
                    restingHr = round(sample.quantity.doubleValue(for: HKUnit.count().unitDivided(by: .minute())))
                }
                group.leave()
            }
            healthStore.execute(q)
        }

        if let sleepType = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) {
            group.enter()
            let since = Date().addingTimeInterval(-36 * 3600)
            let pred = HKQuery.predicateForSamples(withStart: since, end: Date(), options: .strictStartDate)
            let q = HKSampleQuery(sampleType: sleepType, predicate: pred, limit: 50, sortDescriptors: nil) { _, results, _ in
                var totalSec: TimeInterval = 0
                for case let cat as HKCategorySample in (results ?? []) {
                    if cat.value != HKCategoryValueSleepAnalysis.awake.rawValue {
                        totalSec += cat.endDate.timeIntervalSince(cat.startDate)
                    }
                }
                if totalSec > 0 {
                    sleepMinutes = Int(round(totalSec / 60.0))
                }
                group.leave()
            }
            healthStore.execute(q)
        }

        group.notify(queue: .main) {
            var payload: [String: Any] = ["recordedDate": isoDay, "label": todayStr]
            if let hrvMs = hrvMs { payload["hrvMs"] = hrvMs }
            if let restingHr = restingHr { payload["restingHr"] = restingHr }
            if let sleepMinutes = sleepMinutes { payload["sleepDurationMin"] = sleepMinutes }
            call.resolve(payload)
        }
    }
}

@objc(FoundryWorkoutKitPlugin)
public class FoundryWorkoutKitPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FoundryWorkoutKitPlugin"
    public let jsName = "FoundryWorkoutKit"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isSupported", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scheduleWorkout", returnType: CAPPluginReturnPromise)
    ]

    @objc func isSupported(_ call: CAPPluginCall) {
        if #available(iOS 17.0, *) {
            #if canImport(WorkoutKit)
            call.resolve(["supported": WorkoutScheduler.isSupported])
            return
            #endif
        }
        call.resolve(["supported": false])
    }

    @objc func scheduleWorkout(_ call: CAPPluginCall) {
        guard #available(iOS 17.0, *) else {
            call.reject("Apple WorkoutKit requires iOS 17 or newer.")
            return
        }
        #if canImport(WorkoutKit)
        guard let workoutDict = call.getObject("workout") else {
            call.reject("Missing compiled workout payload")
            return
        }

        Task {
            let auth = await WorkoutScheduler.shared.requestAuthorization()
            guard auth == .authorized else {
                call.reject("WorkoutKit Apple Watch permission was not granted.")
                return
            }

            let displayName = (workoutDict["displayName"] as? String) ?? "Foundry Run"
            let activityTypeRaw = (workoutDict["activityType"] as? String) ?? "running"
            let activityType: HKWorkoutActivityType = activityTypeRaw == "cycling" ? .cycling : .running
            let blocksRaw = (workoutDict["blocks"] as? [[String: Any]]) ?? []

            func parseStep(_ s: [String: Any]) -> WorkoutStep {
                let goalType = (s["goalType"] as? String) ?? "open"
                let goalValue = (s["goalValue"] as? Double) ?? 0
                let goal: WorkoutGoal = {
                    if goalType == "distance", goalValue > 0 {
                        return .distance(goalValue, .meters)
                    }
                    if goalType == "time", goalValue > 0 {
                        return .time(goalValue, .seconds)
                    }
                    return .open
                }()
                var workoutStep = WorkoutStep(goal: goal)
                if let alertType = s["alertType"] as? String,
                   let low = s["alertLow"] as? Double,
                   let high = s["alertHigh"] as? Double {
                    let lo = min(low, high)
                    let hi = max(low, high)
                    if alertType == "speed_range" {
                        workoutStep.alert = SpeedRangeAlert.speed(lo...hi, unit: .metersPerSecond)
                    } else if alertType == "power_range" {
                        workoutStep.alert = PowerRangeAlert.power(lo...hi, unit: .watts)
                    } else if alertType == "power_zone" {
                        workoutStep.alert = PowerZoneAlert.power(zone: max(1, min(7, Int(low))))
                    } else if alertType == "heart_rate_zone" {
                        workoutStep.alert = HeartRateZoneAlert.heartRate(zone: max(1, min(5, Int(low))))
                    } else if alertType == "heart_rate_range" {
                        workoutStep.alert = HeartRateRangeAlert.heartRate(lo...hi)
                    }
                }
                return workoutStep
            }

            let warmupStep: WorkoutStep? = (workoutDict["warmup"] as? [String: Any]).map(parseStep)
            let cooldownStep: WorkoutStep? = (workoutDict["cooldown"] as? [String: Any]).map(parseStep)

            var intervalBlocks: [IntervalBlock] = []
            for b in blocksRaw {
                let iterations = max(1, (b["iterations"] as? Int) ?? 1)
                let stepsRaw = (b["steps"] as? [[String: Any]]) ?? []
                var steps: [IntervalStep] = []
                for s in stepsRaw {
                    let role = (s["role"] as? String) == "recovery" ? IntervalStep.Purpose.recovery : .work
                    steps.append(IntervalStep(role, step: parseStep(s)))
                }
                if !steps.isEmpty {
                    intervalBlocks.append(IntervalBlock(steps: steps, iterations: iterations))
                }
            }

            let custom = CustomWorkout(
                activity: activityType,
                location: .outdoor,
                displayName: displayName,
                warmup: warmupStep,
                blocks: intervalBlocks,
                cooldown: cooldownStep
            )
            let plan = WorkoutPlan(.custom(custom))
            let targetDate: DateComponents = {
                if let schedStr = workoutDict["scheduledDate"] as? String {
                    let parts = schedStr.prefix(10).split(separator: "-")
                    if parts.count == 3,
                       let y = Int(parts[0]),
                       let m = Int(parts[1]),
                       let d = Int(parts[2]) {
                        return DateComponents(calendar: Calendar.current, year: y, month: m, day: d, hour: 7)
                    }
                }
                return Calendar.current.dateComponents([.year, .month, .day, .hour], from: Date().addingTimeInterval(300))
            }()
            // Avoid duplicate same-day schedules with the same display name
            let existing = await WorkoutScheduler.shared.scheduledWorkouts
            let alreadyScheduled = existing.contains { scheduled in
                guard scheduled.date.year == targetDate.year,
                      scheduled.date.month == targetDate.month,
                      scheduled.date.day == targetDate.day else {
                    return false
                }
                if case .custom(let existingCustom) = scheduled.plan.workout {
                    return existingCustom.displayName == displayName
                }
                return false
            }
            if !alreadyScheduled {
                await WorkoutScheduler.shared.schedule(plan, at: targetDate)
            }
            call.resolve(["scheduled": true, "deduplicated": alreadyScheduled])
        }
        #else
        call.reject("WorkoutKit framework is unavailable in this build.")
        #endif
    }
}
