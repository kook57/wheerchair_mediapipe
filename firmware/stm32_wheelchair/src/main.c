/* STM32F103C8T6 上的时钟、串口、ADC、PWM 和硬件看门狗。 */
#include "controller.h"
#include "stm32f1xx_hal.h"

#include <stdio.h>

#ifndef WHEELCHAIR_ENABLE_OUTPUTS
#define WHEELCHAIR_ENABLE_OUTPUTS 0
#endif
#ifndef WHEELCHAIR_ADC_REFERENCE_MV
#define WHEELCHAIR_ADC_REFERENCE_MV 3300U
#endif
#ifndef WHEELCHAIR_BATTERY_DIVIDER
#define WHEELCHAIR_BATTERY_DIVIDER 11U
#endif
#ifndef WHEELCHAIR_LEFT_POLARITY
#define WHEELCHAIR_LEFT_POLARITY 1
#endif
#ifndef WHEELCHAIR_RIGHT_POLARITY
#define WHEELCHAIR_RIGHT_POLARITY 1
#endif

enum {
    LEFT_ENABLE = GPIO_PIN_12,
    RIGHT_ENABLE = GPIO_PIN_13,
    INTERLOCK = GPIO_PIN_14,
    PWM_STEPS = 3200,
    ADC_MAX_CODE = 4095,
    ADC_SAMPLE_MS = 10,
    ADC_AVERAGE_COUNT = 8,
};

static ADC_HandleTypeDef adc = {.Instance = ADC1};
static IWDG_HandleTypeDef watchdog = {.Instance = IWDG};
static TIM_HandleTypeDef pwm = {.Instance = TIM3};
static UART_HandleTypeDef uart = {.Instance = USART1};
static char tx[64];
static unsigned tx_length;
static unsigned tx_offset;

static void check(HAL_StatusTypeDef status)
{
    if (status != HAL_OK) {
        HAL_GPIO_WritePin(GPIOB, LEFT_ENABLE | RIGHT_ENABLE, GPIO_PIN_RESET);
        for (;;) {
            // 保持使能为低。看门狗已经启动时由它执行复位。
        }
    }
}

void SysTick_Handler(void)
{
    HAL_IncTick();
}

static void setup_clock(void)
{
    RCC_OscInitTypeDef oscillators = {
        .OscillatorType = RCC_OSCILLATORTYPE_HSI,
        .HSIState = RCC_HSI_ON,
        .HSICalibrationValue = RCC_HSICALIBRATION_DEFAULT,
        .PLL = {.PLLState = RCC_PLL_ON, .PLLSource = RCC_PLLSOURCE_HSI_DIV2, .PLLMUL = RCC_PLL_MUL16},
    };
    check(HAL_RCC_OscConfig(&oscillators));

    RCC_ClkInitTypeDef clocks = {
        .ClockType = RCC_CLOCKTYPE_SYSCLK | RCC_CLOCKTYPE_HCLK | RCC_CLOCKTYPE_PCLK1 | RCC_CLOCKTYPE_PCLK2,
        .SYSCLKSource = RCC_SYSCLKSOURCE_PLLCLK,
        .AHBCLKDivider = RCC_SYSCLK_DIV1,
        .APB1CLKDivider = RCC_HCLK_DIV2,
        .APB2CLKDivider = RCC_HCLK_DIV1,
    };
    check(HAL_RCC_ClockConfig(&clocks, FLASH_LATENCY_2));
    __HAL_RCC_ADC_CONFIG(RCC_ADCPCLK2_DIV6);
}

