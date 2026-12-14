package io.dgapps.phasedtimer;

import org.junit.Test;
import static org.junit.Assert.assertEquals;

public class TimerTest {
    @Test public void vibrationIsOptionalAndDistinguishesPhases() {
        Timer timer = new Timer(3, 2, 2, 1, 0);
        timer.advance();
        assertEquals(0, timer.vibrationMillis());
        timer.vibration = true;
        assertEquals(80, timer.vibrationMillis());
        timer.advance();
        assertEquals(300, timer.vibrationMillis());
        timer.advance();
        assertEquals(150, timer.vibrationMillis());
        timer.advance();
        timer.advance();
        assertEquals(200, timer.vibrationMillis());
        timer.vibration = false;
        assertEquals(0, timer.vibrationMillis());
    }

    @Test public void countdownAndFinalHold() {
        Timer timer = new Timer(3, 2, 2, 1, 100);
        timer.advance();
        assertEquals("countdown", timer.phase);
        assertEquals(1100, timer.deadline);
        timer.advance();
        assertEquals("hold", timer.phase);
        assertEquals(4100, timer.deadline);
        timer.hold = 5;
        assertEquals(3000, timer.duration);
        timer.advance();
        assertEquals("rest", timer.phase);
        assertEquals(6100, timer.deadline);
        timer.advance();
        assertEquals("hold", timer.phase);
        assertEquals(11100, timer.deadline);
        timer.advance();
        assertEquals("idle", timer.phase);
        assertEquals(11100, timer.deadline);
    }

    @Test public void unlimitedWithoutRestOrCountdown() {
        Timer timer = new Timer(1, 0, 0, 0, 0);
        for (int i = 1; i <= 100; i++) {
            timer.advance();
            assertEquals("hold", timer.phase);
            assertEquals(i, timer.count);
            assertEquals(i * 1000L, timer.deadline);
        }
    }
}
