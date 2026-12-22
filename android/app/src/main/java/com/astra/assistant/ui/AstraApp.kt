package com.astra.assistant.ui

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Build
import androidx.compose.material.icons.rounded.Inventory2
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import com.astra.assistant.data.AstraApiClient
import com.astra.assistant.data.AstraApiException
import com.astra.assistant.data.ClarificationItem
import com.astra.assistant.data.InventoryItem
import com.astra.assistant.data.LiveStatus
import com.astra.assistant.data.LocalStore
import com.astra.assistant.data.ProjectRecord
import com.astra.assistant.data.QuotaStatus
import com.astra.assistant.data.ScannedCandidate
import com.astra.assistant.live.AstraLiveManager
import com.astra.assistant.ui.components.AstraBackground
import com.astra.assistant.ui.screens.AuthScreen
import com.astra.assistant.ui.screens.InventoryScreen
import com.astra.assistant.ui.screens.ProjectsScreen
import com.astra.assistant.ui.screens.SettingsScreen
import com.astra.assistant.ui.screens.VoiceScreen
import com.astra.assistant.ui.theme.AstraCyan
import com.astra.assistant.ui.theme.AstraObsidian
import com.astra.assistant.ui.theme.AstraSurface
import com.astra.assistant.ui.theme.AstraTextMuted
import kotlinx.coroutines.launch
import java.io.ByteArrayOutputStream
import java.util.UUID

