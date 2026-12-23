package com.foundrylift.app

import androidx.activity.result.ActivityResultLauncher
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.time.Duration
import java.time.Instant
import java.time.ZoneId

@CapacitorPlugin(name = "FoundryHealthBridge")
class FoundryHealthConnectPlugin : Plugin() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val requiredPermissions = setOf(
        HealthPermission.getWritePermission(ExerciseSessionRecord::class),
        HealthPermission.getReadPermission(SleepSessionRecord::class)
    )

    private var pendingAuthCall: PluginCall? = null
    private var requestPermissionsLauncher: ActivityResultLauncher<Set<String>>? = null

    override fun load() {
        super.load()
        requestPermissionsLauncher = bridge.registerForActivityResult(
            PermissionController.createRequestPermissionResultContract()
        ) { granted ->
            val call = pendingAuthCall
            pendingAuthCall = null
            if (call != null) {
                call.resolve(
                    JSObject().apply {
                        put("granted", granted.containsAll(requiredPermissions))
                    }
                )
            }
        }
    }

    override fun handleOnDestroy() {
        scope.cancel()
        pendingAuthCall = null
        super.handleOnDestroy()
    }

    @PluginMethod
    fun isAvailable(call: PluginCall) {
        val status = HealthConnectClient.getSdkStatus(context)
        call.resolve(
            JSObject().apply {
                put("available", status == HealthConnectClient.SDK_AVAILABLE)
                put("sdkStatus", status)
                put("platform", "android")
            }
        )
    }

    @PluginMethod
    fun requestAuthorization(call: PluginCall) {
        val status = HealthConnectClient.getSdkStatus(context)
        if (status == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) {
            call.resolve(
                JSObject().apply {
                    put("granted", false)
                    put("error", "Health Connect needs to be installed or updated on this device.")
                }
            )
            return
        }
        if (status != HealthConnectClient.SDK_AVAILABLE) {
            call.resolve(
                JSObject().apply {
                    put("granted", false)
                    put("error", "Health Connect is not available on this device.")
                }
            )
            return
        }

        val client = HealthConnectClient.getOrCreate(context)
        scope.launch {
            runCatching {
                val granted = client.permissionController.getGrantedPermissions()
                if (granted.containsAll(requiredPermissions)) {
                    call.resolve(JSObject().apply { put("granted", true) })
                    return@launch
                }
                val launcher = requestPermissionsLauncher
                if (launcher == null) {
                    call.resolve(
                        JSObject().apply {
                            put("granted", false)
                            put("error", "Health Connect permission launcher is not initialized.")
                        }
                    )
                    return@launch
                }
                bridge.executeOnMainThread {
                    pendingAuthCall?.resolve(
                        JSObject().apply {
                            put("granted", false)
                            put("error", "Superseded by a newer Health Connect permission request.")
                        }
                    )
                    pendingAuthCall = call
                    launcher.launch(requiredPermissions)
                }
            }.onFailure { err ->
                call.resolve(
                    JSObject().apply {
                        put("granted", false)
                        put("error", err.message ?: "Failed checking Health Connect permissions.")
                    }
                )
            }
        }
    }

    @PluginMethod
    fun saveWorkout(call: PluginCall) {
        val status = HealthConnectClient.getSdkStatus(context)
        if (status != HealthConnectClient.SDK_AVAILABLE) {
            call.resolve(JSObject().apply { put("saved", false) })
            return
        }
        val client = HealthConnectClient.getOrCreate(context)
        val parsedStart = runCatching { Instant.parse(call.getString("startedAt")) }
            .getOrElse { Instant.now().minusSeconds(1800) }
        val end = runCatching { Instant.parse(call.getString("completedAt")) }
            .getOrElse { Instant.now() }
        val start = if (parsedStart.isBefore(end)) parsedStart else end.minusSeconds(60)
        val zoneRules = ZoneId.systemDefault().rules
        val startOffset = zoneRules.getOffset(start)
        val endOffset = zoneRules.getOffset(end)
        val title = call.getString("title") ?: "Foundry Workout"
        val notes = call.getString("notes") ?: ""
        val typeStr = call.getString("androidExerciseType") ?: "EXERCISE_TYPE_WEIGHTLIFTING"
        val exerciseType = when (typeStr) {
            "EXERCISE_TYPE_STRETCHING" -> ExerciseSessionRecord.EXERCISE_TYPE_STRETCHING
            "EXERCISE_TYPE_CALISTHENICS" -> ExerciseSessionRecord.EXERCISE_TYPE_CALISTHENICS
            else -> ExerciseSessionRecord.EXERCISE_TYPE_WEIGHTLIFTING
        }

        scope.launch {
            runCatching {
                val record = ExerciseSessionRecord(
                    startTime = start,
                    startZoneOffset = startOffset,
                    endTime = end,
                    endZoneOffset = endOffset,
                    exerciseType = exerciseType,
                    title = title,
                    notes = notes
                )
                client.insertRecords(listOf(record))
                call.resolve(JSObject().apply { put("saved", true) })
            }.onFailure {
                call.resolve(JSObject().apply { put("saved", false) })
            }
        }
    }

    @PluginMethod
    fun fetchLatestRecovery(call: PluginCall) {
        val status = HealthConnectClient.getSdkStatus(context)
        if (status != HealthConnectClient.SDK_AVAILABLE) {
            call.resolve(JSObject())
            return
        }
        val client = HealthConnectClient.getOrCreate(context)
        val sleepReadPermission = HealthPermission.getReadPermission(SleepSessionRecord::class)
        val now = Instant.now()
        val window = TimeRangeFilter.between(now.minusSeconds(36 * 3600), now)

        scope.launch {
            val result = JSObject()
            runCatching {
                val granted = client.permissionController.getGrantedPermissions()
                if (!granted.contains(sleepReadPermission)) {
                    return@runCatching
                }
                val sleeps = client.readRecords(
                    ReadRecordsRequest(SleepSessionRecord::class, window)
                ).records
                if (sleeps.isEmpty()) {
                    return@runCatching
                }

                // Isolate the most recent sleep episode (sessions ending within 14h of the latest endTime)
                // so a prior night inside the 36h query window never masks a <6h night.
                val latestEnd = sleeps.maxOf { it.endTime }
                val episodeCutoff = latestEnd.minusSeconds(14 * 3600)
                val episodeSleeps = sleeps.filter { !it.endTime.isBefore(episodeCutoff) }
                val episodeStart = episodeSleeps.minOf { it.startTime }

                val aggregatedDuration = runCatching {
                    client.aggregate(
                        AggregateRequest(
                            metrics = setOf(SleepSessionRecord.SLEEP_DURATION_TOTAL),
                            timeRangeFilter = TimeRangeFilter.between(episodeStart, latestEnd)
                        )
                    )[SleepSessionRecord.SLEEP_DURATION_TOTAL]
                }.getOrNull()

                val totalMin = aggregatedDuration?.toMinutes()?.toInt()
                    ?: mergeAndSumSleepMinutes(episodeSleeps)

                if (totalMin > 0) {
                    val zone = episodeSleeps.maxByOrNull { it.endTime }?.endZoneOffset
                        ?: ZoneId.systemDefault()
                    val recordedDate = latestEnd.atZone(zone).toLocalDate().toString()
                    result.put("recordedDate", recordedDate)
                    result.put("sleepDurationMin", totalMin)
                }
            }
            call.resolve(result)
        }
    }

    private fun mergeAndSumSleepMinutes(records: List<SleepSessionRecord>): Int {
        if (records.isEmpty()) return 0
        val sorted = records.sortedBy { it.startTime }
        var totalMinutes = 0L
        var currentStart = sorted[0].startTime
        var currentEnd = sorted[0].endTime
        for (i in 1 until sorted.size) {
            val rec = sorted[i]
            if (!rec.startTime.isAfter(currentEnd)) {
                if (rec.endTime.isAfter(currentEnd)) {
                    currentEnd = rec.endTime
                }
            } else {
                totalMinutes += Duration.between(currentStart, currentEnd).toMinutes().coerceAtLeast(0L)
                currentStart = rec.startTime
                currentEnd = rec.endTime
            }
        }
        totalMinutes += Duration.between(currentStart, currentEnd).toMinutes().coerceAtLeast(0L)
        return totalMinutes.toInt()
    }
}
