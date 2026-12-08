package android.content;
public class Context {
  public static final int MODE_PRIVATE = 0;
  public static final String POWER_SERVICE = "power";
  public static final String APP_OPS_SERVICE = "appops";
  public Object getSystemService(String name) { return null; }
  public String getPackageName() { return ""; }
  public ContentResolver getContentResolver() { return null; }
  public SharedPreferences getSharedPreferences(String name, int mode) { return null; }
  public android.content.pm.PackageManager getPackageManager() { return null; }
  public void startActivity(Intent i) { }
}
