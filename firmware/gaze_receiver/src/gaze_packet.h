#ifndef GAZE_PACKET_H
#define GAZE_PACKET_H

#include <stdbool.h>
#include <stdint.h>

enum {
    GAZE_CANVAS_WIDTH = 960,
    GAZE_CANVAS_HEIGHT = 640,
    GAZE_PLOT_LEFT = 30,
    GAZE_PLOT_TOP = 122,
    GAZE_PLOT_RIGHT = 930,
    GAZE_PLOT_BOTTOM = 554,
};

typedef struct {
    uint16_t x;
    uint16_t y;
    bool valid;
} GazePoint;

typedef struct {
    uint8_t line[10];
    uint8_t length;
    bool discard;
} GazeParser;

/* Returns true only for a complete coordinate or no-point frame. */
bool gaze_packet_push(GazeParser *parser, uint8_t byte, GazePoint *point);

#endif
