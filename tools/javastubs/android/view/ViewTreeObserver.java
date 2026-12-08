package android.view;
public class ViewTreeObserver {
  public interface OnDrawListener { void onDraw(); }
  public void addOnDrawListener(OnDrawListener l) { }
  public void removeOnDrawListener(OnDrawListener l) { }
}
