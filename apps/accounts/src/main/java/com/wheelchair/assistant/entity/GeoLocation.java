package com.wheelchair.assistant.entity;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import javax.persistence.Embeddable;

@Embeddable
@Data
@NoArgsConstructor
@AllArgsConstructor
public class GeoLocation {

    private Double latitude;   // 纬度
    private Double longitude;  // 经度
    private Double altitude;   // 海拔
    private String address;    // 地址信息

}
