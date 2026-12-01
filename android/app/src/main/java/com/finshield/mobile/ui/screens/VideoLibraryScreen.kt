package com.finshield.mobile.ui.screens

import android.graphics.Bitmap
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.OpenInNew
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.PlayCircle
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.VerifiedUser
import androidx.compose.material.icons.filled.VideoLibrary
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.finshield.mobile.R
import com.finshield.mobile.data.ScamAwarenessVideoRepository
import com.finshield.mobile.domain.model.AwarenessVideoItem
import com.finshield.mobile.domain.model.AwarenessVideoValidator
import com.finshield.mobile.domain.model.ScamVideoCategory
import com.finshield.mobile.domain.model.VideoAvailabilityCheck
import com.finshield.mobile.domain.model.VideoLaunchResult
import com.finshield.mobile.ui.components.SecurityCard
import com.finshield.mobile.ui.theme.NavyBackground
import com.finshield.mobile.ui.theme.NavyBorder
import com.finshield.mobile.ui.theme.NavySurface
import com.finshield.mobile.ui.theme.NavySurfaceElevated
import com.finshield.mobile.ui.theme.SafeEmerald
import com.finshield.mobile.ui.theme.ShieldBlue
import com.finshield.mobile.ui.theme.ShieldCyan
import com.finshield.mobile.ui.theme.SuspiciousAmber
import com.finshield.mobile.ui.theme.TextMuted
import com.finshield.mobile.ui.theme.TextPrimary
import com.finshield.mobile.ui.theme.TextSecondary
import kotlinx.coroutines.launch

