package com.wheelchair.assistant.entity;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import javax.persistence.*;
import java.util.Date;

@Entity
@Table(name = "geo_fences")
@Data
@NoArgsConstructor
@AllArgsConstructor
public class GeoFence {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String name;  // 围栏名称

    @ManyToOne
    @JoinColumn(name = "wheelchair_id")
    private Wheelchair wheelchair;  // 关联的轮椅

    @Embedded
    @AttributeOverrides({
        @AttributeOverride(name = "latitude", column = @Column(name = "center_latitude")),
        @AttributeOverride(name = "longitude", column = @Column(name = "center_longitude"))
    })
    private GeoLocation center;  // 围栏中心点

    private Double radius;  // 围栏半径（米）

    private Boolean active = true;  // 是否激活

    @Enumerated(EnumType.STRING)
    private GeoFenceType type;  // 围栏类型

    @Temporal(TemporalType.TIMESTAMP)
    private Date createdTime;  // 创建时间

    @Temporal(TemporalType.TIMESTAMP)
    private Date lastUpdateTime;  // 最后更新时间
}
