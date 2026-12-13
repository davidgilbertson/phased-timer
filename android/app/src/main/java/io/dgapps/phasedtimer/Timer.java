package io.dgapps.phasedtimer;

class Timer {
    int hold;
    final int rest, reps;
    int countdown, count;
    String phase = "countdown";
    long deadline, duration;

    Timer(int hold, int rest, int reps, int countdown, long start) {
        this.hold = hold;
        this.rest = rest;
        this.reps = reps;
        this.countdown = countdown;
        deadline = start;
    }

    void advance() {
        if (countdown > 0) {
            countdown--;
            deadline += 1000;
            return;
        }
        if (phase.equals("hold") && count == reps) {
            phase = "idle";
            duration = 0;
        } else if (phase.equals("hold") && rest > 0) {
            phase = "rest";
            duration = rest * 1000L;
        } else {
            phase = "hold";
            count++;
            duration = hold * 1000L;
        }
        deadline += duration;
    }
}