@Composable
fun VideoLibraryScreen() {
    val context = LocalContext.current
    val configuration = LocalConfiguration.current
    val scope = rememberCoroutineScope()

    val verifiedVideos = remember { ScamAwarenessVideoRepository.getVerifiedVideos() }
    var searchQuery by remember { mutableStateOf("") }
    var selectedCategory by remember { mutableStateOf<ScamVideoCategory?>(null) }

    val availabilityMap = remember { mutableStateMapOf<String, VideoAvailabilityCheck>() }
    var isVerifyingCatalog by remember { mutableStateOf(false) }

    var feedbackTitle by remember { mutableStateOf<String?>(null) }
    var feedbackMessage by remember { mutableStateOf<String?>(null) }

    val filteredVideos = remember(verifiedVideos, searchQuery, selectedCategory, configuration) {
        val query = searchQuery.trim().lowercase()
        verifiedVideos.filter { video ->
            val categoryMatches = selectedCategory == null || video.category == selectedCategory
            if (!categoryMatches) return@filter false
            if (query.isEmpty()) return@filter true

            val localizedTitle = if (video.titleRes != 0) context.getString(video.titleRes) else video.title
            val localizedDesc = if (video.shortDescriptionRes != 0) {
                context.getString(video.shortDescriptionRes)
            } else {
                video.shortDescription
            }
            val localizedCat = context.getString(video.category.labelRes)
            val localizedBadge = if (video.sourceBadgeRes != 0) {
                context.getString(video.sourceBadgeRes)
            } else {
                video.sourceBadge
            }

            localizedTitle.lowercase().contains(query) ||
                localizedCat.lowercase().contains(query) ||
                localizedDesc.lowercase().contains(query) ||
                localizedBadge.lowercase().contains(query) ||
                video.title.lowercase().contains(query) ||
                video.category.label.lowercase().contains(query) ||
                video.shortDescription.lowercase().contains(query) ||
                video.channelName.lowercase().contains(query)
        }
    }

    fun launchVideoExternally(video: AwarenessVideoItem) {
        if (!AwarenessVideoValidator.isValidYouTubeWatchUrl(video.videoUrl)) {
            feedbackTitle = context.getString(R.string.video_lib_err_invalid_title)
            feedbackMessage = context.getString(R.string.video_lib_err_invalid_msg)
            return
        }

        val knownStatus = availabilityMap[video.id]
        if (knownStatus is VideoAvailabilityCheck.Unavailable &&
            knownStatus.reason.contains("HTTP 4")
        ) {
            feedbackTitle = context.getString(R.string.video_lib_err_unavail_title)
            feedbackMessage = context.getString(R.string.video_lib_err_unavail_msg, knownStatus.reason)
            return
        }

        when (val result = ScamAwarenessVideoRepository.openExternalAwarenessVideo(context, video)) {
            VideoLaunchResult.OpenedInYouTube,
            VideoLaunchResult.OpenedInBrowser -> Unit
            is VideoLaunchResult.Error -> {
                feedbackTitle = context.getString(R.string.video_lib_err_open_title)
                feedbackMessage = result.message
            }
        }
    }

    fun verifyVisibleVideos() {
        if (isVerifyingCatalog) return
        scope.launch {
            isVerifyingCatalog = true
            try {
                for (video in verifiedVideos) {
                    if (availabilityMap.containsKey(video.id)) continue
                    availabilityMap[video.id] =
                        ScamAwarenessVideoRepository.checkVideoAvailability(video.videoUrl)
                }
            } finally {
                isVerifyingCatalog = false
            }
        }
    }

    LaunchedEffect(Unit) {
        verifyVisibleVideos()
    }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(NavyBackground),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        // Header Banner
        item {
            SecurityCard(borderColor = ShieldCyan.copy(alpha = 0.4f)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Icon(
                        imageVector = Icons.Default.VideoLibrary,
                        contentDescription = null,
                        tint = ShieldCyan,
                        modifier = Modifier.size(28.dp)
                    )
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = stringResource(R.string.video_lib_title),
                            style = MaterialTheme.typography.titleMedium,
                            color = TextPrimary,
                            fontWeight = FontWeight.Bold
                        )
                        Text(
                            text = stringResource(R.string.video_lib_subtitle),
                            color = TextSecondary,
                            fontSize = 12.sp,
                            lineHeight = 18.sp
                        )
                    }
                }

                Spacer(modifier = Modifier.height(10.dp))

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    OutlinedButton(
                        onClick = {
                            val opened = ScamAwarenessVideoRepository.openTrustedChannel(context)
                            if (!opened) {
                                feedbackTitle = context.getString(R.string.video_lib_err_channel_title)
                                feedbackMessage = context.getString(R.string.video_lib_err_channel_msg)
                            }
                        },
                        border = BorderStroke(1.dp, ShieldCyan.copy(alpha = 0.55f)),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Default.VerifiedUser,
                            contentDescription = null,
                            tint = SafeEmerald,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = stringResource(R.string.video_lib_channel_btn),
                            color = ShieldCyan,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Icon(
                            imageVector = Icons.Default.OpenInNew,
                            contentDescription = null,
                            tint = ShieldCyan,
                            modifier = Modifier.size(14.dp)
                        )
                    }

                    Text(
                        text = stringResource(R.string.video_lib_verified_count, verifiedVideos.size),
                        color = SafeEmerald,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }
        }

        // Search Field
        item {
            OutlinedTextField(
                value = searchQuery,
                onValueChange = { searchQuery = it },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                placeholder = {
                    Text(
                        text = stringResource(R.string.video_lib_search_placeholder),
                        color = TextMuted,
                        fontSize = 13.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                },
                leadingIcon = {
                    Icon(
                        imageVector = Icons.Default.Search,
                        contentDescription = stringResource(R.string.cd_search_videos),
                        tint = ShieldCyan
                    )
                },
                trailingIcon = {
                    if (searchQuery.isNotEmpty()) {
                        IconButton(onClick = { searchQuery = "" }) {
                            Icon(
                                imageVector = Icons.Default.Close,
                                contentDescription = stringResource(R.string.cd_clear_search),
                                tint = TextSecondary
                            )
                        }
                    }
                },
                shape = RoundedCornerShape(14.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedContainerColor = NavySurface,
                    unfocusedContainerColor = NavySurface,
                    focusedBorderColor = ShieldCyan,
                    unfocusedBorderColor = NavyBorder,
                    focusedTextColor = TextPrimary,
                    unfocusedTextColor = TextPrimary
                )
            )
        }

        // Horizontal Category Filter Chips (All + 10 Scam & Fraud Categories)
        item {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                FilterChip(
                    selected = selectedCategory == null,
                    onClick = { selectedCategory = null },
                    label = {
                        Text(
                            text = stringResource(R.string.video_lib_filter_all, verifiedVideos.size),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    },
                    colors = FilterChipDefaults.filterChipColors(
                        containerColor = NavySurface,
                        labelColor = TextSecondary,
                        selectedContainerColor = ShieldCyan.copy(alpha = 0.2f),
                        selectedLabelColor = ShieldCyan
                    ),
                    border = FilterChipDefaults.filterChipBorder(
                        enabled = true,
                        selected = selectedCategory == null,
                        borderColor = NavyBorder,
                        selectedBorderColor = ShieldCyan
                    )
                )

                ScamVideoCategory.entries.forEach { category ->
                    val count = verifiedVideos.count { it.category == category }
                    val selected = selectedCategory == category
                    val categoryLabel = stringResource(category.labelRes)
                    FilterChip(
                        selected = selected,
                        onClick = {
                            selectedCategory = if (selected) null else category
                        },
                        label = {
                            Text(
                                text = "$categoryLabel ($count)",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium
                            )
                        },
                        colors = FilterChipDefaults.filterChipColors(
                            containerColor = NavySurface,
                            labelColor = TextSecondary,
                            selectedContainerColor = ShieldCyan.copy(alpha = 0.2f),
                            selectedLabelColor = ShieldCyan
                        ),
                        border = FilterChipDefaults.filterChipBorder(
                            enabled = true,
                            selected = selected,
                            borderColor = NavyBorder,
                            selectedBorderColor = ShieldCyan
                        )
                    )
                }
            }
        }

        // Empty Search / Filter State
        if (filteredVideos.isEmpty()) {
            item {
                SecurityCard {
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Default.Shield,
                            contentDescription = null,
                            tint = TextMuted,
                            modifier = Modifier.size(36.dp)
                        )
                        Text(
                            text = stringResource(R.string.video_lib_empty_title),
                            color = TextPrimary,
                            fontWeight = FontWeight.Bold,
                            fontSize = 15.sp,
                            lineHeight = 21.sp
                        )
                        Text(
                            text = stringResource(R.string.video_lib_empty_desc),
                            color = TextSecondary,
                            fontSize = 12.sp,
                            lineHeight = 18.sp
                        )
                        TextButton(
                            onClick = {
                                searchQuery = ""
                                selectedCategory = null
                            }
                        ) {
                            Icon(
                                imageVector = Icons.Default.Refresh,
                                contentDescription = null,
                                tint = ShieldCyan,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(
                                text = stringResource(R.string.video_lib_reset_filters),
                                color = ShieldCyan,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                }
            }
        } else {
            items(filteredVideos, key = { it.id }) { video ->
                val availability = availabilityMap[video.id]
                AwarenessVideoCard(
                    video = video,
                    availability = availability,
                    onWatchClick = { launchVideoExternally(video) }
                )
            }
        }
    }

    if (feedbackTitle != null && feedbackMessage != null) {
        AlertDialog(
            onDismissRequest = {
                feedbackTitle = null
                feedbackMessage = null
            },
            containerColor = NavySurfaceElevated,
            titleContentColor = TextPrimary,
            textContentColor = TextSecondary,
            title = {
                Text(text = feedbackTitle.orEmpty(), fontWeight = FontWeight.Bold)
            },
            text = {
                Text(text = feedbackMessage.orEmpty(), fontSize = 13.sp, lineHeight = 19.sp)
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        feedbackTitle = null
                        feedbackMessage = null
                    }
                ) {
                    Text(stringResource(R.string.action_ok), color = ShieldCyan, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(
                    onClick = {
                        feedbackTitle = null
                        feedbackMessage = null
                        ScamAwarenessVideoRepository.openTrustedChannel(context)
                    }
                ) {
                    Text(stringResource(R.string.video_lib_open_channel_btn), color = SafeEmerald)
                }
            }
        )
    }
}

@Composable
private fun AwarenessVideoCard(
    video: AwarenessVideoItem,
    availability: VideoAvailabilityCheck?,
    onWatchClick: () -> Unit
) {
    val thumbnailBitmap by produceState<Bitmap?>(initialValue = null, video.thumbnailUrl) {
        value = ScamAwarenessVideoRepository.loadThumbnail(video.thumbnailUrl)
    }

    val isConfirmedUnavailable = availability is VideoAvailabilityCheck.Unavailable &&
        availability.reason.contains("HTTP 4")

    val displayTitle = if (video.titleRes != 0) stringResource(video.titleRes) else video.title
    val displayDescription = if (video.shortDescriptionRes != 0) {
        stringResource(video.shortDescriptionRes)
    } else {
        video.shortDescription
    }
    val displaySourceBadge = if (video.sourceBadgeRes != 0) {
        stringResource(video.sourceBadgeRes)
    } else {
        video.sourceBadge
    }
    val displayCategory = stringResource(video.category.labelRes)

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onWatchClick),
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = NavySurfaceElevated),
        border = BorderStroke(
            width = 1.dp,
            color = if (isConfirmedUnavailable) SuspiciousAmber.copy(alpha = 0.6f) else NavyBorder
        )
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            // 16:9 YouTube Thumbnail with Play Overlay
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .aspectRatio(16f / 9f)
                    .background(NavySurface)
            ) {
                val bmp = thumbnailBitmap
                if (bmp != null) {
                    Image(
                        bitmap = bmp.asImageBitmap(),
                        contentDescription = displayTitle,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize()
                    )
                } else {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(
                                Brush.verticalGradient(
                                    listOf(NavySurface, NavyBackground)
                                )
                            )
                            .padding(16.dp),
                        verticalArrangement = Arrangement.Center,
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Icon(
                            imageVector = Icons.Default.PlayCircle,
                            contentDescription = null,
                            tint = ShieldCyan,
                            modifier = Modifier.size(44.dp)
                        )
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            text = video.channelName,
                            color = ShieldCyan,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }

                // Scrim for legibility
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(
                            Brush.verticalGradient(
                                colors = listOf(
                                    Color.Black.copy(alpha = 0.25f),
                                    Color.Transparent,
                                    Color.Black.copy(alpha = 0.72f)
                                )
                            )
                        )
                )

                // Center Play Indicator
                Box(
                    modifier = Modifier
                        .align(Alignment.Center)
                        .size(52.dp)
                        .clip(CircleShape)
                        .background(Color.Black.copy(alpha = 0.65f)),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = Icons.Default.PlayArrow,
                        contentDescription = stringResource(R.string.video_lib_watch_btn),
                        tint = Color.White,
                        modifier = Modifier.size(30.dp)
                    )
                }

                // Top Source Badge & Duration
                Row(
                    modifier = Modifier
                        .align(Alignment.TopStart)
                        .fillMaxWidth()
                        .padding(10.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Surface(
                        color = Color.Black.copy(alpha = 0.72f),
                        shape = RoundedCornerShape(8.dp),
                        border = BorderStroke(1.dp, SafeEmerald.copy(alpha = 0.45f))
                    ) {
                        Text(
                            text = displaySourceBadge,
                            color = SafeEmerald,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                        )
                    }

                    Surface(
                        color = Color.Black.copy(alpha = 0.72f),
                        shape = RoundedCornerShape(8.dp)
                    ) {
                        Text(
                            text = video.durationLabel,
                            color = TextPrimary,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                        )
                    }
                }
            }

            // Card Content
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                // Scam Category Tag
                Surface(
                    color = ShieldCyan.copy(alpha = 0.14f),
                    shape = RoundedCornerShape(8.dp),
                    border = BorderStroke(1.dp, ShieldCyan.copy(alpha = 0.35f))
                ) {
                    Text(
                        text = displayCategory,
                        color = ShieldBlue,
                        fontSize = 11.sp,
                        lineHeight = 16.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                    )
                }

                // Video Title
                Text(
                    text = displayTitle,
                    color = TextPrimary,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    lineHeight = 22.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )

                // Short Description
                Text(
                    text = displayDescription,
                    color = TextSecondary,
                    fontSize = 12.sp,
                    lineHeight = 19.sp,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis
                )

                // Channel / Source Attribution
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Icon(
                        imageVector = Icons.Default.VerifiedUser,
                        contentDescription = null,
                        tint = SafeEmerald,
                        modifier = Modifier.size(14.dp)
                    )
                    Text(
                        text = stringResource(R.string.video_lib_source_prefix, video.channelName),
                        color = ShieldCyan,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }

                if (isConfirmedUnavailable) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Default.Warning,
                            contentDescription = null,
                            tint = SuspiciousAmber,
                            modifier = Modifier.size(15.dp)
                        )
                        Text(
                            text = stringResource(R.string.video_lib_unavailable_notice),
                            color = SuspiciousAmber,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }

                Spacer(modifier = Modifier.height(2.dp))

                // Watch Video Button -> Launches YouTube app or browser via ACTION_VIEW
                Button(
                    onClick = onWatchClick,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (isConfirmedUnavailable) SuspiciousAmber else ShieldCyan,
                        contentColor = NavyBackground
                    )
                ) {
                    Icon(
                        imageVector = Icons.Default.PlayArrow,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = stringResource(
                            if (isConfirmedUnavailable) R.string.video_lib_check_btn else R.string.video_lib_watch_btn
                        ),
                        fontWeight = FontWeight.Bold,
                        fontSize = 13.sp
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Icon(
                        imageVector = Icons.Default.OpenInNew,
                        contentDescription = null,
                        modifier = Modifier.size(15.dp)
                    )
                }
            }
        }
    }
}
