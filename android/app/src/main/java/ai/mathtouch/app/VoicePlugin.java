package ai.mathtouch.app;

import android.Manifest;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.ArrayList;

/**
 * Reconocimiento de voz para el modo "Voz".
 *
 * Usa el reconocedor del sistema, pero con tres cuidados que evitan el fallo
 * "el micrófono falló, inténtalo otra vez" al pasar de una pregunta a otra:
 *
 *  1. Un solo SpeechRecognizer que se reutiliza. Destruirlo y crear otro en
 *     cada pregunta hace que Android responda "ocupado" o "error de cliente",
 *     porque el anterior todavía no se ha liberado.
 *  2. Cada escucha tiene un número de sesión; los avisos que llegan tarde de
 *     una escucha anterior se ignoran en vez de cancelar la actual.
 *  3. Si Android falla nada más arrancar (antes de oír nada), se reintenta
 *     solo, sin molestar al niño.
 */
@CapacitorPlugin(
    name = "Voice",
    permissions = { @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "microphone") }
)
public class VoicePlugin extends Plugin {

    /** Un error antes de este tiempo, sin haber oído voz, es un tropiezo de arranque. */
    private static final long STARTUP_WINDOW_MS = 1200;
    private static final long RETRY_DELAY_MS = 350;
    private static final int MAX_RETRIES = 2;

    private final Handler main = new Handler(Looper.getMainLooper());
    private SpeechRecognizer recognizer;
    private PluginCall activeCall;
    private int session = 0;

    @PluginMethod
    public void available(PluginCall call) {
        call.resolve(new JSObject().put("available", SpeechRecognizer.isRecognitionAvailable(getContext())));
    }

    @PluginMethod
    public void listen(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "onMicrophonePermission");
            return;
        }
        main.post(() -> begin(call, 0));
    }

    @PermissionCallback
    private void onMicrophonePermission(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            main.post(() -> begin(call, 0));
        } else {
            call.reject("Sin permiso de micrófono", "denied");
        }
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        main.post(() -> {
            stopSession("cancelled");
            call.resolve();
        });
    }

    /** Termina la escucha en curso (si la hay) y avisa a quien la pidió. */
    private void stopSession(String code) {
        session++;
        if (recognizer != null) {
            try {
                recognizer.cancel();
            } catch (Exception ignored) {}
        }
        if (activeCall != null) {
            activeCall.reject(code, code);
            activeCall = null;
        }
    }

    private void discardRecognizer() {
        if (recognizer != null) {
            try {
                recognizer.destroy();
            } catch (Exception ignored) {}
            recognizer = null;
        }
    }

    private void begin(final PluginCall call, final int attempt) {
        if (attempt == 0) {
            stopSession("cancelled"); // una escucha nueva sustituye a la anterior
        } else {
            session++;
        }
        final int mine = session;
        activeCall = call;

        final Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, call.getString("language", "es-ES"));
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, call.getInt("maxResults", 5));
        intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getContext().getPackageName());
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false);

        try {
            if (recognizer == null) {
                recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
            }
            final long startedAt = SystemClock.elapsedRealtime();

            recognizer.setRecognitionListener(new RecognitionListener() {
                private boolean heardSpeech = false;

                @Override
                public void onBeginningOfSpeech() {
                    heardSpeech = true;
                }

                @Override
                public void onResults(Bundle results) {
                    if (mine != session) return;
                    ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    activeCall = null;
                    if (matches == null || matches.isEmpty()) {
                        call.reject("no-match", "no-match");
                    } else {
                        call.resolve(new JSObject().put("matches", new JSArray(matches)));
                    }
                }

                @Override
                public void onError(int error) {
                    if (mine != session) return; // aviso tardío de una escucha anterior
                    Logger.info("Voice", "error " + error + " a los " + (SystemClock.elapsedRealtime() - startedAt)
                        + " ms, intento " + attempt + (heardSpeech ? ", con voz" : ", sin voz"));

                    boolean permission = error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS;
                    boolean quiet = error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT;
                    boolean startup = !heardSpeech && SystemClock.elapsedRealtime() - startedAt < STARTUP_WINDOW_MS;

                    // Un "no te oí" de verdad tarda segundos; si llega al instante, o si es
                    // "ocupado"/"cliente", el reconocedor no llegó a arrancar: se reintenta.
                    if (startup && !permission && attempt < MAX_RETRIES) {
                        discardRecognizer();
                        main.postDelayed(() -> {
                            if (mine == session) begin(call, attempt + 1);
                        }, RETRY_DELAY_MS);
                        return;
                    }

                    if (!quiet) discardRecognizer(); // tras un error serio, el siguiente empieza limpio
                    activeCall = null;
                    String code = quiet ? "no-match"
                        : permission ? "denied"
                        : (error == SpeechRecognizer.ERROR_NETWORK || error == SpeechRecognizer.ERROR_NETWORK_TIMEOUT) ? "network"
                        : "error";
                    call.reject(code + " (" + error + ")", code);
                }

                @Override public void onReadyForSpeech(Bundle params) {}
                @Override public void onRmsChanged(float rmsdB) {}
                @Override public void onBufferReceived(byte[] buffer) {}
                @Override public void onEndOfSpeech() {}
                @Override public void onPartialResults(Bundle partialResults) {}
                @Override public void onEvent(int eventType, Bundle params) {}
            });
            recognizer.startListening(intent);
        } catch (Exception ex) {
            discardRecognizer();
            activeCall = null;
            call.reject(String.valueOf(ex.getMessage()), "error");
        }
    }

    @Override
    protected void handleOnPause() {
        // La app pasa a segundo plano: se suelta el micrófono.
        main.post(() -> stopSession("cancelled"));
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        main.post(() -> {
            stopSession("cancelled");
            discardRecognizer();
        });
        super.handleOnDestroy();
    }
}