@Composable
fun AstraApp() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    val store = remember { LocalStore(context) }
    var serverUrl by remember { mutableStateOf(store.loadServerUrl()) }
    var authenticated by remember { mutableStateOf(false) }
    var needsSetup by remember { mutableStateOf(false) }
    var authLoading by remember { mutableStateOf(false) }
    var authError by remember { mutableStateOf<String?>(null) }
    var quota by remember { mutableStateOf<QuotaStatus?>(null) }

    var projects by remember { mutableStateOf(store.loadProjects()) }
    var inventory by remember { mutableStateOf(store.loadInventory()) }

    var projectBusy by remember { mutableStateOf(false) }
    var projectError by remember { mutableStateOf<String?>(null) }
    var pendingIdea by remember { mutableStateOf("") }
    var clarifications by remember { mutableStateOf<List<ClarificationItem>>(emptyList()) }

    var scanning by remember { mutableStateOf(false) }
    var scanNote by remember { mutableStateOf("") }
    var scanCandidates by remember { mutableStateOf<List<ScannedCandidate>>(emptyList()) }
    var scanError by remember { mutableStateOf<String?>(null) }

    var currentTab by remember { mutableIntStateOf(0) }

    val apiClient = remember {
        AstraApiClient(
            baseUrl = serverUrl,
            onUnauthorized = {
                authenticated = false
                authError = "Session expirée. Saisissez de nouveau votre code d’accès."
            },
        )
    }

    val liveManager = remember {
        AstraLiveManager(
            apiClient = apiClient,
            getContextSummary = {
                val pSummary = projects.take(5).joinToString("; ") { it.title }
                val iSummary = inventory.take(15).joinToString(", ") { "${it.name} (${it.quantity})" }
                "Projets: ${pSummary.ifBlank { "aucun" }}. Stock: ${iSummary.ifBlank { "vide" }}."
            },
            onQuotaUpdate = { quota = it },
        )
    }

    DisposableEffect(Unit) {
        onDispose { liveManager.release() }
    }

    val liveStatus by liveManager.status.collectAsState()
    val muted by liveManager.muted.collectAsState()
    val energy by liveManager.energy.collectAsState()
    val inputTranscript by liveManager.inputTranscript.collectAsState()
    val outputTranscript by liveManager.outputTranscript.collectAsState()
    val messages by liveManager.messages.collectAsState()
    val liveError by liveManager.error.collectAsState()

    val refreshAuthStatus: () -> Unit = {
        scope.launch {
            authLoading = true
            authError = null
            try {
                val status = apiClient.getAuthStatus()
                needsSetup = status.needsSetup
                authenticated = status.authenticated
                quota = status.quota
            } catch (e: AstraApiException) {
                authError = e.message
            } finally {
                authLoading = false
            }
        }
    }

    LaunchedEffect(Unit) {
        refreshAuthStatus()
    }

    val micPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) {
            liveManager.start()
        }
    }

    val cameraPreviewLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.TakePicturePreview(),
    ) { bitmap: Bitmap? ->
        if (bitmap == null) return@rememberLauncherForActivityResult
        scope.launch {
            scanning = true
            scanError = null
            try {
                val out = ByteArrayOutputStream()
                bitmap.compress(Bitmap.CompressFormat.JPEG, 82, out)
                val b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
                val res = apiClient.scanInventoryImage(b64, "image/jpeg")
                scanNote = res.sceneNote
                scanCandidates = res.items
            } catch (e: AstraApiException) {
                scanError = e.message
            } finally {
                scanning = false
            }
        }
    }

    val cameraPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) {
            cameraPreviewLauncher.launch(null)
        } else {
            scanError = "Autorisez la caméra pour scanner vos composants."
        }
    }

    Box(modifier = Modifier.fillMaxSize()) {
        AstraBackground()

        if (!authenticated) {
            AuthScreen(
                serverUrl = serverUrl,
                needsSetup = needsSetup,
                loading = authLoading,
                errorMessage = authError,
                onServerUrlChanged = { next ->
                    serverUrl = next
                    apiClient.baseUrl = next
                    store.saveServerUrl(next)
                },
                onRetryStatus = refreshAuthStatus,
                onSubmitPasscode = { passcode ->
                    scope.launch {
                        authLoading = true
                        authError = null
                        try {
                            val res = if (needsSetup) {
                                apiClient.setupPasscode(passcode)
                            } else {
                                apiClient.loginPasscode(passcode)
                            }
                            quota = res.quota
                            needsSetup = false
                            authenticated = true
                        } catch (e: AstraApiException) {
                            authError = e.message
                        } finally {
                            authLoading = false
                        }
                    }
                },
            )
        } else {
            Scaffold(
                containerColor = Color.Transparent,
                bottomBar = {
                    NavigationBar(containerColor = AstraSurface.copy(alpha = 0.96f)) {
                        val navColors = NavigationBarItemDefaults.colors(
                            selectedIconColor = AstraObsidian,
                            selectedTextColor = AstraCyan,
                            indicatorColor = AstraCyan,
                            unselectedIconColor = AstraTextMuted,
                            unselectedTextColor = AstraTextMuted,
                        )
                        NavigationBarItem(
                            selected = currentTab == 0,
                            onClick = { currentTab = 0 },
                            icon = { Icon(Icons.Rounded.Mic, contentDescription = null) },
                            label = { Text("Astra") },
                            colors = navColors,
                        )
                        NavigationBarItem(
                            selected = currentTab == 1,
                            onClick = { currentTab = 1 },
                            icon = { Icon(Icons.Rounded.Build, contentDescription = null) },
                            label = { Text("Projets") },
                            colors = navColors,
                        )
                        NavigationBarItem(
                            selected = currentTab == 2,
                            onClick = { currentTab = 2 },
                            icon = { Icon(Icons.Rounded.Inventory2, contentDescription = null) },
                            label = { Text("Stock") },
                            colors = navColors,
                        )
                        NavigationBarItem(
                            selected = currentTab == 3,
                            onClick = { currentTab = 3 },
                            icon = { Icon(Icons.Rounded.Settings, contentDescription = null) },
                            label = { Text("Réglages") },
                            colors = navColors,
                        )
                    }
                },
            ) { padding ->
                Box(modifier = Modifier.padding(padding)) {
                    when (currentTab) {
                        0 -> VoiceScreen(
                            status = liveStatus,
                            muted = muted,
                            energy = energy,
                            inputTranscript = inputTranscript,
                            outputTranscript = outputTranscript,
                            messages = messages,
                            error = liveError,
                            onToggleConnection = {
                                val active = liveStatus == LiveStatus.CONNECTING ||
                                    liveStatus == LiveStatus.LISTENING ||
                                    liveStatus == LiveStatus.SPEAKING ||
                                    liveStatus == LiveStatus.THINKING
                                if (active) {
                                    liveManager.stop()
                                } else {
                                    val granted = ContextCompat.checkSelfPermission(
                                        context,
                                        Manifest.permission.RECORD_AUDIO,
                                    ) == PackageManager.PERMISSION_GRANTED
                                    if (granted) {
                                        liveManager.start()
                                    } else {
                                        micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                                    }
                                }
                            },
                            onToggleMute = { liveManager.toggleMute() },
                            onSendText = { liveManager.sendText(it) },
                        )

                        1 -> ProjectsScreen(
                            projects = projects,
                            busy = projectBusy,
                            errorMessage = projectError,
                            pendingIdea = pendingIdea,
                            clarifications = clarifications,
                            onStartClarify = { idea ->
                                scope.launch {
                                    projectBusy = true
                                    projectError = null
                                    try {
                                        val res = apiClient.clarifyProject(idea)
                                        if (res.needsClarification && res.questions.isNotEmpty()) {
                                            pendingIdea = idea
                                            clarifications = res.questions
                                        } else {
                                            val created = apiClient.generateProjectPlan(idea, emptyList())
                                            projects = listOf(created) + projects
                                            store.saveProjects(projects)
                                        }
                                    } catch (e: AstraApiException) {
                                        projectError = e.message
                                    } finally {
                                        projectBusy = false
                                    }
                                }
                            },
                            onGeneratePlan = { idea, answers ->
                                scope.launch {
                                    projectBusy = true
                                    projectError = null
                                    try {
                                        val created = apiClient.generateProjectPlan(idea, answers)
                                        projects = listOf(created) + projects
                                        store.saveProjects(projects)
                                        clarifications = emptyList()
                                        pendingIdea = ""
                                    } catch (e: AstraApiException) {
                                        projectError = e.message
                                    } finally {
                                        projectBusy = false
                                    }
                                }
                            },
                            onCancelDraft = {
                                clarifications = emptyList()
                                pendingIdea = ""
                            },
                            onToggleTask = { projectId, taskId ->
                                projects = projects.map { proj ->
                                    if (proj.id != projectId) proj else proj.copy(
                                        phases = proj.phases.map { ph ->
                                            ph.copy(
                                                tasks = ph.tasks.map { tk ->
                                                    if (tk.id == taskId) tk.copy(done = !tk.done) else tk
                                                },
                                            )
                                        },
                                    )
                                }
                                store.saveProjects(projects)
                            },
                            onDeleteProject = { projectId ->
                                projects = projects.filterNot { it.id == projectId }
                                store.saveProjects(projects)
                            },
                        )

                        2 -> InventoryScreen(
                            items = inventory,
                            scanning = scanning,
                            scanNote = scanNote,
                            candidates = scanCandidates,
                            errorMessage = scanError,
                            onScanPhotoClick = {
                                val granted = ContextCompat.checkSelfPermission(
                                    context,
                                    Manifest.permission.CAMERA,
                                ) == PackageManager.PERMISSION_GRANTED
                                if (granted) {
                                    cameraPreviewLauncher.launch(null)
                                } else {
                                    cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
                                }
                            },
                            onValidateCandidates = { validated ->
                                val added = validated.map { c ->
                                    InventoryItem(
                                        id = UUID.randomUUID().toString(),
                                        name = c.name,
                                        category = c.category,
                                        quantity = c.quantity,
                                        note = c.note,
                                        confidence = c.confidence,
                                        addedAt = System.currentTimeMillis(),
                                    )
                                }
                                inventory = added + inventory
                                store.saveInventory(inventory)
                                scanCandidates = emptyList()
                                scanNote = ""
                            },
                            onDismissCandidates = {
                                scanCandidates = emptyList()
                                scanNote = ""
                            },
                            onDeleteItem = { itemId ->
                                inventory = inventory.filterNot { it.id == itemId }
                                store.saveInventory(inventory)
                            },
                        )

                        3 -> SettingsScreen(
                            serverUrl = serverUrl,
                            quota = quota,
                            onSaveServerUrl = { next ->
                                serverUrl = next
                                apiClient.baseUrl = next
                                store.saveServerUrl(next)
                            },
                            onLogout = {
                                liveManager.stop()
                                scope.launch {
                                    apiClient.logout()
                                    authenticated = false
                                }
                            },
                        )
                    }
                }
            }
        }
    }
}
