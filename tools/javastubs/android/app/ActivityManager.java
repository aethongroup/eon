package android.app;
public class ActivityManager {
  public static void getMyMemoryState(RunningAppProcessInfo out) { }
  public static class RunningAppProcessInfo {
    public static final int IMPORTANCE_FOREGROUND_SERVICE = 125;
    public int importance;
  }
}