static void setup_pins(void)
{
    __HAL_RCC_GPIOA_CLK_ENABLE();
    __HAL_RCC_GPIOB_CLK_ENABLE();
    __HAL_RCC_AFIO_CLK_ENABLE();

    HAL_GPIO_WritePin(GPIOB, LEFT_ENABLE | RIGHT_ENABLE, GPIO_PIN_RESET);
    GPIO_InitTypeDef pin = {
        .Pin = LEFT_ENABLE | RIGHT_ENABLE,
        .Mode = GPIO_MODE_OUTPUT_PP,
        .Speed = GPIO_SPEED_FREQ_LOW,
    };
    HAL_GPIO_Init(GPIOB, &pin);
    pin.Pin = INTERLOCK;
    pin.Mode = GPIO_MODE_INPUT;
    pin.Pull = GPIO_PULLUP;
    HAL_GPIO_Init(GPIOB, &pin);

    pin.Pin = GPIO_PIN_10;
    HAL_GPIO_Init(GPIOA, &pin);
    pin.Pin = GPIO_PIN_0;
    pin.Mode = GPIO_MODE_ANALOG;
    pin.Pull = GPIO_NOPULL;
    HAL_GPIO_Init(GPIOA, &pin);

    pin.Pin = GPIO_PIN_6 | GPIO_PIN_7 | GPIO_PIN_9;
    pin.Mode = GPIO_MODE_AF_PP;
    pin.Speed = GPIO_SPEED_FREQ_HIGH;
    HAL_GPIO_Init(GPIOA, &pin);
    pin.Pin = GPIO_PIN_0 | GPIO_PIN_1;
    HAL_GPIO_Init(GPIOB, &pin);
}

static void setup_peripherals(void)
{
    __HAL_RCC_USART1_CLK_ENABLE();
    uart.Init = (UART_InitTypeDef){
        .BaudRate = 9600,
        .WordLength = UART_WORDLENGTH_8B,
        .StopBits = UART_STOPBITS_1,
        .Parity = UART_PARITY_NONE,
        .Mode = UART_MODE_TX_RX,
        .HwFlowCtl = UART_HWCONTROL_NONE,
        .OverSampling = UART_OVERSAMPLING_16,
    };
    check(HAL_UART_Init(&uart));

    __HAL_RCC_TIM3_CLK_ENABLE();
    pwm.Init = (TIM_Base_InitTypeDef){
        .Prescaler = 0,
        .CounterMode = TIM_COUNTERMODE_UP,
        .Period = PWM_STEPS - 1,
        .ClockDivision = TIM_CLOCKDIVISION_DIV1,
        .AutoReloadPreload = TIM_AUTORELOAD_PRELOAD_DISABLE,
    };
    check(HAL_TIM_PWM_Init(&pwm));
    TIM_OC_InitTypeDef channel = {.OCMode = TIM_OCMODE_PWM1, .Pulse = 0, .OCPolarity = TIM_OCPOLARITY_HIGH};
    const uint32_t channels[] = {TIM_CHANNEL_1, TIM_CHANNEL_2, TIM_CHANNEL_3, TIM_CHANNEL_4};
    for (unsigned i = 0; i < sizeof channels / sizeof channels[0]; ++i) {
        check(HAL_TIM_PWM_ConfigChannel(&pwm, &channel, channels[i]));
        check(HAL_TIM_PWM_Start(&pwm, channels[i]));
    }

    __HAL_RCC_ADC1_CLK_ENABLE();
    adc.Init = (ADC_InitTypeDef){
        .ScanConvMode = ADC_SCAN_DISABLE,
        .ContinuousConvMode = DISABLE,
        .DiscontinuousConvMode = DISABLE,
        .ExternalTrigConv = ADC_SOFTWARE_START,
        .DataAlign = ADC_DATAALIGN_RIGHT,
        .NbrOfConversion = 1,
    };
    check(HAL_ADC_Init(&adc));
    ADC_ChannelConfTypeDef input = {
        .Channel = ADC_CHANNEL_0,
        .Rank = ADC_REGULAR_RANK_1,
        .SamplingTime = ADC_SAMPLETIME_239CYCLES_5,
    };
    check(HAL_ADC_ConfigChannel(&adc, &input));
    check(HAL_ADCEx_Calibration_Start(&adc));
}

static void sample_battery(WheelchairController *control, uint32_t now)
{
    static uint32_t last_sample;
    static uint32_t sum;
    static unsigned count;
    if (now - last_sample < ADC_SAMPLE_MS) {
        return;
    }
    last_sample = now;
    bool converted = HAL_ADC_Start(&adc) == HAL_OK && HAL_ADC_PollForConversion(&adc, 2) == HAL_OK;
    uint32_t code = converted ? HAL_ADC_GetValue(&adc) : 0;
    HAL_ADC_Stop(&adc);
    uint32_t millivolts = code * WHEELCHAIR_ADC_REFERENCE_MV * WHEELCHAIR_BATTERY_DIVIDER / ADC_MAX_CODE;
    if (!converted || millivolts < 1000U || millivolts > 30000U) {
        count = 0;
        sum = 0;
        wheelchair_set_battery(control, now, false, 0);
        return;
    }
    sum += millivolts;
    if (++count == ADC_AVERAGE_COUNT) {
        wheelchair_set_battery(control, now, true, (uint16_t)(sum / count));
        count = 0;
        sum = 0;
    }
}

