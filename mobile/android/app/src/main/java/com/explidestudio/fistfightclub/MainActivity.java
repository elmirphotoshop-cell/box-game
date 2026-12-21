package com.explidestudio.fistfightclub;

import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import java.util.Locale;

/**
 * FIST FIGHT CLUB: игра на весь экран (в том числе под вырезом камеры), системные панели скрыты,
 * экран не гаснет. Отступы выреза передаются в игру (window.__nativeSA), чтобы кнопки и полоски
 * обходили камеру на любых телефонах — 16:9, 19.5:9, 20:9.
 */
public class MainActivity extends BridgeActivity {

    private int saL, saT, saR, saB;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Window w = getWindow();
        WindowCompat.setDecorFitsSystemWindows(w, false);
        w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = w.getAttributes();
            lp.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            w.setAttributes(lp);
        }
        hideSystemBars();

        WebView wv = getBridge().getWebView();
        ViewCompat.setOnApplyWindowInsetsListener(wv, (v, insets) -> {
            Insets c = insets.getInsets(WindowInsetsCompat.Type.displayCutout());
            float d = getResources().getDisplayMetrics().density;
            saL = (int) Math.ceil(c.left / d);
            saT = (int) Math.ceil(c.top / d);
            saR = (int) Math.ceil(c.right / d);
            saB = (int) Math.ceil(c.bottom / d);
            pushSafeArea();
            return insets;
        });
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public void onPageLoaded(WebView view) {
                pushSafeArea();
            }
        });
    }

    /** Отступы в CSS-пикселях → переменные --sal/--sat/--sar/--sab в игре. */
    private void pushSafeArea() {
        WebView wv = getBridge() != null ? getBridge().getWebView() : null;
        if (wv == null) return;
        String js = String.format(Locale.US,
            "window.__saV=[%d,%d,%d,%d];if(window.__nativeSA)window.__nativeSA(%d,%d,%d,%d);",
            saL, saT, saR, saB, saL, saT, saR, saB);
        wv.post(() -> wv.evaluateJavascript(js, null));
    }

    private void hideSystemBars() {
        Window w = getWindow();
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(w, w.getDecorView());
        c.hide(WindowInsetsCompat.Type.systemBars());
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();   // после шторки/диалогов снова на весь экран
    }
}
