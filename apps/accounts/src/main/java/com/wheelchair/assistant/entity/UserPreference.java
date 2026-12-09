package com.wheelchair.assistant.entity;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import javax.persistence.*;

@Entity
@Table(name = "user_preferences")
@Data
@NoArgsConstructor
@AllArgsConstructor
public class UserPreference {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToOne
    @JoinColumn(name = "user_id")
    private User user;

    private Boolean enableWeatherAlert = true;  // 是否启用天气预警

    private Boolean enableEmergencyAlert = true;  // 是否启用紧急求助提醒

    private Boolean enableFaultAlert = true;  // 是否启用故障提醒

    private Boolean enableBatteryAlert = true;  // 是否启用低电量提醒

    private Integer batteryAlertThreshold = 20;  // 低电量提醒阈值（百分比）

    private Integer maxSpeedLimit = 5;  // 最大速度限制（km/h）
}
