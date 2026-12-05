package ai.mathtouch.app;

import android.content.pm.ActivityInfo;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebView;

import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Componente propio de voz (hay que registrarlo antes de crear la app web).
        registerPlugin(VoicePlugin.class);
        super.onCreate(savedInstanceState);
        // Contenido de borde a borde; la web respeta las zonas seguras con CSS.
        // Va después de super.onCreate: antes fijaría la ventana con el tema de
        // arranque y aparecería una barra de título.
        EdgeToEdge.enable(this);
        // Teléfonos: siempre en vertical. Tabletas: giran y usan el diseño horizontal.
        if (getResources().getConfiguration().smallestScreenWidthDp < 600) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        }
        // En el modo "Manos" el niño no toca la pantalla: que no se apague sola.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        // Botón "atrás": la web decide (volver al inicio o abrir la pausa). En la
        // pantalla de inicio la app pasa a segundo plano sin perder la sesión.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() == null ? null : getBridge().getWebView();
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                } else {
                    moveTaskToBack(true);
                }
            }
        });
    }
}
