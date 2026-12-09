#include "controller.h"

#include <assert.h>
#include <stdio.h>

static WheelchairReply send_frame(WheelchairController *control, uint32_t now, const char *frame)
{
    WheelchairReply reply = WHEELCHAIR_NO_REPLY;
    for (; *frame; ++frame) {
        WheelchairReply next = wheelchair_receive(control, now, (uint8_t)*frame);
        if (next != WHEELCHAIR_NO_REPLY) {
            reply = next;
        }
    }
    return reply;
}

static void assert_stopped(const WheelchairController *control)
{
    assert(control->output.left == 0 && control->output.right == 0);
}

static void arm(WheelchairController *control, uint32_t now)
{
    wheelchair_init(control, now);
    wheelchair_set_battery(control, now, true, 24000);
    wheelchair_tick(control, now, true);
    assert(!control->armed);
    assert(send_frame(control, now, "F\n") == WHEELCHAIR_ARM_REQUIRED);
    assert_stopped(control);
    send_frame(control, now, "S\r\n");
    assert(control->armed);
}

static void test_protocol(void)
{
    WheelchairController control;
    arm(&control, 0);
    send_frame(&control, 1, "FFFFFFFFFFFFFFFFF\n");
    send_frame(&control, 10, "FF\n");
    send_frame(&control, 20, "F\001\n");
    assert(control.target.left == 0);
    send_frame(&control, 30, "F");
    assert(control.target.left == 0);
    send_frame(&control, 30, "\n");
    assert(control.target.left == WHEELCHAIR_FULL_DUTY);
    send_frame(&control, 31, "3\n");
    assert(control.target.left == WHEELCHAIR_HALF_DUTY && control.target.right == WHEELCHAIR_FULL_DUTY);
    send_frame(&control, 32, "4\n");
    assert(control.target.left == WHEELCHAIR_FULL_DUTY && control.target.right == WHEELCHAIR_HALF_DUTY);
    send_frame(&control, 33, "1\n");
    assert(control.target.left > 0 && control.target.right > 0);
    send_frame(&control, 34, "2\n");
    assert(control.target.left < 0 && control.target.right < 0);
    send_frame(&control, 35, "L\n");
    assert(control.target.left < 0 && control.target.right > 0);
    send_frame(&control, 36, "R\n");
    assert(control.target.left > 0 && control.target.right < 0);
    assert(send_frame(&control, 37, "GET_DATA\r\n") == WHEELCHAIR_BATTERY_REPLY);
    assert(wheelchair_battery_percent(&control) == 83);
    send_frame(&control, 40, "0\n");
    assert(control.target.left == 0 && control.target.right == 0);
}

static void test_reversal_and_timeout(void)
{
    WheelchairController control;
    arm(&control, 0);
    send_frame(&control, 100, "F\n");
    for (unsigned step = 1; step <= WHEELCHAIR_FULL_DUTY; ++step) {
        uint32_t now = 100 + step * WHEELCHAIR_RAMP_STEP_MS;
        if (step % 10 == 0) {
            send_frame(&control, now, "F\n");
        }
        wheelchair_tick(&control, now, true);
        assert(control.output.left == (int)step && control.output.right == (int)step);
    }

    uint32_t reverse_at = 5200;
    send_frame(&control, reverse_at, "L\n");
    wheelchair_tick(&control, reverse_at, true);
    assert_stopped(&control);
    wheelchair_tick(&control, reverse_at + WHEELCHAIR_REVERSE_GUARD_MS - 1, true);
    assert_stopped(&control);
    wheelchair_tick(&control, reverse_at + WHEELCHAIR_REVERSE_GUARD_MS + WHEELCHAIR_RAMP_STEP_MS, true);
    assert(control.output.left == -1 && control.output.right == 1);

    assert(send_frame(&control, reverse_at + 2700, "GET_DATA\n") == WHEELCHAIR_BATTERY_REPLY);
    send_frame(&control, reverse_at + 2900, "unrecognized\n");
    uint32_t timeout = reverse_at + WHEELCHAIR_COMMAND_TIMEOUT_MS;
    wheelchair_tick(&control, timeout, true);
    assert_stopped(&control);
    assert(!control.armed);
    assert(send_frame(&control, timeout + 1, "L\n") == WHEELCHAIR_ARM_REQUIRED);
}

static void test_safety_rearming(void)
{
    WheelchairController control;
    arm(&control, 0);
    send_frame(&control, 100, "F\n");
    wheelchair_tick(&control, 100 + WHEELCHAIR_RAMP_STEP_MS, true);
    assert(control.output.left == 1);
    wheelchair_tick(&control, 200, false);
    assert_stopped(&control);
    assert(!control.armed);
    wheelchair_tick(&control, 210, true);
    assert(send_frame(&control, 210, "F\n") == WHEELCHAIR_ARM_REQUIRED);
    send_frame(&control, 220, "S\n");
    send_frame(&control, 221, "F\n");
    wheelchair_tick(&control, 221 + WHEELCHAIR_RAMP_STEP_MS, true);
    assert(control.output.left == 1);

    wheelchair_set_battery(&control, 350, true, WHEELCHAIR_LOW_MV);
    assert_stopped(&control);
    assert(control.battery_low && !control.armed);
    assert(send_frame(&control, 351, "GET_DATA\n") == WHEELCHAIR_BATTERY_REPLY);
    wheelchair_set_battery(&control, 360, true, WHEELCHAIR_RECOVER_MV - 1);
    send_frame(&control, 361, "S\n");
    assert(control.battery_low && !control.armed);
    wheelchair_set_battery(&control, 370, true, WHEELCHAIR_RECOVER_MV);
    assert(!control.battery_low && !control.armed);
    send_frame(&control, 371, "S\n");
    assert(control.armed);
    wheelchair_set_battery(&control, 380, false, 0);
    assert(!control.battery_valid && !control.armed);
    assert_stopped(&control);

    wheelchair_set_battery(&control, 400, true, 24000);
    send_frame(&control, 401, "S\n");
    send_frame(&control, 402, "F\n");
    wheelchair_tick(&control, 402 + WHEELCHAIR_RAMP_STEP_MS, true);
    assert(control.output.left == 1);
    wheelchair_uart_fault(&control, 500);
    assert_stopped(&control);
    send_frame(&control, 501, "S\n");
    assert(!control.armed);
    send_frame(&control, 502, "S\n");
    assert(control.armed);
}

static void test_tick_wraparound(void)
{
    WheelchairController control;
    uint32_t now = UINT32_MAX - 20;
    arm(&control, now);
    send_frame(&control, now, "F\n");
    wheelchair_tick(&control, now + WHEELCHAIR_RAMP_STEP_MS, true);
    assert(control.output.left == 1);
    wheelchair_tick(&control, now + WHEELCHAIR_COMMAND_TIMEOUT_MS, true);
    assert_stopped(&control);
}

int main(void)
{
    test_protocol();
    test_reversal_and_timeout();
    test_safety_rearming();
    test_tick_wraparound();
    puts("STM32 controller protocol and safety tests passed");
    return 0;
}
