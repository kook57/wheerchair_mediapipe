package com.wheelchair.assistant.entity;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import javax.persistence.*;
import java.util.Date;

@Entity
@Table(name = "emergency_alerts")
@Data
@NoArgsConstructor
@AllArgsConstructor
public class EmergencyAlert {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne
    @JoinColumn(name = "wheelchair_id")
    private Wheelchair wheelchair;  // 关联的轮椅

    @Embedded
    private GeoLocation location;  // 紧急位置

    @Enumerated(EnumType.STRING)
    private EmergencyType type;  // 紧急类型

    private String description;  // 描述

    @Enumerated(EnumType.STRING)
    private EmergencyStatus status = EmergencyStatus.PENDING;  // 状态

    @Temporal(TemporalType.TIMESTAMP)
    private Date createdTime;  // 创建时间

    @Temporal(TemporalType.TIMESTAMP)
    private Date resolvedTime;  // 解决时间
}