#if WHEELCHAIR_ENABLE_OUTPUTS
static void motor_output(int16_t duty, uint32_t positive, uint32_t negative, uint16_t enable)
{
    if (duty == 0) {
        HAL_GPIO_WritePin(GPIOB, enable, GPIO_PIN_RESET);
    }
    __HAL_TIM_SET_COMPARE(&pwm, positive, duty > 0 ? (uint32_t)duty * PWM_STEPS / 255U : 0U);
    __HAL_TIM_SET_COMPARE(&pwm, negative, duty < 0 ? (uint32_t)(-duty) * PWM_STEPS / 255U : 0U);
    if (duty != 0) {
        HAL_GPIO_WritePin(GPIOB, enable, GPIO_PIN_SET);
    }
}
#endif

static void apply_output(WheelchairDuty duty)
{
#if WHEELCHAIR_ENABLE_OUTPUTS
    motor_output(duty.left * WHEELCHAIR_LEFT_POLARITY, TIM_CHANNEL_1, TIM_CHANNEL_2, LEFT_ENABLE);
    motor_output(duty.right * WHEELCHAIR_RIGHT_POLARITY, TIM_CHANNEL_3, TIM_CHANNEL_4, RIGHT_ENABLE);
#else
    (void)duty;
    HAL_GPIO_WritePin(GPIOB, LEFT_ENABLE | RIGHT_ENABLE, GPIO_PIN_RESET);
#endif
}

static void queue_text(const char *message)
{
    if (tx_offset == tx_length) {
        tx_length = (unsigned)snprintf(tx, sizeof tx, "%s", message);
        tx_offset = 0;
    }
}

static void queue_reply(WheelchairReply reply, const WheelchairController *control)
{
    if (reply == WHEELCHAIR_ARM_REQUIRED) {
        queue_text("STOP required with safe inputs\n");
    } else if (reply == WHEELCHAIR_BATTERY_REPLY && control->battery_valid && tx_offset == tx_length) {
        tx_length = (unsigned)snprintf(tx, sizeof tx, "BATTERY:%u,%u\n",
                                      wheelchair_battery_percent(control), (unsigned)control->battery_mv / 100U);
        tx_offset = 0;
    } else if (reply == WHEELCHAIR_BATTERY_REPLY && !control->battery_valid) {
        queue_text("Battery measurement unavailable\n");
    }
}

static WheelchairReply receive_byte(WheelchairController *control, uint32_t now)
{
    uint32_t status = USART1->SR;
    if (status & (USART_SR_ORE | USART_SR_NE | USART_SR_FE | USART_SR_PE)) {
        (void)USART1->DR;
        wheelchair_uart_fault(control, now);
    } else if (status & USART_SR_RXNE) {
        return wheelchair_receive(control, now, (uint8_t)USART1->DR);
    }
    return WHEELCHAIR_NO_REPLY;
}

int main(void)
{
    check(HAL_Init());
    setup_pins();
    setup_clock();
    watchdog.Init = (IWDG_InitTypeDef){.Prescaler = IWDG_PRESCALER_64, .Reload = 624};
    check(HAL_IWDG_Init(&watchdog));
    setup_peripherals();

    WheelchairController control;
    wheelchair_init(&control, HAL_GetTick());
    queue_text(WHEELCHAIR_ENABLE_OUTPUTS ? "STM32 motor fixture ready\n" : "STM32 bench: outputs disabled\n");
    for (;;) {
        uint32_t now = HAL_GetTick();
        bool interlock_closed = HAL_GPIO_ReadPin(GPIOB, INTERLOCK) == GPIO_PIN_RESET;
        wheelchair_tick(&control, now, interlock_closed);
        sample_battery(&control, now);
        WheelchairReply reply = receive_byte(&control, now);
        apply_output(control.output);
        queue_reply(reply, &control);
        if (tx_offset < tx_length && (USART1->SR & USART_SR_TXE)) {
            USART1->DR = (uint8_t)tx[tx_offset++];
        }
        check(HAL_IWDG_Refresh(&watchdog));
    }
}
