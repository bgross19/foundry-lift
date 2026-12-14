package com.foundrylift.app

import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

@CapacitorPlugin(name = "FoundryHealthBridge")
class FoundryHealthConnectPlugin : Plugin() {

    private val scope = CoroutineScope(Dispatchers.IO)

    private val requiredPermissions = setOf(
        HealthPermission.getWritePermission(ExerciseSessionRecord::class),
        HealthPermission.getReadPermission(SleepSessionRecord::class),
        HealthPermission.getReadPermission(HeartRateVariabilityRmssdRecord::class),
        HealthPermission.getReadPermission(RestingHeartRateRecord::class)
    )

    @PluginMethod
    fun isAvailable(call: PluginCall) {
        val status = HealthConnectClient.getSdkStatus(context)
        call.resolve(
            JSObject().apply {
                put("available", status == HealthConnectClient.SDK_AVAILABLE)
                put("platform", "android")
            }
        )
    }

    @PluginMethod
    fun requestAuthorization(call: PluginCall) {
        val status = HealthConnectClient.getSdkStatus(context)
        if (status != HealthConnectClient.SDK_AVAILABLE) {
            call.resolve(JSObject().apply { put("granted", false) })
            return
        }
        val client = HealthConnectClient.getOrCreate(context)
        scope.launch {
            val granted = client.permissionController.getGrantedPermissions()
            if (granted.containsAll(requiredPermissions)) {
                call.resolve(JSObject().apply { put("granted", true) })
            } else {
                call.resolve(JSObject().apply { put("granted", false) })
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
        val start = runCatching { Instant.parse(call.getString("startedAt")) }.getOrElse { Instant.now().minusSeconds(1800) }
        val end = runCatching { Instant.parse(call.getString("completedAt")) }.getOrElse { Instant.now() }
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
                    startZoneOffset = ZoneOffset.UTC,
                    endTime = end,
                    endZoneOffset = ZoneOffset.UTC,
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
        val now = Instant.now()
        val window = TimeRangeFilter.between(now.minusSeconds(36 * 3600), now)

        scope.launch {
            val result = JSObject().apply {
                put("recordedDate", LocalDate.now().toString())
            }
            runCatching {
                val hrv = client.readRecords(ReadRecordsRequest(HeartRateVariabilityRmssdRecord::class, window)).records.lastOrNull()
                if (hrv != null) result.put("hrvMs", kotlin.math.round(hrv.heartRateVariabilityMillis))

                val rhr = client.readRecords(ReadRecordsRequest(RestingHeartRateRecord::class, window)).records.lastOrNull()
                if (rhr != null) result.put("restingHr", rhr.beatsPerMinute)

                val sleeps = client.readRecords(ReadRecordsRequest(SleepSessionRecord::class, window)).records
                val totalMin = sleeps.sumOf { Duration.between(it.startTime, it.endTime).toMinutes() }
                if (totalMin > 0) result.put("sleepDurationMin", totalMin.toInt())
            }
            call.resolve(result)
        }
    }
}
