#ifndef GAZE_GRID_UI_H
#define GAZE_GRID_UI_H

#include "SSD1309.h"

enum { GAZE_GRID_SIZE = 3, GAZE_GRID_DOT_RADIUS = 2 };

/* Draw two horizontal and two vertical lines in the OLED framebuffer. */
static inline void gaze_grid_draw(void)
{
    for (uint16_t split = 1; split < GAZE_GRID_SIZE; ++split) {
        uint16_t column = (uint16_t)(split * SSD1309_WIDTH / GAZE_GRID_SIZE);
        uint16_t row = (uint16_t)(split * SSD1309_HEIGHT / GAZE_GRID_SIZE);
        for (uint16_t y = 0; y < SSD1309_HEIGHT; ++y) {
            SSD1309_SetPixel(column, y, true);
        }
        for (uint16_t x = 0; x < SSD1309_WIDTH; ++x) {
            SSD1309_SetPixel(x, row, true);
        }
    }
}

/* The display mapping keeps the dot center at least one radius from the edges. */
static inline void gaze_grid_draw_point(uint16_t x, uint16_t y)
{
    const int radius = GAZE_GRID_DOT_RADIUS;
    for (int dy = -radius; dy <= radius; ++dy) {
        for (int dx = -radius; dx <= radius; ++dx) {
            if (dx * dx + dy * dy <= radius * radius) {
                SSD1309_SetPixel((uint16_t)(x + dx), (uint16_t)(y + dy), true);
            }
        }
    }
}

#endif
