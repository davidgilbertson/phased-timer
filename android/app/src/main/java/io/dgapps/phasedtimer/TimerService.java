package io.dgapps.phasedtimer;

import android.app.*;
import android.content.Intent;
import android.media.*;
import android.os.*;
import android.util.Log;
import io.dgapps.cockpit.api.Cockpit;
import java.util.function.Consumer;

public class TimerService extends Service {
    static Consumer<String> listener;
    private static TimerService active;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock wakeLock;
    private AudioTrack sound;
    private Timer timer;
    private boolean muted;
    private Vibrator vibrator;

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public void onCreate() {
        super.onCreate();
        vibrator = getSystemService(VibratorManager.class).getDefaultVibrator();
        getSystemService(NotificationManager.class).createNotificationChannel(
                new NotificationChannel("timer", "Running timer", NotificationManager.IMPORTANCE_LOW));
        wakeLock = getSystemService(PowerManager.class).newWakeLock(
                PowerManager.PARTIAL_WAKE_LOCK, "PhasedTimer:intervals");
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if ("stop".equals(intent.getAction())) {
            stopSelf();
            return START_NOT_STICKY;
        }
        var open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        var stop = PendingIntent.getService(this, 0, new Intent(this, TimerService.class).setAction("stop"), PendingIntent.FLAG_IMMUTABLE);
        startForeground(1, new Notification.Builder(this, "timer")
                .setSmallIcon(android.R.drawable.ic_lock_idle_alarm).setContentTitle("Phased Timer")
                .setContentText("Timer running").setContentIntent(open).setOngoing(true)
                .setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
                .addAction(new Notification.Action.Builder(null, "Stop", stop).build()).build());
        if (!wakeLock.isHeld()) wakeLock.acquire();
        handler.removeCallbacksAndMessages(null);
        active = this;
        muted = intent.getBooleanExtra("muted", false);
        timer = new Timer(intent.getIntExtra("hold", 15), intent.getIntExtra("rest", 5),
                intent.getIntExtra("reps", 5), intent.getIntExtra("countdown", 3), SystemClock.elapsedRealtime());
        setVibration(intent.getBooleanExtra("vibration", false));
        advance();
        return START_NOT_STICKY;
    }

    private void advance() {
        timer.advance();
        publish(!timer.phase.equals("countdown"));
        switch (timer.phase) {
            case "countdown" -> beep(500, 200);
            case "hold" -> beep(600, 700);
            case "rest" -> beep(500, 700);
            case "idle" -> {
                beep(500, 500);
                handler.postDelayed(() -> beep(500, 500), 800);
                handler.postDelayed(() -> beep(500, 500), 1600);
                handler.postDelayed(() -> stopSelf(), 2200);
                return;
            }
        }
        handler.postDelayed(this::advance, timer.deadline - SystemClock.elapsedRealtime());
    }

    static boolean canRestart() {
        return active == null;
    }

    static void sync() {
        if (active != null) active.publish(false);
        else if (listener != null) listener.accept("'idle',0,0,0,false");
    }

    private void publish(boolean flash) {
        if (listener == null) return;
        long remaining = Math.max(0, timer.deadline - SystemClock.elapsedRealtime());
        listener.accept("'" + timer.phase + "'," + timer.count + "," + timer.duration + "," + remaining + "," + flash);
    }

    static void update(int hold, int rest, int reps) {
        if (active == null || active.timer.phase.equals("idle")) return;
        active.timer.update(hold, rest, reps);
        active.handler.removeCallbacksAndMessages(null);
        long remaining = active.timer.deadline - SystemClock.elapsedRealtime();
        if (remaining <= 0) active.advance();
        else {
            active.publish(false);
            active.handler.postDelayed(active::advance, remaining);
        }
    }

    static void setMuted(boolean muted) {
        if (active == null) return;
        active.muted = muted;
        if (muted) active.releaseSound();
    }

    static void setVibration(boolean enabled) {
        if (active == null) return;
        active.timer.vibration = enabled;
        if (!enabled) active.vibrator.cancel();
    }

    private void releaseSound() {
        if (sound == null) return;
        sound.pause();
        sound.release();
        sound = null;
    }

    // Match the triangle waves and gain envelopes of web presets 7 (hold) and 2.
    private void beep(int hz, int ms) {
        int pulse = timer.vibrationMillis();
        if (pulse > 0) {
            vibrator.vibrate(VibrationEffect.createOneShot(pulse, VibrationEffect.DEFAULT_AMPLITUDE),
                    VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM));
        }
        if (muted) return;
        releaseSound();
        short[] samples = new short[48 * ms];
        int attack = hz == 600 ? 5 : 20;
        int release = hz == 600 ? 200 : 50;
        for (int i = 0; i < samples.length; i++) {
            double t = i / 48.0;
            double cycle = t * hz / 1000;
            double triangle = 4 * Math.abs(cycle - Math.floor(cycle + 0.5)) - 1;
            double gain = Math.min(1, t / attack);
            if (t > ms - release) gain = Math.pow(0.0001, (t - ms + release) / release);
            samples[i] = (short) (Short.MAX_VALUE * triangle * gain);
        }
        sound = new AudioTrack.Builder()
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).build())
                .setAudioFormat(new AudioFormat.Builder().setSampleRate(48000)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
                .setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(samples.length * 2).build();
        sound.write(samples, 0, samples.length);
        sound.play();
        if (BuildConfig.DEBUG) Log.d("PhasedTimer", timer.phase + " " + hz + " Hz " + ms + " ms");
    }

    @Override public void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        vibrator.cancel();
        releaseSound();
        if (wakeLock.isHeld()) wakeLock.release();
        active = null;
        sync();
        Cockpit.applyUpdate();
        super.onDestroy();
    }
}
