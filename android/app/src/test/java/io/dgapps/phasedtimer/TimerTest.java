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
        timer.update(5, 2, 2);
        assertEquals(5000, timer.duration);
        assertEquals(6100, timer.deadline);
        timer.advance();
        assertEquals("rest", timer.phase);
        assertEquals(8100, timer.deadline);
        timer.update(5, 1, 2);
        assertEquals(7100, timer.deadline);
        timer.advance();
        assertEquals("hold", timer.phase);
        assertEquals(12100, timer.deadline);
        timer.advance();
        assertEquals("idle", timer.phase);
        assertEquals(12100, timer.deadline);
    }

    @Test public void editsKeepTheCountdownAndCompletedReps() {
        Timer timer = new Timer(3, 1, 4, 1, 0);
        timer.advance();
        timer.update(4, 0, 3);
        assertEquals(1000, timer.deadline);
        timer.advance();
        assertEquals(5000, timer.deadline);
        timer.advance();
        assertEquals(2, timer.count);
        timer.update(4, 0, 1);
        timer.advance();
        assertEquals("idle", timer.phase);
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
