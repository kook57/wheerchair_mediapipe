package com.wheelchair.assistant.entity;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import javax.persistence.*;
import java.util.Date;

@Entity
@Table(name = "wheelchair_records")
@Data
@NoArgsConstructor
@AllArgsConstructor
public class WheelchairRecord {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne
    @JoinColumn(name = "wheelchair_id")
    private Wheelchair wheelchair;  // 关联的轮椅

    @Temporal(TemporalType.TIMESTAMP)
    private Date startTime;  // 行程开始时间

    @Temporal(TemporalType.TIMESTAMP)
    private Date endTime;  // 行程结束时间

    private Double totalDistance;  // 总行驶距离（公里）

    private Double averageSpeed;  // 平均速度（km/h）

    private Double maxSpeed;  // 最大速度（km/h）

    private Integer batteryConsumption;  // 电量消耗（百分比）

    @Enumerated(EnumType.STRING)
    private RecordStatus status = RecordStatus.ACTIVE;  // 记录状态

    // 路线数据，可以使用JSON存储或另一个表
    @Column(columnDefinition = "TEXT")
    private String routeData;  // 行程路线数据（JSON格式）
}
