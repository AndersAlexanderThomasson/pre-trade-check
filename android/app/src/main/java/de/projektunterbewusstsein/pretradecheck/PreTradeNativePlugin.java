package de.projektunterbewusstsein.pretradecheck;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.net.Uri;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.util.Size;

import androidx.camera.core.Camera;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.ImageAnalysis;
import androidx.camera.core.ImageProxy;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.lifecycle.LifecycleOwner;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.common.util.concurrent.ListenableFuture;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(
    name = "PreTradeNative",
    permissions = {
        @Permission(alias = "camera", strings = { Manifest.permission.CAMERA }),
        @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO })
    }
)
public class PreTradeNativePlugin extends Plugin {
    private ProcessCameraProvider cameraProvider;
    private Camera boundCamera;
    private ExecutorService cameraExecutor;
    private SpeechRecognizer speechRecognizer;
    private String torchCameraId;
    private PluginCall pendingPermissionCall;

    @Override
    public void load() {
        cameraExecutor = Executors.newSingleThreadExecutor();
    }

    @PluginMethod
    public void ensurePermissions(PluginCall call) {
        boolean camera = hasPermission(Manifest.permission.CAMERA);
        boolean mic = hasPermission(Manifest.permission.RECORD_AUDIO);
        if (camera && mic) {
            JSObject ret = new JSObject();
            ret.put("camera", true);
            ret.put("microphone", true);
            call.resolve(ret);
            return;
        }
        pendingPermissionCall = call;
        requestPermissionForAliases(new String[] { "camera", "microphone" }, call, "permissionsCallback");
    }

    @PermissionCallback
    private void permissionsCallback(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("camera", hasPermission(Manifest.permission.CAMERA));
        ret.put("microphone", hasPermission(Manifest.permission.RECORD_AUDIO));
        call.resolve(ret);
        pendingPermissionCall = null;
    }

    @PluginMethod
    public void setTorch(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        try {
            if (boundCamera != null) {
                boundCamera.getCameraControl().enableTorch(enabled);
            } else {
                CameraManager manager = (CameraManager) getContext().getSystemService(android.content.Context.CAMERA_SERVICE);
                String id = findTorchCameraId(manager);
                if (id == null) {
                    call.reject("Kein Blitz verfügbar");
                    return;
                }
                manager.setTorchMode(id, enabled);
            }
            JSObject ret = new JSObject();
            ret.put("enabled", enabled);
            call.resolve(ret);
        } catch (Exception error) {
            call.reject("Blitz konnte nicht geschaltet werden", error);
        }
    }

    @PluginMethod
    public void startPpg(PluginCall call) {
        if (!hasPermission(Manifest.permission.CAMERA)) {
            call.reject("Kamerazugriff fehlt");
            return;
        }
        getActivity().runOnUiThread(() -> {
            ListenableFuture<ProcessCameraProvider> future = ProcessCameraProvider.getInstance(getContext());
            future.addListener(() -> {
                try {
                    cameraProvider = future.get();
                    cameraProvider.unbindAll();
                    ImageAnalysis analysis = new ImageAnalysis.Builder()
                        .setTargetResolution(new Size(320, 240))
                        .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                        .build();
                    analysis.setAnalyzer(cameraExecutor, this::analyzeFrame);
                    CameraSelector selector = new CameraSelector.Builder()
                        .requireLensFacing(CameraSelector.LENS_FACING_BACK)
                        .build();
                    boundCamera = cameraProvider.bindToLifecycle((LifecycleOwner) getActivity(), selector, analysis);
                    boundCamera.getCameraControl().enableTorch(true);
                    call.resolve();
                } catch (Exception error) {
                    call.reject("PPG-Kamera konnte nicht gestartet werden", error);
                }
            }, ContextCompat.getMainExecutor(getContext()));
        });
    }

