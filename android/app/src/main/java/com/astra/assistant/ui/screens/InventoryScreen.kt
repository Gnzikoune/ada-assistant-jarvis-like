package com.astra.assistant.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.astra.assistant.data.InventoryItem
import com.astra.assistant.data.ScannedCandidate
import com.astra.assistant.ui.theme.AstraBorder
import com.astra.assistant.ui.theme.AstraCrimson
import com.astra.assistant.ui.theme.AstraCyan
import com.astra.assistant.ui.theme.AstraEmerald
import com.astra.assistant.ui.theme.AstraGold
import com.astra.assistant.ui.theme.AstraObsidian
import com.astra.assistant.ui.theme.AstraSurface
import com.astra.assistant.ui.theme.AstraTextMuted
import com.astra.assistant.ui.theme.AstraTextPrimary

@Composable
fun InventoryScreen(
    items: List<InventoryItem>,
    scanning: Boolean,
    scanNote: String,
    candidates: List<ScannedCandidate>,
    errorMessage: String?,
    onScanPhotoClick: () -> Unit,
    onValidateCandidates: (List<ScannedCandidate>) -> Unit,
    onDismissCandidates: () -> Unit,
    onDeleteItem: (String) -> Unit,
) {
    var selection by remember(candidates) { mutableStateOf(candidates) }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = "Inventaire",
                    color = AstraCyan,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f),
                )
                Button(
                    onClick = onScanPhotoClick,
                    enabled = !scanning,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = AstraGold,
                        contentColor = AstraObsidian,
                    ),
                    shape = RoundedCornerShape(12.dp),
                ) {
                    if (scanning) {
                        CircularProgressIndicator(
                            color = AstraObsidian,
                            strokeWidth = 2.dp,
                            modifier = Modifier.size(18.dp),
                        )
                    } else {
                        Icon(Icons.Rounded.CameraAlt, contentDescription = null, modifier = Modifier.size(18.dp))
                        Text("  Scanner")
                    }
                }
            }
        }

        if (!errorMessage.isNullOrBlank()) {
            item {
                Text(errorMessage, color = AstraCrimson, fontSize = 12.sp)
            }
        }

        if (selection.isNotEmpty()) {
            item {
                Surface(
                    color = AstraSurface.copy(alpha = 0.96f),
                    border = BorderStroke(1.dp, AstraGold.copy(alpha = 0.7f)),
                    shape = RoundedCornerShape(16.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Text(
                            text = "Validation avant ajout au stock",
                            color = AstraGold,
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 14.sp,
                        )
                        if (scanNote.isNotBlank()) {
                            Text(scanNote, color = AstraTextMuted, fontSize = 12.sp)
                        }
                        Spacer(modifier = Modifier.height(6.dp))
                        selection.forEachIndexed { idx, c ->
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Checkbox(
                                    checked = c.selected,
                                    onCheckedChange = { checked ->
                                        selection = selection.toMutableList().also {
                                            it[idx] = c.copy(selected = checked)
                                        }
                                    },
                                )
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = "${c.name} × ${c.quantity}",
                                        color = AstraTextPrimary,
                                        fontSize = 13.sp,
                                    )
                                    Text(
                                        text = "${c.category} • Confiance ${c.confidence}%",
                                        color = AstraTextMuted,
                                        fontSize = 11.sp,
                                    )
                                }
                            }
                        }
                        Spacer(modifier = Modifier.height(8.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(
                                onClick = onDismissCandidates,
                                modifier = Modifier.weight(1f),
                            ) {
                                Text("Ignorer", color = AstraTextMuted)
                            }
                            Button(
                                onClick = { onValidateCandidates(selection.filter { it.selected }) },
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = AstraEmerald,
                                    contentColor = AstraObsidian,
                                ),
                                modifier = Modifier.weight(1f),
                            ) {
                                Text("Valider")
                            }
                        }
                    }
                }
            }
        }

        if (items.isEmpty()) {
            item {
                Text(
                    text = "Aucun article en stock. Utilisez « Scanner » pour photographier vos pièces.",
                    color = AstraTextMuted,
                    fontSize = 13.sp,
                )
            }
        } else {
            items(items, key = { it.id }) { item ->
                Surface(
                    color = AstraSurface.copy(alpha = 0.94f),
                    border = BorderStroke(1.dp, AstraBorder),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.padding(12.dp),
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = item.name,
                                color = AstraTextPrimary,
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Medium,
                            )
                            Text(
                                text = "${item.category} • Qté : ${item.quantity}",
                                color = AstraTextMuted,
                                fontSize = 12.sp,
                            )
                        }
                        IconButton(onClick = { onDeleteItem(item.id) }) {
                            Icon(
                                imageVector = Icons.Rounded.Delete,
                                contentDescription = "Supprimer",
                                tint = AstraCrimson.copy(alpha = 0.8f),
                            )
                        }
                    }
                }
            }
        }
    }
}
