package android.content;
public class Intent {
  public static final String ACTION_MAIN = "android.intent.action.MAIN";
  public static final String CATEGORY_HOME = "android.intent.category.HOME";
  public static final int FLAG_ACTIVITY_NEW_TASK = 268435456;
  public Intent() { }
  public Intent(String action) { }
  public Intent(String action, android.net.Uri data) { }
  public Intent addCategory(String c) { return this; }
  public Intent addFlags(int f) { return this; }
  public Intent putExtra(String k, String v) { return this; }
}
