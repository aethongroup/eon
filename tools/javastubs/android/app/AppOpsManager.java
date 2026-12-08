package android.app;
public class AppOpsManager {
  public static final String OPSTR_GET_USAGE_STATS = "android:get_usage_stats";
  public static final int MODE_ALLOWED = 0;
  public int checkOpNoThrow(String op, int uid, String pkg) { return 0; }
}
