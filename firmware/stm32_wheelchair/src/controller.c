/* 原 Arduino 串口协议与双电机状态机，独立于 STM32 HAL。 */
#include "controller.h"

#include <string.h>

static bool is_moving(WheelchairDuty duty)
{
    return duty.left != 0 || duty.right != 0;
}

static bool ready(const WheelchairController *control)
{
    return control->interlock_closed && control->battery_valid && !control->battery_low;
}

static void zero_output(WheelchairController *control, uint32_t now)
{
    if (is_moving(control->output)) {
        control->zero_since_ms = now;
    }
    control->output = (WheelchairDuty){0, 0};
    control->ramp_ms = now;
}

static void stop(WheelchairController *control, uint32_t now)
{
    zero_output(control, now);
    control->target = (WheelchairDuty){0, 0};
}

void wheelchair_init(WheelchairController *control, uint32_t now)
{
    *control = (WheelchairController){0};
    control->battery_low = true;
    control->zero_since_ms = now;
    control->ramp_ms = now;
}

static int16_t ramp(int16_t current, int16_t target)
{
    return current + (target > current) - (target < current);
}

static bool reversing(int16_t last, int16_t desired)
{
    return (last > 0 && desired < 0) || (last < 0 && desired > 0);
}

void wheelchair_tick(WheelchairController *control, uint32_t now, bool interlock_closed)
{
    control->interlock_closed = interlock_closed;
    if (!ready(control)
        || (is_moving(control->target) && now - control->last_motion_ms >= WHEELCHAIR_COMMAND_TIMEOUT_MS)) {
        stop(control, now);
        control->armed = false;
        return;
    }
    if (!is_moving(control->target)) {
        return;
    }

    WheelchairDuty target = control->target;
    if (reversing(control->last_polarity.left, target.left)
        || reversing(control->last_polarity.right, target.right)) {
        if (is_moving(control->output)) {
            zero_output(control, now);
        }
        if (now - control->zero_since_ms < WHEELCHAIR_REVERSE_GUARD_MS) {
            control->ramp_ms = now;
            return;
        }
    }

    // 延迟的循环最多走一步，不用几步累计补赶加速。
    if (now - control->ramp_ms >= WHEELCHAIR_RAMP_STEP_MS) {
        control->ramp_ms = now;
        control->output.left = ramp(control->output.left, target.left);
        control->output.right = ramp(control->output.right, target.right);
        control->last_polarity = control->output;
    }
}

void wheelchair_set_battery(WheelchairController *control, uint32_t now, bool valid, uint16_t millivolts)
{
    control->battery_valid = valid;
    control->battery_mv = millivolts;
    if (!valid || millivolts <= WHEELCHAIR_LOW_MV) {
        control->battery_low = true;
    } else if (millivolts >= WHEELCHAIR_RECOVER_MV) {
        control->battery_low = false;
    }
    if (control->battery_low) {
        stop(control, now);
        control->armed = false;
    }
}

void wheelchair_uart_fault(WheelchairController *control, uint32_t now)
{
    stop(control, now);
    control->armed = false;
    control->frame_length = 0;
    control->discard_frame = true;
}

static WheelchairDuty motion_target(char command)
{
    switch (command) {
    case '1':
    case 'F': return (WheelchairDuty){WHEELCHAIR_FULL_DUTY, WHEELCHAIR_FULL_DUTY};
    case '2':
    case 'B': return (WheelchairDuty){-WHEELCHAIR_FULL_DUTY, -WHEELCHAIR_FULL_DUTY};
    case 'L': return (WheelchairDuty){-WHEELCHAIR_HALF_DUTY, WHEELCHAIR_HALF_DUTY};
    case 'R': return (WheelchairDuty){WHEELCHAIR_HALF_DUTY, -WHEELCHAIR_HALF_DUTY};
    case '3': return (WheelchairDuty){WHEELCHAIR_HALF_DUTY, WHEELCHAIR_FULL_DUTY};
    case '4': return (WheelchairDuty){WHEELCHAIR_FULL_DUTY, WHEELCHAIR_HALF_DUTY};
    default: return (WheelchairDuty){0, 0};
    }
}

static WheelchairReply complete_frame(WheelchairController *control, uint32_t now)
{
    if (strcmp(control->frame, "GET_DATA") == 0) {
        return WHEELCHAIR_BATTERY_REPLY;
    }
    if (control->frame_length != 1) {
        return WHEELCHAIR_NO_REPLY;
    }
    if (control->frame[0] == 'S' || control->frame[0] == '0') {
        stop(control, now);
        control->armed = ready(control);
        return WHEELCHAIR_NO_REPLY;
    }
    WheelchairDuty target = motion_target(control->frame[0]);
    if (!is_moving(target)) {
        return WHEELCHAIR_NO_REPLY;
    }
    if (!control->armed || !ready(control)) {
        return WHEELCHAIR_ARM_REQUIRED;
    }
    if (!is_moving(control->target)) {
        control->ramp_ms = now;
    }
    control->target = target;
    control->last_motion_ms = now;
    return WHEELCHAIR_NO_REPLY;
}

WheelchairReply wheelchair_receive(WheelchairController *control, uint32_t now, uint8_t byte)
{
    if (byte == '\n' || byte == '\r') {
        WheelchairReply reply = WHEELCHAIR_NO_REPLY;
        if (control->frame_length && !control->discard_frame) {
            control->frame[control->frame_length] = '\0';
            reply = complete_frame(control, now);
        }
        control->frame_length = 0;
        control->discard_frame = false;
        return reply;
    }
    if (byte < 32 || byte > 126 || control->frame_length == sizeof control->frame - 1U) {
        control->discard_frame = true;
    }
    if (!control->discard_frame) {
        control->frame[control->frame_length++] = (char)byte;
    }
    return WHEELCHAIR_NO_REPLY;
}

unsigned wheelchair_battery_percent(const WheelchairController *control)
{
    if (control->battery_mv <= WHEELCHAIR_LOW_MV) {
        return 0;
    }
    if (control->battery_mv >= WHEELCHAIR_FULL_MV) {
        return 100;
    }
    return (control->battery_mv - WHEELCHAIR_LOW_MV) * 100U / (WHEELCHAIR_FULL_MV - WHEELCHAIR_LOW_MV);
}
