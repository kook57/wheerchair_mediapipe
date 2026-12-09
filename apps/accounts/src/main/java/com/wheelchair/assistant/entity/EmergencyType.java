package com.wheelchair.assistant.entity;

public enum EmergencyType {
    USER_INITIATED,   // 用户主动求助
    BATTERY_LOW,      // 电量低
    FAULT_DETECTED,   // 故障检测
    GEO_FENCE_BREACH, // 电子围栏超出
    WEATHER_ALERT,    // 天气预警
    SPEED_EXCEEDING   // 超速
}
