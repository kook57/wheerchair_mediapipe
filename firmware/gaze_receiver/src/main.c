/* STM32F103C8T6 receives preview pixels on USART1 and plots them on SSD1309. */
#include "gaze_grid_ui.h"
#include "gaze_packet.h"

#define GAZE_BAUDRATE 115200U
#define GAZE_TIMEOUT_MS 300U

static volatile uint32_t tick_ms;
static GazeParser parser;
static volatile GazePoint received_point;
static volatile uint32_t received_at;

void SysTick_Handler(void)
{
    ++tick_ms;
}

void USART1_IRQHandler(void)
{
    uint32_t status = USART1->SR;
    if (status & (USART_SR_ORE | USART_SR_NE | USART_SR_FE | USART_SR_PE)) {
        (void)USART1->DR;
        parser.length = 0;
        parser.discard = true;
        return;
    }
    if (status & USART_SR_RXNE) {
        GazePoint point;
        if (gaze_packet_push(&parser, (uint8_t)USART1->DR, &point)) {
            received_point = point;
            received_at = tick_ms;
        }
    }
}

static void delay_ms(uint32_t duration)
{
    uint32_t started = tick_ms;
    while (tick_ms - started < duration) {
        __WFI();
    }
}

static void setup_serial(void)
{
    RCC_APB2PeriphClockCmd(RCC_APB2Periph_GPIOA | RCC_APB2Periph_USART1, ENABLE);
    GPIO_InitTypeDef pin = {
        .GPIO_Pin = GPIO_Pin_10,
        .GPIO_Speed = GPIO_Speed_2MHz,
        .GPIO_Mode = GPIO_Mode_IPU,
    };
    GPIO_Init(GPIOA, &pin);

    USART_InitTypeDef serial;
    USART_StructInit(&serial);
    serial.USART_BaudRate = GAZE_BAUDRATE;
    serial.USART_Mode = USART_Mode_Rx;
    USART_Init(USART1, &serial);
    USART_Cmd(USART1, ENABLE);
    USART_ITConfig(USART1, USART_IT_RXNE, ENABLE);
    NVIC_SetPriority(USART1_IRQn, 2);
    NVIC_EnableIRQ(USART1_IRQn);
}

static GazePoint latest_point(void)
{
    __disable_irq();
    GazePoint point = received_point;
    uint32_t age = tick_ms - received_at;
    __enable_irq();

    if (age > GAZE_TIMEOUT_MS) {
        point.valid = false;
    }
    return point;
}

static uint16_t scale_axis(uint16_t value, uint16_t first, uint16_t last, uint16_t size)
{
    if (value < first) {
        value = first;
    } else if (value > last) {
        value = last;
    }
    uint32_t span = last - first;
    uint32_t drawable = size - 1U - 2U * GAZE_GRID_DOT_RADIUS;
    return (uint16_t)(GAZE_GRID_DOT_RADIUS + ((value - first) * drawable + span / 2U) / span);
}

static void show_point(GazePoint point)
{
    static GazePoint displayed;
    if (point.valid) {
        point.x = scale_axis(point.x, GAZE_PLOT_LEFT, GAZE_PLOT_RIGHT, SSD1309_WIDTH);
        point.y = scale_axis(point.y, GAZE_PLOT_TOP, GAZE_PLOT_BOTTOM, SSD1309_HEIGHT);
    }
    if (point.valid == displayed.valid &&
        (!point.valid || (point.x == displayed.x && point.y == displayed.y))) {
        return;
    }

    SSD1309_Clear();
    gaze_grid_draw();
    if (point.valid) {
        gaze_grid_draw_point(point.x, point.y);
    }
    SSD1309_Refresh();
    displayed = point;
}

int main(void)
{
    SystemCoreClockUpdate();
    if (SysTick_Config(SystemCoreClock / 1000U) != 0) {
        for (;;) {
        }
    }
    SSD1309_Init(delay_ms);
    gaze_grid_draw();
    SSD1309_Refresh();
    setup_serial();

    for (;;) {
        show_point(latest_point());
        __WFI();
    }
}
