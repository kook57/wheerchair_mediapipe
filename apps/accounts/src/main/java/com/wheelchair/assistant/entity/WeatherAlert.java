package com.wheelchair.assistant.entity;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import javax.persistence.*;
import java.util.Date;

@Entity
@Table(name = "weather_alerts")
@Data
@NoArgsConstructor
@AllArgsConstructor
public class WeatherAlert {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Enumerated(EnumType.STRING)
    private WeatherAlertType type;  // 预警类型

    private String region;  // 地区

    private String description;  // 描述

    private Integer severity;  // 严重程度（1-5）

    @Temporal(TemporalType.TIMESTAMP)
    private Date startTime;  // 预警开始时间

    @Temporal(TemporalType.TIMESTAMP)
    private Date endTime;  // 预警结束时间

    @Temporal(TemporalType.TIMESTAMP)
    private Date createdTime;  // 创建时间

    private Boolean active = true;  // 是否激活
}
