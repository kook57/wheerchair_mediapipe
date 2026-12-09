package com.wheelchair.assistant.entity;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import javax.persistence.*;
import java.util.Date;
import java.util.List;

@Entity
@Table(name = "wheelchairs")
@Data
@NoArgsConstructor
@AllArgsConstructor
public class Wheelchair {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String deviceId;  // 设备ID

    private String modelName;  // 轮椅型号

    @OneToOne
    @JoinColumn(name = "user_id")
    private User user;  // 使用者

    @Enumerated(EnumType.STRING)
    private WheelchairStatus status = WheelchairStatus.OFFLINE;  // 轮椅状态

    private Double currentSpeed = 0.0;  // 当前速度

    private Integer batteryPercentage = 100;  // 电池电量百分比

    private Double estimatedRange = 0.0;  // 预计续航里程（公里）

    @Embedded
    private GeoLocation currentLocation;  // 当前位置

    private Boolean faultDetected = false;  // 故障检测

    private String faultDescription;  // 故障描述

    private Integer speedLimit = 5;  // 速度限制（km/h）

    @Temporal(TemporalType.TIMESTAMP)
    private Date lastUpdateTime;  // 最后更新时间

    @OneToMany(mappedBy = "wheelchair", cascade = CascadeType.ALL)
    private List<GeoFence> geoFences;  // 电子围栏设置

    @OneToMany(mappedBy = "wheelchair", cascade = CascadeType.ALL)
    private List<EmergencyAlert> emergencyAlerts;  // 紧急求助记录

    @OneToMany(mappedBy = "wheelchair", cascade = CascadeType.ALL)
    private List<WheelchairRecord> records;  // 轮椅使用记录
}
