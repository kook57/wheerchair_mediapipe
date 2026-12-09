/* SSD1309 128 x 64 OLED, STM32F10x SPL and four-wire software SPI.
 * Panel initialization values follow the LCDWIKI MSP242X reference.
 */
#include "SSD1309.h"

#include <stddef.h>
#include <string.h>
#include "stm32f10x_gpio.h"
#include "stm32f10x_rcc.h"

#define SSD1309_PAGE_COUNT (SSD1309_HEIGHT / 8U)

static uint8_t framebuffer[SSD1309_PAGE_COUNT][SSD1309_WIDTH];

static void configure_output(GPIO_TypeDef *port, uint16_t pin, BitAction initial_level)
{
    GPIO_InitTypeDef config;
    config.GPIO_Pin = pin;
    config.GPIO_Speed = GPIO_Speed_2MHz;
    config.GPIO_Mode = GPIO_Mode_Out_PP;

    GPIO_WriteBit(port, pin, initial_level);
    GPIO_Init(port, &config);
}

static void write_spi_byte(uint8_t value)
{
    uint8_t bit;
    for (bit = 0x80U; bit != 0U; bit >>= 1) {
        GPIO_WriteBit(SSD1309_MOSI_PORT, SSD1309_MOSI_PIN, (value & bit) ? Bit_SET : Bit_RESET);
        GPIO_SetBits(SSD1309_SCK_PORT, SSD1309_SCK_PIN);
        GPIO_ResetBits(SSD1309_SCK_PORT, SSD1309_SCK_PIN);
    }
}

static void write_bytes(bool data, const uint8_t *bytes, size_t count)
{
    size_t i;
    GPIO_WriteBit(SSD1309_DC_PORT, SSD1309_DC_PIN, data ? Bit_SET : Bit_RESET);
    GPIO_ResetBits(SSD1309_CS_PORT, SSD1309_CS_PIN);
    for (i = 0; i < count; ++i) {
        write_spi_byte(bytes[i]);
    }
    GPIO_SetBits(SSD1309_CS_PORT, SSD1309_CS_PIN);
}

bool SSD1309_Init(void (*delay_ms)(uint32_t))
{
    static const uint8_t init_commands[] = {
        0xAE,       /* Display off during setup. */
        0xFD, 0x12, /* Unlock commands. */
        0x20, 0x02, /* Page addressing mode. */
        0x40,       /* RAM start line 0. */
        0x81, 0xBF, /* Contrast. */
        0xA1, 0xC8, /* Column remap and reverse COM scan. */
        0xA8, 0x3F, /* Multiplex 64 rows. */
        0xD3, 0x00, /* Display offset. */
        0xD5, 0xA0, /* Clock divider and oscillator frequency. */
        0xD9, 0xF1, /* Pre-charge periods. */
        0xDA, 0x12, /* Alternative COM wiring for this display. */
        0xDB, 0x34, /* VCOMH deselect level used by the module reference. */
        0xA4, 0xA6, /* Follow RAM, normal pixel polarity. */
    };
    if (delay_ms == NULL) {
        return false;
    }

    RCC_APB2PeriphClockCmd(SSD1309_GPIO_CLOCKS, ENABLE);
    configure_output(SSD1309_CS_PORT, SSD1309_CS_PIN, Bit_SET);
    configure_output(SSD1309_RES_PORT, SSD1309_RES_PIN, Bit_SET);
    configure_output(SSD1309_SCK_PORT, SSD1309_SCK_PIN, Bit_RESET);
    configure_output(SSD1309_MOSI_PORT, SSD1309_MOSI_PIN, Bit_RESET);
    configure_output(SSD1309_DC_PORT, SSD1309_DC_PIN, Bit_RESET);

    delay_ms(200U);
    GPIO_ResetBits(SSD1309_RES_PORT, SSD1309_RES_PIN);
    delay_ms(100U);
    GPIO_SetBits(SSD1309_RES_PORT, SSD1309_RES_PIN);
    delay_ms(5U);

    write_bytes(false, init_commands, sizeof init_commands);
    SSD1309_Clear();
    SSD1309_Refresh();
    SSD1309_SetDisplay(true);
    return true;
}

void SSD1309_Clear(void)
{
    memset(framebuffer, 0, sizeof framebuffer);
}

void SSD1309_SetPixel(uint16_t x, uint16_t y, bool on)
{
    uint8_t *cell;
    uint8_t mask;
    if (x >= SSD1309_WIDTH || y >= SSD1309_HEIGHT) {
        return;
    }

    cell = &framebuffer[y / 8U][x];
    mask = (uint8_t)(1U << (y % 8U));
    if (on) {
        *cell |= mask;
    } else {
        *cell &= (uint8_t)~mask;
    }
}

void SSD1309_Refresh(void)
{
    uint8_t page;
    for (page = 0; page < SSD1309_PAGE_COUNT; ++page) {
        uint8_t position[] = {(uint8_t)(0xB0U | page), 0x00U, 0x10U};
        write_bytes(false, position, sizeof position);
        write_bytes(true, framebuffer[page], sizeof framebuffer[page]);
    }
}

void SSD1309_SetDisplay(bool enabled)
{
    const uint8_t command = enabled ? 0xAFU : 0xAEU;
    write_bytes(false, &command, 1U);
}

void SSD1309_SetInverted(bool inverted)
{
    const uint8_t command = inverted ? 0xA7U : 0xA6U;
    write_bytes(false, &command, 1U);
}

void SSD1309_SetRotated(bool rotated)
{
    const uint8_t commands[] = {rotated ? 0xA0U : 0xA1U, rotated ? 0xC0U : 0xC8U};
    write_bytes(false, commands, sizeof commands);
}
