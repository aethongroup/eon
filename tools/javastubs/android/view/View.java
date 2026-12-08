package android.view;
public class View { public ViewTreeObserver getViewTreeObserver() { return null; } public boolean post(Runnable r) { return true; } public boolean hasWindowFocus() { return false; }   public static final int SYSTEM_UI_FLAG_LAYOUT_STABLE = 256;
  public static final int SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION = 512;
  public static final int SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN = 1024;
  public static final int SYSTEM_UI_FLAG_HIDE_NAVIGATION = 2;
  public static final int SYSTEM_UI_FLAG_FULLSCREEN = 4;
  public static final int SYSTEM_UI_FLAG_IMMERSIVE_STICKY = 4096;
  public void setSystemUiVisibility(int flags) { }
  public boolean postDelayed(Runnable r, long ms) { return true; }
  public void setOnApplyWindowInsetsListener(OnApplyWindowInsetsListener l) { }
  public interface OnApplyWindowInsetsListener { WindowInsets onApplyWindowInsets(View v, WindowInsets insets); }
}