    @PluginMethod
    public void stopPpg(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                if (boundCamera != null) {
                    boundCamera.getCameraControl().enableTorch(false);
                }
                if (cameraProvider != null) {
                    cameraProvider.unbindAll();
                }
            } catch (Exception ignored) {
            }
            boundCamera = null;
            call.resolve();
        });
    }

    @PluginMethod
    public void startSpeech(PluginCall call) {
        if (!hasPermission(Manifest.permission.RECORD_AUDIO)) {
            call.reject("Mikrofonzugriff fehlt");
            return;
        }
        getActivity().runOnUiThread(() -> {
            if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
                call.reject("Spracherkennung nicht verfügbar");
                return;
            }
            stopSpeechInternal();
            speechRecognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
            speechRecognizer.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle params) {}
                @Override public void onBeginningOfSpeech() {}
                @Override public void onRmsChanged(float rmsdB) {}
                @Override public void onBufferReceived(byte[] buffer) {}
                @Override public void onEndOfSpeech() {}
                @Override public void onError(int error) {}
                @Override public void onResults(Bundle results) {
                    emitSpeech(results, true);
                }
                @Override public void onPartialResults(Bundle partialResults) {
                    emitSpeech(partialResults, false);
                }
                @Override public void onEvent(int eventType, Bundle params) {}
            });
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "de-DE");
            intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            speechRecognizer.startListening(intent);
            call.resolve();
        });
    }

    @PluginMethod
    public void stopSpeech(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            stopSpeechInternal();
            call.resolve();
        });
    }

    @PluginMethod
    public void shareFile(PluginCall call) {
        String filename = call.getString("filename", "pre-trade-check.txt");
        String mime = call.getString("mime", "text/plain");
        String content = call.getString("content", "");
        try {
            File dir = new File(getContext().getCacheDir(), "exports");
            if (!dir.exists() && !dir.mkdirs()) {
                call.reject("Exportordner konnte nicht erstellt werden");
                return;
            }
            File file = new File(dir, filename);
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(content.getBytes(StandardCharsets.UTF_8));
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent share = new Intent(Intent.ACTION_SEND);
            share.setType(mime);
            share.putExtra(Intent.EXTRA_STREAM, uri);
            share.putExtra(Intent.EXTRA_SUBJECT, filename);
            share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(share, "Journal exportieren");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(chooser);
            call.resolve();
        } catch (Exception error) {
            call.reject("Export konnte nicht geteilt werden", error);
        }
    }

    private void analyzeFrame(ImageProxy image) {
        try {
            double red = averageRed(image);
            JSObject sample = new JSObject();
            sample.put("t", System.currentTimeMillis());
            sample.put("v", red);
            notifyListeners("ppgSample", sample);
        } finally {
            image.close();
        }
    }

    private double averageRed(ImageProxy image) {
        ImageProxy.PlaneProxy yPlane = image.getPlanes()[0];
        ImageProxy.PlaneProxy uPlane = image.getPlanes()[1];
        ImageProxy.PlaneProxy vPlane = image.getPlanes()[2];
        ByteBuffer yBuf = yPlane.getBuffer();
        ByteBuffer uBuf = uPlane.getBuffer();
        ByteBuffer vBuf = vPlane.getBuffer();
        int width = image.getWidth();
        int height = image.getHeight();
        int yRow = yPlane.getRowStride();
        int uvRow = vPlane.getRowStride();
        int uvPixel = vPlane.getPixelStride();
        long sum = 0;
        int count = 0;
        int x0 = width / 4;
        int x1 = width - x0;
        int y0 = height / 4;
        int y1 = height - y0;
        for (int y = y0; y < y1; y += 2) {
            for (int x = x0; x < x1; x += 2) {
                int yIndex = y * yRow + x;
                int uvIndex = (y / 2) * uvRow + (x / 2) * uvPixel;
                int Y = yBuf.get(yIndex) & 0xff;
                int V = vBuf.get(uvIndex) & 0xff;
                int r = (int) (Y + 1.402 * (V - 128));
                if (r < 0) r = 0;
                if (r > 255) r = 255;
                sum += r;
                count++;
            }
        }
        return count == 0 ? 0 : (double) sum / count;
    }

    private void emitSpeech(Bundle results, boolean isFinal) {
        if (results == null) return;
        ArrayList<String> texts = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (texts == null || texts.isEmpty()) return;
        JSObject payload = new JSObject();
        payload.put("text", texts.get(0));
        payload.put("final", isFinal);
        notifyListeners("speechResult", payload);
    }

    private void stopSpeechInternal() {
        if (speechRecognizer != null) {
            try {
                speechRecognizer.stopListening();
                speechRecognizer.destroy();
            } catch (Exception ignored) {
            }
            speechRecognizer = null;
        }
    }

    private boolean hasPermission(String permission) {
        return ContextCompat.checkSelfPermission(getContext(), permission) == PackageManager.PERMISSION_GRANTED;
    }

    private String findTorchCameraId(CameraManager manager) throws Exception {
        if (torchCameraId != null) return torchCameraId;
        for (String id : manager.getCameraIdList()) {
            CameraCharacteristics chars = manager.getCameraCharacteristics(id);
            Boolean flash = chars.get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
            Integer facing = chars.get(CameraCharacteristics.LENS_FACING);
            if (Boolean.TRUE.equals(flash) && facing != null && facing == CameraCharacteristics.LENS_FACING_BACK) {
                torchCameraId = id;
                return id;
            }
        }
        return null;
    }

    @Override
    protected void handleOnDestroy() {
        stopSpeechInternal();
        if (cameraExecutor != null) cameraExecutor.shutdown();
        super.handleOnDestroy();
    }
}
