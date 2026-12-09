package com.wheelchair.assistant.entity;

public enum GeoFenceType {
    SAFE_ZONE,    // 安全区域（可以自由活动）
    RESTRICTED,   // 限制区域（发出警告但不限制行动）
    FORBIDDEN     // 禁止区域（尝试阻止轮椅进入）
}
