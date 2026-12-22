package com.astra.assistant.data

data class QuotaStatus(
    val date: String,
    val dailyUsed: Int,
    val dailyLimit: Int,
    val remaining: Int,
    val liveSessionsToday: Int,
    val errorsToday: Int,
    val warning: Boolean,
)

data class AuthStatusResponse(
    val needsSetup: Boolean,
    val envManaged: Boolean,
    val authenticated: Boolean,
    val quota: QuotaStatus? = null,
)

data class AuthSessionResponse(
    val token: String,
    val expiresAt: String,
    val envManaged: Boolean,
    val quota: QuotaStatus? = null,
)

data class LiveTokenResponse(
    val token: String,
    val expiresInMs: Long,
    val quota: QuotaStatus? = null,
)

data class ClarificationItem(
    val question: String,
    val suggestion: String,
    val answer: String = "",
)

data class ClarifyResponse(
    val needsClarification: Boolean,
    val reason: String,
    val questions: List<ClarificationItem>,
)

data class ProjectTaskItem(
    val id: String,
    val text: String,
    val done: Boolean = false,
)

data class ProjectPhaseItem(
    val title: String,
    val objective: String,
    val estimatedDuration: String,
    val tasks: List<ProjectTaskItem>,
)

data class ProjectPartItem(
    val name: String,
    val quantity: Int,
    val role: String,
    val category: String,
)

data class ProjectRecord(
    val id: String,
    val title: String,
    val description: String,
    val summary: String,
    val phases: List<ProjectPhaseItem>,
    val parts: List<ProjectPartItem>,
    val createdAt: Long,
)

data class InventoryItem(
    val id: String,
    val name: String,
    val category: String,
    val quantity: Int,
    val location: String = "",
    val note: String = "",
    val confidence: Int? = null,
    val addedAt: Long,
)

data class ScannedCandidate(
    val id: String,
    val name: String,
    val category: String,
    val quantity: Int,
    val confidence: Int,
    val note: String,
    val selected: Boolean = true,
)

data class ScanInventoryResponse(
    val sceneNote: String,
    val items: List<ScannedCandidate>,
)

data class ChatEntry(
    val id: String,
    val role: String, // "user" ou "astra"
    val text: String,
    val timestamp: Long = System.currentTimeMillis(),
)

enum class LiveStatus {
    DISCONNECTED,
    CONNECTING,
    LISTENING,
    SPEAKING,
    THINKING,
    ERROR,
}
