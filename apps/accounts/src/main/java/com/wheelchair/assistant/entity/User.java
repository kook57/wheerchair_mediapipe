package com.wheelchair.assistant.entity;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.DynamicUpdate;

import javax.persistence.*;
import java.util.Date;

@Entity
@Table(name = "users")
@Data
@NoArgsConstructor
@AllArgsConstructor
@DynamicUpdate
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 64)
    private String username;

    private String password;

    @Column(length = 512)
    private String nickname;

    private String openId;  // 微信用户唯一标识

    private String phone;

    private String emergencyContact;  // 紧急联系人

    private String emergencyPhone;

    @Column(length = 512)
    private String avatar;

    private String email;
    private String gender;
    private String age;

    @Column(length = 512)
    private String address;

    @Enumerated(EnumType.STRING)
    private UserRole role;

    @Temporal(TemporalType.TIMESTAMP)
    private Date createdTime;

    @Temporal(TemporalType.TIMESTAMP)
    private Date lastLoginTime;

    @OneToOne(mappedBy = "user", cascade = CascadeType.ALL)
    private UserPreference preference;

    // 添加轮椅信息关联
    @OneToOne(mappedBy = "user", cascade = CascadeType.ALL)
    private Wheelchair wheelchair;

    public String getAvatar() {
        return avatar;
    }

    public void setAvatar(String avatar) {
        this.avatar = avatar;
    }
}
