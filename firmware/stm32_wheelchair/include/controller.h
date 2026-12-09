#ifndef WHEELCHAIR_CONTROLLER_H
#define WHEELCHAIR_CONTROLLER_H

#include <stdbool.h>
#include <stdint.h>

enum {
    WHEELCHAIR_COMMAND_TIMEOUT_MS = 3000,
    WHEELCHAIR_REVERSE_GUARD_MS = 300,
    WHEELCHAIR_RAMP_STEP_MS = 72,
    WHEELCHAIR_FULL_DUTY = 70,
    WHEELCHAIR_HALF_DUTY = 35,
    WHEELCHAIR_LOW_MV = 19000,
    WHEELCHAIR_RECOVER_MV = 19500,
    WHEELCHAIR_FULL_MV = 25000,
};

typedef struct {
    int16_t left;
    int16_t right;
} WheelchairDuty;

typedef enum {
    WHEELCHAIR_NO_REPLY,
    WHEELCHAIR_BATTERY_REPLY,
    WHEELCHAIR_ARM_REQUIRED,
} WheelchairReply;

typedef struct {
    WheelchairDuty output;
    WheelchairDuty target;
    WheelchairDuty last_polarity;
    uint32_t last_motion_ms;
    uint32_t zero_since_ms;
    uint32_t ramp_ms;
    uint16_t battery_mv;
    bool battery_valid;
    bool battery_low;
    bool interlock_closed;
    bool armed;
    char frame[16];
    uint8_t frame_length;
    bool discard_frame;
} WheelchairController;

void wheelchair_init(WheelchairController *control, uint32_t now);
void wheelchair_tick(WheelchairController *control, uint32_t now, bool interlock_closed);
void wheelchair_set_battery(WheelchairController *control, uint32_t now, bool valid, uint16_t millivolts);
void wheelchair_uart_fault(WheelchairController *control, uint32_t now);
WheelchairReply wheelchair_receive(WheelchairController *control, uint32_t now, uint8_t byte);
unsigned wheelchair_battery_percent(const WheelchairController *control);

#endif
