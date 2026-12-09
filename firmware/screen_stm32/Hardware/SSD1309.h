#ifndef SSD1309_H
#define SSD1309_H

#include <stdbool.h>
#include <stdint.h>
#include "stm32f10x.h"

#ifdef __cplusplus
extern "C" {
#endif

#define SSD1309_WIDTH   128U
#define SSD1309_HEIGHT   64U

/* 默认接线与点屏示例一致。换端口时同步调整 GPIO 时钟掩码。
 * 接入轮椅 STM32 固件时，PA7 已作为电机 LPWM，可把屏幕 SDA 改到 PA4。
 */
#define SSD1309_GPIO_CLOCKS (RCC_APB2Periph_GPIOA | RCC_APB2Periph_GPIOB)
#define SSD1309_SCK_PORT    GPIOA
#define SSD1309_SCK_PIN     GPIO_Pin_5
#define SSD1309_MOSI_PORT   GPIOA
#define SSD1309_MOSI_PIN    GPIO_Pin_7
#define SSD1309_CS_PORT     GPIOB
#define SSD1309_CS_PIN      GPIO_Pin_9
#define SSD1309_DC_PORT     GPIOB
#define SSD1309_DC_PIN      GPIO_Pin_7
#define SSD1309_RES_PORT    GPIOB
#define SSD1309_RES_PIN     GPIO_Pin_8

/* VCC 接 3.3 V，GND 共地。清屏、绘点和刷新示例：
 *   if (SSD1309_Init(Delay_ms)) {
 *       SSD1309_Clear();
 *       SSD1309_SetPixel(64U, 32U, true);
 *       SSD1309_Refresh();
 *   }
 * delay_ms 由调用方传入，只在初始化时调用。
 */
bool SSD1309_Init(void (*delay_ms)(uint32_t));
void SSD1309_Clear(void);
void SSD1309_SetPixel(uint16_t x, uint16_t y, bool on);
void SSD1309_Refresh(void);
void SSD1309_SetDisplay(bool enabled);
void SSD1309_SetInverted(bool inverted);
void SSD1309_SetRotated(bool rotated);

#ifdef __cplusplus
}
#endif

#endif
