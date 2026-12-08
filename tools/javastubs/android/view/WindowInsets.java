package android.view;
public class WindowInsets {
  public static final class Type {
    public static int systemBars() { return 0; }
    public static int statusBars() { return 0; }
    public static int navigationBars() { return 0; }
    public static int ime() { return 0; }
  }
  public Insets getInsets(int types) { return new Insets(0, 0, 0, 0); }
  public static final class Insets {
    public final int left, top, right, bottom;
    public Insets(int l, int t, int r, int b) { left = l; top = t; right = r; bottom = b; }
  }
}
