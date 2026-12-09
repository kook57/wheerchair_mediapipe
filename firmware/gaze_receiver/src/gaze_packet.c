#include "gaze_packet.h"

#include <string.h>

static bool read_coordinate(const uint8_t *digits, uint16_t limit, uint16_t *value)
{
    uint16_t result = 0;
    for (unsigned i = 0; i < 3; ++i) {
        if (digits[i] < '0' || digits[i] > '9') {
            return false;
        }
        result = (uint16_t)(result * 10U + (digits[i] - '0'));
    }
    if (result >= limit) {
        return false;
    }
    *value = result;
    return true;
}

bool gaze_packet_push(GazeParser *parser, uint8_t byte, GazePoint *point)
{
    if (byte != '\n') {
        if (parser->length == sizeof parser->line) {
            parser->discard = true;
        }
        if (!parser->discard) {
            parser->line[parser->length++] = byte;
        }
        return false;
    }

    bool complete = !parser->discard &&
        (parser->length == 9 || (parser->length == 10 && parser->line[9] == '\r'));
    parser->length = 0;
    parser->discard = false;

    const uint8_t *line = parser->line;
    if (!complete || line[0] != 'G' || line[1] != ',' || line[5] != ',') {
        return false;
    }
    if (memcmp(line + 2, "---,---", 7) == 0) {
        *point = (GazePoint){0, 0, false};
        return true;
    }

    GazePoint decoded = {0, 0, true};
    if (!read_coordinate(line + 2, GAZE_CANVAS_WIDTH, &decoded.x)
        || !read_coordinate(line + 6, GAZE_CANVAS_HEIGHT, &decoded.y)) {
        return false;
    }
    *point = decoded;
    return true;
}
