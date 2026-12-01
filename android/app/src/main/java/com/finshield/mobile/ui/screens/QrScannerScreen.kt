package com.finshield.mobile.ui.screens

import android.Manifest
import android.util.Size
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.OptIn
import androidx.camera.core.CameraSelector
import androidx.camera.core.ExperimentalGetImage
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.finshield.mobile.R
import com.finshield.mobile.domain.model.QrPayloadType
import com.finshield.mobile.ui.FinShieldViewModel
import com.finshield.mobile.ui.components.AnalysisResultPanel
import com.finshield.mobile.ui.components.PermissionStatusRow
import com.finshield.mobile.ui.components.SecurityCard
import com.finshield.mobile.ui.theme.NavyBackground
import com.finshield.mobile.ui.theme.NavySurfaceElevated
import com.finshield.mobile.ui.theme.ShieldBlue
import com.finshield.mobile.ui.theme.ShieldCyan
import com.finshield.mobile.ui.theme.TextPrimary
import com.finshield.mobile.ui.theme.TextSecondary
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import java.util.concurrent.Executors

@Composable
fun QrScannerScreen(viewModel: FinShieldViewModel) {
    val perms by viewModel.permissions.collectAsState()
    val qrResult by viewModel.qrResult.collectAsState()

    var scanningEnabled by remember { mutableStateOf(true) }

    val cameraLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) {
        viewModel.refreshPermissions()
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Text(text = stringResource(R.string.qr_title), style = MaterialTheme.typography.headlineSmall)
            Text(
                text = stringResource(R.string.qr_subtitle),
                color = TextSecondary,
                fontSize = 13.sp,
                lineHeight = 19.sp
            )
        }

        if (!perms.cameraGranted) {
            item {
                PermissionStatusRow(
                    title = stringResource(R.string.qr_perm_title),
                    description = stringResource(R.string.qr_perm_desc),
                    granted = false,
                    actionLabel = stringResource(R.string.qr_perm_btn),
                    onAction = { cameraLauncher.launch(Manifest.permission.CAMERA) }
                )
            }
        } else {
            item {
                SecurityCard(borderColor = ShieldCyan.copy(alpha = 0.45f)) {
                    if (scanningEnabled && qrResult == null) {
                        Text(
                            text = stringResource(R.string.qr_camera_prompt),
                            color = ShieldCyan,
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.sp
                        )
                        Spacer(modifier = Modifier.height(10.dp))
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(290.dp)
                                .clip(RoundedCornerShape(14.dp))
                        ) {
                            QrCameraPreview(
                                onQrDetected = { rawQr ->
                                    if (scanningEnabled) {
                                        scanningEnabled = false
                                        viewModel.processScannedQr(rawQr)
                                    }
                                }
                            )
                            Surface(
                                modifier = Modifier
                                    .align(Alignment.BottomCenter)
                                    .padding(10.dp),
                                shape = RoundedCornerShape(8.dp),
                                color = NavyBackground.copy(alpha = 0.8f),
                                border = BorderStroke(1.dp, ShieldCyan.copy(alpha = 0.4f))
                            ) {
                                Text(
                                    text = stringResource(R.string.qr_mlkit_active),
                                    color = TextPrimary,
                                    fontSize = 11.sp,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                                )
                            }
                        }
                    } else {
                        Button(
                            onClick = {
                                viewModel.clearQrResult()
                                scanningEnabled = true
                            },
                            colors = ButtonDefaults.buttonColors(
                                containerColor = ShieldCyan,
                                contentColor = NavyBackground
                            ),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Icon(Icons.Default.Refresh, contentDescription = null)
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(stringResource(R.string.qr_scan_another), fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }

        qrResult?.let { (parsed, assessment) ->
            item {
                SecurityCard(borderColor = ShieldBlue.copy(alpha = 0.45f)) {
                    Text(
                        text = stringResource(R.string.qr_decoded_title, parsed.payloadType.name),
                        style = MaterialTheme.typography.titleMedium
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    if (parsed.payloadType == QrPayloadType.UPI_PAYMENT) {
                        Text(
                            text = stringResource(R.string.qr_payee_vpa, parsed.upiPayeeVpa.orEmpty()),
                            color = TextPrimary,
                            fontSize = 13.sp
                        )
                        parsed.upiPayeeName?.let {
                            Text(
                                text = stringResource(R.string.qr_payee_name, it),
                                color = TextSecondary,
                                fontSize = 12.sp
                            )
                        }
                        parsed.upiAmount?.let {
                            Text(
                                text = stringResource(R.string.qr_amount, it.toString()),
                                color = ShieldCyan,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold
                            )
                        }
                        parsed.upiNote?.let {
                            Text(
                                text = stringResource(R.string.qr_note, it),
                                color = TextSecondary,
                                fontSize = 12.sp
                            )
                        }
                    } else {
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = NavySurfaceElevated
                        ) {
                            Text(
                                text = parsed.rawContent,
                                color = TextPrimary,
                                fontSize = 12.sp,
                                fontFamily = FontFamily.Monospace,
                                modifier = Modifier.padding(10.dp)
                            )
                        }
                    }
                }
            }

            item {
                AnalysisResultPanel(result = assessment)
            }
        }
    }
}

@OptIn(ExperimentalGetImage::class)
@Composable
private fun QrCameraPreview(onQrDetected: (String) -> Unit) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val cameraExecutor = remember { Executors.newSingleThreadExecutor() }

    val previewView = remember { PreviewView(context) }

    DisposableEffect(lifecycleOwner) {
        val cameraProviderFuture = ProcessCameraProvider.getInstance(context)
        val scannerOptions = BarcodeScannerOptions.Builder()
            .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
            .build()
        val scanner = BarcodeScanning.getClient(scannerOptions)

        val listener = Runnable {
            val cameraProvider = cameraProviderFuture.get()
            val preview = Preview.Builder().build().also {
                it.surfaceProvider = previewView.surfaceProvider
            }

            val imageAnalysis = ImageAnalysis.Builder()
                .setTargetResolution(Size(1280, 720))
                .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                .build()

            imageAnalysis.setAnalyzer(cameraExecutor) { imageProxy ->
                val mediaImage = imageProxy.image
                if (mediaImage != null) {
                    val image = InputImage.fromMediaImage(mediaImage, imageProxy.imageInfo.rotationDegrees)
                    scanner.process(image)
                        .addOnSuccessListener { barcodes ->
                            val value = barcodes.firstOrNull { !it.rawValue.isNullOrBlank() }?.rawValue
                            if (!value.isNullOrBlank()) {
                                onQrDetected(value)
                            }
                        }
                        .addOnCompleteListener {
                            imageProxy.close()
                        }
                } else {
                    imageProxy.close()
                }
            }

            runCatching {
                cameraProvider.unbindAll()
                cameraProvider.bindToLifecycle(
                    lifecycleOwner,
                    CameraSelector.DEFAULT_BACK_CAMERA,
                    preview,
                    imageAnalysis
                )
            }
        }

        cameraProviderFuture.addListener(listener, ContextCompat.getMainExecutor(context))

        onDispose {
            runCatching { cameraProviderFuture.get().unbindAll() }
            scanner.close()
            cameraExecutor.shutdown()
        }
    }

    AndroidView(
        factory = { previewView },
        modifier = Modifier.fillMaxSize()
    )
}
